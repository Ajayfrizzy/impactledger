import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { StorageUnavailableRepository } from '../src/decisions/repository.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';

const ACTOR = 'account-owner';
const OTHER_ACTOR = 'account-other';
const INSTALLATION = 'installation-one';
const OTHER_INSTALLATION = 'installation-two';
const CREATE_REQUEST_ID = '11111111-1111-4111-8111-111111111111';

function request(payload = {}, accountId = ACTOR, installationId = INSTALLATION) {
  return { payload, context: { accountId, installationId } };
}

function createPayload(overrides = {}) {
  return {
    title: 'Adopt a decision register',
    description: 'Create one durable place for architectural decisions.',
    rationale: 'A shared record reduces repeated debate and lost context.',
    projectKey: 'IMP',
    clientRequestId: CREATE_REQUEST_ID,
    ...overrides,
  };
}

function setup() {
  const repository = new InMemoryDecisionRepository();
  let time = 0;
  const service = createDecisionService({
    repository,
    now: () => `2026-10-28T12:00:0${time++}.000Z`,
  });
  return { repository, service };
}

async function create(service, overrides = {}) {
  const result = await service.createDecision(request(createPayload(overrides)));
  assert.equal(result.ok, true);
  return result.data.decision;
}

describe('decision validation and identity', () => {
  test('creates a draft owned by the trusted resolver actor and appends an audit event', async () => {
    const { service } = setup();
    const created = await service.createDecision(
      request({ ...createPayload(), ownerAccountId: OTHER_ACTOR }),
    );

    assert.equal(created.ok, false);
    assert.equal(created.error.code, 'VALIDATION_ERROR');

    const valid = await service.createDecision(request(createPayload()));
    assert.equal(valid.ok, true);
    assert.equal(valid.data.decision.ownerAccountId, ACTOR);
    assert.equal(valid.data.decision.createdByAccountId, ACTOR);
    assert.equal(valid.data.decision.status, 'draft');
    assert.equal(valid.data.decision.version, 1);

    const detail = await service.getDecision(
      request({ decisionId: valid.data.decision.id }),
    );
    assert.equal(detail.ok, true);
    assert.equal(detail.data.auditEvents.length, 1);
    assert.equal(detail.data.auditEvents[0].action, 'decision.created');
    assert.equal(detail.data.auditEvents[0].actorAccountId, ACTOR);
  });

  test('rejects unknown, malformed, and oversized input', async () => {
    const { service } = setup();
    const unknown = await service.createDecision(
      request({ ...createPayload(), isAdmin: true }),
    );
    const malformed = await service.createDecision(
      request(createPayload({ projectKey: '../OTHER' })),
    );
    const oversized = await service.createDecision(
      request(createPayload({ title: 'x'.repeat(121) })),
    );

    assert.equal(unknown.error.code, 'VALIDATION_ERROR');
    assert.equal(malformed.error.code, 'VALIDATION_ERROR');
    assert.equal(oversized.error.code, 'VALIDATION_ERROR');
  });

  test('requires a trusted authenticated account', async () => {
    const { service } = setup();
    const result = await service.createDecision({ payload: createPayload(), context: {} });

    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'UNAUTHENTICATED');
  });

  test('uses a deterministic idempotency key for duplicate creation', async () => {
    const { service } = setup();
    const first = await service.createDecision(request(createPayload()));
    const second = await service.createDecision(request(createPayload()));

    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(second.data.duplicate, true);
    assert.equal(first.data.decision.id, second.data.decision.id);

    const detail = await service.getDecision(
      request({ decisionId: first.data.decision.id }),
    );
    assert.equal(detail.data.auditEvents.length, 1);
  });
});

describe('decision authorization and installation isolation', () => {
  test('allows authenticated installation users to read site-wide decisions', async () => {
    const { service } = setup();
    const decision = await create(service);
    const result = await service.getDecision(
      request({ decisionId: decision.id }, OTHER_ACTOR),
    );

    assert.equal(result.ok, true);
    assert.equal(result.data.decision.id, decision.id);
  });

  test('prevents unrelated users from editing or transitioning a decision', async () => {
    const { service } = setup();
    const decision = await create(service);
    const update = await service.updateDecision(
      request(
        {
          decisionId: decision.id,
          expectedVersion: 1,
          patch: { title: 'Unauthorized title' },
          clientRequestId: '22222222-2222-4222-8222-222222222222',
        },
        OTHER_ACTOR,
      ),
    );
    const transition = await service.transitionDecision(
      request(
        {
          decisionId: decision.id,
          expectedVersion: 1,
          status: 'proposed',
          clientRequestId: '33333333-3333-4333-8333-333333333333',
        },
        OTHER_ACTOR,
      ),
    );

    assert.equal(update.error.code, 'FORBIDDEN');
    assert.equal(transition.error.code, 'FORBIDDEN');
  });

  test('does not accept a payload tenant selector and isolates installations', async () => {
    const { service } = setup();
    const decision = await create(service);
    const injected = await service.getDecision(
      request({ decisionId: decision.id, installationId: INSTALLATION }),
    );
    const otherInstallation = await service.getDecision(
      request({ decisionId: decision.id }, ACTOR, OTHER_INSTALLATION),
    );

    assert.equal(injected.error.code, 'VALIDATION_ERROR');
    assert.equal(otherInstallation.error.code, 'NOT_FOUND');
  });
});

describe('decision lifecycle, concurrency, and failure handling', () => {
  test('enforces the allowed lifecycle and records material events', async () => {
    const { service } = setup();
    const decision = await create(service);
    const proposed = await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        status: 'proposed',
        clientRequestId: '44444444-4444-4444-8444-444444444444',
      }),
    );
    const approved = await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        status: 'approved',
        clientRequestId: '55555555-5555-4555-8555-555555555555',
      }),
    );
    const invalid = await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 3,
        status: 'draft',
        clientRequestId: '66666666-6666-4666-8666-666666666666',
      }),
    );

    assert.equal(proposed.data.decision.status, 'proposed');
    assert.equal(approved.data.decision.status, 'approved');
    assert.equal(invalid.error.code, 'INVALID_TRANSITION');

    const detail = await service.getDecision(request({ decisionId: decision.id }));
    assert.deepEqual(
      detail.data.auditEvents.map((event) => event.action),
      ['decision.transitioned', 'decision.transitioned', 'decision.created'],
    );
  });

  test('edits permitted fields but keeps owner and status outside the patch contract', async () => {
    const { service } = setup();
    const decision = await create(service);
    const updated = await service.updateDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        patch: { title: 'Adopt the ImpactLedger decision register', projectKey: '' },
        clientRequestId: '77777777-7777-4777-8777-777777777777',
      }),
    );
    const ownerChange = await service.updateDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        patch: { ownerAccountId: OTHER_ACTOR },
        clientRequestId: '88888888-8888-4888-8888-888888888888',
      }),
    );

    assert.equal(updated.data.decision.version, 2);
    assert.equal(updated.data.decision.projectKey, undefined);
    assert.equal(ownerChange.error.code, 'VALIDATION_ERROR');
  });

  test('rejects stale updates and handles duplicate mutations once', async () => {
    const { service } = setup();
    const decision = await create(service);
    const mutation = {
      decisionId: decision.id,
      expectedVersion: 1,
      patch: { title: 'A durable decision register' },
      clientRequestId: '99999999-9999-4999-8999-999999999999',
    };
    const first = await service.updateDecision(request(mutation));
    const duplicate = await service.updateDecision(request(mutation));
    const stale = await service.updateDecision(
      request({
        ...mutation,
        patch: { title: 'A stale update' },
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );

    assert.equal(first.ok, true);
    assert.equal(duplicate.data.duplicate, true);
    assert.equal(stale.error.code, 'CONFLICT');
  });

  test('handles a duplicate transition once and keeps approved content immutable', async () => {
    const { service } = setup();
    const decision = await create(service);
    const proposedRequest = {
      decisionId: decision.id,
      expectedVersion: 1,
      status: 'proposed',
      clientRequestId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    };
    await service.transitionDecision(request(proposedRequest));
    const duplicate = await service.transitionDecision(request(proposedRequest));
    const approved = await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        status: 'approved',
        clientRequestId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      }),
    );
    const edit = await service.updateDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 3,
        patch: { title: 'Attempted approved edit' },
        clientRequestId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      }),
    );

    assert.equal(duplicate.data.duplicate, true);
    assert.equal(approved.data.decision.status, 'approved');
    assert.equal(edit.error.code, 'INVALID_TRANSITION');
  });

  test('maps storage failures without leaking internal details', async () => {
    const { repository, service } = setup();
    repository.failNextOperation = true;
    const result = await service.listDecisions(request({}));

    assert.equal(result.ok, false);
    assert.deepEqual(result.error, {
      code: 'INTERNAL_ERROR',
      message: 'ImpactLedger could not complete the request.',
    });
  });

  test('returns the explicit billing-gate error from the deployed repository boundary', async () => {
    const service = createDecisionService({ repository: new StorageUnavailableRepository() });
    const result = await service.listDecisions(request({}));

    assert.equal(result.ok, false);
    assert.deepEqual(result.error, {
      code: 'STORAGE_UNAVAILABLE',
      message: 'Decision storage is not enabled while the zero-cost billing gate is unresolved.',
    });
  });
});

describe('decision list pagination and filtering', () => {
  test('paginates and filters by status, project, and current owner', async () => {
    const { service } = setup();
    const first = await create(service);
    await service.createDecision(
      request(
        createPayload({
          title: 'Second decision',
          projectKey: 'OPS',
          clientRequestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        }),
        OTHER_ACTOR,
      ),
    );
    await service.transitionDecision(
      request({
        decisionId: first.id,
        expectedVersion: 1,
        status: 'proposed',
        clientRequestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      }),
    );

    const pageOne = await service.listDecisions(request({ limit: 1 }));
    const pageTwo = await service.listDecisions(
      request({ limit: 1, cursor: pageOne.data.nextCursor }),
    );
    const proposed = await service.listDecisions(request({ status: 'proposed' }));
    const project = await service.listDecisions(request({ projectKey: 'OPS' }));
    const mine = await service.listDecisions(request({ ownedByMe: true }));

    assert.equal(pageOne.data.values.length, 1);
    assert.equal(pageTwo.data.values.length, 1);
    assert.equal(proposed.data.values.length, 1);
    assert.equal(project.data.values.length, 1);
    assert.equal(mine.data.values.length, 1);
    assert.equal(mine.data.values[0].ownerAccountId, ACTOR);
  });
});
