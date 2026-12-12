import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { inventoryJourney, enroll, data, error } from './helpers/eg01c-journey.mjs';
import { ForgeCommitmentInventory } from '../src/lifecycle/forge-commitment-inventory.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';
import { INVENTORY_LIMITATIONS } from '../src/lifecycle/inventory-validation.mjs';
import { ForgeDecisionRepository, DECISION_ENTITY } from '../src/decisions/forge-repository.mjs';
import { DecisionError } from '../src/decisions/errors.mjs';
import { stableId } from '../src/decisions/service.mjs';
import {
  COMMITMENT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  PARTICIPANT_ENTITY,
  CREATION_FIELDS,
} from '../src/commitments/schema.mjs';

const snapshot = (h) => structuredClone(h.storage.entities);
const committed = (h, entity) =>
  [...h.storage.entities.get(entity).values()].filter((v) => v.creationState === 'committed');
const receipt = (h, req) =>
  h.storage.entities
    .get(MUTATION_ENTITY)
    .get(stableId('commitmentmutation', req.context.accountId, req.payload.clientRequestId));
const reads = (calls) => calls.filter((c) => ['read', 'page'].includes(c.stage));
const mutations = (calls) => calls.filter((c) => /^(reservation|transaction)\./.test(c.stage));
const planInput = (h) => ({
  installationKey: h.installation,
  actorAccountId: 'local-test-admin',
  targetDecisionId: h.parent.id,
});
function planner(h, { storage = h.storage, authorize, repository } = {}) {
  return createLifecyclePlanner({
    admission: localAdmission(),
    repository: repository ?? new ForgeDecisionRepository({ storage }),
    commitmentInventory: new ForgeCommitmentInventory({ storage }),
    installationAuthorizer: {
      requireInstallationAdmin:
        authorize ??
        (() => {
          assert.equal(
            h.storage.faults.calls.length,
            0,
            'admin authorization must precede storage',
          );
        }),
    },
    now: () => '2026-11-18T10:00:00.000Z',
  });
}
async function observe(h, options = {}) {
  h.storage.faults.calls.length = 0;
  const before = snapshot(h);
  const jiraBefore = h.jiraCalls();
  const p = planner(h, options);
  try {
    const result = await p.planDecisionDeletion({ ...planInput(h), ...options.input });
    assert.equal(result.safeToDelete, false);
    assert.equal(result.coverage, 'bounded-observation');
    assert.deepEqual(result.limitations, [...INVENTORY_LIMITATIONS]);
    const ownReads = reads(h.storage.faults.calls).filter((c) => !options.externalCalls?.has(c));
    assert.ok(ownReads.length <= 14);
    assert.equal(ownReads.length, result.limits.storageReads);
    assert.ok(result.limits.rawRows <= 600);
    assert.ok(result.selectedChildren.length <= 3);
    assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, data: result })) <= 262144);
    return result;
  } finally {
    assert.equal(h.jiraCalls(), jiraBefore);
    if (!options.concurrent) {
      assert.deepEqual(snapshot(h), before);
      assert.deepEqual(mutations(h.storage.faults.calls), []);
    }
  }
}
// Fault injection is below real repositories: keep the actual query/partition/limit, then alter
// only the modeled provider response. No service result is replaced and no SDK guarantees are added.
function transport(h, effect) {
  return {
    entity(name) {
      const entity = h.storage.entity(name);
      return {
        ...entity,
        query() {
          const query = entity.query();
          return {
            index(index, options) {
              const builder = query.index(index, options);
              const getMany = builder.getMany;
              builder.getMany = async () =>
                effect({
                  entity: name,
                  index,
                  partition: options.partition,
                  page: await getMany(),
                });
              return builder;
            },
          };
        },
      };
    },
  };
}
const genericFailure = (e) => {
  assert.equal(e.code, 'INTERNAL_ERROR');
  assert.equal(e.message, 'The deletion inventory could not be verified.');
  return true;
};
function privateSafe(result, h) {
  const serialized = JSON.stringify(result);
  for (const key of [
    ...CREATION_FIELDS,
    'fingerprint',
    'resultCommitment',
    'resultParticipation',
    'actorAccountId',
    'accountId',
    'confirmedByAccountId',
    'completionNote',
    'title',
    'evidenceWorkLinkId',
    'scope-canary',
    'note-canary',
    'OPS-1',
    'private-error-canary',
  ])
    assert.ok(!serialized.includes(key), key);
  for (const entity of [COMMITMENT_ENTITY, AUDIT_ENTITY, PARTICIPANT_ENTITY])
    for (const value of h.storage.entities.get(entity).values())
      if (value.creationToken) assert.ok(!serialized.includes(value.creationToken));
}

test('C1 / EG01-46-01/06/19: actual approved decision, consent, independent review, freeze and inventory', async () => {
  const h = await inventoryJourney();
  const exportBefore = data(await h.exports.exportDecision(h.request({ decisionId: h.parent.id })));
  await h.create({ title: 'scope-canary' });
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
  data(
    await h.call('actOnDecisionCommitment', { action: 'submit', completionNote: 'note-canary' }),
  );
  error(await h.call('actOnDecisionCommitment', { action: 'accept-completion' }), 'FORBIDDEN');
  await enroll(h, 'reviewer', 'reviewer');
  data(
    await h.call(
      'manageCommitmentParticipation',
      { action: 'accept-review', role: 'reviewer' },
      'reviewer',
    ),
  );
  const reviewed = h.command(
    'actOnDecisionCommitment',
    { action: 'accept-completion' },
    'reviewer',
  );
  data(await h.c.actOnDecisionCommitment(reviewed));
  assert.equal(h.child().status, 'fulfilled');
  assert.deepEqual(
    data(await h.exports.exportDecision(h.request({ decisionId: h.parent.id }))),
    exportBefore,
  );
  await h.freeze();
  const plan = await observe(h);
  for (const name of [
    'auditEvents',
    'activeWorkLinks',
    'removedWorkLinks',
    'reservedMutations',
    'completedMutations',
    'commitments',
    'commitmentAuditEvents',
    'commitmentMutations',
    'commitmentParticipants',
  ])
    assert.ok(Object.hasOwn(plan.dependencies, name), name);
  assert.equal(plan.observedCounts.commitments, 1);
  assert.equal(plan.observedCounts.commitmentAuditEvents, committed(h, AUDIT_ENTITY).length);
  assert.equal(
    plan.observedCounts.completedCommitmentMutations,
    h.storage.entities.get(MUTATION_ENTITY).size,
  );
  assert.equal(plan.observedCounts.commitmentParticipants, 2);
  privateSafe(plan, h);
  const frozen = snapshot(h);
  h.storage.faults.calls.length = 0;
  assert.equal(data(await h.c.actOnDecisionCommitment(reviewed)).historical, true);
  assert.deepEqual(snapshot(h), frozen);
  assert.deepEqual(mutations(h.storage.faults.calls), []);
});

for (const order of ['child-first', 'freeze-first'])
  test(`C2 / EG01-46-15: ${order} real competing lifecycle and deletion transactions`, async () => {
    const h = await inventoryJourney();
    await h.create();
    const req = h.command('actOnDecisionCommitment', { action: 'accept' });
    const initial = structuredClone(h.child());
    const events = committed(h, AUDIT_ENTITY).length;
    let competing;
    if (order === 'child-first') {
      h.storage.beforeTransactionExecute = async () => {
        competing = await h.c.actOnDecisionCommitment(req);
      };
      await h.freeze();
      data(competing);
      assert.equal(h.child().status, 'open');
      assert.equal(h.child().version, initial.version + 1);
      assert.equal(receipt(h, req).state, 'completed');
      assert.equal(committed(h, AUDIT_ENTITY).length, events + 1);
    } else {
      h.storage.beforeTransactionExecute = async () => {
        await h.freeze();
      };
      competing = await h.c.actOnDecisionCommitment(req);
      assert.equal(competing.ok, false);
      assert.deepEqual(h.child(), initial);
      assert.equal(receipt(h, req).state, 'reserved');
      assert.equal(committed(h, AUDIT_ENTITY).length, events);
      assert.equal(
        [...h.storage.entities.get(AUDIT_ENTITY).values()].filter(
          (v) => v.creationState === 'reserved',
        ).length,
        1,
      );
    }
    assert.equal(h.parentValue().deletionState, 'requested');
    const plan = await observe(h);
    assert.equal(plan.dependencies.commitments.values[0].version, h.child().version);
    const frozen = snapshot(h);
    const replay = await h.c.actOnDecisionCommitment(req);
    if (order === 'child-first') assert.equal(data(replay).historical, true);
    else error(replay, 'DELETION_PENDING');
    assert.deepEqual(snapshot(h), frozen);
  });

for (const stage of [
  'receipt',
  'commitment',
  'participant',
  'audit',
  'final-before',
  'final-after',
])
  test(`C3 / EG01-46-07/17: ${stage} interruption, real B01 recovery and frozen history`, async () => {
    const h = await inventoryJourney();
    const req = h.createRequest();
    const entity = {
      receipt: MUTATION_ENTITY,
      commitment: COMMITMENT_ENTITY,
      participant: PARTICIPANT_ENTITY,
      audit: AUDIT_ENTITY,
    }[stage];
    h.storage.faults.add(
      stage === 'final-before'
        ? 'transaction.before'
        : stage === 'final-after'
          ? 'transaction.after'
          : 'reservation.after',
      Error('private-error-canary'),
      entity ? (c) => c.entity === entity : () => true,
    );
    const attempted = await h.b.createDecisionCommitment(req);
    assert.equal(h.storage.faults.pending, 0);
    if (stage === 'final-after') {
      assert.equal(data(attempted).historical, true);
      assert.equal(committed(h, COMMITMENT_ENTITY).length, 1);
    } else {
      assert.equal(attempted.ok, false);
      assert.equal(committed(h, COMMITMENT_ENTITY).length, 0);
      assert.equal(committed(h, AUDIT_ENTITY).length, 0);
    }
    const ownership = structuredClone(receipt(h, req));
    const afterInterruption = snapshot(h);
    // Equivalent explicit recovery only, while the original parent version is still current.
    const recovered = data(await h.b.createDecisionCommitment(req));
    h.id = recovered.commitment.id;
    assert.equal(receipt(h, req).creationToken, ownership.creationToken);
    assert.equal(receipt(h, req).fingerprint, ownership.fingerprint);
    assert.equal(committed(h, AUDIT_ENTITY).length, 1);
    assert.equal(committed(h, PARTICIPANT_ENTITY).length, 1);
    assert.ok(afterInterruption.get(MUTATION_ENTITY).size > 0);
    await h.freeze();
    const plan = await observe(h);
    assert.ok(plan.limitations.includes('raw-unindexed-records-unverified'));
    const frozen = snapshot(h);
    h.storage.faults.calls.length = 0;
    assert.equal(data(await h.b.createDecisionCommitment(req)).historical, true);
    assert.deepEqual(snapshot(h), frozen);
    assert.deepEqual(mutations(h.storage.faults.calls), []);
    assert.equal(
      h.logs.some((v) => JSON.stringify(v).includes('private-error-canary')),
      false,
    );
  });

for (const interruption of [COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY])
  test(`C3 / EG01-46-07/17/18/20: ${interruption} abandoned claims never expire, transfer or rebase`, async () => {
    const h = await inventoryJourney();
    const req = h.createRequest();
    h.storage.faults.add('reservation.after', Error('lost-ack'), (c) => c.entity === interruption);
    assert.equal((await h.b.createDecisionCommitment(req)).ok, false);
    const originalClaims = structuredClone(h.storage.entities);
    await h.freeze();
    const frozen = snapshot(h);
    error(await h.b.createDecisionCommitment(req), 'DELETION_PENDING');
    assert.deepEqual(snapshot(h), frozen);
    const plan = await observe(h);
    assert.equal(plan.dependencies.commitments.values.length, 0);
    assert.equal(plan.observedCounts.reservedCommitmentMutations, 1);
    assert.ok(plan.limitations.includes('raw-unindexed-records-unverified'));
    h.advance(10 * 365 * 24 * 60 * 60 * 1000);
    await h.unfreeze();
    const unfrozen = snapshot(h);
    error(await h.b.createDecisionCommitment(req), 'CONFLICT');
    assert.deepEqual(snapshot(h), unfrozen);
    const forged = structuredClone(req);
    forged.context.accountId = 'intruder';
    assert.equal((await h.b.createDecisionCommitment(forged)).ok, false);
    assert.deepEqual(snapshot(h), unfrozen);
    for (const entity of [COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY, MUTATION_ENTITY])
      assert.deepEqual(h.storage.entities.get(entity), originalClaims.get(entity));
    assert.equal(
      await h.commitments.getCommitment(h.installation, receipt(h, req).commitmentId),
      undefined,
    );
  });

for (const drift of ['cancel-rerequest', 'version', 'metadata', 'disappearance'])
  test(`C2/C4 / EG01-46-16: ${drift} during actual indexed observation`, async () => {
    const h = await inventoryJourney();
    await h.create();
    await h.freeze();
    const first = h.parentValue().version;
    const externalCalls = new Set();
    h.storage.faults.add(
      'page',
      async () => {
        if (drift === 'cancel-rerequest') {
          const start = h.storage.faults.calls.length;
          h.advance();
          await h.unfreeze();
          h.advance();
          await h.freeze();
          for (const call of h.storage.faults.calls.slice(start)) externalCalls.add(call);
        } else if (drift === 'version') h.parentValue().version++;
        else if (drift === 'metadata') h.parentValue().deletionRequestedByAccountId = 'another';
        else h.storage.entities.get(DECISION_ENTITY).delete(h.parent.id);
      },
      (c) => c.entity === COMMITMENT_ENTITY,
    );
    const plan = await observe(h, { concurrent: true, externalCalls });
    assert.equal(plan.parentDrift, true);
    assert.ok(plan.blockers.includes('parent-drift'));
    if (drift === 'cancel-rerequest') {
      assert.equal(h.parentValue().deletionState, 'requested');
      assert.equal(h.parentValue().version, first + 2);
      assert.notEqual(h.parentValue().deletionRequestedAt, '2026-11-17T08:00:00.000Z');
    }
    if (drift !== 'cancel-rerequest') assert.equal(mutations(h.storage.faults.calls).length, 0);
  });

for (const status of ['archived', 'superseded'])
  test(`C4 / EG01-46-19/20: real ${status} resolution, unverified closure and frozen observation`, async () => {
    const h = await inventoryJourney();
    await h.create();
    if (status === 'superseded') {
      const successor = await h.approvedParent('Successor');
      await h.transition(status, { successorDecisionId: successor.id });
    } else await h.transition(status);
    const before = snapshot(h);
    error(await h.b.createDecisionCommitment(h.createRequest()), 'VALIDATION_ERROR');
    assert.deepEqual(snapshot(h), before);
    data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
    data(
      await h.call('actOnDecisionCommitment', { action: 'submit', completionNote: 'note-canary' }),
    );
    data(
      await h.call('actOnDecisionCommitment', {
        action: 'cancel',
        reason: 'Explicit unverified closure',
        cancellationDisposition: 'unverified-closure',
      }),
    );
    assert.equal(h.child().status, 'cancelled');
    assert.equal(h.child().reviewedByAccountId, undefined);
    assert.equal((await h.progress()).observedRatio, null);
    await h.freeze();
    const plan = await observe(h);
    assert.equal(plan.decision.status, status);
    assert.equal(plan.dependencies.commitments.values[0].status, 'cancelled');
    privateSafe(plan, h);
  });

test('C4 / EG01-46-09/19: reassignment requires fresh consent and inventory reports the current cycle', async () => {
  const h = await inventoryJourney();
  await h.create();
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
  await enroll(h, 'next-assignee', 'assignee');
  const originalCycle = h.part('next-assignee', 'assignee').consentCycle;
  data(
    await h.call('actOnDecisionCommitment', {
      action: 'reassign',
      assigneeAccountId: 'next-assignee',
      reason: 'Explicit handoff',
    }),
  );
  assert.equal(h.part('next-assignee', 'assignee').consentCycle, originalCycle + 1);
  const before = snapshot(h);
  assert.equal(
    (await h.call('actOnDecisionCommitment', { action: 'submit', completionNote: 'old actor' })).ok,
    false,
  );
  assert.deepEqual(snapshot(h), before);
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }, 'next-assignee'));
  await h.freeze();
  const plan = await observe(h);
  const p = plan.dependencies.commitmentParticipants[h.id].values.find(
    (v) => v.id === stableId('commitmentparticipant', h.id, 'next-assignee', 'assignee'),
  );
  assert.ok(p);
  assert.equal(p.state, 'accepted');
  assert.equal(p.consentCycle, originalCycle + 1);
});

test('C4/C7 / EG01-46-09/12: four actual children, three selected pages, omitted participants never absence', async () => {
  const h = await inventoryJourney();
  const children = [];
  for (let n = 0; n < 4; n++) {
    await h.create();
    children.push(h.id);
  }
  await h.freeze();
  const plan = await observe(h, { input: { limit: 50 } });
  assert.equal(plan.dependencies.commitments.values.length, 4);
  assert.equal(plan.selectedChildren.length, 3);
  assert.equal(plan.participantChildrenOmitted, true);
  assert.equal(plan.limits.storageReads, 14);
  const omitted = children.find((id) => !plan.selectedChildren.includes(id));
  assert.ok(omitted);
  assert.ok(!Object.hasOwn(plan.dependencies.commitmentParticipants, omitted));
  assert.equal(
    h.storage.faults.calls.filter(
      (c) => c.stage === 'page' && c.context.entity === PARTICIPANT_ENTITY,
    ).length,
    3,
  );
});

for (const failure of [
  'missing-index',
  'rejected-read',
  'malformed-envelope',
  'invalid-cursor',
  'empty-cursor',
  'stale-index',
  'malformed-record',
  'indexed-placeholder',
  'duplicate',
  'cross-parent',
  'wrong-child',
])
  test(`C5 / EG01-46-05/08/10/11/15: ${failure} below actual repository adapters`, async () => {
    const h = await inventoryJourney();
    await h.create();
    await h.freeze();
    const original = structuredClone(h.child());
    let injected = 0;
    const storage = transport(h, ({ entity, page }) => {
      if (entity !== (failure === 'wrong-child' ? PARTICIPANT_ENTITY : COMMITMENT_ENTITY))
        return page;
      injected++;
      if (failure === 'missing-index') throw Error('private-error-canary missing index');
      if (failure === 'malformed-envelope') return { results: null };
      if (failure === 'invalid-cursor') return { ...page, nextCursor: 'bad\nprivate-error-canary' };
      if (failure === 'empty-cursor') return { results: [], nextCursor: 'opaque-original-token' };
      if (failure === 'stale-index') return { results: [] };
      const row = structuredClone(page.results[0]);
      if (failure === 'malformed-record') row.value.version = undefined;
      if (failure === 'indexed-placeholder')
        row.value = Object.fromEntries(
          CREATION_FIELDS.map((k) => [k, k === 'creationState' ? 'reserved' : original[k]]),
        );
      if (failure === 'duplicate')
        return {
          ...page,
          results: [
            row,
            { ...structuredClone(row), value: { ...row.value, version: row.value.version + 1 } },
          ],
        };
      if (failure === 'cross-parent')
        row.value.decisionId = 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      if (failure === 'wrong-child')
        row.value.commitmentId = 'commitment_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
      return { ...page, results: [row] };
    });
    if (failure === 'rejected-read') h.storage.faults.add('read', Error('private-error-canary'));
    if (
      ['missing-index', 'rejected-read', 'malformed-envelope', 'invalid-cursor'].includes(failure)
    ) {
      await assert.rejects(observe(h, { storage }), genericFailure);
      if (failure !== 'rejected-read') assert.equal(injected, 1);
    } else {
      const plan = await observe(h, { storage });
      assert.equal(injected, 1);
      privateSafe(plan, h);
      if (failure === 'empty-cursor') {
        assert.equal(plan.dependencies.commitments.nextCursor, 'opaque-original-token');
        assert.equal(plan.dependencies.commitments.truncated, true);
      } else if (failure === 'stale-index') {
        assert.equal(plan.dependencies.commitments.values.length, 0);
        assert.equal(h.child().creationState, 'committed');
        assert.ok(plan.limitations.includes('index-consistency-unverified'));
      } else
        assert.ok(
          plan.blockers.some((v) =>
            [
              'association-mismatch',
              'invalid-dependency-candidates',
              'unverified-reservation',
              'inconsistent-dependency',
            ].includes(v),
          ),
        );
    }
  });

for (const auth of ['denied', 'false', 'role-spoof', 'account-spoof'])
  test(`C6 / EG01-46-02/14: ${auth} cannot read through actual adapters`, async () => {
    const h = await inventoryJourney();
    await h.create();
    await h.freeze();
    const input =
      auth === 'role-spoof'
        ? { role: 'admin' }
        : auth === 'account-spoof'
          ? { accountId: 'local-test-admin' }
          : {};
    const authorize = () => {
      assert.equal(h.storage.faults.calls.length, 0);
      if (auth === 'false') return false;
      throw new DecisionError('FORBIDDEN', 'not admin');
    };
    await assert.rejects(observe(h, { authorize, input }), (e) =>
      ['FORBIDDEN', 'VALIDATION_ERROR'].includes(e.code),
    );
    assert.equal(h.storage.faults.calls.length, 0);
  });

test('C6 / EG01-46-14/18: equal deterministic keys in installation-scoped adapters never cross-read', async () => {
  const a = await inventoryJourney({ installation: 'installation-a' });
  const b = await inventoryJourney({ installation: 'installation-b' });
  await a.create({ title: 'namespace-a' });
  await b.create({ title: 'namespace-b' });
  assert.equal(a.id, b.id);
  assert.equal(a.parent.id, b.parent.id);
  await a.freeze();
  await b.freeze();
  b.storage.entities.get(COMMITMENT_ENTITY).delete(b.id);
  const foreignCursor = await new ForgeCommitmentInventory({
    storage: a.storage,
  }).listDecisionCommitmentCandidates(a.installation, a.parent.id, { limit: 1 });
  assert.equal(foreignCursor.values.length, 1);
  const planA = await observe(a);
  const planB = await observe(b);
  assert.equal(planA.dependencies.commitments.values.length, 1);
  assert.equal(planB.dependencies.commitments.values.length, 0);
  const known = await b.storage.entity(COMMITMENT_ENTITY).get(a.id);
  assert.equal(known, undefined);
  assert.ok(planB.limitations.includes('raw-unindexed-records-unverified'));
});

for (const mode of ['valid', 'caps', 'oversized'])
  test(`C7 / EG01-46-12/13: repeat ${mode} maximum materialization profile without raised budgets`, () => {
    const child = spawnSync(
      process.execPath,
      ['--max-old-space-size=128', 'tests/fixtures/eg01b-inventory-memory.mjs', mode],
      { encoding: 'utf8', maxBuffer: 1024 * 1024 },
    );
    assert.equal(child.status, 0, child.stderr);
    const measured = JSON.parse(child.stdout);
    assert.equal(measured.calls, 14);
    assert.equal(measured.pages, 12);
    assert.equal(measured.rows, 600);
    assert.ok(measured.resultBytes <= 262144);
    assert.ok(measured.maxRssBytes < 256 * 1024 * 1024);
    console.log(`EG01C_MEMORY ${JSON.stringify(measured)}`);
  });

test('C8 / EG01-46-19/20: original 53 IDs, private registration and schema remain compatibility gates', () => {
  const matrix = readFileSync('docs/archive/testing/M2.4-test-matrix.md', 'utf8');
  const ids = new Set([...matrix.matchAll(/\| (M24-\d\d)\s*\|/g)].map((m) => m[1]));
  assert.equal(ids.size, 53);
  const index = readFileSync('src/index.js', 'utf8');
  assert.equal(index.includes('planDecisionDeletion'), false);
  assert.equal(index.includes('ForgeCommitmentInventory'), false);
  const manifest = readFileSync('manifest.yml', 'utf8');
  assert.equal((manifest.match(/^ {6}- name: /gm) ?? []).length, 20);
});

test('C3 / EG01-46-17: completed lifecycle replay interleaved with planning adds only reads', async () => {
  const h = await inventoryJourney();
  await h.create();
  const req = h.command('actOnDecisionCommitment', { action: 'accept' });
  data(await h.c.actOnDecisionCommitment(req));
  await h.freeze();
  const externalCalls = new Set();
  let replay;
  h.storage.faults.add(
    'page',
    async () => {
      const start = h.storage.faults.calls.length;
      replay = data(await h.c.actOnDecisionCommitment(req));
      for (const call of h.storage.faults.calls.slice(start)) externalCalls.add(call);
    },
    (c) => c.entity === COMMITMENT_ENTITY,
  );
  const plan = await observe(h, { externalCalls });
  assert.equal(replay.historical, true);
  assert.ok(externalCalls.size > 0);
  assert.ok([...externalCalls].every((c) => c.stage === 'read'));
  assert.equal(plan.dependencies.commitments.values[0].version, 2);
});

test('C3 / EG01-46-17: interrupted lifecycle receipt cannot resume after actual freeze cancellation', async () => {
  const h = await inventoryJourney();
  await h.create();
  const req = h.command('actOnDecisionCommitment', { action: 'accept' });
  const childBefore = structuredClone(h.child());
  h.storage.faults.add('transaction.before', Error('uncertain finalization'));
  assert.equal((await h.c.actOnDecisionCommitment(req)).ok, false);
  assert.equal(receipt(h, req).state, 'reserved');
  await h.freeze();
  let before = snapshot(h);
  error(await h.c.actOnDecisionCommitment(req), 'DELETION_PENDING');
  assert.deepEqual(snapshot(h), before);
  await observe(h);
  await h.unfreeze();
  before = snapshot(h);
  error(await h.c.actOnDecisionCommitment(req), 'CONFLICT');
  assert.deepEqual(snapshot(h), before);
  assert.deepEqual(h.child(), childBefore);
  assert.equal(committed(h, AUDIT_ENTITY).length, 1);
});

test('C6 / EG01-46-14: foreign cursor text cannot select another installation namespace', async () => {
  const a = await inventoryJourney({ installation: 'a' });
  const b = await inventoryJourney({ installation: 'b' });
  for (let n = 0; n < 3; n++) {
    await a.create();
    await b.create();
  }
  const inventoryA = new ForgeCommitmentInventory({ storage: a.storage });
  const inventoryB = new ForgeCommitmentInventory({ storage: b.storage });
  const first = await inventoryA.listDecisionCommitmentCandidates(a.installation, a.parent.id, {
    limit: 1,
  });
  assert.ok(first.nextCursor);
  // Fake cursors are offsets, unlike opaque Forge cursors: transport acceptance here proves only
  // that storage remains bound to b. It does not prove real cross-namespace cursor validity.
  const next = await inventoryB.listDecisionCommitmentCandidates(b.installation, b.parent.id, {
    limit: 1,
    cursor: first.nextCursor,
  });
  assert.equal(next.values.length, 1);
  for (const row of next.values) {
    assert.deepEqual(row.value, b.storage.entities.get(COMMITMENT_ENTITY).get(row.key));
    assert.notEqual(
      row.value.creationToken,
      a.storage.entities.get(COMMITMENT_ENTITY).get(row.key).creationToken,
    );
  }
  await b.freeze();
  await assert.rejects(
    observe(b, { input: { installationId: 'a' } }),
    (e) => e.code === 'VALIDATION_ERROR',
  );
  assert.equal(b.storage.faults.calls.length, 0);
});

test('C1/C8 / EG01-46-01/19: actual active/removed work links and reserved/completed legacy receipts survive inventory', async () => {
  const h = await inventoryJourney();
  const link = data(
    await h.links.createWorkLink(
      h.request({
        decisionId: h.parent.id,
        jiraIssue: 'OPS-1',
        relationshipIntent: 'implements',
        clientRequestId: h.uuid(),
      }),
    ),
  ).link;
  await h.create({ evidenceWorkLinkId: link.id });
  h.storage.faults.add('transaction.before', Error('local interrupted removal'));
  assert.equal(
    (
      await h.links.removeWorkLink(
        h.request({
          decisionId: h.parent.id,
          workLinkId: link.id,
          expectedVersion: link.version,
          clientRequestId: h.uuid(),
        }),
      )
    ).ok,
    false,
  );
  await h.freeze();
  const active = await observe(h);
  assert.equal(active.dependencies.activeWorkLinks.values.length, 1);
  assert.equal(active.dependencies.removedWorkLinks.values.length, 0);
  assert.ok(active.dependencies.reservedMutations.values.length > 0);
  assert.ok(active.dependencies.completedMutations.values.length > 0);
  assert.ok(active.dependencies.auditEvents.values.length > 0);
  privateSafe(active, h);
  await h.unfreeze();
  data(
    await h.links.removeWorkLink(
      h.request({
        decisionId: h.parent.id,
        workLinkId: link.id,
        expectedVersion: link.version,
        clientRequestId: h.uuid(),
      }),
    ),
  );
  await h.freeze();
  const removed = await observe(h);
  assert.equal(removed.dependencies.activeWorkLinks.values.length, 0);
  assert.equal(removed.dependencies.removedWorkLinks.values.length, 1);
  assert.ok(removed.dependencies.reservedMutations.values.length > 0);
  privateSafe(removed, h);
});

test('C8 / EG01-46-20: absent retention/erasure/manager recovery authority never becomes deletion eligibility', async () => {
  const h = await inventoryJourney();
  await h.create();
  await h.freeze();
  const before = snapshot(h);
  error(
    await h.decisions.cancelDecisionDeletion(
      h.request(
        {
          decisionId: h.parent.id,
          expectedVersion: h.parentValue().version,
          clientRequestId: h.uuid(),
        },
        'non-manager',
      ),
    ),
    'FORBIDDEN',
  );
  assert.equal(
    (
      await h.c.actOnDecisionCommitment(
        h.command('actOnDecisionCommitment', {
          action: 'erase',
          reason: 'account-erasure request',
        }),
      )
    ).ok,
    false,
  );
  assert.deepEqual(snapshot(h), before);
  const plan = await observe(h);
  assert.ok(plan.limitations.includes('retention-policy-unresolved'));
  for (const flag of [
    'retentionDays',
    'legalHold',
    'eraseAccount',
    'managerOverride',
    'installationRecovery',
  ]) {
    await assert.rejects(
      observe(h, { input: { [flag]: true } }),
      (e) => e.code === 'VALIDATION_ERROR',
    );
    assert.equal(h.storage.faults.calls.length, 0);
  }
  // This checks no invented policy/override path; uninstall, legal holds and lawful erasure are
  // unimplemented external/policy processes, not simulated live acceptance in this test.
});
