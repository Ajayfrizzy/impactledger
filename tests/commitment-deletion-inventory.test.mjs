import { localAdmission } from './helpers/local-admission.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { commitmentHarness, PARENT_ID } from './helpers/commitment-harness.mjs';
import { deferred } from './helpers/fault-plan.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';
import { ForgeCommitmentInventory } from '../src/lifecycle/forge-commitment-inventory.mjs';
import {
  boundedInventoryResult,
  INVENTORY_LIMITATIONS,
} from '../src/lifecycle/inventory-validation.mjs';
import { DecisionError } from '../src/decisions/errors.mjs';
import {
  COMMITMENT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  PARTICIPANT_ENTITY,
  CREATION_FIELDS,
} from '../src/commitments/schema.mjs';
import {
  DECISION_ENTITY,
  AUDIT_ENTITY as LEGACY_AUDIT,
  WORK_LINK_ENTITY,
  MUTATION_ENTITY as LEGACY_MUTATION,
} from '../src/decisions/forge-repository.mjs';

const TIME = '2026-11-18T09:00:00.000Z';
const methods = [
  'listDecisionCommitmentCandidates',
  'listDecisionCommitmentAuditCandidates',
  'listDecisionCommitmentReceiptCandidates',
  'listCommitmentParticipantCandidates',
];
const legacy = [
  'auditEvents',
  'activeWorkLinks',
  'removedWorkLinks',
  'reservedMutations',
  'completedMutations',
];
const ID = (prefix, n) => `${prefix}_${n.toString(16).padStart(32, '0')}`;
const snapshot = (h) => structuredClone(h.storage.entities);
const readCount = (h) =>
  h.storage.faults.calls.filter((c) => c.stage === 'read' || c.stage === 'page').length;
const noWrites = (h) =>
  assert.equal(
    h.storage.faults.calls.some(
      (c) => c.stage.startsWith('reservation.') || c.stage.startsWith('transaction.'),
    ),
    false,
  );
const generic = (err) =>
  err instanceof DecisionError &&
  err.code === 'INTERNAL_ERROR' &&
  err.message === 'The deletion inventory could not be verified.' &&
  !err.fieldErrors;
const publicSafe = (plan) => {
  const text = JSON.stringify(plan);
  for (const secret of [
    'creationToken',
    'creationFingerprint',
    'creationReceiptId',
    'actorAccountId',
    'accountId',
    'confirmedByAccountId',
    'completionNote',
    'resultCommitment',
    'resultParticipation',
    'expectedPreviousParticipant',
    'evidenceWorkLinkId',
    'PRIVATE_',
    'Authored follow',
    'Follow through',
  ])
    assert.ok(!text.includes(secret), secret);
};
async function fixture() {
  const h = commitmentHarness();
  const initial = await h.service.createDecisionCommitment(h.request());
  assert.equal(initial.ok, true);
  const childId = initial.data.commitment.id;
  const base = h.storage.entities.get(COMMITMENT_ENTITY).get(childId);
  const participant = [...h.storage.entities.get(PARTICIPANT_ENTITY).values()][0];
  const receiptEntry = [...h.storage.entities.get(MUTATION_ENTITY)][0];
  const receipt = { ...receiptEntry[1], id: receiptEntry[0] };
  const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
  Object.assign(parent, {
    version: 2,
    createdAt: TIME,
    updatedAt: TIME,
    deletionState: 'requested',
    deletionRequestedAt: TIME,
    deletionRequestedByAccountId: 'manager',
  });
  const inventory = new ForgeCommitmentInventory({ storage: h.storage });
  const overrides = new Map();
  const calls = [];
  const adapter = new Proxy(inventory, {
    get(target, method) {
      if (overrides.has(method)) return overrides.get(method);
      if (typeof target[method] !== 'function') return target[method];
      return (...args) => {
        calls.push({ method, args });
        return target[method](...args);
      };
    },
  });
  let authorizationCalls = 0;
  const authorizer = {
    async requireInstallationAdmin({ installationKey, actorAccountId }) {
      authorizationCalls++;
      assert.equal(readCount(h), 0, 'authorization must precede every storage call');
      if (installationKey !== h.installation || actorAccountId !== 'trusted-admin')
        throw new DecisionError('FORBIDDEN', 'PRIVATE_AUTHORITY');
    },
  };
  h.installation = 'installation-a';
  const plan = (extra = {}, options = {}) => {
    h.storage.faults.calls.length = 0;
    return createLifecyclePlanner({
      admission: localAdmission(),
      repository: h.decisions,
      commitmentInventory: adapter,
      installationAuthorizer: authorizer,
      now: () => TIME,
      ...options,
    }).planDecisionDeletion({
      installationKey: h.installation,
      actorAccountId: 'trusted-admin',
      targetDecisionId: PARENT_ID,
      ...extra,
    });
  };
  const seedChild = (n, extra = {}) => {
    const key = ID('commitment', n);
    h.storage.entities.get(COMMITMENT_ENTITY).set(key, { ...base, ...extra });
    return key;
  };
  const seedParticipant = (n, child = childId, extra = {}) => {
    const key = ID('commitmentparticipant', n);
    h.storage.entities
      .get(PARTICIPANT_ENTITY)
      .set(key, { ...participant, commitmentId: child, ...extra });
    return key;
  };
  h.storage.faults.calls.length = 0;
  return Object.assign(h, {
    parent,
    base,
    childId,
    participant,
    receipt,
    inventory,
    adapter,
    overrides,
    calls,
    authorizer,
    plan,
    seedChild,
    seedParticipant,
    authorizationCalls: () => authorizationCalls,
  });
}

test('EG01-46-01: all legacy and additive categories retain exact metadata projections with no writes', async () => {
  const h = await fixture();
  h.storage.entities.get(LEGACY_AUDIT).set(ID('audit', 1), {
    decisionId: PARENT_ID,
    action: 'decision.updated',
    occurredAt: TIME,
    actorAccountId: 'PRIVATE_ACCOUNT',
    changes: { private: 'PRIVATE_CONTENT' },
  });
  for (const [state, n] of [
    ['active', 1],
    ['removed', 2],
  ])
    h.storage.entities.get(WORK_LINK_ENTITY).set(ID('worklink', n), {
      decisionId: PARENT_ID,
      status: state,
      version: 1,
      updatedAt: TIME,
      jiraIssueId: 'PRIVATE_JIRA',
    });
  for (const [state, n] of [
    ['reserved', 1],
    ['completed', 2],
  ])
    h.storage.entities.get(LEGACY_MUTATION).set(ID('mutation', n), {
      decisionId: PARENT_ID,
      operation: 'decision.update',
      state,
      createdAt: TIME,
      ...(state === 'completed' ? { completedAt: TIME } : {}),
      actorAccountId: 'PRIVATE_ACCOUNT',
      fingerprint: 'PRIVATE_FP',
    });
  const before = snapshot(h);
  const plan = await h.plan();
  for (const category of legacy) assert.equal(plan.dependencies[category].values.length, 1);
  for (const category of [
    'commitments',
    'commitmentAuditEvents',
    'commitmentMutations',
    'commitmentParticipants',
  ])
    assert.ok(Object.hasOwn(plan.dependencies, category));
  assert.deepEqual(Object.keys(plan.dependencies.commitments.values[0]), [
    'id',
    'decisionId',
    'status',
    'version',
    'updatedAt',
  ]);
  const p = plan.dependencies.commitmentParticipants[h.childId].values[0];
  assert.deepEqual(Object.keys(p), [
    'id',
    'decisionId',
    'commitmentId',
    'role',
    'state',
    'version',
    'consentCycle',
    'updatedAt',
  ]);
  assert.equal(plan.dependencies.commitmentMutations.completed.values.length, 1);
  assert.equal(plan.safeToDelete, false);
  assert.equal(plan.coverage, 'bounded-observation');
  assert.equal(plan.parentDrift, false);
  assert.deepEqual(snapshot(h), before);
  assert.equal(plan.limits.storageReads, readCount(h));
  assert.equal(h.authorizationCalls(), 1);
  noWrites(h);
  publicSafe(plan);
});
for (const [name, input] of [
  ['actor missing', { actorAccountId: '' }],
  ['installation missing', { installationKey: '' }],
  ['manager is not admin', { actorAccountId: 'manager' }],
  ['other installation', { installationKey: 'installation-b' }],
  ['forged role', { role: 'admin' }],
])
  test(`EG01-46-02: ${name} fails before storage`, async () => {
    const h = await fixture();
    await assert.rejects(h.plan(input), (err) => err instanceof DecisionError);
    assert.equal(readCount(h), 0);
    noWrites(h);
  });
test('EG01-46-02: missing trusted authorizer is rejected without a replacement role mechanism', async () => {
  const h = await fixture();
  assert.throws(
    () =>
      createLifecyclePlanner({
        admission: localAdmission(),
        repository: h.decisions,
        commitmentInventory: h.adapter,
      }),
    generic,
  );
  assert.equal(readCount(h), 0);
});
const parentCases = [
  ['missing', (h) => h.storage.entities.get(DECISION_ENTITY).delete(PARENT_ID), 'NOT_FOUND'],
  ['malformed version', (h) => (h.parent.version = '2'), 'INTERNAL_ERROR'],
  ['malformed status', (h) => (h.parent.status = 'done'), 'INTERNAL_ERROR'],
  ['malformed owner', (h) => delete h.parent.ownerAccountId, 'INTERNAL_ERROR'],
  [
    'missing freeze',
    (h) => {
      delete h.parent.deletionState;
      delete h.parent.deletionRequestedAt;
      delete h.parent.deletionRequestedByAccountId;
    },
    'DELETION_PENDING',
  ],
  ['unknown marker', (h) => (h.parent.deletionState = 'unexpected'), 'INTERNAL_ERROR'],
  ['no requester', (h) => delete h.parent.deletionRequestedByAccountId, 'INTERNAL_ERROR'],
  ['bad timestamp', (h) => (h.parent.deletionRequestedAt = 'PRIVATE_TIME'), 'INTERNAL_ERROR'],
  [
    'contradictory timestamp',
    (h) => (h.parent.deletionRequestedAt = '2027-11-18T09:00:00.000Z'),
    'INTERNAL_ERROR',
  ],
  [
    'contradictory identity',
    (h) => (h.parent.deletionRequestedByAccountId = 'stranger'),
    'INTERNAL_ERROR',
  ],
];
for (const [name, mutate, code] of parentCases)
  test(`EG01-46-03: ${name} stops before dependency pages`, async () => {
    const h = await fixture();
    mutate(h);
    const before = snapshot(h);
    await assert.rejects(h.plan(), (err) => err.code === code && !err.message.includes('PRIVATE_'));
    assert.equal(readCount(h), 1);
    assert.equal(h.calls.length, 0);
    assert.deepEqual(snapshot(h), before);
    noWrites(h);
  });
test('EG01-46-04: every indexed category empty retains fixed limitations and never proves absence', async () => {
  const h = await fixture();
  for (const [name, values] of h.storage.entities) if (name !== DECISION_ENTITY) values.clear();
  const p = await h.plan();
  assert.equal(p.observedCounts.rawRows, 0);
  assert.equal(p.limits.storageReads, 11);
  assert.equal(p.safeToDelete, false);
  assert.deepEqual(p.limitations, INVENTORY_LIMITATIONS);
  assert.equal(p.observedCounts.commitments, 0);
});
for (const corruption of [
  'reserved',
  'missing marker',
  'foreign marker',
  'extra field',
  'missing version',
  'array value',
  'null value',
  'invalid key',
  'unexpected envelope',
])
  test(`EG01-46-05: ${corruption} is classified without raw disclosure or ownership inference`, async () => {
    const h = await fixture();
    let value = { ...h.base };
    let key = h.childId;
    if (corruption === 'reserved')
      value = Object.fromEntries(
        CREATION_FIELDS.map((k) => [k, k === 'creationState' ? 'reserved' : h.base[k]]),
      );
    if (corruption === 'missing marker') delete value.creationToken;
    if (corruption === 'foreign marker') value.creationToken = 'PRIVATE_TOKEN';
    if (corruption === 'extra field') value.extra = 'PRIVATE_MALFORMED';
    if (corruption === 'missing version') delete value.version;
    if (corruption === 'array value') value = ['PRIVATE_MALFORMED'];
    if (corruption === 'null value') value = null;
    if (corruption === 'invalid key') key = 'PRIVATE_KEY';
    const candidate =
      corruption === 'unexpected envelope'
        ? { key, value, extra: 'PRIVATE_ENVELOPE' }
        : { key, value };
    h.overrides.set(methods[0], async () => ({ values: [candidate] }));
    const p = await h.plan();
    assert.equal(p.dependencies.commitments.values.length, 0);
    assert.equal(p.dependencies.commitments.anomalies.length, 1);
    assert.deepEqual(Object.keys(p.dependencies.commitments.anomalies[0]), [
      'category',
      'reason',
      'ordinal',
    ]);
    assert.equal(p.dependencies.commitments.anomalies[0].ordinal, 0);
    if (corruption === 'reserved')
      assert.equal(p.dependencies.commitments.anomalies[0].reason, 'reserved-unverified');
    publicSafe(p);
    noWrites(h);
  });
for (const state of ['reserved', 'completed'])
  test(`EG01-46-06: ${state} receipts validate full private shape then expose metadata only`, async () => {
    const h = await fixture();
    const { id, ...stored } = h.receipt;
    const value = { ...stored, state };
    if (state === 'reserved') {
      delete value.resultCommitment;
      delete value.resultParticipation;
      delete value.completedAt;
    }
    h.overrides.set(methods[2], async (_installation, _id, requested) => ({
      values: requested === state ? [{ key: id, value }] : [],
    }));
    const before = snapshot(h);
    const p = await h.plan();
    assert.equal(p.dependencies.commitmentMutations[state].values.length, 1);
    publicSafe(p);
    assert.deepEqual(snapshot(h), before);
    noWrites(h);
  });
for (const field of ['state', 'fingerprint', 'creationToken', 'resultCommitment', 'unknown'])
  test(`EG01-46-06: malformed completed receipt ${field} is not treated as valid or replayed`, async () => {
    const h = await fixture();
    const { id, ...value } = h.receipt;
    if (field === 'unknown') value.unknown = 'PRIVATE_RECEIPT';
    else value[field] = 'PRIVATE_RECEIPT';
    h.overrides.set(methods[2], async (_i, _d, state) => ({
      values: state === 'completed' ? [{ key: id, value }] : [],
    }));
    const p = await h.plan();
    assert.equal(p.dependencies.commitmentMutations.completed.values.length, 0);
    assert.equal(p.dependencies.commitmentMutations.completed.validationState, 'contains-invalid');
    publicSafe(p);
  });
test('EG01-46-07: exact B01 placeholders with no index fields stay unobserved, not proven absent', async () => {
  const h = await fixture();
  const key = ID('commitment', 999);
  const marker = Object.fromEntries(
    CREATION_FIELDS.map((k) => [k, k === 'creationState' ? 'reserved' : h.base[k]]),
  );
  h.storage.entities.get(COMMITMENT_ENTITY).set(key, marker);
  const before = snapshot(h);
  const p = await h.plan();
  assert.ok(!p.dependencies.commitments.values.some((c) => c.id === key));
  assert.ok(p.limitations.includes('raw-unindexed-records-unverified'));
  assert.deepEqual(snapshot(h), before);
  assert.equal(p.safeToDelete, false);
});
test('EG01-46-08: empty continuation pages preserve original cursors, one page each even if token text repeats', async () => {
  const h = await fixture();
  for (const method of methods)
    h.overrides.set(method, async () => ({ values: [], nextCursor: 'same-opaque-token' }));
  const p = await h.plan();
  for (const page of [
    p.dependencies.commitments,
    p.dependencies.commitmentAuditEvents,
    ...Object.values(p.dependencies.commitmentMutations),
  ]) {
    assert.deepEqual(page.values, []);
    assert.equal(page.nextCursor, 'same-opaque-token');
    assert.equal(page.truncated, true);
  }
  assert.equal(p.limits.storageReads, 11);
  assert.ok(p.blockers.includes('dependency-scan-truncated'));
  assert.equal(p.selectedChildren.length, 0);
});
test('EG01-46-09: only first three unique valid committed children get participant pages', async () => {
  const h = await fixture();
  const children = [1, 2, 3, 4].map((n) => h.seedChild(n));
  const pages = [
    { key: children[0], value: { ...h.base } },
    { key: children[0], value: { ...h.base } },
    ...children.slice(1).map((key) => ({ key, value: { ...h.base } })),
  ];
  h.overrides.set(methods[0], async () => ({ values: pages }));
  const p = await h.plan({ limit: 50 });
  assert.deepEqual(p.selectedChildren, children.slice(0, 3));
  assert.equal(p.participantChildrenOmitted, true);
  assert.equal(h.calls.filter((c) => c.method === methods[3]).length, 3);
  assert.ok(p.blockers.includes('participant-coverage-incomplete'));
  assert.equal(p.limits.storageReads, 14);
});
for (const category of ['commitments', 'audit', 'receipts', 'participants'])
  test(`EG01-46-10: ${category} cross-parent candidates are omitted and never followed`, async () => {
    const h = await fixture();
    const other = ID('decision', 999);
    let method = methods[0],
      key = h.childId,
      value = { ...h.base };
    if (category === 'audit') {
      method = methods[1];
      [key, value] = [...h.storage.entities.get(AUDIT_ENTITY)][0];
      value = { ...value };
    }
    if (category === 'receipts') {
      method = methods[2];
      key = h.receipt.id;
      value = { ...h.receipt };
      delete value.id;
    }
    if (category === 'participants') {
      method = methods[3];
      [key, value] = [...h.storage.entities.get(PARTICIPANT_ENTITY)][0];
      value = { ...value };
    }
    value.decisionId = other;
    h.overrides.set(method, async () => ({ values: [{ key, value }] }));
    const p = await h.plan();
    assert.ok(p.blockers.includes('association-mismatch'));
    assert.ok(!JSON.stringify(p).includes(other));
    publicSafe(p);
  });
test('EG01-46-10: contradictory valid duplicates are blocked and excluded from child authority/selection', async () => {
  const h = await fixture();
  h.overrides.set(methods[0], async () => ({
    values: [
      { key: h.childId, value: h.base },
      { key: h.childId, value: { ...h.base, version: 2 } },
    ],
  }));
  const p = await h.plan();
  assert.equal(p.dependencies.commitments.values.length, 0);
  assert.equal(p.dependencies.commitments.anomalies[0].reason, 'inconsistent-duplicate');
  assert.equal(p.selectedChildren.length, 0);
  assert.ok(p.blockers.includes('inconsistent-dependency'));
});
for (const method of methods)
  test(`EG01-46-11: missing ${method} fails before any storage read`, async () => {
    const h = await fixture();
    h.overrides.set(method, undefined);
    await assert.rejects(h.plan(), generic);
    assert.equal(readCount(h), 0);
  });
for (const malformed of [
  undefined,
  null,
  {},
  { values: null },
  { values: [], nextCursor: '' },
  { values: [], nextCursor: 'x'.repeat(2049) },
  { values: [], nextCursor: 'bad\nPRIVATE_CURSOR' },
  { values: [], unknown: 'PRIVATE_RESPONSE' },
  { values: Array(51).fill(null) },
])
  test(`EG01-46-11: malformed page envelope ${JSON.stringify(malformed)?.slice(0, 40)} fails safely without retries`, async () => {
    const h = await fixture();
    let calls = 0;
    h.overrides.set(methods[0], async () => {
      calls++;
      return malformed;
    });
    await assert.rejects(h.plan(), generic);
    assert.equal(calls, 1);
    noWrites(h);
  });
for (let index = 1; index <= 14; index++)
  test(`EG01-46-11: storage failure at call ${index} is generic, bounded and never retried`, async () => {
    const h = await fixture();
    for (let n = 1; n <= 3; n++) {
      h.seedChild(n);
      h.seedParticipant(n, ID('commitment', n));
    }
    let calls = 0;
    const wrap = (target) =>
      new Proxy(target, {
        get(object, key) {
          return typeof object[key] === 'function'
            ? async (...args) => {
                calls++;
                if (calls === index)
                  throw new DecisionError('FORBIDDEN', 'PRIVATE_STORAGE_EXCEPTION');
                return object[key](...args);
              }
            : object[key];
        },
      });
    await assert.rejects(
      h.plan({}, { repository: wrap(h.decisions), commitmentInventory: wrap(h.inventory) }),
      generic,
    );
    assert.equal(calls, index);
    noWrites(h);
  });
for (const limit of [25, 50])
  test(`EG01-46-12: all categories at limit ${limit} enforce exact 14 reads and ${12 * limit} raw rows`, async () => {
    const h = await fixture();
    h.storage.entities.get(COMMITMENT_ENTITY).clear();
    h.storage.entities.get(AUDIT_ENTITY).clear();
    h.storage.entities.get(PARTICIPANT_ENTITY).clear();
    h.storage.entities.get(MUTATION_ENTITY).clear();
    const children = [];
    for (let n = 1; n <= limit; n++) children.push(h.seedChild(n));
    for (let n = 1; n <= limit; n++) {
      const common = { decisionId: PARENT_ID, createdAt: TIME, updatedAt: TIME, version: 1 };
      h.storage.entities
        .get(LEGACY_AUDIT)
        .set(ID('audit', n), { ...common, action: 'decision.updated', occurredAt: TIME });
      for (const [state, offset] of [
        ['active', 0],
        ['removed', 1000],
      ])
        h.storage.entities
          .get(WORK_LINK_ENTITY)
          .set(ID('worklink', n + offset), { ...common, status: state });
      for (const [state, offset] of [
        ['reserved', 0],
        ['completed', 1000],
      ])
        h.storage.entities.get(LEGACY_MUTATION).set(ID('mutation', n + offset), {
          ...common,
          operation: 'decision.update',
          state,
          ...(state === 'completed' ? { completedAt: TIME } : {}),
        });
      const audit = { ...h.base, commitmentId: children[0] };
      // Use the actual validated B creation-event shape for audit pages, not a stronger fake schema.
      delete audit.commitmentId;
      const markers = Object.fromEntries(CREATION_FIELDS.map((k) => [k, h.base[k]]));
      h.storage.entities.get(AUDIT_ENTITY).set(ID('commitmentaudit', n), {
        ...markers,
        decisionId: PARENT_ID,
        commitmentId: children[0],
        action: 'commitment.created',
        actorAccountId: 'manager',
        occurredAt: TIME,
        commitmentVersion: 1,
        parentDecisionVersion: 1,
        changes: {},
      });
      for (const [state, offset] of [
        ['reserved', 0],
        ['completed', 1000],
      ]) {
        const value = { ...h.receipt, state };
        delete value.id;
        if (state === 'reserved') {
          delete value.completedAt;
          delete value.resultCommitment;
          delete value.resultParticipation;
        }
        h.storage.entities.get(MUTATION_ENTITY).set(ID('commitmentmutation', n + offset), value);
      }
      for (let child = 0; child < 3; child++) h.seedParticipant(n + child * 1000, children[child]);
    }
    const p = await h.plan(limit === 25 ? {} : { limit });
    assert.equal(p.limits.storageReads, 14);
    assert.equal(p.limits.rawRows, 12 * limit);
    assert.equal(p.limits.indexedPages, 12);
    assert.equal(p.selectedChildren.length, 3);
    assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, data: p })) <= 262144);
    noWrites(h);
  });
for (const limit of [0, 51, -1, 1.5, '50', null])
  test(`EG01-46-12: invalid page limit ${limit} fails pre-storage`, async () => {
    const h = await fixture();
    await assert.rejects(h.plan({ limit }), (err) => err.code === 'VALIDATION_ERROR');
    assert.equal(readCount(h), 0);
  });
for (const length of [32768, 262144, 1048576])
  test(`EG01-46-13: oversized/malformed value ${length} bytes stays private, bounded by one candidate page`, async () => {
    const h = await fixture();
    h.overrides.set(methods[0], async () => ({
      values: [
        { key: h.childId, value: { ...h.base, description: 'PRIVATE_' + 'x'.repeat(length) } },
      ],
    }));
    const p = await h.plan();
    assert.equal(p.dependencies.commitments.values.length, 0);
    publicSafe(p);
    assert.ok(p.limits.storageReads <= 14);
  });
test('EG01-46-13: complete envelope byte cap accepts boundary and rejects over-limit without stripping blockers', () => {
  const result = { blockers: [...INVENTORY_LIMITATIONS], payload: '' };
  const overhead = Buffer.byteLength(JSON.stringify({ ok: true, data: result }));
  result.payload = 'x'.repeat(262144 - overhead);
  assert.equal(boundedInventoryResult(result), result);
  result.payload += 'x';
  assert.throws(() => boundedInventoryResult(result), generic);
  result.payload = '😀'.repeat(262144);
  assert.throws(() => boundedInventoryResult(result), generic);
});
test('EG01-46-14: separate installation fixtures with equal keys retain isolation and fixed-partition authority', async () => {
  const a = await fixture(),
    b = await fixture();
  b.installation = 'installation-b';
  b.base.status = 'open';
  const first = await a.plan(),
    second = await b.plan();
  assert.equal(first.dependencies.commitments.values[0].status, 'assigned');
  assert.equal(second.dependencies.commitments.values[0].status, 'open');
  await assert.rejects(
    a.plan({ installationKey: 'installation-b' }),
    (err) => err.code === 'FORBIDDEN',
  );
  assert.equal(readCount(a), 0);
  await assert.rejects(
    a.plan({ cursor: 'installation-b-token' }),
    (err) => err.code === 'VALIDATION_ERROR',
  );
  assert.equal(readCount(a), 0);
});
for (const field of [
  'version',
  'status',
  'ownerAccountId',
  'createdByAccountId',
  'deletionState',
  'deletionRequestedAt',
  'deletionRequestedByAccountId',
  'missing',
  'cancel-re-request',
])
  test(`EG01-46-16: delayed ${field} drift never creates an inventory certificate`, async () => {
    const h = await fixture();
    const entered = deferred(),
      gate = deferred();
    h.overrides.set(methods[0], async () => {
      entered.resolve();
      await gate.promise;
      return { values: [] };
    });
    const pending = h.plan();
    await entered.promise;
    if (field === 'missing') h.storage.entities.get(DECISION_ENTITY).delete(PARENT_ID);
    else if (field === 'cancel-re-request') h.parent.version += 2;
    else if (field === 'version') h.parent.version++;
    else if (field === 'status') h.parent.status = 'archived';
    else h.parent[field] = 'PRIVATE_CHANGED';
    gate.resolve();
    const p = await pending;
    assert.equal(p.parentDrift, true);
    assert.equal(p.safeToDelete, false);
    assert.ok(p.blockers.includes('parent-drift'));
    publicSafe(p);
  });
test('EG01-46-17/18/20: planning never completes or erases reserved claims, snapshots or unresolved policy', async () => {
  const h = await fixture();
  const { id, ...reserved } = h.receipt;
  reserved.state = 'reserved';
  delete reserved.completedAt;
  delete reserved.resultCommitment;
  delete reserved.resultParticipation;
  h.storage.entities.get(MUTATION_ENTITY).set(id, reserved);
  const before = snapshot(h);
  const p = await h.plan();
  assert.equal(p.dependencies.commitmentMutations.reserved.values.length, 1);
  assert.equal(p.safeToDelete, false);
  assert.deepEqual(snapshot(h), before);
  for (const reason of INVENTORY_LIMITATIONS) assert.ok(p.blockers.includes(reason));
  noWrites(h);
  publicSafe(p);
});
test('EG01-46-19: planner/adapter remain unregistered with no schema, public API or mutation capability', async () => {
  const index = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.ok(!index.includes('createLifecyclePlanner'));
  assert.ok(!index.includes('ForgeCommitmentInventory'));
  const prototype = Object.getOwnPropertyNames(ForgeCommitmentInventory.prototype);
  assert.deepEqual(
    prototype.sort(),
    [
      'constructor',
      'page',
      ...methods,
      'listDecisionProposalCandidates',
      'listDecisionCaseCandidates',
      'listDecisionCaseAuditCandidates',
      'listDecisionCaseReceiptCandidates',
      'listDecisionCaseMembershipCandidates',
    ].sort(),
  );
});

for (const [method, args, entity, index, partition] of [
  [methods[0], [PARENT_ID], COMMITMENT_ENTITY, 'by-decision-updated', [PARENT_ID]],
  [methods[1], [PARENT_ID], AUDIT_ENTITY, 'by-decision-time', [PARENT_ID]],
  [
    methods[2],
    [PARENT_ID, 'reserved'],
    MUTATION_ENTITY,
    'by-decision-state-created',
    [PARENT_ID, 'reserved'],
  ],
  [
    methods[2],
    [PARENT_ID, 'completed'],
    MUTATION_ENTITY,
    'by-decision-state-created',
    [PARENT_ID, 'completed'],
  ],
  [
    methods[3],
    [ID('commitment', 1)],
    PARTICIPANT_ENTITY,
    'by-commitment-updated',
    [ID('commitment', 1)],
  ],
])
  test(`EG01-46-01/08: ${method} ${args.at(-1)} uses supported exact index, no filter and one original cursor`, async () => {
    let calls = 0;
    const raw = {
      key: 'PRIVATE_RAW_KEY',
      value: { creationState: 'reserved', creationToken: 'PRIVATE_RAW' },
    };
    const states = {};
    const builder = {
      index: (name, options) => {
        states.index = name;
        states.partition = options.partition;
        return builder;
      },
      sort: (direction) => {
        states.direction = direction;
        return builder;
      },
      limit: (limit) => {
        states.limit = limit;
        return builder;
      },
      cursor: (cursor) => {
        states.cursor = cursor;
        return builder;
      },
      filters: () => {
        throw Error('Do not filter raw candidates');
      },
      getMany: async () => {
        calls++;
        return { results: [raw], nextCursor: 'original-output-token' };
      },
    };
    const adapter = new ForgeCommitmentInventory({
      storage: {
        entity: (name) => {
          states.entity = name;
          return { query: () => builder };
        },
      },
    });
    const page = await adapter[method]('trusted', ...args, {
      limit: 50,
      cursor: 'original-input-token',
    });
    assert.equal(calls, 1);
    assert.equal(states.entity, entity);
    assert.equal(states.index, index);
    assert.deepEqual(states.partition, partition);
    assert.equal(states.limit, 50);
    assert.equal(states.cursor, 'original-input-token');
    assert.equal(page.nextCursor, 'original-output-token');
    assert.equal(page.values[0], raw);
  });

test('EG01-46-15: index lag can hide a child that committed before freeze, never certify absence', async () => {
  const h = await fixture();
  assert.ok(h.storage.entities.get(COMMITMENT_ENTITY).has(h.childId));
  h.overrides.set(methods[0], async () => ({ values: [] }));
  const p = await h.plan();
  assert.equal(p.dependencies.commitments.values.length, 0);
  assert.ok(p.limitations.includes('index-consistency-unverified'));
  assert.equal(p.safeToDelete, false);
  assert.ok(h.storage.entities.get(COMMITMENT_ENTITY).has(h.childId));
  noWrites(h);
});
test('EG01-46-15/17: a winning freeze still blocks reserved recovery; planner never publishes it', async () => {
  const h = await fixture();
  const before = snapshot(h);
  const result = await h.service.createDecisionCommitment(
    h.request({
      clientRequestId: 'eeeeeeee-1111-4111-8111-111111111111',
      expectedDecisionVersion: 2,
    }),
  );
  assert.equal(result.error.code, 'DELETION_PENDING');
  assert.deepEqual(snapshot(h), before);
  const p = await h.plan();
  assert.equal(p.safeToDelete, false);
  assert.deepEqual(snapshot(h), before);
  noWrites(h);
});
for (const category of legacy)
  test(`EG01-46-10/11: malformed legacy ${category} candidate is blocked, never exposed as an empty verified category`, async () => {
    const h = await fixture();
    const repo = new Proxy(h.decisions, {
      get(target, key) {
        if (key === 'listAuditEvents' && category === 'auditEvents')
          return async () => ({
            values: [{ id: 'PRIVATE_LEGACY_KEY', decisionId: PARENT_ID, action: 'PRIVATE_ACTION' }],
          });
        if (key === 'listWorkLinks' && category.includes('WorkLinks'))
          return async () => ({
            values: [
              { id: 'PRIVATE_LEGACY_KEY', decisionId: PARENT_ID, version: 'PRIVATE_VERSION' },
            ],
          });
        if (key === 'listMutations' && category.includes('Mutations'))
          return async () => ({
            values: [
              { id: 'PRIVATE_LEGACY_KEY', decisionId: PARENT_ID, operation: 'PRIVATE_OPERATION' },
            ],
          });
        return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
      },
    });
    const p = await h.plan({}, { repository: repo });
    assert.equal(p.dependencies[category].validationState, 'contains-invalid');
    publicSafe(p);
  });
for (const mode of ['valid', 'caps', 'oversized'])
  test(`EG01-46-13: ${mode} transport materialization and projection in a constrained fresh process`, () => {
    const fixturePath = fileURLToPath(
      new URL('./fixtures/eg01b-inventory-memory.mjs', import.meta.url),
    );
    const result = spawnSync(process.execPath, ['--max-old-space-size=128', fixturePath, mode], {
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    });
    assert.equal(result.status, 0, result.stderr);
    const measurement = JSON.parse(result.stdout);
    assert.equal(measurement.calls, 14);
    assert.equal(measurement.pages, 12);
    assert.equal(measurement.rows, 600);
    assert.ok(measurement.maxRssBytes < 256 * 1024 * 1024, JSON.stringify(measurement));
    assert.ok(measurement.resultBytes <= 262144);
    assert.ok(measurement.materializedBytes > measurement.resultBytes);
    if (mode === 'valid') assert.equal(measurement.validatedRows, 350);
  });
for (const options of [
  { limit: 0 },
  { limit: 51 },
  { cursor: 'bad\nPRIVATE_CURSOR' },
  { cursor: 'x'.repeat(2049) },
  { role: 'admin' },
  null,
  'invalid',
])
  test(`EG01-46-11/12: adapter rejects malformed options ${JSON.stringify(options)?.slice(0, 40)} before storage`, async () => {
    const adapter = new ForgeCommitmentInventory({
      storage: {
        entity() {
          assert.fail('must not query');
        },
      },
    });
    await assert.rejects(
      adapter.listDecisionCommitmentCandidates('trusted', PARENT_ID, options),
      generic,
    );
  });
test('EG01-46-02: explicit false authorization is not treated as permission', async () => {
  const h = await fixture();
  await assert.rejects(
    h.plan(
      {},
      {
        installationAuthorizer: {
          async requireInstallationAdmin() {
            return false;
          },
        },
      },
    ),
    (err) => err.code === 'FORBIDDEN',
  );
  assert.equal(readCount(h), 0);
});
for (const method of ['getDecision', 'listAuditEvents', 'listWorkLinks', 'listMutations'])
  test(`EG01-46-11: missing legacy ${method} cannot produce a partial successful plan`, async () => {
    const h = await fixture();
    const repo = new Proxy(h.decisions, {
      get(target, key) {
        if (key === method) return undefined;
        return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
      },
    });
    await assert.rejects(h.plan({}, { repository: repo }), generic);
    assert.equal(readCount(h), 0);
  });
test('EG01-46-16: final parent identity mismatch is drift, never a new selected parent', async () => {
  const h = await fixture();
  let gets = 0;
  const repo = new Proxy(h.decisions, {
    get(target, key) {
      if (key === 'getDecision')
        return async (...args) => {
          const value = await target.getDecision(...args);
          return ++gets === 2 ? { ...value, id: ID('decision', 999) } : value;
        };
      return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
    },
  });
  const p = await h.plan({}, { repository: repo });
  assert.equal(p.parentDrift, true);
  assert.equal(p.decision.id, PARENT_ID);
  assert.equal(p.safeToDelete, false);
});
for (const entity of ['audit', 'participant'])
  test(`EG01-46-05: exact raw ${entity} reservation remains unverified and private`, async () => {
    const h = await fixture();
    const marker = Object.fromEntries(
      CREATION_FIELDS.map((k) => [k, k === 'creationState' ? 'reserved' : h.base[k]]),
    );
    const method = entity === 'audit' ? methods[1] : methods[3];
    const key = ID(entity === 'audit' ? 'commitmentaudit' : 'commitmentparticipant', 99);
    h.overrides.set(method, async () => ({ values: [{ key, value: marker }] }));
    const p = await h.plan();
    const page =
      entity === 'audit'
        ? p.dependencies.commitmentAuditEvents
        : p.dependencies.commitmentParticipants[h.childId];
    assert.equal(page.anomalies[0].reason, 'reserved-unverified');
    assert.equal(page.values.length, 0);
    publicSafe(p);
    noWrites(h);
  });
test('EG01-46-09/10: a participant associated with another child cannot populate the selected child page', async () => {
  const h = await fixture();
  h.overrides.set(methods[3], async () => ({
    values: [
      {
        key: ID('commitmentparticipant', 99),
        value: { ...h.participant, commitmentId: ID('commitment', 999) },
      },
    ],
  }));
  const p = await h.plan();
  assert.equal(p.dependencies.commitmentParticipants[h.childId].values.length, 0);
  assert.ok(p.blockers.includes('association-mismatch'));
  assert.equal(p.selectedChildren.length, 1);
});
for (const response of [
  null,
  {},
  { results: null },
  { results: Array(51).fill({}) },
  { results: [], nextCursor: 'PRIVATE_\nCURSOR' },
])
  test('EG01-46-11: malformed SDK query result fails generically with no invented fallback', async () => {
    let calls = 0;
    const builder = {
      index() {
        return builder;
      },
      sort() {
        return builder;
      },
      limit() {
        return builder;
      },
      async getMany() {
        calls++;
        return response;
      },
    };
    const adapter = new ForgeCommitmentInventory({
      storage: {
        entity() {
          return { query: () => builder };
        },
      },
    });
    await assert.rejects(
      adapter.listDecisionCommitmentCandidates('trusted', PARENT_ID, { limit: 50 }),
      generic,
    );
    assert.equal(calls, 1);
  });
test('EG01-46-06/10: one receipt observed in both state partitions is explicit inconsistency, not repair authority', async () => {
  const h = await fixture();
  h.overrides.set(methods[2], async (_installation, _parent, state) => {
    const value = { ...h.receipt, state };
    delete value.id;
    if (state === 'reserved') {
      delete value.completedAt;
      delete value.resultCommitment;
      delete value.resultParticipation;
    }
    return { values: [{ key: h.receipt.id, value }] };
  });
  const p = await h.plan();
  assert.ok(p.blockers.includes('inconsistent-dependency'));
  assert.equal(p.dependencies.commitmentMutations.reserved.validationState, 'contains-invalid');
  assert.equal(p.dependencies.commitmentMutations.completed.validationState, 'contains-invalid');
  assert.equal(p.safeToDelete, false);
  publicSafe(p);
  noWrites(h);
});
