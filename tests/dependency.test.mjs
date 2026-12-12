import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { ok } from './helpers/case-harness.mjs';
import { MARKER, PROOF, validProof } from '../src/dependencies/metadata.mjs';
import { MEMBER, memberId } from '../src/dependencies/records.mjs';
test('multiple workspaces enroll exact authoritative member with private marker and unchanged public child version', async () => {
  const h = await dependencyHarness(),
    a = await h.newWorkspace(),
    b = await h.newWorkspace('Another workspace'),
    child = await h.newChild();
  const before = structuredClone(h.child(child.id));
  ok(await h.enroll(a, child));
  assert.equal(h.child(child.id)[MARKER], a.id);
  assert.equal(h.child(child.id).version, before.version);
  assert.equal(h.child(child.id).updatedAt, before.updatedAt);
  assert.notEqual(a.id, b.id);
  assert.equal((await h.enroll(b, child)).ok, false);
  assert.equal(
    h.storage.entities.get(MEMBER).get(memberId('installation-a', child.id)).workspaceId,
    a.id,
  );
  const publicRead = ok(
    await h.commitments.getDecisionCommitment(
      h.request({ decisionId: h.parent.id, commitmentId: child.id }),
    ),
  );
  assert.ok(!JSON.stringify(publicRead).includes(MARKER));
});
test('ordinary lifecycle writers preserve marker and condition its absence/presence against enrollment races', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    child = await h.newChild();
  const { createCommitmentLifecycleService } =
    await import('../src/commitments/lifecycle-service.mjs');
  const { ForgeCommitmentLifecycleRepository } =
    await import('../src/commitments/lifecycle-repository.mjs');
  const service = createCommitmentLifecycleService({
    admission: h.admission,
    repository: new ForgeCommitmentLifecycleRepository({ storage: h.storage }),
    decisions: h.decisions,
    now: h.now,
  });
  const request = h.request({
    decisionId: h.parent.id,
    commitmentId: child.id,
    expectedDecisionVersion: 1,
    expectedVersion: 1,
    clientRequestId: h.uuid(),
    action: 'accept',
    expectedParticipationVersion: 1,
    expectedConsentCycle: 1,
  });
  h.storage.beforeTransactionExecute = () => {
    h.child(child.id)[MARKER] = w.id;
  };
  assert.equal((await service.actOnDecisionCommitment(request)).ok, false);
  assert.equal(h.child(child.id).status, 'assigned');
  delete h.child(child.id)[MARKER];
  ok(await h.enroll(w, child));
  ok(await service.actOnDecisionCommitment(request));
  assert.equal(h.child(child.id)[MARKER], w.id);
});
test('edge requires explicit manager approvals and full graph rejects direct/indirect cycles', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    a = await h.newChild(),
    b = await h.newChild(),
    c = await h.newChild();
  for (const child of [a, b, c]) ok(await h.enroll(w, child));
  assert.equal(
    (
      await h.edgeAct(w, 'propose', {
        prerequisiteId: a.id,
        dependentId: a.id,
        rationale: 'Invalid self dependency',
      })
    ).ok,
    false,
  );
  const first = await h.propose(w, a, b);
  assert.equal(
    (await h.edgeAct(w, 'activate', { edgeId: first().id, expectedEdgeVersion: first().version }))
      .ok,
    false,
  );
  ok(await h.edgeAct(w, 'approve', { edgeId: first().id, expectedEdgeVersion: first().version }));
  ok(await h.edgeAct(w, 'activate', { edgeId: first().id, expectedEdgeVersion: first().version }));
  assert.equal(
    (
      await h.edgeAct(w, 'propose', {
        prerequisiteId: a.id,
        dependentId: b.id,
        rationale: 'Duplicate active relationship',
      })
    ).ok,
    false,
  );
  await h.activate(w, b, c);
  const cycle = await h.propose(w, c, a);
  ok(await h.edgeAct(w, 'approve', { edgeId: cycle().id, expectedEdgeVersion: cycle().version }));
  const denied = await h.edgeAct(w, 'activate', {
    edgeId: cycle().id,
    expectedEdgeVersion: cycle().version,
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'DEPENDENCY_CYCLE');
  assert.equal(h.workspace(w.id).edges.length, 2);
});
test('four verified prerequisites enforce ordinary independent dependent fulfillment and later health', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    children = [];
  for (let n = 0; n < 5; n++) {
    const c = await h.newChild();
    children.push(c);
    ok(await h.enroll(w, c));
  }
  const dependent = children[4];
  for (const c of children.slice(0, 4)) await h.activate(w, c, dependent);
  // Every prerequisite is fulfilled through real assignee/reviewer policy,never seeded status.
  for (const c of children.slice(0, 4)) {
    await h.fulfill(c.id);
    assert.equal(validProof({ ...h.child(c.id), id: c.id }), true);
  }
  await h.fulfill(dependent.id);
  assert.equal(h.child(dependent.id).status, 'fulfilled');
  assert.ok(h.child(dependent.id)[PROOF]);
  let observation = ok(
    await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })),
  );
  assert.equal(
    observation.health.find((v) => v.commitmentId === dependent.id).state,
    'fulfilled-historically',
  );
  ok(
    await h.childAct(children[0].id, 'reopen', 'manager', {
      reason: 'Changed prerequisite requires reassessment',
    }),
  );
  observation = ok(await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })));
  assert.equal(
    observation.health.find((v) => v.commitmentId === dependent.id).state,
    'reassessment-needed',
  );
  assert.equal(h.child(dependent.id).status, 'fulfilled');
});

test('blocked or cancelled prerequisite cannot pass independent fulfillment', async () => {
  for (const cancelled of [false, true]) {
    const h = await dependencyHarness(),
      w = await h.newWorkspace(),
      a = await h.newChild(),
      b = await h.newChild();
    for (const c of [a, b]) ok(await h.enroll(w, c));
    await h.activate(w, a, b);
    if (cancelled)
      ok(
        await h.childAct(a.id, 'cancel', 'manager', {
          reason: 'Prerequisite cancelled',
          cancellationDisposition: 'ordinary',
        }),
      );
    let denied = false;
    try {
      await h.fulfill(b.id);
    } catch {
      denied = true;
    }
    assert.equal(denied, true);
    assert.equal(h.child(b.id).status, 'submitted');
    assert.equal(h.child(b.id)[PROOF], undefined);
  }
});
test('concurrent enrollment into conflicting workspaces claims one actual key', async () => {
  const h = await dependencyHarness(),
    a = await h.newWorkspace(),
    b = await h.newWorkspace('Independent'),
    c = await h.newChild();
  const result = await Promise.all([h.enroll(a, c), h.enroll(b, c)]);
  assert.equal(result.filter((r) => r.ok).length, 1);
  assert.equal(h.storage.entities.get(MEMBER).size, 1);
  assert.ok([a.id, b.id].includes(h.child(c.id)[MARKER]));
});
test('stale approvals and foreign workspace nodes cannot activate', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    other = await h.newWorkspace('Other'),
    a = await h.newChild(),
    b = await h.newChild();
  ok(await h.enroll(w, a));
  ok(await h.enroll(other, b));
  assert.equal(
    (
      await h.edgeAct(w, 'propose', {
        prerequisiteId: a.id,
        dependentId: b.id,
        rationale: 'Cross workspace attempt',
      })
    ).ok,
    false,
  );
  const c = await h.newChild();
  ok(await h.enroll(w, c));
  const e = await h.propose(w, a, c);
  ok(await h.edgeAct(w, 'approve', { edgeId: e().id, expectedEdgeVersion: e().version }));
  ok(await h.childAct(a.id, 'accept'));
  assert.equal(
    (await h.edgeAct(w, 'activate', { edgeId: e().id, expectedEdgeVersion: e().version })).ok,
    false,
  );
});
test('workspace cycle and capacity validation is full bounded direct graph', async () => {
  const { workspaceShape } = await import('../src/dependencies/records.mjs');
  const h = await dependencyHarness(),
    w = await h.newWorkspace();
  const nodes = Array.from({ length: 32 }, (_, n) => ({
    commitmentId: 'commitment_' + n.toString(16).padStart(32, '0'),
    decisionId: h.parent.id,
  }));
  const graph = { ...w, nodes };
  workspaceShape(graph);
  assert.throws(() =>
    workspaceShape({
      ...graph,
      nodes: [...nodes, { commitmentId: 'commitment_' + 'f'.repeat(32), decisionId: h.parent.id }],
    }),
  );
  assert.throws(() =>
    workspaceShape({
      ...graph,
      nodes: nodes.map((n, i) => ({ ...n, decisionId: 'decision_' + String(i % 7).repeat(32) })),
    }),
  );
  const edges = nodes.slice(0, 5).map((n, i) => ({
    edgeId: 'dependencyedge_' + String(i).repeat(32),
    prerequisiteId: n.commitmentId,
    dependentId: nodes[10].commitmentId,
  }));
  assert.throws(() => workspaceShape({ ...graph, edges }));
});
test('all dependency resolver methods default deny before storage callbacks', async () => {
  const { createDependencyService } = await import('../src/dependencies/service.mjs');
  let calls = 0;
  const d = new Proxy(
    {},
    {
      get: () => () => {
        calls++;
        throw new Error('private');
      },
    },
  );
  const service = createDependencyService({ repository: d, decisions: d });
  for (const method of [
    'createDependencyWorkspace',
    'listDependencyWorkspaces',
    'getDependencyWorkspace',
    'enrollDependencyCommitment',
    'mutateDependencyEdge',
    'listDependencyHistory',
  ])
    assert.equal((await service[method]({ payload: {} })).ok, false);
  assert.equal(calls, 0);
});
test('maximum four-prerequisite fulfillment measures20 distinct SDK operations with actual independent proofs', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    dependent = await h.newChild(),
    prerequisites = [];
  ok(await h.enroll(w, dependent));
  for (let i = 0; i < 4; i++) {
    const parent = ok(
      await h.decisionService.createDecision(
        h.request({
          clientRequestId: h.uuid(),
          title: `Prerequisite parent ${i}`,
          description: 'Authored prerequisite parent',
          rationale: 'Independent work authority',
        }),
      ),
    ).decision;
    const c = await h.newChild(parent.id);
    prerequisites.push(c);
    ok(
      await h.dependencies.enrollDependencyCommitment(
        h.request({
          decisionId: parent.id,
          expectedDecisionVersion: 1,
          clientRequestId: h.uuid(),
          workspaceId: w.id,
          expectedVersion: h.workspace(w.id).version,
          commitmentId: c.id,
          expectedCommitmentVersion: c.version,
        }),
      ),
    );
    await h.fulfill(c.id);
    await h.activate(w, c, dependent);
  }
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const sdk = instrumentCaseSdk(h.storage);
  let observed;
  const sdkSnapshots = [];
  const original = h.storage.transact.bind(h.storage);
  h.storage.transact = () => {
    const builder = original(),
      ops = [];
    const tx = {
      set: (key, value, entity, ...options) => {
        assert.equal(options.length, 0);
        ops.push({
          key,
          value,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.set(key, value, entity);
        return tx;
      },
      check: (key, entity) => {
        ops.push({
          key,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.check(key, entity);
        return tx;
      },
      execute: () => {
        sdkSnapshots.push({ ...sdk });
        if (ops.some((o) => o.value?.status === 'fulfilled'))
          observed = {
            set: ops.filter((o) => Object.hasOwn(o, 'value')),
            check: ops.filter((o) => !Object.hasOwn(o, 'value')),
          };
        return builder.execute();
      },
    };
    return tx;
  };
  await h.fulfill(dependent.id, h.candidate().evidenceRef.workLinkId);
  const all = [...observed.set, ...observed.check];
  assert.equal(all.length, 20);
  assert.equal(new Set(all.map((o) => o.entityName + ':' + o.key)).size, 20);
  const { Buffer } = await import('node:buffer');
  const size = Buffer.byteLength(JSON.stringify(observed));
  assert.ok(size <= 524288);
  assert.equal(observed.set.length, 3);
  assert.equal(observed.check.length, 17);
  assert.ok(all.some((o) => o.entityName === 'impactledger-dependency-workspace'));
  assert.equal(all.filter((o) => o.entityName === 'impactledger-dependency-membership').length, 5);
  assert.equal(all.filter((o) => o.entityName === 'impactledger-decision').length, 5);
  const fulfillmentSdk = Object.fromEntries(
    Object.entries(sdkSnapshots.at(-1)).map(([key, value]) => [
      key,
      value - (sdkSnapshots.at(-2)?.[key] ?? 0),
    ]),
  );
  assert.equal(fulfillmentSdk.gets, 20);
  assert.equal(fulfillmentSdk.claimAttempts, 2);
  assert.equal(fulfillmentSdk.transactionSets, 3);
  assert.equal(fulfillmentSdk.transactionChecks, 17);
  const measurement = {
    fictionalLocalFixture: true,
    workflowSdk: sdk,
    fulfillmentSdk,
    totalTransactionItems: all.length,
    transactionBytes: size,
    keys: all.map((o) => ({
      entity: o.entityName,
      key: o.key,
      operation: Object.hasOwn(o, 'value') ? 'set' : 'check',
      conditionProperties: Object.values(o.conditions)
        .flat()
        .map((c) => c.property),
    })),
  };
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/maximum-fulfillment-ledger.json',
      JSON.stringify(measurement, null, 2) + '\n',
    ),
  );
  console.log(
    'Maximum dependency-aware fulfillment',
    JSON.stringify({ items: all.length, bytes: size }),
  );
});
test('cross-installation lookup is denied and independently managed endpoints must both approve', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    a = await h.newChild();
  ok(await h.enroll(w, a));
  const parent = ok(
    await h.decisionService.createDecision(
      h.request(
        {
          clientRequestId: h.uuid(),
          title: 'Independently managed decision',
          description: 'Another authorized manager',
          rationale: 'Bilateral authority',
        },
        'other-manager',
      ),
    ),
  ).decision;
  const b = ok(
    await h.commitments.createDecisionCommitment(
      h.request(
        {
          decisionId: parent.id,
          expectedDecisionVersion: 1,
          clientRequestId: h.uuid(),
          title: 'Other team commitment',
          assigneeAccountId: 'other-manager',
        },
        'other-manager',
      ),
    ),
  ).commitment;
  ok(
    await h.dependencies.enrollDependencyCommitment(
      h.request(
        {
          decisionId: parent.id,
          expectedDecisionVersion: 1,
          clientRequestId: h.uuid(),
          workspaceId: w.id,
          expectedVersion: h.workspace(w.id).version,
          commitmentId: b.id,
          expectedCommitmentVersion: b.version,
        },
        'other-manager',
      ),
    ),
  );
  const e = await h.propose(w, a, b);
  ok(await h.edgeAct(w, 'approve', { edgeId: e().id, expectedEdgeVersion: e().version }));
  assert.deepEqual(e().approvals[0].roles, ['prerequisite']);
  assert.equal(
    (await h.edgeAct(w, 'activate', { edgeId: e().id, expectedEdgeVersion: e().version })).ok,
    false,
  );
  ok(
    await h.edgeAct(
      w,
      'approve',
      { edgeId: e().id, expectedEdgeVersion: e().version },
      'other-manager',
    ),
  );
  ok(await h.edgeAct(w, 'activate', { edgeId: e().id, expectedEdgeVersion: e().version }));
  const foreign = h.request({ workspaceId: w.id });
  foreign.context.installationId = 'foreign';
  assert.equal((await h.dependencies.getDependencyWorkspace(foreign)).error.code, 'NOT_FOUND');
  const listed = h.request({});
  listed.context.installationId = 'foreign';
  assert.equal(ok(await h.dependencies.listDependencyWorkspaces(listed)).values.length, 0);
});
test('concurrent opposite activations cannot create a cycle', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    a = await h.newChild(),
    b = await h.newChild();
  for (const c of [a, b]) ok(await h.enroll(w, c));
  const x = await h.propose(w, a, b),
    y = await h.propose(w, b, a);
  for (const e of [x, y])
    ok(await h.edgeAct(w, 'approve', { edgeId: e().id, expectedEdgeVersion: e().version }));
  h.storage.transactionBarrierSize = 2;
  const results = await Promise.all([
    h.edgeAct(w, 'activate', { edgeId: x().id, expectedEdgeVersion: x().version }),
    h.edgeAct(w, 'activate', { edgeId: y().id, expectedEdgeVersion: y().version }),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(h.workspace(w.id).edges.length, 1);
});
test('authorized removal is explicit and retains prior approvals and rationale', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    a = await h.newChild(),
    b = await h.newChild();
  for (const c of [a, b]) ok(await h.enroll(w, c));
  const e = await h.activate(w, a, b);
  ok(
    await h.edgeAct(w, 'propose-removal', {
      edgeId: e().id,
      expectedEdgeVersion: e().version,
      reason: 'Relationship no longer required',
    }),
  );
  assert.equal(
    (await h.edgeAct(w, 'remove', { edgeId: e().id, expectedEdgeVersion: e().version })).ok,
    false,
  );
  ok(await h.edgeAct(w, 'approve-removal', { edgeId: e().id, expectedEdgeVersion: e().version }));
  ok(await h.edgeAct(w, 'remove', { edgeId: e().id, expectedEdgeVersion: e().version }));
  assert.equal(e().state, 'removed');
  assert.equal(e().approvals.length, 1);
  assert.equal(h.workspace(w.id).edges.length, 0);
  assert.equal(h.child(a.id)[MARKER], w.id);
});
test('prerequisite reopen and concurrent edge removal cannot bypass dependent fulfillment', async () => {
  for (const race of ['reopen', 'remove']) {
    const h = await dependencyHarness(),
      w = await h.newWorkspace(),
      a = await h.newChild(),
      b = await h.newChild();
    for (const c of [a, b]) ok(await h.enroll(w, c));
    await h.fulfill(a.id);
    const e = await h.activate(w, a, b);
    h.storage.faults.add(
      'transaction.before',
      async () => {
        if (race === 'reopen')
          ok(
            await h.childAct(a.id, 'reopen', 'manager', {
              reason: 'Prerequisite changed during dependent verification',
            }),
          );
        else {
          ok(
            await h.edgeAct(w, 'propose-removal', {
              edgeId: e().id,
              expectedEdgeVersion: e().version,
              reason: 'Remove during verification',
            }),
          );
          ok(
            await h.edgeAct(w, 'approve-removal', {
              edgeId: e().id,
              expectedEdgeVersion: e().version,
            }),
          );
          ok(await h.edgeAct(w, 'remove', { edgeId: e().id, expectedEdgeVersion: e().version }));
        }
      },
      ({ operations }) => operations.some((o) => o.key === b.id && o.value?.status === 'fulfilled'),
    );
    let rejected = false;
    try {
      await h.fulfill(b.id);
    } catch {
      rejected = true;
    }
    assert.equal(rejected, true);
    assert.equal(h.child(b.id).status, 'submitted');
    assert.equal(h.child(b.id)[PROOF], undefined);
  }
});
test('enrollment and non-enrolled fulfillment race on private marker despite unchanged public version', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.newChild();
  h.storage.faults.add(
    'transaction.before',
    async () => {
      ok(await h.enroll(w, c));
    },
    ({ operations }) => operations.some((o) => o.key === c.id && o.value?.status === 'fulfilled'),
  );
  let rejected = false;
  try {
    await h.fulfill(c.id);
  } catch {
    rejected = true;
  }
  assert.equal(rejected, true);
  assert.equal(h.child(c.id).status, 'submitted');
  assert.equal(h.child(c.id)[MARKER], w.id);
});
test('enrollment loses to concurrent ordinary mutation and leaves no public false membership', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.newChild();
  h.storage.beforeTransactionExecute = async () => {
    ok(await h.childAct(c.id, 'accept'));
  };
  assert.equal((await h.enroll(w, c)).ok, false);
  assert.equal(h.child(c.id)[MARKER], undefined);
  assert.equal(h.child(c.id).status, 'open');
  assert.equal(h.workspace(w.id).nodes.length, 0);
  assert.equal([...h.storage.entities.get(MEMBER).values()][0].creationState, 'reserved');
});
test('owned interrupted membership and ambiguous final acknowledgement recover exactly;foreign claims survive', async () => {
  for (const fault of ['claim', 'ack', 'foreign']) {
    const h = await dependencyHarness(),
      w = await h.newWorkspace(),
      c = await h.newChild(),
      request = h.base(w, { commitmentId: c.id, expectedCommitmentVersion: c.version });
    if (fault === 'claim')
      h.storage.faults.add(
        'reservation.after',
        new Error('lost claim'),
        (v) => v.entity === MEMBER,
      );
    if (fault === 'ack') h.storage.faults.add('transaction.after', new Error('lost ack'));
    if (fault === 'foreign')
      h.storage.faults.add(
        'reservation.before',
        (v) => h.storage.entities.get(MEMBER).set(v.key, { foreign: 'unchanged' }),
        (v) => v.entity === MEMBER,
      );
    const first = await h.dependencies.enrollDependencyCommitment(request);
    if (fault === 'ack') assert.equal(first.ok, true);
    else assert.equal(first.ok, false);
    const again = await h.dependencies.enrollDependencyCommitment(request);
    if (fault === 'foreign') {
      assert.equal(again.ok, false);
      assert.deepEqual([...h.storage.entities.get(MEMBER).values()][0], { foreign: 'unchanged' });
      assert.equal(h.child(c.id)[MARKER], undefined);
    } else {
      ok(again);
      assert.equal(h.workspace(w.id).nodes.length, 1);
      assert.equal(h.child(c.id)[MARKER], w.id);
    }
  }
});
test('M3.4 exact application preserves enrollment marker and keeps it out of receipts', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.enroll(w, child));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  const base = (extra) =>
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      caseId: c.id,
      expectedVersion: h.current(c.id).version,
      clientRequestId: h.uuid(),
      ...extra,
    });
  const p = ok(
    await h.negotiation.createImpactProposal(
      base({
        kind: 'commitment',
        targetId: child.id,
        expectedTargetVersion: h.child(child.id).version,
        terms: { title: 'New enrolled scope' },
      }),
    ),
  ).proposal;
  const accepted = ok(
    await h.negotiation.actImpactProposal(
      base({
        proposalId: p.id,
        expectedProposalVersion: p.version,
        termsDigest: p.termsDigest,
        action: 'accept',
      }),
    ),
  ).proposal;
  ok(
    await h.negotiation.applyImpactProposal(
      base({
        proposalId: p.id,
        expectedProposalVersion: accepted.version,
        termsDigest: p.termsDigest,
      }),
    ),
  );
  assert.equal(h.child(child.id)[MARKER], w.id);
  assert.equal(h.child(child.id).title, 'New enrolled scope');
  for (const r of h.storage.entities.get('impactledger-commitment-mutation').values())
    assert.ok(!JSON.stringify(r.resultCommitment ?? {}).includes('dependency'));
});
test('case historical closure remains immutable while reopened prerequisite requires reassessment', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.create(),
    a = await h.newChild(),
    b = await h.newChild();
  await import('../src/dependencies/consistency.mjs').then(({ initializeConsistency }) =>
    initializeConsistency(h.storage, 'installation-a', { quiescentCutover: true }),
  );
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, b.id)));
  for (const child of [a, b]) ok(await h.enroll(w, child));
  await h.fulfill(a.id);
  await h.activate(w, a, b);
  await h.fulfill(b.id);
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const result = ok(
    await h.act(c.id, 'resolve', { expectedCommitmentVersions: { [b.id]: h.child(b.id).version } }),
  );
  assert.equal(result.case.reviewStatus, 'verified');
  ok(
    await h.childAct(a.id, 'reopen', 'manager', {
      reason: 'Independent prerequisite reassessment',
    }),
  );
  const detail = ok(
    await h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id })),
  );
  assert.equal(detail.resolutionHealth, 'reassessment-needed');
  assert.deepEqual(detail.case.closureHistory, result.case.closureHistory);
  assert.equal(h.child(b.id).status, 'fulfilled');
});
test('64-edge maximum is usable;65edges or a seventh parent are rejected before writes', async () => {
  const { workspaceShape } = await import('../src/dependencies/records.mjs');
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    nodes = Array.from({ length: 32 }, (_, i) => ({
      commitmentId: 'commitment_' + i.toString(16).padStart(32, '0'),
      decisionId: 'decision_' + String(i % 6).repeat(32),
    })),
    candidates = [];
  for (let n = 1; n < 32; n++)
    for (let p = Math.max(0, n - 4); p < n; p++)
      candidates.push({
        edgeId: 'dependencyedge_' + candidates.length.toString(16).padStart(32, '0'),
        prerequisiteId: nodes[p].commitmentId,
        dependentId: nodes[n].commitmentId,
      });
  workspaceShape({ ...w, nodes, edges: candidates.slice(0, 64) });
  assert.throws(() => workspaceShape({ ...w, nodes, edges: candidates.slice(0, 65) }));
});
test('three linked children with four shared prerequisites stop safely when case closure exceeds25items', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  const prerequisites = [],
    dependents = [];
  for (let n = 0; n < 4; n++) {
    const p = await h.newChild();
    prerequisites.push(p);
    ok(await h.enroll(w, p));
    await h.fulfill(p.id);
  }
  for (let n = 0; n < 3; n++) {
    const d = await h.newChild();
    dependents.push(d);
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, d.id)));
    ok(await h.enroll(w, d));
    for (const p of prerequisites) await h.activate(w, p, d);
    await h.fulfill(d.id);
  }
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const sdk = instrumentCaseSdk(h.storage);
  const before = structuredClone(h.storage.entities);
  const result = await h.act(c.id, 'resolve', {
    expectedCommitmentVersions: Object.fromEntries(
      dependents.map((d) => [d.id, h.child(d.id).version]),
    ),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'DEPENDENCY_BUDGET');
  assert.equal(h.resourceLedgers.at(-1).plannedTransactionItems, 31);
  assert.equal(sdk.claimAttempts, 0);
  assert.equal(sdk.transactions, 0);
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/blocked-case-closure-ledger.json',
      JSON.stringify(
        {
          fictionalLocalFixture: true,
          plannedItems: h.resourceLedgers.at(-1).plannedTransactionItems,
          providerLimit: 25,
          sdk,
          service: h.resourceLedgers.at(-1),
        },
        null,
        2,
      ) + '\n',
    ),
  );
  assert.equal(h.current(c.id).state, 'executing');
  assert.deepEqual(h.storage.entities, before);
});
test('enrollment and explicit authored observation expose exact SDK ledgers without provider calls', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.newChild();
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const sdk = instrumentCaseSdk(h.storage);
  ok(await h.enroll(w, c));
  assert.equal(sdk.gets, 8);
  assert.equal(sdk.claimAttempts, 3);
  assert.equal(sdk.transactionSets, 5);
  assert.equal(sdk.transactionChecks, 1);
  const enrollment = {
    sdk: { ...sdk },
    transaction: h.dependencyTransactions.at(-1),
    service: h.dependencyLedgers.at(-1),
  };
  for (const k of Object.keys(sdk)) sdk[k] = 0;
  const result = ok(await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })));
  assert.equal(sdk.gets, 7);
  assert.equal(sdk.claimAttempts, 0);
  assert.equal(sdk.transactions, 0);
  assert.equal(h.providerCalls.length, 0);
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/enrollment-observation-ledger.json',
      JSON.stringify(
        {
          fictionalLocalFixture: true,
          enrollment,
          observation: {
            sdk,
            responseBytes: Buffer.byteLength(JSON.stringify(result)),
          },
        },
        null,
        2,
      ) + '\n',
    ),
  );
});
test('deletion-freeze races and legacy prerequisites without attestations fail safely', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    c = await h.newChild();
  h.storage.beforeTransactionExecute = () => {
    h.storage.entities.get('impactledger-decision').get(h.parent.id).deletionState = 'requested';
  };
  assert.equal((await h.enroll(w, c)).ok, false);
  assert.equal(h.child(c.id)[MARKER], undefined);
  assert.equal(h.workspace(w.id).nodes.length, 0);
  const k = await dependencyHarness(),
    other = await k.newWorkspace(),
    a = await k.newChild(),
    b = await k.newChild();
  for (const child of [a, b]) ok(await k.enroll(other, child));
  await k.fulfill(a.id);
  delete k.child(a.id)[PROOF];
  await k.activate(other, a, b);
  let denied = false;
  try {
    await k.fulfill(b.id);
  } catch {
    denied = true;
  }
  assert.equal(denied, true);
  assert.equal(k.child(b.id).status, 'submitted');
  const observation = ok(
    await k.dependencies.getDependencyWorkspace(k.request({ workspaceId: other.id })),
  );
  assert.equal(observation.health.find((h) => h.commitmentId === b.id).state, 'unavailable');
  assert.equal(observation.complete, false);
});
