import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { DecisionError } from '../src/decisions/errors.mjs';
import { StorageUnavailableRepository } from '../src/decisions/repository.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import { createDecisionService, decisionCapabilities } from '../src/decisions/service.mjs';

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
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => `2026-10-28T12:00:0${time++}.000Z`,
  });
  return { repository, service };
}

async function create(service, overrides = {}) {
  const result = await service.createDecision(request(createPayload(overrides)));
  assert.equal(result.ok, true);
  return result.data.decision;
}

async function decisionPersistenceState(repository, decisionId) {
  const [decision, auditEvents, reservedMutations, completedMutations] = await Promise.all([
    repository.getDecision(INSTALLATION, decisionId),
    repository.listAuditEvents(INSTALLATION, decisionId, { limit: 50 }),
    repository.listMutations(INSTALLATION, {
      decisionId,
      state: 'reserved',
      limit: 50,
    }),
    repository.listMutations(INSTALLATION, {
      decisionId,
      state: 'completed',
      limit: 50,
    }),
  ]);
  return {
    decision,
    auditEvents: auditEvents.values,
    reservedMutations: reservedMutations.values,
    completedMutations: completedMutations.values,
  };
}

describe('decision validation and identity', () => {
  test('derives export capability from stored owner or creator identity', () => {
    const record = {
      ownerAccountId: 'account-current-owner',
      createdByAccountId: 'account-original-creator',
      status: 'draft',
    };

    assert.equal(decisionCapabilities(record, 'account-current-owner').canExportDecision, true);
    assert.equal(decisionCapabilities(record, 'account-original-creator').canExportDecision, true);
    assert.equal(decisionCapabilities(record, OTHER_ACTOR).canExportDecision, false);
  });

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

    const detail = await service.getDecision(request({ decisionId: valid.data.decision.id }));
    assert.equal(detail.ok, true);
    assert.equal(detail.data.auditEvents.length, 1);
    assert.equal(detail.data.auditEvents[0].action, 'decision.created');
    assert.equal(detail.data.auditEvents[0].actorAccountId, ACTOR);
  });

  test('rejects unknown, malformed, and oversized input', async () => {
    const { service } = setup();
    const unknown = await service.createDecision(request({ ...createPayload(), isAdmin: true }));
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
    const conflictingReuse = await service.createDecision(
      request(createPayload({ title: 'Different request payload' })),
    );

    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(second.data.duplicate, true);
    assert.equal(conflictingReuse.error.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(first.data.decision.id, second.data.decision.id);

    const detail = await service.getDecision(request({ decisionId: first.data.decision.id }));
    assert.equal(detail.data.auditEvents.length, 1);
  });

  test('fails closed when the user cannot browse an associated Jira project', async () => {
    const repository = new InMemoryDecisionRepository();
    const service = createDecisionService({
      admission: localAdmission(),
      repository,
      projectAuthorizer: {
        async requireBrowsePermission() {
          throw new DecisionError('FORBIDDEN', 'Project access denied.');
        },
      },
    });

    const result = await service.createDecision(request(createPayload()));

    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'FORBIDDEN');
    assert.equal(await repository.getDecision(INSTALLATION, 'decision_missing'), undefined);
  });
});

describe('decision authorization and installation isolation', () => {
  test('allows authenticated installation users to read site-wide decisions', async () => {
    const { service } = setup();
    const decision = await create(service);
    const result = await service.getDecision(request({ decisionId: decision.id }, OTHER_ACTOR));

    assert.equal(result.ok, true);
    assert.equal(result.data.decision.id, decision.id);
  });

  test('derives viewer capabilities from trusted identity and current lifecycle state', async () => {
    const { service } = setup();
    const decision = await create(service);

    const viewer = await service.getDecision(request({ decisionId: decision.id }, OTHER_ACTOR));
    assert.deepEqual(viewer.data.capabilities, {
      canEditDecision: false,
      allowedTransitions: [],
      canExportDecision: false,
      canExportFollowThrough: false,
      canExportConsequences: false,
      canCreateWorkLink: false,
      canRemoveWorkLink: false,
      canReactivateWorkLink: false,
      canRequestDeletionReview: false,
      canCancelDeletionReview: false,
    });

    const ownerDraft = await service.getDecision(request({ decisionId: decision.id }));
    assert.deepEqual(ownerDraft.data.capabilities, {
      canEditDecision: true,
      allowedTransitions: ['proposed', 'archived'],
      canExportDecision: true,
      canExportFollowThrough: true,
      canExportConsequences: true,
      canCreateWorkLink: true,
      canRemoveWorkLink: true,
      canReactivateWorkLink: true,
      canRequestDeletionReview: true,
      canCancelDeletionReview: false,
    });

    await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        status: 'proposed',
        clientRequestId: '12121212-1212-4212-8212-121212121212',
      }),
    );
    await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        status: 'approved',
        clientRequestId: '13131313-1313-4313-8313-131313131313',
      }),
    );
    const approved = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(approved.data.capabilities.canEditDecision, false);
    assert.deepEqual(approved.data.capabilities.allowedTransitions, ['superseded', 'archived']);
    assert.equal(approved.data.capabilities.canExportDecision, true);
    assert.equal(approved.data.capabilities.canCreateWorkLink, true);

    await service.requestDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: 3,
        clientRequestId: '14141414-1414-4414-8414-141414141414',
      }),
    );
    const pending = await service.getDecision(request({ decisionId: decision.id }));
    assert.deepEqual(pending.data.capabilities, {
      canEditDecision: false,
      allowedTransitions: [],
      canExportDecision: true,
      canExportFollowThrough: true,
      canExportConsequences: true,
      canCreateWorkLink: false,
      canRemoveWorkLink: false,
      canReactivateWorkLink: false,
      canRequestDeletionReview: false,
      canCancelDeletionReview: true,
    });

    await service.cancelDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: 4,
        clientRequestId: '15151515-1515-4515-8515-151515151515',
      }),
    );
    await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 5,
        status: 'archived',
        clientRequestId: '16161616-1616-4616-8616-161616161616',
      }),
    );
    const archived = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(archived.data.capabilities.canEditDecision, false);
    assert.deepEqual(archived.data.capabilities.allowedTransitions, []);
    assert.equal(archived.data.capabilities.canCreateWorkLink, false);
    assert.equal(archived.data.capabilities.canRemoveWorkLink, false);
    assert.equal(archived.data.capabilities.canReactivateWorkLink, false);
    assert.equal(archived.data.capabilities.canRequestDeletionReview, true);
  });

  test('prevents unrelated users from editing or transitioning a decision', async () => {
    const { repository, service } = setup();
    const decision = await create(service);
    const before = await decisionPersistenceState(repository, decision.id);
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
    assert.deepEqual(await decisionPersistenceState(repository, decision.id), before);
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
    const conflictingReuse = await service.updateDecision(
      request({ ...mutation, patch: { title: 'Different payload, same request ID' } }),
    );
    const stale = await service.updateDecision(
      request({
        ...mutation,
        patch: { title: 'A stale update' },
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );

    assert.equal(first.ok, true);
    assert.equal(duplicate.data.duplicate, true);
    assert.equal(conflictingReuse.error.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(stale.error.code, 'CONFLICT');
  });

  test('returns the original result when an older request is retried after later mutations', async () => {
    const { service } = setup();
    const decision = await create(service);
    const olderRequest = {
      decisionId: decision.id,
      expectedVersion: 1,
      patch: { title: 'First accepted update' },
      clientRequestId: '20202020-2020-4020-8020-202020202020',
    };
    const first = await service.updateDecision(request(olderRequest));
    const later = await service.updateDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        patch: { title: 'Later accepted update' },
        clientRequestId: '21212121-2121-4121-8121-212121212121',
      }),
    );
    const replay = await service.updateDecision(request(olderRequest));

    assert.equal(first.data.decision.version, 2);
    assert.equal(later.data.decision.version, 3);
    assert.equal(replay.data.duplicate, true);
    assert.equal(replay.data.decision.version, 2);
    assert.equal(replay.data.decision.title, 'First accepted update');

    const current = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(current.data.decision.version, 3);
    assert.equal(current.data.auditEvents.length, 3);
  });

  test('resumes a matching reserved mutation after a simulated transaction failure', async () => {
    const { repository, service } = setup();
    const decision = await create(service);
    const mutation = {
      decisionId: decision.id,
      expectedVersion: 1,
      patch: { title: 'Retry after transaction failure' },
      clientRequestId: '22222222-2020-4222-8222-202020202020',
    };
    repository.failNextTransaction = true;

    const failed = await service.updateDecision(request(mutation));
    const retried = await service.updateDecision(request(mutation));

    assert.equal(failed.error.code, 'INTERNAL_ERROR');
    assert.equal(retried.ok, true);
    assert.equal(retried.data.decision.version, 2);
    const detail = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(detail.data.auditEvents.length, 2);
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

  test('requires an approved, authorized successor when superseding', async () => {
    const { service } = setup();
    const predecessor = await create(service);
    const successorResult = await service.createDecision(
      request(
        createPayload({
          title: 'Successor decision',
          clientRequestId: '12121212-1212-4212-8212-121212121212',
        }),
      ),
    );
    const successor = successorResult.data.decision;
    for (const [record, requestIds] of [
      [
        predecessor,
        ['13131313-1313-4313-8313-131313131313', '15151515-1515-4515-8515-151515151515'],
      ],
      [successor, ['14141414-1414-4414-8414-141414141414', '16161616-1616-4616-8616-161616161616']],
    ]) {
      await service.transitionDecision(
        request({
          decisionId: record.id,
          expectedVersion: 1,
          status: 'proposed',
          clientRequestId: requestIds[0],
        }),
      );
      await service.transitionDecision(
        request({
          decisionId: record.id,
          expectedVersion: 2,
          status: 'approved',
          clientRequestId: requestIds[1],
        }),
      );
    }

    const missing = await service.transitionDecision(
      request({
        decisionId: predecessor.id,
        expectedVersion: 3,
        status: 'superseded',
        clientRequestId: '17171717-1717-4717-8717-171717171717',
      }),
    );
    const superseded = await service.transitionDecision(
      request({
        decisionId: predecessor.id,
        expectedVersion: 3,
        status: 'superseded',
        successorDecisionId: successor.id,
        clientRequestId: '18181818-1818-4818-8818-181818181818',
      }),
    );

    assert.equal(missing.error.code, 'VALIDATION_ERROR');
    assert.equal(superseded.ok, true);
    assert.equal(superseded.data.decision.supersededByDecisionId, successor.id);
  });

  test('uses the secure default of requiring mutation access to a cross-team successor', async () => {
    const { service } = setup();
    const predecessor = await create(service);
    const successorResult = await service.createDecision(
      request(
        createPayload({
          title: 'Other team successor',
          clientRequestId: '23232323-2323-4323-8323-232323232323',
        }),
        OTHER_ACTOR,
      ),
    );
    const successor = successorResult.data.decision;
    for (const [record, actor, firstId, secondId] of [
      [
        predecessor,
        ACTOR,
        '24242424-2424-4424-8424-242424242424',
        '25252525-2525-4525-8525-252525252525',
      ],
      [
        successor,
        OTHER_ACTOR,
        '26262626-2626-4626-8626-262626262626',
        '27272727-2727-4727-8727-272727272727',
      ],
    ]) {
      await service.transitionDecision(
        request(
          {
            decisionId: record.id,
            expectedVersion: 1,
            status: 'proposed',
            clientRequestId: firstId,
          },
          actor,
        ),
      );
      await service.transitionDecision(
        request(
          {
            decisionId: record.id,
            expectedVersion: 2,
            status: 'approved',
            clientRequestId: secondId,
          },
          actor,
        ),
      );
    }

    const result = await service.transitionDecision(
      request({
        decisionId: predecessor.id,
        expectedVersion: 3,
        status: 'superseded',
        successorDecisionId: successor.id,
        clientRequestId: '28282828-2828-4828-8828-282828282828',
      }),
    );

    assert.equal(result.error.code, 'FORBIDDEN');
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
    const service = createDecisionService({
      admission: localAdmission(),
      repository: new StorageUnavailableRepository(),
      projectAuthorizer: new AllowProjectAuthorizer(),
    });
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

  test('paginates audit history and maps page failures safely', async () => {
    const { repository, service } = setup();
    const decision = await create(service);
    await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        status: 'proposed',
        clientRequestId: '29292929-2929-4929-8929-292929292929',
      }),
    );
    await service.transitionDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        status: 'approved',
        clientRequestId: '30303030-3030-4030-8030-303030303030',
      }),
    );

    const first = await service.listDecisionAudit(request({ decisionId: decision.id, limit: 2 }));
    const second = await service.listDecisionAudit(
      request({
        decisionId: decision.id,
        cursor: first.data.nextCursor,
        limit: 2,
      }),
    );
    repository.failNextOperation = true;
    const failed = await service.listDecisionAudit(request({ decisionId: decision.id, limit: 2 }));

    assert.equal(first.data.values.length, 2);
    assert.equal(typeof first.data.nextCursor, 'string');
    assert.equal(second.data.values.length, 1);
    assert.equal(second.data.nextCursor, undefined);
    assert.equal(failed.error.code, 'INTERNAL_ERROR');
  });
});

describe('decision deletion-request lifecycle', () => {
  test('records, freezes, and cancels an owner-authorized request transactionally', async () => {
    const { service } = setup();
    const decision = await create(service);
    const deletionRequest = {
      decisionId: decision.id,
      expectedVersion: 1,
      clientRequestId: '30303030-3030-4030-8030-303030303030',
    };
    const requested = await service.requestDecisionDeletion(request(deletionRequest));
    const replay = await service.requestDecisionDeletion(request(deletionRequest));
    const frozenUpdate = await service.updateDecision(
      request({
        decisionId: decision.id,
        expectedVersion: 2,
        patch: { title: 'Mutation while deletion is pending' },
        clientRequestId: '31313131-3131-4131-8131-313131313131',
      }),
    );
    const cancellationRequest = {
      decisionId: decision.id,
      expectedVersion: 2,
      clientRequestId: '32323232-3232-4232-8232-323232323232',
    };
    const cancelled = await service.cancelDecisionDeletion(request(cancellationRequest));
    const cancellationReplay = await service.cancelDecisionDeletion(request(cancellationRequest));
    const historicalReplay = await service.requestDecisionDeletion(request(deletionRequest));

    assert.equal(requested.ok, true);
    assert.equal(requested.data.decision.deletionState, 'requested');
    assert.equal(requested.data.decision.deletionRequestedByAccountId, ACTOR);
    assert.equal(replay.data.duplicate, true);
    assert.equal(frozenUpdate.error.code, 'DELETION_PENDING');
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.data.decision.deletionState, undefined);
    assert.equal(cancellationReplay.data.duplicate, true);
    assert.equal(historicalReplay.data.duplicate, true);
    assert.equal(historicalReplay.data.decision.deletionState, 'requested');

    const current = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(current.data.decision.deletionState, undefined);
    assert.deepEqual(
      current.data.auditEvents.slice(0, 3).map((event) => event.action),
      ['decision.deletion-cancelled', 'decision.deletion-requested', 'decision.created'],
    );
  });

  test('rejects unauthorized, cross-installation, malformed, and stale requests', async () => {
    const { repository, service } = setup();
    const decision = await create(service);
    const base = {
      decisionId: decision.id,
      expectedVersion: 1,
      clientRequestId: '33333333-3030-4333-8333-333333333333',
    };
    const before = await decisionPersistenceState(repository, decision.id);
    const unauthorized = await service.requestDecisionDeletion(request(base, OTHER_ACTOR));
    const unauthorizedCancellation = await service.cancelDecisionDeletion(
      request(
        {
          ...base,
          clientRequestId: '37373737-3737-4737-8737-373737373737',
        },
        OTHER_ACTOR,
      ),
    );
    assert.equal(unauthorized.error.code, 'FORBIDDEN');
    assert.equal(unauthorizedCancellation.error.code, 'FORBIDDEN');
    assert.deepEqual(await decisionPersistenceState(repository, decision.id), before);

    const isolated = await service.requestDecisionDeletion(
      request(base, ACTOR, OTHER_INSTALLATION),
    );
    const malformed = await service.requestDecisionDeletion(
      request({ ...base, isInstallationAdmin: true }),
    );
    const stale = await service.requestDecisionDeletion(request({ ...base, expectedVersion: 2 }));

    assert.equal(isolated.error.code, 'NOT_FOUND');
    assert.equal(malformed.error.code, 'VALIDATION_ERROR');
    assert.equal(stale.error.code, 'CONFLICT');
  });

  test('keeps an interrupted request resumable without a partial audit', async () => {
    const { repository, service } = setup();
    const decision = await create(service);
    const deletionRequest = {
      decisionId: decision.id,
      expectedVersion: 1,
      clientRequestId: '34343434-3434-4434-8434-343434343434',
    };
    repository.failNextTransaction = true;
    const failed = await service.requestDecisionDeletion(request(deletionRequest));
    const afterFailure = await service.getDecision(request({ decisionId: decision.id }));
    const recovered = await service.requestDecisionDeletion(request(deletionRequest));

    assert.equal(failed.error.code, 'INTERNAL_ERROR');
    assert.equal(afterFailure.data.decision.deletionState, undefined);
    assert.equal(afterFailure.data.auditEvents.length, 1);
    assert.equal(recovered.ok, true);
    assert.equal(recovered.data.decision.deletionState, 'requested');
    const afterRecovery = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(afterRecovery.data.auditEvents.length, 2);
  });

  test('allows only one concurrent deletion request to freeze the decision', async () => {
    const { service } = setup();
    const decision = await create(service);
    const [first, second] = await Promise.all([
      service.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '35353535-3535-4535-8535-353535353535',
        }),
      ),
      service.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '36363636-3636-4636-8636-363636363636',
        }),
      ),
    ]);

    assert.equal([first, second].filter((result) => result.ok).length, 1);
    assert.equal(
      [first, second].filter((result) => !result.ok && result.error.code === 'CONFLICT').length,
      1,
    );
    const detail = await service.getDecision(request({ decisionId: decision.id }));
    assert.equal(
      detail.data.auditEvents.filter((event) => event.action === 'decision.deletion-requested')
        .length,
      1,
    );
  });
});
