import { committed } from '../src/commitments/storage-shapes.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  COMMITMENT_ENTITIES,
  COMMITMENT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  PARTICIPANT_ENTITY,
} from '../src/commitments/schema.mjs';
import {
  BUDGETS,
  enforceBudget,
  positiveVersion,
  dueDate,
  PARTICIPATION_ACTIONS,
  PARTICIPANT_STATES,
} from '../src/commitments/validation.mjs';
import { publicAudit, publicCommitment, participantId } from '../src/commitments/service.mjs';
import { DECISION_ENTITY, WORK_LINK_ENTITY } from '../src/decisions/forge-repository.mjs';
import { commitmentHarness, PARENT_ID, REQUEST_ID } from './helpers/commitment-harness.mjs';

const size = (h, entity) =>
  entity === MUTATION_ENTITY
    ? h.storage.entities.get(entity).size
    : [...h.storage.entities.get(entity).entries()].filter(([id, value]) =>
        committed(
          { ...value, id },
          entity === COMMITMENT_ENTITY
            ? 'commitment'
            : entity === AUDIT_ENTITY
              ? 'audit'
              : 'participant',
        ),
      ).length;
const state = (h) => structuredClone(h.storage.entities);
const code = (result, expected) => {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, expected);
};
const lookup = (h) => ({
  context: h.request().context,
  payload: {
    decisionId: PARENT_ID,
    commitmentId: [...h.storage.entities.get(COMMITMENT_ENTITY).keys()][0],
  },
});

// Counts are asserted independently of the implementation's schema constructor.
test('M24-44: exact additive schema, types, indexes and legacy manifest section are preserved', async () => {
  assert.deepEqual(
    COMMITMENT_ENTITIES.map((e) => Object.keys(e.attributes).length),
    [27, 12, 13, 14],
  );
  assert.deepEqual(
    COMMITMENT_ENTITIES.map((e) => e.indexes.length),
    [4, 2, 1, 1],
  );
  const manifest = await readFile(new URL('../manifest.yml', import.meta.url), 'utf8');
  const declarations = manifest.split(/^ {6}- name: /m).slice(1);
  assert.equal(declarations.length, 20);
  for (const entity of COMMITMENT_ENTITIES) {
    const block = declarations.find((v) => v.startsWith(entity.name + '\n'));
    const fields = [
      ...block.split('        indexes:')[0].matchAll(/^ {10}(\w+):\n {12}type: (\w+)/gm),
    ].map(([, name, type]) => [name, { type }]);
    assert.deepEqual(Object.fromEntries(fields), entity.attributes);
    const indexes = [
      ...block.matchAll(
        /^ {10}- name: ([^\n]+)\n {12}partition:\n((?: {14}- [^\n]+\n)+) {12}range:\n {14}- ([^\n]+)/gm,
      ),
    ].map(([, name, partition, range]) => ({
      name,
      partition: [...partition.matchAll(/- (\w+)/g)].map(([, value]) => value),
      range: [range],
    }));
    for (const [, name, range] of block.matchAll(
      /^ {10}- name: ([^\n]+)\n {12}range:\n {14}- ([^\n]+)/gm,
    ))
      indexes.push({ name, range: [range] });
    assert.deepEqual(indexes, entity.indexes);
  }
});

test('M24-02/24/49 foundation: create assigned self-offer, one audit, exact cycles and no presumed consent', async () => {
  const h = commitmentHarness();
  const first = await h.service.createDecisionCommitment(
    h.request({ description: '  scope  ', dueDate: '2028-02-29' }),
  );
  assert.equal(first.ok, true);
  assert.equal(first.data.commitment.status, 'assigned');
  assert.equal(first.data.commitment.assigneeConsentCycle, 1);
  assert.equal(first.data.historical, false);
  const p = [...h.storage.entities.get(PARTICIPANT_ENTITY).values()][0];
  assert.equal(p.state, 'confirmed');
  assert.equal(p.consentCycle, 1);
  assert.equal(p.version, 1);
  assert.equal(p.confirmedByAccountId, 'manager');
  const event = [...h.storage.entities.get(AUDIT_ENTITY).values()][0];
  assert.equal(event.action, 'commitment.created');
  assert.equal(event.actorAccountId, 'manager');
  assert.equal(event.commitmentVersion, 1);
  assert.equal(event.parentDecisionVersion, 1);
  assert.deepEqual(event.changes.participantEffects, [
    {
      participantAccountId: 'manager',
      role: 'assignee',
      fromState: 'unset',
      toState: 'confirmed',
      fromVersion: 0,
      toVersion: 1,
      fromConsentCycle: 0,
      toConsentCycle: 1,
      cause: 'initial-self-offer',
    },
  ]);
  assert.equal(first.data.commitment.description, 'scope');
  assert.equal(size(h, MUTATION_ENTITY), 1);
});

test('M24-02/17/52: completed replay stays historical and immutable after freeze, reassignment and archive', async () => {
  const h = commitmentHarness();
  const request = h.request();
  const first = await h.service.createDecisionCommitment(request);
  assert.equal(first.ok, true);
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).status = 'archived';
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).version = 8;
  h.storage.entities.get(COMMITMENT_ENTITY).get(first.data.commitment.id).assigneeAccountId =
    'another';
  const before = state(h);
  const calls = h.storage.faults.calls.length;
  const replay = await h.service.createDecisionCommitment(request);
  assert.deepEqual(replay, {
    ok: true,
    data: { commitment: first.data.commitment, duplicate: true, historical: true },
  });
  assert.deepEqual(state(h), before);
  assert.ok(h.storage.faults.calls.slice(calls).every((c) => c.stage === 'read'));
});

for (const patch of [
  { title: 'Different' },
  { expectedDecisionVersion: 2 },
  { description: 'New scope' },
  { assigneeAccountId: 'someone' },
  { decisionId: 'decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
]) {
  test(`M24-14: changed normalized intent conflicts ${JSON.stringify(patch)}`, async () => {
    const h = commitmentHarness();
    await h.service.createDecisionCommitment(h.request());
    if (patch.decisionId)
      h.storage.entities.get(DECISION_ENTITY).set(patch.decisionId, { ...h.parent, id: undefined });
    const before = state(h);
    code(await h.service.createDecisionCommitment(h.request(patch)), 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(state(h), before);
  });
}

for (const [patch, expected] of [
  [{ title: '' }, 'VALIDATION_ERROR'],
  [{ title: 'a'.repeat(201) }, 'VALIDATION_ERROR'],
  [{ description: 'x'.repeat(4001) }, 'VALIDATION_ERROR'],
  [{ dueDate: '2026-02-29' }, 'VALIDATION_ERROR'],
  [{ dueDate: '2026-13-01' }, 'VALIDATION_ERROR'],
  [{ dueDate: '1999-12-31' }, 'VALIDATION_ERROR'],
  [{ expectedDecisionVersion: 2147483648 }, 'VALIDATION_ERROR'],
  [{ expectedDecisionVersion: 0 }, 'VALIDATION_ERROR'],
  [{ clientRequestId: 'invalid' }, 'VALIDATION_ERROR'],
  [{ actorAccountId: 'manager' }, 'VALIDATION_ERROR'],
  [{ tenantId: 'other' }, 'VALIDATION_ERROR'],
  [{ createdAt: '2020' }, 'VALIDATION_ERROR'],
  [{ status: 'fulfilled' }, 'VALIDATION_ERROR'],
  [{ description: null }, 'VALIDATION_ERROR'],
  [{ assigneeAccountId: 'other' }, 'FORBIDDEN'],
]) {
  test(`M24-01/09/13: reject invalid or forged create ${JSON.stringify(patch).slice(0, 80)}`, async () => {
    const h = commitmentHarness();
    const before = state(h);
    code(await h.service.createDecisionCommitment(h.request(patch)), expected);
    assert.deepEqual(state(h), before);
  });
}

test('M24-09: unauthenticated and non-manager requests do not reserve', async () => {
  const h = commitmentHarness();
  const before = state(h);
  const req = h.request();
  delete req.context;
  code(await h.service.createDecisionCommitment(req), 'UNAUTHENTICATED');
  code(await h.service.createDecisionCommitment(h.request({}, 'reader')), 'FORBIDDEN');
  assert.deepEqual(state(h), before);
});

for (const [fields, expected] of [
  [{ deletionState: 'requested' }, 'DELETION_PENDING'],
  [{ deletionState: 'unexpected' }, 'DELETION_PENDING'],
  [{ version: 2 }, 'CONFLICT'],
  [{ status: 'archived' }, 'VALIDATION_ERROR'],
  [{ status: 'superseded' }, 'VALIDATION_ERROR'],
]) {
  test(`M24-15/44: parent create guard ${JSON.stringify(fields)}`, async () => {
    const h = commitmentHarness();
    Object.assign(h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID), fields);
    const before = state(h);
    code(await h.service.createDecisionCommitment(h.request()), expected);
    assert.deepEqual(state(h), before);
  });
}

for (const stage of [
  'reservation.before',
  'reservation.after',
  'transaction.before',
  'condition',
  'transaction.commit',
]) {
  test(`M24-15/16/24: fault ${stage} leaves at most reservation, explicit equivalent retry only`, async () => {
    const h = commitmentHarness();
    h.storage.faults.add(stage, new Error('sensitive secret'));
    code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
    for (const entity of [COMMITMENT_ENTITY, AUDIT_ENTITY, PARTICIPANT_ENTITY])
      assert.equal(size(h, entity), 0);
    assert.ok(size(h, MUTATION_ENTITY) <= 1);
    const retry = await h.service.createDecisionCommitment(h.request());
    assert.equal(retry.ok, true);
    assert.equal(size(h, AUDIT_ENTITY), 1);
    assert.equal(size(h, PARTICIPANT_ENTITY), 1);
    assert.ok(!JSON.stringify(h.diagnostics).includes('sensitive secret'));
  });
}

test('M24-17: ambiguous transaction acknowledgement recovers only completed receipt', async () => {
  const h = commitmentHarness();
  h.storage.faults.add('transaction.after', new Error('lost acknowledgement'));
  const result = await h.service.createDecisionCommitment(h.request());
  assert.equal(result.ok, true);
  assert.equal(result.data.historical, true);
  assert.equal(size(h, AUDIT_ENTITY), 1);
});

test('M24-15/35: racing deletion condition prevents all aggregate writes; retry cannot resume frozen reservation', async () => {
  const h = commitmentHarness();
  h.storage.beforeTransactionExecute = async () => {
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
  };
  code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
  assert.equal(size(h, COMMITMENT_ENTITY), 0);
  assert.equal(size(h, AUDIT_ENTITY), 0);
  assert.equal(size(h, PARTICIPANT_ENTITY), 0);
  assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'reserved');
  code(await h.service.createDecisionCommitment(h.request()), 'DELETION_PENDING');
});

test('M24-16/35: simultaneous equivalent creates commit exactly once', async () => {
  const h = commitmentHarness();
  const results = await Promise.all([
    h.service.createDecisionCommitment(h.request()),
    h.service.createDecisionCommitment(h.request()),
  ]);
  assert.ok(results.some((r) => r.ok));
  assert.equal(size(h, COMMITMENT_ENTITY), 1);
  assert.equal(size(h, AUDIT_ENTITY), 1);
  assert.equal(size(h, PARTICIPANT_ENTITY), 1);
});

test('M24-12/33/44: bounded parent, actor, history and participant query paths with legacy empty state', async () => {
  const h = commitmentHarness();
  const ctx = h.request().context;
  assert.deepEqual(
    await h.service.listDecisionCommitments({ context: ctx, payload: { decisionId: PARENT_ID } }),
    { ok: true, data: { values: [] } },
  );
  await h.service.createDecisionCommitment(h.request());
  const req = lookup(h);
  const detail = await h.service.getDecisionCommitment(req);
  assert.equal(detail.ok, true);
  assert.deepEqual(detail.data.capabilities, {});
  assert.equal((await h.service.listCommitmentAudit(req)).data.values.length, 1);
  assert.equal((await h.service.listCommitmentParticipants(req)).data.values[0].state, 'confirmed');
  assert.equal(
    (await h.service.listMyCommitments({ context: ctx, payload: {} })).data.values.length,
    1,
  );
  assert.equal(
    (await h.service.listMyCommitments({ context: { accountId: 'reader' }, payload: {} })).data
      .values.length,
    0,
  );
  h.storage.entities
    .get(DECISION_ENTITY)
    .set('decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', { title: 'Other' });
  code(
    await h.service.listCommitmentAudit({
      ...req,
      payload: { ...req.payload, decisionId: 'decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
    }),
    'NOT_FOUND',
  );
  for (const input of [
    { limit: 0 },
    { limit: 51 },
    { cursor: 'a'.repeat(2049) },
    { cursor: '\n' },
    { ownerAccountId: 'manager' },
  ])
    code(await h.service.listMyCommitments({ context: ctx, payload: input }), 'VALIDATION_ERROR');
  const result = await h.service.listDecisionCommitments({
    context: ctx,
    payload: { decisionId: PARENT_ID, status: 'assigned', limit: 1 },
  });
  assert.equal(result.data.values.length, 1);
  assert.equal(h.storage.lastQuery.limit, 1);
  assert.deepEqual(h.storage.lastQuery.options.partition, [PARENT_ID, 'assigned']);
});

test('M24-10: installation namespaces with equal IDs cannot leak records or receipts', async () => {
  const a = commitmentHarness();
  const b = commitmentHarness();
  await a.service.createDecisionCommitment(a.request());
  const id = [...a.storage.entities.get(COMMITMENT_ENTITY).keys()][0];
  code(
    await b.service.getDecisionCommitment({
      context: { accountId: 'manager', installationId: 'installation-b' },
      payload: { decisionId: PARENT_ID, commitmentId: id },
    }),
    'NOT_FOUND',
  );
  assert.equal(
    (await b.service.createDecisionCommitment(b.request({ title: 'B-only' }))).data.commitment
      .title,
    'B-only',
  );
  assert.equal(
    (await a.service.getDecisionCommitment(lookup(a))).data.commitment.title,
    'Follow through',
  );
});

test('M24-24/35: evidence is private, active same-parent guarded locally, no Jira provider exists', async () => {
  const h = commitmentHarness();
  const id = 'worklink_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  h.storage.entities.get(WORK_LINK_ENTITY).set(id, {
    decisionId: PARENT_ID,
    status: 'active',
    version: 1,
    jiraIssueId: 'SECRET-JIRA',
    jiraIssueKey: 'SECRET-1',
  });
  const result = await h.service.createDecisionCommitment(h.request({ evidenceWorkLinkId: id }));
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.data.commitment, 'evidenceWorkLinkId'), false);
  const audit = await h.service.listCommitmentAudit(lookup(h));
  assert.ok(!JSON.stringify(audit).includes(id));
  assert.ok(!JSON.stringify(audit).includes('SECRET'));
  const tx = h.storage.faults.calls.find((c) => c.stage === 'transaction.before').context
    .operations;
  assert.equal(tx.length, 6);
  assert.equal(new Set(tx.map((op) => op.key)).size, 6);
  assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'read').length <= 9, true);
  assert.equal(
    publicCommitment({ id: 'test', fingerprint: 'hidden', evidenceWorkLinkId: id }),
    undefined,
  );
  assert.equal(
    publicAudit({ changes: { evidenceWorkLinkId: { from: id, to: id }, jiraIssueId: 'hidden' } }),
    undefined,
  );
});

test('M24-34/49: UTF-8 budgets and positive consent-cycle versions enforce strict boundaries', () => {
  for (const [kind, bytes] of Object.entries(BUDGETS)) {
    assert.doesNotThrow(() => enforceBudget('x'.repeat(bytes - 2), kind));
    assert.throws(() => enforceBudget('x'.repeat(bytes - 1), kind));
    assert.throws(() => enforceBudget('😀'.repeat(bytes), kind));
  }
  for (const value of [0, -1, 2147483648, 1.5, '1'])
    assert.throws(() => positiveVersion(value, 'consentCycle'));
  assert.equal(positiveVersion(2147483647), 2147483647);
  assert.equal(dueDate('2028-02-29'), '2028-02-29');
  assert.equal(PARTICIPANT_STATES.length, 5);
  assert.equal(PARTICIPATION_ACTIONS.length, 7);
  assert.notEqual(
    participantId(PARENT_ID, 'a', 'assignee'),
    participantId(PARENT_ID, 'a', 'reviewer'),
  );
});

test('M24-01: blank optional description is omitted and normalized UUID/title replay deterministically', async () => {
  const h = commitmentHarness();
  const result = await h.service.createDecisionCommitment(
    h.request({
      title: '  Follow through  ',
      description: '  ',
      clientRequestId: REQUEST_ID.toUpperCase(),
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.data.commitment, 'description'), false);
  assert.equal((await h.service.createDecisionCommitment(h.request())).data.duplicate, true);
});

test('M24-44: six B resolver contracts preserved alongside exactly three reviewed C commands', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const expected = JSON.parse(
    await readFile(new URL('./fixtures/m2.3b.16-contract.json', import.meta.url), 'utf8'),
  ).resolvers;
  const names = [...source.matchAll(/resolver.define\('([^']+)'/g)].map(([, name]) => name);
  const additions = [
    'createDecisionCommitment',
    'listDecisionCommitments',
    'listMyCommitments',
    'getDecisionCommitment',
    'listCommitmentAudit',
    'listCommitmentParticipants',
  ];
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, 51); // Two observation registrations are composed separately; cumulative53.
  assert.deepEqual(
    names
      .filter((name) =>
        [
          ...expected,
          ...additions,
          'updateDecisionCommitment',
          'actOnDecisionCommitment',
          'manageCommitmentParticipation',
        ].includes(name),
      )
      .sort(),
    [
      ...expected,
      ...additions,
      'updateDecisionCommitment',
      'actOnDecisionCommitment',
      'manageCommitmentParticipation',
    ].sort(),
  );
});

for (const entity of [COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY, MUTATION_ENTITY]) {
  test(`M24-16/24: failing ${entity} condition leaves no partial aggregate`, async () => {
    const h = commitmentHarness();
    h.storage.faults.add(
      'condition',
      new Error('do not commit'),
      ({ operation }) => operation.entity.entityName === entity,
    );
    code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
    for (const name of [COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY])
      assert.equal(size(h, name), 0);
    assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'reserved');
  });
}

test('M24-15/52: reserved request cannot resume after stale parent change or manager revocation', async () => {
  const h = commitmentHarness();
  h.storage.failTransaction = true;
  code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
  const reservation = structuredClone([...h.storage.entities.get(MUTATION_ENTITY).values()][0]);
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).version = 2;
  code(await h.service.createDecisionCommitment(h.request()), 'CONFLICT');
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).version = 1;
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).ownerAccountId = 'other';
  code(await h.service.createDecisionCommitment(h.request()), 'FORBIDDEN');
  assert.deepEqual([...h.storage.entities.get(MUTATION_ENTITY).values()][0], reservation);
  assert.equal(size(h, AUDIT_ENTITY), 0);
});

test('M24-17/52: missing child or failed receipt read cannot cause completed execution replay', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const receiptBefore = structuredClone([...h.storage.entities.get(MUTATION_ENTITY).values()][0]);
  h.storage.entities.get(COMMITMENT_ENTITY).clear();
  code(await h.service.createDecisionCommitment(h.request()), 'NOT_FOUND');
  h.storage.faults.add(
    'read',
    new Error('receipt read unavailable'),
    ({ entity }) => entity === MUTATION_ENTITY,
  );
  code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
  assert.equal(size(h, COMMITMENT_ENTITY), 0);
  assert.equal(size(h, AUDIT_ENTITY), 1);
  assert.deepEqual([...h.storage.entities.get(MUTATION_ENTITY).values()][0], receiptBefore);
});

test('M24-14/52: foreign actor does not obtain another actor receipt, UUID domain is isolated', async () => {
  const h = commitmentHarness();
  const result = await h.service.createDecisionCommitment(h.request());
  const request = h.request({}, 'creator');
  const creator = await h.service.createDecisionCommitment(request);
  assert.equal(creator.ok, true);
  assert.notEqual(creator.data.commitment.id, result.data.commitment.id);
  // Corrupt/misrouted receipt fixture demonstrates actor check fails closed even if an adapter misroutes.
  const receipts = [...h.storage.entities.get(MUTATION_ENTITY).entries()];
  h.storage.entities
    .get(MUTATION_ENTITY)
    .set(receipts[0][0], { ...receipts[0][1], actorAccountId: 'creator' });
  code(await h.service.createDecisionCommitment(h.request()), 'FORBIDDEN');
  assert.equal(size(h, AUDIT_ENTITY), 2);
});

test('M24-33: cross-parent cursor never changes query partition and nextCursor is preserved', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  await h.service.createDecisionCommitment(
    h.request({ clientRequestId: '22345678-1234-4234-8234-123456789abc' }),
  );
  const context = h.request().context;
  const first = await h.service.listDecisionCommitments({
    context,
    payload: { decisionId: PARENT_ID, limit: 1 },
  });
  assert.equal(first.data.nextCursor, 'cursor_1');
  assert.equal(first.data.values.length, 1);
  const other = 'decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  h.storage.entities.get(DECISION_ENTITY).set(other, { title: 'Other' });
  const second = await h.service.listDecisionCommitments({
    context,
    payload: { decisionId: other, cursor: first.data.nextCursor, limit: 1 },
  });
  assert.deepEqual(second.data.values, []);
  assert.deepEqual(h.storage.lastQuery.options.partition, [other]);
});

test('M24-34: full response byte limit fails safely instead of returning or truncating authored data', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request({ description: '😀'.repeat(2000) }));
  const value = {
    ...structuredClone([...h.storage.entities.get(COMMITMENT_ENTITY).values()][0]),
    id: [...h.storage.entities.get(COMMITMENT_ENTITY).keys()][0],
  };
  h.repository.listCommitments = async () => ({
    values: Array.from({ length: 50 }, () => structuredClone(value)),
  });
  code(
    await h.service.listDecisionCommitments({
      context: h.request().context,
      payload: { decisionId: PARENT_ID, limit: 50 },
    }),
    'VALIDATION_ERROR',
  );
  assert.equal(size(h, MUTATION_ENTITY), 1);
});

for (const linkValue of [
  undefined,
  { decisionId: PARENT_ID, status: 'removed', version: 1 },
  { decisionId: 'decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', status: 'active', version: 1 },
]) {
  test(`M24-12/35: invalid evidence association rejects before reservation ${JSON.stringify(linkValue)}`, async () => {
    const h = commitmentHarness();
    const id = 'worklink_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    if (linkValue) h.storage.entities.get(WORK_LINK_ENTITY).set(id, linkValue);
    const before = state(h);
    code(
      await h.service.createDecisionCommitment(h.request({ evidenceWorkLinkId: id })),
      'VALIDATION_ERROR',
    );
    assert.deepEqual(state(h), before);
  });
}

test('M24-35: removal racing evidence-associated create cannot commit', async () => {
  const h = commitmentHarness();
  const id = 'worklink_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  h.storage.entities
    .get(WORK_LINK_ENTITY)
    .set(id, { decisionId: PARENT_ID, status: 'active', version: 1 });
  h.storage.beforeTransactionExecute = async () => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(id).status = 'removed';
  };
  code(
    await h.service.createDecisionCommitment(h.request({ evidenceWorkLinkId: id })),
    'INTERNAL_ERROR',
  );
  assert.equal(size(h, COMMITMENT_ENTITY), 0);
  assert.equal(size(h, AUDIT_ENTITY), 0);
});

test('M24-01: valid maximum text, calendar edges and IDs; invalid field shapes have no writes', async () => {
  const h = commitmentHarness();
  const result = await h.service.createDecisionCommitment(
    h.request({ title: 'x'.repeat(200), description: '😀'.repeat(2000), dueDate: '9999-12-31' }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.commitment.title.length, 200);
  assert.equal(result.data.commitment.description.length, 4000);
  for (const patch of [
    { decisionId: 'invalid' },
    { assigneeAccountId: 'x'.repeat(129) },
    { assigneeAccountId: 'bad\nactor' },
    { title: null },
    { dueDate: null },
    { evidenceWorkLinkId: 'invalid' },
  ]) {
    const fresh = commitmentHarness();
    const before = state(fresh);
    code(await fresh.service.createDecisionCommitment(fresh.request(patch)), 'VALIDATION_ERROR');
    assert.deepEqual(state(fresh), before);
  }
  assert.equal(dueDate('2000-01-01'), '2000-01-01');
});

test('M24-34: pure transaction preflight fails before any durable reservation', async () => {
  const h = commitmentHarness();
  h.repository.prepareCreate = () => {
    enforceBudget('x'.repeat(BUDGETS.transaction), 'transaction');
  };
  const before = state(h);
  code(await h.service.createDecisionCommitment(h.request()), 'VALIDATION_ERROR');
  assert.deepEqual(state(h), before);
});

// B01/B02 supplements existing scenario families; it introduces no new planned scenario ID.
const targets = [COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY];
const noPublished = (h) => {
  for (const entity of targets) assert.equal(size(h, entity), 0);
  for (const receipt of h.storage.entities.get(MUTATION_ENTITY).values())
    assert.notEqual(receipt.state, 'completed');
};
async function prepared() {
  const h = commitmentHarness();
  h.storage.failTransaction = true;
  code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  return { h, receipt };
}
for (const entity of targets) {
  for (const corruption of [
    'no-fields',
    'missing-state',
    'missing-token',
    'missing-receipt',
    'missing-fingerprint',
    'wrong-token',
    'wrong-receipt',
    'wrong-fingerprint',
    'unexpected',
    'already-committed',
  ]) {
    test(`M24-16/24/35 B02: ${entity} collision ${corruption} is never overwritten`, async () => {
      const { h } = await prepared();
      const [key, marker] = [...h.storage.entities.get(entity).entries()][0];
      const bad = structuredClone(marker);
      if (corruption === 'no-fields') {
        for (const key of Object.keys(bad)) delete bad[key];
        bad.title = 'private collision';
      }
      if (corruption === 'missing-state') delete bad.creationState;
      if (corruption === 'missing-token') delete bad.creationToken;
      if (corruption === 'missing-receipt') delete bad.creationReceiptId;
      if (corruption === 'missing-fingerprint') delete bad.creationFingerprint;
      if (corruption === 'wrong-token') bad.creationToken = 'b'.repeat(64);
      if (corruption === 'wrong-receipt')
        bad.creationReceiptId = 'commitmentmutation_' + 'b'.repeat(32);
      if (corruption === 'wrong-fingerprint') bad.creationFingerprint = 'b'.repeat(64);
      if (corruption === 'unexpected') bad.version = 1;
      if (corruption === 'already-committed') bad.creationState = 'committed';
      h.storage.entities.get(entity).set(key, bad);
      for (let retry = 0; retry < 2; retry++) {
        const before = state(h);
        const result = await h.service.createDecisionCommitment(h.request());
        code(result, 'CONFLICT');
        assert.deepEqual(state(h), before);
        assert.ok(!JSON.stringify(result).includes('private collision'));
        assert.deepEqual(h.storage.entities.get(entity).get(key), bad);
        noPublished(h);
      }
    });
  }
  test(`M24-16 B02: fresh ${entity} pre-existing malformed deterministic key cannot be claimed`, async () => {
    const fixture = await prepared();
    const key = [...fixture.h.storage.entities.get(entity).keys()][0];
    const h = commitmentHarness();
    const original = { title: 'original must survive' };
    h.storage.entities.get(entity).set(key, original);
    for (let retry = 0; retry < 2; retry++) {
      const result = await h.service.createDecisionCommitment(h.request());
      code(result, 'CONFLICT');
      assert.deepEqual(h.storage.entities.get(entity).get(key), original);
      noPublished(h);
      assert.equal(
        h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').length,
        0,
      );
    }
  });
}

for (const entity of [MUTATION_ENTITY, ...targets]) {
  for (const stage of ['reservation.before', 'reservation.after']) {
    test(`M24-15/16/17 B02: ${entity} ${stage} stops, explicit retry retains winning identity`, async () => {
      const h = commitmentHarness();
      h.storage.faults.add(
        stage,
        new Error('private acknowledgement'),
        (context) => context.entity === entity,
      );
      const result = await h.service.createDecisionCommitment(h.request());
      code(result, entity === MUTATION_ENTITY ? 'INTERNAL_ERROR' : 'CONFLICT');
      noPublished(h);
      assert.equal(
        h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').length,
        0,
      );
      const before = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
      const token = before?.creationToken;
      const retry = await h.service.createDecisionCommitment(h.request());
      assert.equal(retry.ok, true);
      const finalReceipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
      if (token) assert.equal(finalReceipt.creationToken, token);
      for (const target of targets) {
        const value = [...h.storage.entities.get(target).values()][0];
        assert.equal(value.creationState, 'committed');
        assert.equal(value.creationToken, finalReceipt.creationToken);
        assert.equal(value.creationFingerprint, finalReceipt.fingerprint);
        assert.deepEqual(
          Object.keys(value)
            .filter((key) => key.startsWith('creation'))
            .sort(),
          ['creationFingerprint', 'creationReceiptId', 'creationState', 'creationToken'],
        );
      }
      assert.equal(size(h, AUDIT_ENTITY), 1);
      assert.equal(
        h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').length,
        1,
      );
      assert.ok(
        !JSON.stringify([result, retry, h.diagnostics]).includes(finalReceipt.creationToken),
      );
    });
  }
}

for (const entity of targets) {
  test(`M24-16/35 B02: freeze during ${entity} claim retains hidden claims without final publication`, async () => {
    const h = commitmentHarness();
    h.storage.faults.add(
      'reservation.after',
      () => {
        h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
      },
      (ctx) => ctx.entity === entity,
    );
    code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
    noPublished(h);
    const before = state(h);
    code(await h.service.createDecisionCommitment(h.request()), 'DELETION_PENDING');
    assert.deepEqual(state(h), before);
  });
}

test('M24-35 B02: positive ownership guards and write/read counts for fresh and recovered finalization', async () => {
  const h = commitmentHarness();
  const link = 'worklink_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  h.storage.entities
    .get(WORK_LINK_ENTITY)
    .set(link, { decisionId: PARENT_ID, status: 'active', version: 1 });
  h.storage.failTransaction = true;
  code(
    await h.service.createDecisionCommitment(h.request({ evidenceWorkLinkId: link })),
    'INTERNAL_ERROR',
  );
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  assert.match(receipt.creationToken, /^[0-9a-f]{64}$/);
  const claims = h.storage.faults.calls.filter((c) => c.stage === 'reservation.before');
  assert.deepEqual(
    claims.map((c) => c.context.entity),
    [MUTATION_ENTITY, ...targets],
  );
  for (const claim of claims.slice(1)) {
    assert.deepEqual(Object.keys(claim.context.value).sort(), [
      'creationFingerprint',
      'creationReceiptId',
      'creationState',
      'creationToken',
    ]);
    assert.ok(JSON.stringify(claim.context.value).length <= 1024);
  }
  const start = h.storage.faults.calls.length;
  h.storage.faults.add('transaction.after', new Error('lost final acknowledgement'));
  const result = await h.service.createDecisionCommitment(h.request({ evidenceWorkLinkId: link }));
  assert.equal(result.ok, true);
  assert.equal(result.data.historical, true);
  const calls = h.storage.faults.calls.slice(start);
  assert.equal(calls.filter((c) => c.stage === 'read').length, 9);
  assert.equal(calls.filter((c) => c.stage === 'reservation.before').length, 0);
  const operations = calls.find((c) => c.stage === 'transaction.before').context.operations;
  assert.equal(operations.length, 6);
  assert.equal(new Set(operations.map((op) => op.key)).size, 6);
  for (const op of operations.filter((op) => targets.includes(op.entity.entityName))) {
    const filters = op.entity.conditions.filters();
    assert.deepEqual(filters.map((condition) => condition.property).sort(), [
      'creationFingerprint',
      'creationReceiptId',
      'creationState',
      'creationToken',
    ]);
    assert.ok(filters.every((condition) => condition.condition === 'EQUAL_TO'));
    assert.ok(!Object.hasOwn(op.entity, 'keyPolicy'));
  }
  const finalReceiptGuard = operations
    .find((op) => op.entity.entityName === MUTATION_ENTITY)
    .entity.conditions.filters();
  assert.ok(
    finalReceiptGuard.some(
      (filter) => filter.property === 'creationToken' && filter.values[0] === receipt.creationToken,
    ),
  );
  assert.equal(operations.filter((op) => !op.checkOnly).length, 4);
  assert.equal(claims.length + operations.filter((op) => !op.checkOnly).length, 8);
});

test('M24-33 B02: reserved raw index rows yield empty filtered pages with nextCursor, no fill loop', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const map = h.storage.entities.get(COMMITMENT_ENTITY);
  const [id, value] = [...map.entries()][0];
  map.set('commitment_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', {
    ...value,
    creationState: 'reserved',
    updatedAt: '2099-01-01T00:00:00.000Z',
  });
  const start = h.storage.faults.calls.length;
  const result = await h.service.listDecisionCommitments({
    context: h.request().context,
    payload: { decisionId: PARENT_ID, limit: 1 },
  });
  assert.deepEqual(result, { ok: true, data: { values: [], nextCursor: 'cursor_1' } });
  assert.equal(h.storage.faults.calls.slice(start).filter((c) => c.stage === 'page').length, 1);
  const next = await h.service.listDecisionCommitments({
    context: h.request().context,
    payload: { decisionId: PARENT_ID, limit: 1, cursor: result.data.nextCursor },
  });
  assert.equal(next.data.values[0].id, id);
});

test('M24-12/33/52 B02: reserved and malformed records are excluded from every B read and historical replay', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const req = lookup(h);
  for (const entity of targets) {
    const map = h.storage.entities.get(entity);
    const [id, value] = [...map.entries()][0];
    for (const field of [
      'creationState',
      'creationToken',
      'creationReceiptId',
      'creationFingerprint',
      entity === AUDIT_ENTITY ? 'commitmentVersion' : 'version',
    ]) {
      const corrupt = { ...value };
      delete corrupt[field];
      map.set(id, corrupt);
      if (entity === COMMITMENT_ENTITY) {
        code(await h.service.getDecisionCommitment(req), 'NOT_FOUND');
        assert.deepEqual(
          (
            await h.service.listDecisionCommitments({
              context: req.context,
              payload: { decisionId: PARENT_ID },
            })
          ).data.values,
          [],
        );
        assert.deepEqual(
          (await h.service.listMyCommitments({ context: req.context, payload: {} })).data.values,
          [],
        );
        code(await h.service.createDecisionCommitment(h.request()), 'NOT_FOUND');
      } else {
        const result =
          await h.service[
            entity === AUDIT_ENTITY ? 'listCommitmentAudit' : 'listCommitmentParticipants'
          ](req);
        assert.deepEqual(result.data.values, []);
      }
      map.set(id, value);
    }
  }
});

test('M24-24/49 B02: all public responses and logs omit marker identity, even historical replay', async () => {
  const h = commitmentHarness();
  const first = await h.service.createDecisionCommitment(h.request());
  const req = lookup(h);
  const outputs = [
    first,
    await h.service.getDecisionCommitment(req),
    await h.service.listCommitmentAudit(req),
    await h.service.listCommitmentParticipants(req),
    await h.service.listMyCommitments({ context: req.context, payload: {} }),
    await h.service.createDecisionCommitment(h.request()),
  ];
  const serialized = JSON.stringify([...outputs, h.diagnostics]);
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  for (const hidden of [
    'creationToken',
    'creationFingerprint',
    'creationReceiptId',
    'creationState',
    receipt.creationToken,
    receipt.fingerprint,
  ])
    assert.ok(!serialized.includes(hidden));
  const before = state(h);
  await h.service.createDecisionCommitment(h.request());
  assert.deepEqual(state(h), before);
});

test('M24-14/16 B02: conflicting concurrent request cannot alter winning receipt or aggregate', async () => {
  const h = commitmentHarness();
  const results = await Promise.all([
    h.service.createDecisionCommitment(h.request()),
    h.service.createDecisionCommitment(h.request({ title: 'Other intent' })),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.find((r) => !r.ok).error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(size(h, COMMITMENT_ENTITY), 1);
  assert.equal(size(h, PARTICIPANT_ENTITY), 1);
  assert.equal(size(h, AUDIT_ENTITY), 1);
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  assert.equal(receipt.state, 'completed');
  assert.equal(receipt.resultCommitment.title, results.find((r) => r.ok).data.commitment.title);
});

for (const [field, replacement] of [
  ['creationToken', 'bad'],
  ['fingerprint', 'bad'],
  ['state', 'unknown'],
  ['createdAt', 'invalid'],
  ['extra', 'unknown'],
  ['resultCommitment', { id: 'fake' }],
]) {
  test(`M24-15/52 B02: malformed durable receipt ${field} cannot authorize recovery`, async () => {
    const { h } = await prepared();
    const [id, receipt] = [...h.storage.entities.get(MUTATION_ENTITY).entries()][0];
    h.storage.entities.get(MUTATION_ENTITY).set(id, { ...receipt, [field]: replacement });
    const before = state(h);
    const result = await h.service.createDecisionCommitment(h.request());
    assert.equal(result.ok, false);
    assert.ok(['CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(result.error.code));
    assert.deepEqual(state(h), before);
    noPublished(h);
  });
}

test('M24-52 B02: malformed completed snapshot fails rather than disclosing or executing', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  receipt.resultCommitment.creationToken = receipt.creationToken;
  const before = state(h);
  const result = await h.service.createDecisionCommitment(h.request());
  code(result, 'CONFLICT');
  assert.deepEqual(state(h), before);
  assert.ok(!JSON.stringify(result).includes(receipt.creationToken));
});

for (const entity of targets) {
  for (const field of [
    'creationState',
    'creationToken',
    'creationReceiptId',
    'creationFingerprint',
  ]) {
    test(`M24-35 B02: ${entity} positive ${field} guard rejects changed ownership at finalization`, async () => {
      const h = commitmentHarness();
      h.storage.beforeTransactionExecute = async () => {
        const value = [...h.storage.entities.get(entity).values()][0];
        value[field] = 'changed';
      };
      code(await h.service.createDecisionCommitment(h.request()), 'INTERNAL_ERROR');
      noPublished(h);
      assert.equal([...h.storage.entities.get(entity).values()][0][field], 'changed');
    });
  }
}

test('M24-35 B02: fresh budgets are two/three reads and exactly four claims, no target probes', async () => {
  for (const evidence of [false, true]) {
    const h = commitmentHarness();
    const id = 'worklink_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    h.storage.entities
      .get(WORK_LINK_ENTITY)
      .set(id, { decisionId: PARENT_ID, status: 'active', version: 1 });
    const result = await h.service.createDecisionCommitment(
      h.request(evidence ? { evidenceWorkLinkId: id } : {}),
    );
    assert.equal(result.ok, true);
    assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'read').length, evidence ? 3 : 2);
    assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'reservation.before').length, 4);
    assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').length, 1);
  }
});

test('M24-33 B02: stale reserved and malformed audit/participant pages preserve cursors and exclude metadata', async () => {
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const req = lookup(h);
  for (const [entity, method, time] of [
    [AUDIT_ENTITY, 'listCommitmentAudit', 'occurredAt'],
    [PARTICIPANT_ENTITY, 'listCommitmentParticipants', 'updatedAt'],
  ]) {
    const map = h.storage.entities.get(entity);
    const [, value] = [...map.entries()][0];
    const prefix = entity === AUDIT_ENTITY ? 'commitmentaudit_' : 'commitmentparticipant_';
    const reservedId = prefix + 'b'.repeat(32);
    map.set(reservedId, {
      ...value,
      creationState: 'reserved',
      [time]: '2099-01-01T00:00:00.000Z',
    });
    const result = await h.service[method]({ ...req, payload: { ...req.payload, limit: 1 } });
    assert.deepEqual(result, { ok: true, data: { values: [], nextCursor: 'cursor_1' } });
    map.set(reservedId, {
      ...value,
      creationState: 'committed',
      version: 0,
      commitmentVersion: 0,
      [time]: '2099-01-01T00:00:00.000Z',
    });
    const malformed = await h.service[method]({ ...req, payload: { ...req.payload, limit: 1 } });
    assert.deepEqual(malformed, result);
    map.delete(reservedId);
  }
});

test('M24-16/17 B02: two equivalent recovery transactions race and commit one creation event', async () => {
  const { h } = await prepared();
  h.storage.transactionBarrierSize = 2;
  const before = [...h.storage.entities.get(MUTATION_ENTITY).values()][0].creationToken;
  const results = await Promise.all([
    h.service.createDecisionCommitment(h.request()),
    h.service.createDecisionCommitment(h.request()),
  ]);
  assert.ok(results.every((r) => r.ok));
  assert.equal(results.filter((r) => r.data.historical).length, 1);
  assert.equal(size(h, AUDIT_ENTITY), 1);
  assert.equal(size(h, COMMITMENT_ENTITY), 1);
  assert.equal(size(h, PARTICIPANT_ENTITY), 1);
  assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].creationToken, before);
});

test('M24-35 B02: installed SDK serializes supported positive conditions and no transaction keyPolicy', async () => {
  // Inspection of installed code stays local: the SDK transport is replaced before execute.
  const { TransactionBuilderImpl } =
    await import('../node_modules/@forge/kvs/out/transaction-api.js');
  const { h } = await prepared();
  let captured;
  const original = h.storage.transact.bind(h.storage);
  h.storage.transact = () => {
    const fake = original();
    const sdk = new TransactionBuilderImpl({
      transact: async (wire) => {
        captured = wire;
      },
    });
    return {
      set(key, value, entity) {
        fake.set(key, value, entity);
        sdk.set(key, value, entity);
        return this;
      },
      check(key, entity) {
        fake.check(key, entity);
        sdk.check(key, entity);
        return this;
      },
      async execute() {
        await sdk.execute();
        await fake.execute();
      },
    };
  };
  const result = await h.service.createDecisionCommitment(h.request());
  assert.equal(result.ok, true);
  assert.equal(captured.set.length, 4);
  assert.equal(captured.check.length, 1);
  for (const target of captured.set.filter((op) => targets.includes(op.entityName))) {
    assert.equal(target.options, undefined);
    assert.equal(target.conditions.and.length, 4);
    assert.ok(target.conditions.and.every((condition) => condition.condition === 'EQUAL_TO'));
  }
  assert.ok(!JSON.stringify(captured).includes('keyPolicy'));
  assert.ok(JSON.stringify(captured).length < BUDGETS.transaction);
});

test('M24-10 B02: reserved ownership cannot be recovered across local installation namespaces', async () => {
  const a = await prepared();
  const b = commitmentHarness();
  const result = await b.service.createDecisionCommitment(b.request());
  assert.equal(result.ok, true);
  const tokenA = [...a.h.storage.entities.get(MUTATION_ENTITY).values()][0].creationToken;
  const tokenB = [...b.storage.entities.get(MUTATION_ENTITY).values()][0].creationToken;
  assert.notEqual(tokenA, tokenB);
  noPublished(a.h);
  assert.equal((await a.h.service.createDecisionCommitment(a.h.request())).ok, true);
  assert.equal([...a.h.storage.entities.get(MUTATION_ENTITY).values()][0].creationToken, tokenA);
});

test('M24-33 B02: fake storage NOT_EXISTS is attribute absence, not an invented key guard', async () => {
  const { Filter, FilterConditions } = await import('@forge/kvs');
  const h = commitmentHarness();
  const key = 'existing-malformed';
  h.storage.entities.get(COMMITMENT_ENTITY).set(key, { title: 'existing' });
  await assert.rejects(
    h.storage
      .entity(COMMITMENT_ENTITY)
      .set(key, { title: 'replacement' }, { keyPolicy: 'FAIL_IF_EXISTS' }),
  );
  assert.deepEqual(h.storage.entities.get(COMMITMENT_ENTITY).get(key), { title: 'existing' });
  await h.storage
    .transact()
    .set(
      key,
      { title: 'attribute condition permits overwrite' },
      {
        entityName: COMMITMENT_ENTITY,
        conditions: new Filter().and('version', FilterConditions.notExists()),
      },
    )
    .execute();
  assert.equal(
    h.storage.entities.get(COMMITMENT_ENTITY).get(key).title,
    'attribute condition permits overwrite',
  );
});
