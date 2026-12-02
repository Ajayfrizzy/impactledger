import { supportedSnapshot } from './helpers/rg03a-snapshot.mjs';
import { auditIdentity } from '../src/decisions/ownership.mjs';
import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toResolverResult } from '../src/decisions/errors.mjs';
import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import {
  stateSummary,
  assertProtectedMarkersAbsent,
  recoveryReceipt,
} from './helpers/state-assertions.mjs';
import {
  harness,
  decision,
  link,
  audit,
  receipt,
  request,
  ID,
  UUID,
  UUID2,
  TIME,
  DECISION_ENTITY,
  WORK_LINK_ENTITY,
  MUTATION_ENTITY,
  AUDIT_ENTITY,
  diagnostics,
  internalFailure,
  sensitiveError,
  visibleResponse,
  PRIVATE,
} from './helpers/resilience-harness.mjs';

const auditFor = (kind) =>
  audit(0, {
    action:
      kind === 'create'
        ? 'decision.created'
        : kind === 'update'
          ? 'decision.updated'
          : kind === 'link-remove'
            ? 'decision.work-link.removed'
            : 'decision.work-link.created',
    decisionVersion: kind === 'update' ? 2 : 1,
    ...(kind.startsWith('link')
      ? { workLinkId: link().id, workLinkVersion: kind === 'link-remove' ? 2 : 1 }
      : {}),
    changes:
      kind === 'create'
        ? { status: { from: '(unset)', to: 'draft' } }
        : kind === 'update'
          ? { title: { from: 'Fixture', to: 'Fixture' } }
          : {},
  });
const createPayload = {
  title: 'Fixture',
  description: 'Description',
  rationale: 'Rationale',
  clientRequestId: UUID,
};
const linkPayload = {
  decisionId: ID,
  jiraIssue: 'OPS-1',
  relationshipIntent: 'implements',
  clientRequestId: UUID,
};
const guard = { decisionId: ID, expectedVersion: 1 };

function assertCommitted(h, before, aggregate, mutation, entity) {
  const expected = structuredClone(before);
  const store = (name, record) => {
    const { id, ...value } = structuredClone(record);
    expected[name] = expected[name].filter(([key]) => key !== id);
    expected[name].push([id, value]);
    expected[name].sort(([a], [b]) => a.localeCompare(b));
  };
  store(entity, aggregate);
  const event = auditFor(
    entity === DECISION_ENTITY
      ? aggregate.version === 1
        ? 'create'
        : 'update'
      : aggregate.status === 'removed'
        ? 'link-remove'
        : 'link-create',
  );
  store(AUDIT_ENTITY, { ...event, id: auditIdentity(mutation.id, event.action) });
  store(MUTATION_ENTITY, {
    ...mutation,
    state: 'completed',
    completedAt: TIME,
    [entity === DECISION_ENTITY ? 'resultDecision' : 'resultWorkLink']: aggregate,
  });
  assert.deepEqual(supportedSnapshot(h.snapshot(), expected), expected);
}

for (const [method, entity, payload] of [
  ['getDecision', DECISION_ENTITY, { decisionId: ID }],
  ['createDecision', MUTATION_ENTITY, createPayload],
]) {
  test(`S1: ${method} read failure is safe, classified and never retried`, async (t) => {
    const logs = diagnostics(t);
    const h = harness();
    const before = h.snapshot();
    h.storage.faults.add('read', sensitiveError(), ({ entity: name }) => name === entity);
    const result = await h.decisionService[method](request(payload));
    internalFailure(
      result,
      logs,
      method === 'createDecision'
        ? { operation: 'decision.create', stage: 'storage.receipt.read', category: 'storage_read' }
        : { operation: 'decision.get' },
    );
    h.unchanged(before);
    assert.equal(
      h.storage.faults.calls.filter(
        (call) => call.stage === 'read' && call.context.entity === entity,
      ).length,
      1,
    );
    assert.equal(h.jira.calls.length, 0);
  });
}

test('S2: stale decision and link versions preserve complete winning state', async () => {
  for (const kind of ['decision', 'link']) {
    const h = harness({
      record: decision({ version: 2 }),
      links: [link(0, { version: 2 })],
      audits: [audit()],
    });
    const before = h.snapshot();
    const result =
      kind === 'decision'
        ? await h.decisionService.updateDecision(
            request({
              decisionId: ID,
              expectedVersion: 1,
              patch: { title: 'stale' },
              clientRequestId: UUID,
            }),
          )
        : await h.linkService.removeWorkLink(
            request({
              decisionId: ID,
              workLinkId: link().id,
              expectedVersion: 1,
              clientRequestId: UUID,
            }),
          );
    assert.equal(result.error.code, 'CONFLICT');
    assert.match(result.error.message, /Reload/);
    // Repository-level link conflict can legitimately reserve a receipt before the failed condition.
    {
      const after = h.snapshot();
      const summary = stateSummary(after);
      assert.equal(summary.reservedReceipts.length, kind === 'decision' ? 0 : 1);
      assert.equal(summary.completedReceipts.length, 0);
      const normalized = supportedSnapshot(after, {
        ...before,
        [MUTATION_ENTITY]: after[MUTATION_ENTITY],
      });
      normalized[MUTATION_ENTITY] = before[MUTATION_ENTITY];
      assert.deepEqual(normalized, before);
    }
    assert.equal(h.jira.calls.length, 0);
  }
});

for (const kind of ['create', 'update', 'link-create', 'link-remove']) {
  for (const stage of [
    'reservation.before',
    'transaction.before',
    'condition',
    'transaction.commit',
  ]) {
    test(`S3/S11: ${kind} ${stage} fails with only legitimate reservation state`, async (t) => {
      const h = harness({
        record: kind === 'create' || kind === 'decision' ? null : decision(),
        links: kind === 'link-remove' ? [link()] : [],
      });
      const logs = diagnostics(t);
      const before = h.snapshot();
      const record = decision(kind === 'update' ? { version: 2 } : {});
      const workLink = link(0, kind === 'link-remove' ? { version: 2, status: 'removed' } : {});
      const mutation = receipt({ operation: kind, decisionId: ID });
      h.storage.faults.add(stage, sensitiveError());
      const result = await toResolverResult(() =>
        kind === 'create'
          ? h.raw.createDecisionWithAudit('fixture', record, auditFor('create'), mutation)
          : kind === 'update'
            ? h.raw.updateDecisionWithAudit('fixture', record, auditFor('update'), 1, mutation)
            : kind === 'link-create'
              ? h.raw.createWorkLinkWithAudit(
                  'fixture',
                  workLink,
                  auditFor('link-create'),
                  mutation,
                  guard,
                )
              : h.raw.updateWorkLinkWithAudit(
                  'fixture',
                  workLink,
                  auditFor('link-remove'),
                  1,
                  mutation,
                  guard,
                ),
      );
      internalFailure(
        result,
        logs,
        stage === 'reservation.before'
          ? { stage: 'storage.mutation.reserve', category: 'storage_reservation' }
          : kind === 'create'
            ? { stage: 'storage.decision.create.transaction', category: 'storage_transaction' }
            : {},
      );
      const after = h.snapshot();
      const expected = structuredClone(before);
      if (stage !== 'reservation.before') {
        const { id, ...stored } = mutation;
        expected[MUTATION_ENTITY] = [[id, stored]];
        if (kind === 'link-create') {
          const { id: linkId, ...value } = workLink;
          expected[WORK_LINK_ENTITY] = [
            [
              linkId,
              {
                ...value,
                status: 'reserved',
                reservationMutationId: mutation.id,
                reservationFingerprint: mutation.fingerprint,
                reservationActorAccountId: mutation.actorAccountId,
                reservationVersion: 1,
              },
            ],
          ];
        }
      }
      assert.deepEqual(supportedSnapshot(after, expected), expected);
      assert.equal(
        h.storage.faults.calls.filter((call) => call.stage === 'transaction.before').length,
        stage === 'reservation.before' ? 0 : 1,
      );
    });
  }
}

test('S4/S5: interrupted link creation recovers both equivalent receipts in one aggregate commit', async (t) => {
  diagnostics(t);
  const h = harness({ steps: [visibleResponse(), visibleResponse()] });
  h.storage.faults.add('transaction.commit', sensitiveError());
  const before = h.snapshot();
  const failed = await h.linkService.createWorkLink(request(linkPayload));
  assert.equal(failed.error.code, 'INTERNAL_ERROR');
  const reserved = h.snapshot();
  const summary = stateSummary(reserved);
  assert.equal(summary.linkReservations.length, 1);
  assert.equal(summary.reservedReceipts.length, 1);
  assert.equal(summary.audit.length, 0);
  assert.deepEqual(reserved[DECISION_ENTITY], before[DECISION_ENTITY]);
  const result = await h.linkService.createWorkLink(
    request({ ...linkPayload, clientRequestId: UUID2 }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.duplicate, true);
  const after = stateSummary(h.snapshot());
  assert.equal(after.links.length, 1);
  assert.equal(after.links[0].status, 'active');
  assert.equal(after.links[0].version, 1);
  assert.equal(after.audit.length, 1);
  assert.equal(after.completedReceipts.length, 2);
  assert.equal(after.reservedReceipts.length, 0);
  assert.deepEqual(
    after.completedReceipts[0].resultWorkLink,
    after.completedReceipts[1].resultWorkLink,
  );
  assertProtectedMarkersAbsent(result, PRIVATE);
});

test('S6: actor operation decision and fingerprint mismatches cannot recover reserved receipts', async () => {
  for (const kind of ['decision', 'link'])
    for (const field of ['actorAccountId', 'operation', 'decisionId', 'fingerprint']) {
      const h = harness();
      const original = receipt({ operation: kind });
      h.put(MUTATION_ENTITY, original);
      const before = h.snapshot();
      const changed = recoveryReceipt(original, { [field]: 'PRIVATE_DIFFERENT' });
      const result = await toResolverResult(() =>
        kind === 'decision'
          ? h.raw.createDecisionWithAudit('fixture', decision(), auditFor('create'), changed)
          : h.raw.createWorkLinkWithAudit(
              'fixture',
              link(),
              auditFor('link-create'),
              changed,
              guard,
            ),
      );
      assert.equal(result.error.code, 'IDEMPOTENCY_CONFLICT');
      h.unchanged(before);
      assert.equal(
        h.storage.faults.calls.some((call) => call.stage === 'transaction.before'),
        false,
      );
      assertProtectedMarkersAbsent(result, PRIVATE);
    }
});

test('S6: distinct receipts cannot take over another link reservation or mismatched owner receipt', async () => {
  for (const field of ['actorAccountId', 'fingerprint', 'operation', 'decisionId']) {
    const h = harness();
    const owner = receipt({ operation: 'link' });
    h.put(MUTATION_ENTITY, owner);
    h.put(
      WORK_LINK_ENTITY,
      link(0, {
        status: 'reserved',
        reservationMutationId: owner.id,
        reservationFingerprint: owner.fingerprint,
        reservationActorAccountId: owner.actorAccountId,
        reservationVersion: 1,
      }),
    );
    const before = h.snapshot();
    const changed = recoveryReceipt(owner, { id: 'recovery', [field]: 'PRIVATE_DIFFERENT' });
    const result = await toResolverResult(() =>
      h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), changed, guard),
    );
    assert.ok(
      ['IDEMPOTENCY_CONFLICT', 'WORK_LINK_CREATION_IN_PROGRESS'].includes(result.error.code),
    );
    const expected = structuredClone(before);
    const { id, ...value } = changed;
    expected[MUTATION_ENTITY].push([id, value]);
    expected[MUTATION_ENTITY].sort(([a], [b]) => a.localeCompare(b));
    assert.deepEqual(supportedSnapshot(h.snapshot(), expected), expected);
    assert.equal(
      h.storage.faults.calls.some((call) => call.stage === 'transaction.before'),
      false,
    );
  }
});

test('S7: historical completed decision and link receipts replay after later freeze without writes', async () => {
  const h = harness({ record: null });
  const original = receipt();
  await h.raw.createDecisionWithAudit('fixture', decision(), auditFor('create'), original);
  const lm = receipt({ id: 'link-receipt', operation: 'link' });
  await h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), lm, guard);
  h.put(DECISION_ENTITY, decision({ version: 3, deletionState: 'requested' }));
  const before = h.snapshot();
  const d = await h.raw.createDecisionWithAudit(
    'fixture',
    decision(),
    auditFor('create'),
    original,
  );
  const l = await h.raw.createWorkLinkWithAudit(
    'fixture',
    link(),
    auditFor('link-create'),
    lm,
    guard,
  );
  assert.equal(d.duplicate, true);
  assert.equal(l.duplicate, true);
  assert.equal(d.decision.version, 1);
  assert.equal(l.workLink.version, 1);
  h.unchanged(before);
});

test('S8: deletion wins before create remove and equivalent recovery commits', async (t) => {
  diagnostics(t);
  for (const mode of ['create', 'remove', 'recover']) {
    const h = harness({ links: mode === 'remove' ? [link()] : [] });
    const mutation = receipt({ operation: mode === 'remove' ? 'link-remove' : 'link-create' });
    if (mode === 'recover') {
      h.storage.faults.add('transaction.commit', sensitiveError());
      await assert.rejects(
        h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), mutation, guard),
      );
    }
    const before = h.snapshot();
    h.storage.beforeTransactionExecute = () =>
      h.put(DECISION_ENTITY, decision({ version: 2, deletionState: 'requested' }));
    const result = await toResolverResult(() =>
      mode === 'remove'
        ? h.raw.updateWorkLinkWithAudit(
            'fixture',
            link(0, { version: 2, status: 'removed' }),
            auditFor('link-remove'),
            1,
            mutation,
            guard,
          )
        : h.raw.createWorkLinkWithAudit(
            'fixture',
            link(),
            auditFor('link-create'),
            mutation,
            guard,
          ),
    );
    assert.equal(result.error.code, 'DELETION_PENDING');
    const after = h.snapshot();
    const expected = structuredClone(before);
    expected[DECISION_ENTITY] = [[ID, { ...decision({ version: 2, deletionState: 'requested' }) }]];
    delete expected[DECISION_ENTITY][0][1].id;
    if (mode !== 'recover') {
      const { id, ...value } = mutation;
      expected[MUTATION_ENTITY] = [[id, value]];
      if (mode === 'create') {
        const { id: lid, ...value } = link();
        expected[WORK_LINK_ENTITY] = [
          [
            lid,
            {
              ...value,
              status: 'reserved',
              reservationMutationId: mutation.id,
              reservationFingerprint: mutation.fingerprint,
              reservationActorAccountId: 'owner',
              reservationVersion: 1,
            },
          ],
        ];
      }
    }
    assert.deepEqual(supportedSnapshot(after, expected), expected);
  }
});

test('S9/S10: unauthorized mutations and forged context selectors leave all state and Jira untouched', async () => {
  const h = harness({ links: [link()] });
  const before = h.snapshot();
  const operations = [
    () =>
      h.decisionService.updateDecision(
        request(
          { decisionId: ID, expectedVersion: 1, patch: { title: 'Denied' }, clientRequestId: UUID },
          'viewer',
        ),
      ),
    () => h.linkService.createWorkLink(request(linkPayload, 'viewer')),
    () =>
      h.linkService.removeWorkLink(
        request(
          { decisionId: ID, workLinkId: link().id, expectedVersion: 1, clientRequestId: UUID },
          'viewer',
        ),
      ),
  ];
  for (const operation of operations) {
    assert.equal((await operation()).error.code, 'FORBIDDEN');
    h.unchanged(before);
  }
  assert.equal(
    (await h.linkService.createWorkLink({ payload: linkPayload })).error.code,
    'UNAUTHENTICATED',
  );
  assert.equal(
    (await h.decisionService.getDecision(request({ decisionId: ID, installationId: 'forged' })))
      .error.code,
    'VALIDATION_ERROR',
  );
  const local = new InMemoryDecisionRepository();
  const service = createDecisionService({
    admission: localAdmission(),
    repository: local,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => TIME,
  });
  const created = await service.createDecision(request(createPayload));
  assert.equal(created.ok, true);
  assert.equal(
    (
      await service.getDecision(
        request({ decisionId: created.data.decision.id }, 'owner', 'other-installation'),
      )
    ).error.code,
    'NOT_FOUND',
  );
  h.unchanged(before);
  assert.equal(h.jira.calls.length, 0);
});

test('S11/S12: lost transaction acknowledgement recovers committed result without retrying the write', async () => {
  for (const kind of ['decision', 'decision-update', 'link', 'link-remove']) {
    const h = harness({
      record: kind === 'create' || kind === 'decision' ? null : decision(),
      links: kind === 'link-remove' ? [link()] : [],
    });
    h.storage.faults.add('transaction.after', sensitiveError());
    const r = receipt({ operation: kind });
    const baseline = h.snapshot();
    const invoke = () =>
      kind === 'decision'
        ? h.raw.createDecisionWithAudit('fixture', decision(), auditFor('create'), r)
        : kind === 'decision-update'
          ? h.raw.updateDecisionWithAudit(
              'fixture',
              decision({ version: 2 }),
              auditFor('update'),
              1,
              r,
            )
          : kind === 'link-remove'
            ? h.raw.updateWorkLinkWithAudit(
                'fixture',
                link(0, { version: 2, status: 'removed' }),
                auditFor('link-remove'),
                1,
                r,
                guard,
              )
            : h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), r, guard);
    const result = await invoke();
    assert.equal(result.duplicate, true);
    assertCommitted(
      h,
      baseline,
      result.decision ?? result.workLink,
      r,
      kind.startsWith('decision') ? DECISION_ENTITY : WORK_LINK_ENTITY,
    );
    const before = h.snapshot();
    const replay = await invoke();
    assert.equal(replay.duplicate, true);
    h.unchanged(before);
    assert.equal(
      h.storage.faults.calls.filter((call) => call.stage === 'transaction.before').length,
      1,
    );
    assert.equal(stateSummary(before).audit.length, 1);
    assert.equal(stateSummary(before).completedReceipts.length, 1);
  }
});

test('S3/S4/S11: every individual transaction participant can fail before the atomic region', async (t) => {
  const logs = diagnostics(t);
  for (const kind of ['create', 'update', 'link-create', 'link-remove', 'link-recover']) {
    const participants = kind === 'link-recover' ? 5 : 4; // R-G03A adds committed change evidence to the original three decision writes.
    for (let participant = 0; participant < participants; participant += 1) {
      logs.length = 0;
      const h = harness({
        record: kind === 'create' || kind === 'decision' ? null : decision(),
        links: kind === 'link-remove' ? [link()] : [],
      });
      let r = receipt({ operation: kind });
      if (kind === 'link-recover') {
        h.storage.faults.add('transaction.commit', sensitiveError());
        await assert.rejects(
          h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), r, guard),
        );
        r = recoveryReceipt(r, { id: 'recovering-receipt' });
      }
      let seen = 0;
      let boundary;
      h.storage.faults.add(
        'condition',
        () => {
          boundary = h.snapshot();
          throw sensitiveError();
        },
        () => seen++ === participant,
      );
      const invoke = () =>
        kind === 'create'
          ? h.raw.createDecisionWithAudit('fixture', decision(), auditFor('create'), r)
          : kind === 'update'
            ? h.raw.updateDecisionWithAudit(
                'fixture',
                decision({ version: 2 }),
                auditFor('update'),
                1,
                r,
              )
            : kind === 'link-remove'
              ? h.raw.updateWorkLinkWithAudit(
                  'fixture',
                  link(0, { status: 'removed', version: 2 }),
                  auditFor('link-remove'),
                  1,
                  r,
                  guard,
                )
              : h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), r, guard);
      const result = await toResolverResult(invoke);
      internalFailure(
        result,
        logs,
        kind === 'create'
          ? { stage: 'storage.decision.create.transaction', category: 'storage_transaction' }
          : {},
      );
      assert.ok(boundary);
      h.unchanged(boundary);
      assert.equal(stateSummary(boundary).completedReceipts.length, 0);
      assert.equal(stateSummary(boundary).audit.length, 0);
    }
  }
});

test('S11: lost reservation acknowledgements reconcile existing reservations without partial commits', async () => {
  for (const entity of [MUTATION_ENTITY, WORK_LINK_ENTITY]) {
    const h = harness();
    h.storage.faults.add(
      'reservation.after',
      sensitiveError(),
      ({ entity: name }) => name === entity,
    );
    const before = h.snapshot();
    const result = await h.raw.createWorkLinkWithAudit(
      'fixture',
      link(),
      auditFor('link-create'),
      receipt({ operation: 'link-create' }),
      guard,
    );
    assertCommitted(
      h,
      before,
      result.workLink,
      receipt({ operation: 'link-create' }),
      WORK_LINK_ENTITY,
    );
    assert.equal(result.workLink.status, 'active');
    const state = stateSummary(h.snapshot());
    assert.equal(state.completedReceipts.length, 1);
    assert.equal(state.audit.length, 1);
    assert.equal(state.links.length, 1);
    assert.equal(
      h.storage.faults.calls.filter(({ stage }) => stage === 'transaction.before').length,
      1,
    );
  }
});

test('S12: failed precommit request stays reserved until an explicit equivalent replay', async (t) => {
  const logs = diagnostics(t);
  const h = harness();
  const before = h.snapshot();
  h.storage.faults.add('transaction.commit', sensitiveError());
  const first = await h.decisionService.createDecision(request(createPayload));
  internalFailure(first, logs, {
    operation: 'decision.create',
    stage: 'storage.decision.create.transaction',
    category: 'storage_transaction',
  });
  const interrupted = h.snapshot();
  assert.deepEqual(
    interrupted[DECISION_ENTITY].filter(([, v]) => v.creationState !== 'reserved'),
    before[DECISION_ENTITY],
  );
  assert.equal(stateSummary(interrupted).reservedDecisions.length, 1);
  assert.equal(stateSummary(interrupted).reservedReceipts.length, 1);
  assert.equal(stateSummary(interrupted).audit.length, 0);
  assert.equal(
    h.storage.faults.calls.filter(({ stage }) => stage === 'transaction.before').length,
    1,
  );
  const result = await h.decisionService.createDecision(request(createPayload));
  assert.equal(result.ok, true);
  const state = stateSummary(h.snapshot());
  assert.equal(state.completedReceipts.length, 1);
  assert.equal(state.audit.length, 1);
  assert.equal(state.reservedReceipts.length, 0);
  assert.equal(
    h.storage.faults.calls.filter(({ stage }) => stage === 'transaction.before').length,
    2,
  );
});

test('S1: work-link read rejection is public-safe and allowlisted platform codes stay classified', async (t) => {
  const logs = diagnostics(t);
  const h = harness({ links: [link()] });
  const before = h.snapshot();
  h.storage.faults.add(
    'read',
    Object.assign(sensitiveError(), { code: 'RATE_LIMIT_EXCEEDED' }),
    ({ entity }) => entity === WORK_LINK_ENTITY,
  );
  const result = await h.linkService.getWorkLink(
    request({ decisionId: ID, workLinkId: link().id }),
  );
  internalFailure(result, logs, { platformCode: 'RATE_LIMIT_EXCEEDED' });
  h.unchanged(before);
  assert.equal(h.jira.asUserCalls, 0);
  assert.equal(
    h.storage.faults.calls.filter(
      ({ stage, context }) => stage === 'read' && context.entity === WORK_LINK_ENTITY,
    ).length,
    1,
  );
});

test('S4/S11: work-link reservation write rejection leaves only the owning durable receipt', async (t) => {
  const logs = diagnostics(t);
  const h = harness();
  const before = h.snapshot();
  const r = receipt();
  h.storage.faults.add(
    'reservation.before',
    sensitiveError(),
    ({ entity }) => entity === WORK_LINK_ENTITY,
  );
  const result = await toResolverResult(() =>
    h.raw.createWorkLinkWithAudit('fixture', link(), auditFor('link-create'), r, guard),
  );
  internalFailure(result, logs);
  const expected = structuredClone(before);
  const { id, ...stored } = r;
  expected[MUTATION_ENTITY] = [[id, stored]];
  assert.deepEqual(supportedSnapshot(h.snapshot(), expected), expected);
  assert.equal(
    h.storage.faults.calls.some(({ stage }) => stage === 'transaction.before'),
    false,
  );
});
