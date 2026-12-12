import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { exerciseHostedWriter, exerciseJudgingWriter } from './helpers/hosted-writer.mjs';
import { captureNativeTransactionWire } from './helpers/native-transaction-wire.mjs';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { instrumentCaseSdk } from './helpers/case-sdk-ledger.mjs';
import { ok } from './helpers/case-harness.mjs';
import {
  CONSISTENCY,
  initializeConsistency,
  readConsistency,
  consistencyIdentity,
  consistencyOperation,
} from '../src/dependencies/consistency.mjs';

async function initializedHarness(options) {
  const h = await dependencyHarness(options);
  await initializeConsistency(h.storage, options?.installationId ?? 'installation-a', {
    quiescentCutover: true,
  });
  return h;
}

async function closureFixture(distinct = false, options) {
  const h = await initializedHarness(options);
  const c = await h.create();
  ok(await h.act(c.id, 'assess'));
  const workspaces = [],
    dependents = [],
    prerequisites = [];
  const shared = distinct ? undefined : await h.newWorkspace();
  for (let i = 0; i < 3; i++) {
    const w = shared ?? (await h.newWorkspace(`Distinct closure workspace ${i}`));
    workspaces.push(w);
    const d = await h.newChild();
    dependents.push(d);
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, d.id)));
    ok(await h.enroll(w, d));
    if (i === 0 || distinct) {
      for (let n = 0; n < 4; n++) {
        const parent = distinct
          ? ok(
              await h.decisionService.createDecision(
                h.request({
                  clientRequestId: h.uuid(),
                  title: `Prerequisite authority ${i}/${n}`,
                  description: 'Actual independent parent',
                  rationale: 'Maximum closure proof',
                }),
              ),
            ).decision
          : h.parent;
        const p = await h.newChild(parent.id);
        prerequisites.push(p);
        ok(
          await h.dependencies.enrollDependencyCommitment(
            h.base(w, {
              decisionId: parent.id,
              commitmentId: p.id,
              expectedCommitmentVersion: p.version,
            }),
          ),
        );
        await h.fulfill(p.id);
      }
    }
    for (const p of distinct ? prerequisites.slice(-4) : prerequisites) await h.activate(w, p, d);
    await h.fulfill(d.id);
  }
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const makeRequest = h.request;
  const request = h.actRequest(c.id, 'resolve', {
    expectedCommitmentVersions: Object.fromEntries(
      dependents.map((d) => [d.id, h.child(d.id).version]),
    ),
  });
  return { ...h, c, request, makeRequest, workspaces, dependents, prerequisites };
}

test('actual-key quiescent initialization, competing initializers and foreign/malformed records', async () => {
  const h = await dependencyHarness();
  await assert.rejects(() => initializeConsistency(h.storage, 'installation-a'));
  const records = await Promise.all(
    Array.from({ length: 4 }, () =>
      initializeConsistency(h.storage, 'installation-a', { quiescentCutover: true }),
    ),
  );
  assert.equal(new Set(records.map((r) => r.creationIdentity)).size, 1);
  assert.equal(h.storage.entities.get(CONSISTENCY).size, 1);
  const other = await initializeConsistency(h.storage, 'installation-b', {
    quiescentCutover: true,
  });
  assert.notEqual(other.installationBinding, records[0].installationBinding);
  const key = consistencyIdentity('installation-a').key;
  h.storage.entities.get(CONSISTENCY).set(key, other);
  await assert.rejects(() => readConsistency(h.storage, 'installation-a'));
  h.storage.entities.get(CONSISTENCY).set(key, { ...records[0], revision: 0 });
  await assert.rejects(() => readConsistency(h.storage, 'installation-a'));
  assert.throws(() =>
    consistencyOperation('installation-a', { ...records[0], revision: 2147483647 }, true),
  );
});

for (const distinct of [false, true])
  test(`fenced maximum closure succeeds with ${distinct ? '12 distinct prerequisites across three workspaces' : 'four shared prerequisites (formerly31 items)'}`, async () => {
    const h = await closureFixture(distinct);
    const sdk = instrumentCaseSdk(h.storage);
    const revision = await readConsistency(h.storage, 'installation-a');
    for (const k of Object.keys(sdk)) sdk[k] = 0;
    const native = captureNativeTransactionWire(h.storage);
    const result = ok(await h.service.actImpactCase(h.request));
    const closureSdk = structuredClone(sdk);
    const closureService = structuredClone(h.resourceLedgers.at(-1));
    assert.equal(result.case.state, 'resolved');
    assert.equal(result.case.reviewStatus, 'verified');
    const ledger = h.transactionLedgers.at(-1);
    assert.equal(ledger.operations, 20);
    assert.equal(new Set(ledger.keys.map((k) => k.entity + ':' + k.key)).size, 20);
    assert.ok(ledger.bytes <= 524288);
    const wire = native.captured.at(-1);
    assert.equal(Buffer.byteLength(JSON.stringify(wire)), ledger.bytes);
    assert.equal([...wire.set, ...wire.check].length, 20);
    assert.ok(sdk.gets <= 73);
    const proof = result.case.closureHistory.at(-1).dependencyProof;
    assert.equal(proof.references.filter((r) => r.kind === 'commitment').length, distinct ? 12 : 4);
    assert.equal(JSON.stringify(result).includes('creationIdentity'), false);
    assert.deepEqual(await readConsistency(h.storage, 'installation-a'), revision);
    const replay = ok(await h.service.actImpactCase(h.request));
    assert.equal(replay.duplicate, true);
    assert.deepEqual(await readConsistency(h.storage, 'installation-a'), revision);
    await writeFile(
      `docs/archive/reports/evidence/R-G03C/${distinct ? 'distinct' : 'shared'}-maximum-closure.json`,
      JSON.stringify(
        {
          sdk: closureSdk,
          transaction: ledger,
          service: closureService,
          nativeSdkSerializedBytes: Buffer.byteLength(JSON.stringify(wire)),
          records: Object.fromEntries(
            wire.set.map((o) => [o.entityName, Buffer.byteLength(JSON.stringify(o.value))]),
          ),
          historicalProof: proof,
        },
        null,
        2,
      ) + '\n',
    );
  });

test('concurrent upstream reopening after collection aborts closure atomically', async () => {
  const h = await closureFixture();
  h.storage.beforeTransactionExecute = async () => {
    ok(
      await h.childAct(h.prerequisites[0].id, 'reopen', 'manager', {
        reason: 'Concurrent upstream reassessment',
      }),
    );
  };
  const result = await h.service.actImpactCase(h.request);
  assert.equal(result.ok, false);
  assert.equal(h.current(h.c.id).state, 'executing');
  assert.equal(h.current(h.c.id).closureHistory.length, 0);
});

for (const stage of ['before-dependency-collection', 'before-finalization']) {
  test(`revision drift ${stage} cannot be attached to stale closure evidence`, async () => {
    const h = await closureFixture();
    const change = async () => {
      const unrelated = await h.newChild();
      ok(await h.enroll(h.workspaces[0], unrelated));
    };
    if (stage === 'before-finalization') h.storage.beforeTransactionExecute = change;
    else
      h.storage.faults.add('read', change, (v) => v.entity === 'impactledger-dependency-workspace');
    assert.equal((await h.service.actImpactCase(h.request)).ok, false);
    assert.equal(h.current(h.c.id).closureHistory.length, 0);
  });
}

test('enrolled participant/lifecycle commands advance once and completed replay never advances', async () => {
  const h = await initializedHarness();
  const w = await h.newWorkspace(),
    child = await h.newChild();
  let before = await readConsistency(h.storage, 'installation-a');
  ok(await h.enroll(w, child));
  let after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
  before = after;
  ok(await h.childAct(child.id, 'accept'));
  after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
  const reviewed = await h.newChild();
  ok(await h.enroll(w, reviewed));
  await h.fulfill(reviewed.id);
  before = await readConsistency(h.storage, 'installation-a');
  ok(await h.childAct(reviewed.id, 'reopen', 'manager', { reason: 'Reassessment required' }));
  after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
  const marker = after.creationIdentity;
  h.storage.failTransaction = true;
  assert.equal(
    (
      await h.childAct(child.id, 'cancel', 'manager', {
        reason: 'Failed mutation',
        cancellationDisposition: 'ordinary',
      })
    ).ok,
    false,
  );
  assert.deepEqual(await readConsistency(h.storage, 'installation-a'), after);
  assert.equal(after.creationIdentity, marker);
});

test('every decision update/deletion freeze/cancel advances even without dependency index participation', async () => {
  const h = await initializedHarness();
  let before = await readConsistency(h.storage, 'installation-a');
  const req = h.request({ decisionId: h.parent.id, expectedVersion: 1, clientRequestId: h.uuid() });
  ok(await h.decisionService.requestDecisionDeletion(req));
  let after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
  ok(await h.decisionService.requestDecisionDeletion(req));
  assert.deepEqual(await readConsistency(h.storage, 'installation-a'), after);
  before = after;
  ok(
    await h.decisionService.cancelDecisionDeletion(
      h.request({
        decisionId: h.parent.id,
        expectedVersion: 2,
        clientRequestId: h.uuid(),
      }),
    ),
  );
  after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
});

test('lost closure acknowledgement recovers equivalent immutable history without a second transaction', async () => {
  const h = await closureFixture();
  const before = await readConsistency(h.storage, 'installation-a');
  const sdk = instrumentCaseSdk(h.storage);
  h.storage.faults.add('transaction.after', new Error('Lost acknowledgement'));
  const result = ok(await h.service.actImpactCase(h.request));
  assert.equal(result.duplicate, true);
  assert.equal(result.case.state, 'resolved');
  assert.equal(sdk.transactions, 1);
  assert.deepEqual(await readConsistency(h.storage, 'installation-a'), before);
});

test('a prerequisite parent freeze in a distinct workspace invalidates the captured fence', async () => {
  const h = await closureFixture(true);
  h.storage.beforeTransactionExecute = async () => {
    ok(
      await h.decisionService.requestDecisionDeletion(
        h.makeRequest({
          decisionId: h.child(h.prerequisites[0].id).decisionId,
          expectedVersion: 1,
          clientRequestId: h.uuid(),
        }),
      ),
    );
  };
  assert.equal((await h.service.actImpactCase(h.request)).ok, false);
  assert.equal(h.current(h.c.id).closureHistory.length, 0);
});

for (const command of ['activate', 'remove'])
  test(`concurrent dependency ${command} prevents false verified closure`, async () => {
    const h = await closureFixture();
    const w = h.workspaces[0];
    let edge;
    if (command === 'activate') {
      edge = await h.propose(w, h.prerequisites[0], h.prerequisites[1]);
      ok(await h.edgeAct(w, 'approve', { edgeId: edge().id, expectedEdgeVersion: edge().version }));
    } else {
      const [id, record] = [...h.storage.entities.get('impactledger-dependency-edge')][0];
      edge = () => ({ ...h.storage.entities.get('impactledger-dependency-edge').get(id), id });
      ok(
        await h.edgeAct(w, 'propose-removal', {
          edgeId: id,
          expectedEdgeVersion: record.version,
          reason: 'Explicit removal review',
        }),
      );
      ok(
        await h.edgeAct(w, 'approve-removal', { edgeId: id, expectedEdgeVersion: edge().version }),
      );
    }
    h.storage.beforeTransactionExecute = async () => {
      ok(await h.edgeAct(w, command, { edgeId: edge().id, expectedEdgeVersion: edge().version }));
    };
    assert.equal((await h.service.actImpactCase(h.request)).ok, false);
    assert.equal(h.current(h.c.id).closureHistory.length, 0);
  });

test('M3.4 enrolled amendment application advances the fence in its combined transaction', async () => {
  const h = await initializedHarness();
  const w = await h.newWorkspace(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  ok(await h.enroll(w, child));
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
  const proposal = ok(
    await h.negotiation.createImpactProposal(
      base({
        kind: 'commitment',
        targetId: child.id,
        expectedTargetVersion: h.child(child.id).version,
        terms: { title: 'Agreed amended commitment' },
      }),
    ),
  ).proposal;
  const accepted = ok(
    await h.negotiation.actImpactProposal(
      base({
        proposalId: proposal.id,
        expectedProposalVersion: proposal.version,
        termsDigest: proposal.termsDigest,
        action: 'accept',
      }),
    ),
  ).proposal;
  const request = base({
    proposalId: proposal.id,
    expectedProposalVersion: accepted.version,
    termsDigest: proposal.termsDigest,
  });
  const before = await readConsistency(h.storage, 'installation-a');
  const result = ok(await h.negotiation.applyImpactProposal(request));
  const after = await readConsistency(h.storage, 'installation-a');
  assert.equal(after.revision, before.revision + 1);
  assert.equal(h.child(child.id).title, 'Agreed amended commitment');
  assert.equal(JSON.stringify(result).includes('creationIdentity'), false);
  ok(await h.negotiation.applyImpactProposal(request));
  assert.deepEqual(await readConsistency(h.storage, 'installation-a'), after);
});

test('eight retained dependency closures keep exact historical proofs within explicit record and wire allocations', async () => {
  const h = await closureFixture(true);
  const first = ok(await h.service.actImpactCase(h.request));
  const original = structuredClone(first.case.closureHistory[0]);
  const measurements = [];
  for (let index = 1; index < 8; index++) {
    ok(await h.act(h.c.id, 'reopen', { reason: `Explicit reassessment ${index}` }));
    await h.consent(h.c.id);
    ok(await h.act(h.c.id, 'agree'));
    ok(await h.act(h.c.id, 'start-execution'));
    const result = ok(
      await h.act(h.c.id, 'resolve', {
        expectedCommitmentVersions: Object.fromEntries(
          h.dependents.map((c) => [c.id, h.child(c.id).version]),
        ),
      }),
    );
    assert.equal(result.case.closureHistory.length, index + 1);
    assert.deepEqual(result.case.closureHistory[0], original);
    measurements.push({
      history: index + 1,
      caseBytes: Buffer.byteLength(JSON.stringify(result.case)),
      transaction: h.transactionLedgers.at(-1),
    });
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/retained-closure-history-bytes.json',
    JSON.stringify(measurements, null, 2) + '\n',
  );
});

test('actual full-capacity workspace detail reads 32 children, 32 memberships, six parents and 64 edges', async () => {
  const h = await initializedHarness();
  const w = await h.newWorkspace();
  const parents = [h.parent];
  for (let i = 1; i < 6; i++)
    parents.push(
      ok(
        await h.decisionService.createDecision(
          h.request({
            clientRequestId: h.uuid(),
            title: `Capacity parent ${i}`,
            description: 'Actual authored capacity fixture',
            rationale: 'Full bounded detail verification',
          }),
        ),
      ).decision,
    );
  const children = [];
  for (let i = 0; i < 32; i++) {
    const parent = i < 4 ? parents[0] : parents[1 + ((i - 4) % 5)];
    const child = await h.newChild(parent.id);
    children.push(child);
    ok(
      await h.dependencies.enrollDependencyCommitment(
        h.base(w, {
          decisionId: parent.id,
          expectedDecisionVersion: parent.version,
          commitmentId: child.id,
          expectedCommitmentVersion: child.version,
        }),
      ),
    );
  }
  for (const dependent of children.slice(4, 20))
    for (const prerequisite of children.slice(0, 4)) await h.activate(w, prerequisite, dependent);
  const sdk = instrumentCaseSdk(h.storage);
  const result = ok(await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })));
  assert.equal(result.workspace.nodes.length, 32);
  assert.equal(new Set(result.workspace.nodes.map((n) => n.decisionId)).size, 6);
  assert.equal(result.edges.length, 64);
  assert.equal(
    result.nodes.every((n) => n.availability === 'available'),
    true,
  );
  assert.equal(sdk.gets, 138);
  assert.equal(sdk.rawRows, 138);
  assert.equal(sdk.pages + sdk.claimAttempts + sdk.transactions, 0);
  await mkdir('docs/archive/reports/evidence/M3.5A', { recursive: true });
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-workspace-observation.json',
    JSON.stringify(
      {
        fixture: 'actual authored 32-node,64-edge,6-parent workspace',
        sdk,
        responseBytes: Buffer.byteLength(JSON.stringify(result)),
        writes: 0,
        capacityReduced: false,
      },
      null,
      2,
    ) + '\n',
  );
});

test('A reopened after B fulfillment exposes indirect risk to C without changing direct policy or history', async () => {
  const h = await initializedHarness();
  const w = await h.newWorkspace();
  const a = await h.newChild(),
    b = await h.newChild(),
    c = await h.newChild();
  for (const child of [a, b, c]) ok(await h.enroll(w, child));
  await h.activate(w, a, b);
  await h.activate(w, b, c);
  await h.fulfill(a.id);
  await h.fulfill(b.id);
  const historicalB = structuredClone(h.child(b.id));
  ok(await h.childAct(a.id, 'reopen', 'manager', { reason: 'Changed upstream context' }));
  const sdk = instrumentCaseSdk(h.storage);
  const result = ok(await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })));
  assert.equal(result.health.find((n) => n.commitmentId === c.id).state, 'ready');
  assert.equal(result.chainHealth.find((n) => n.commitmentId === c.id).state, 'upstream-risk');
  assert.equal(result.chainHealth.find((n) => n.commitmentId === b.id).historicalFulfillment, true);
  assert.deepEqual(h.child(b.id), historicalB);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  // C still uses the approved immediate-prerequisite policy; chain risk is observation only.
  await h.fulfill(c.id);
  assert.equal(h.child(c.id).status, 'fulfilled');
});

test('all enrolled participant and independent fulfillment transactions advance atomically;maximum completion uses21 native SDK keys', async () => {
  const h = await initializedHarness(),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.enroll(w, child));
  for (let n = 0; n < 4; n++) {
    const parent = ok(
      await h.decisionService.createDecision(
        h.request({
          clientRequestId: h.uuid(),
          title: `Fulfillment authority ${n}`,
          description: 'Distinct current parent',
          rationale: 'Exact maximum dependency proof',
        }),
      ),
    ).decision;
    const p = await h.newChild(parent.id);
    ok(
      await h.dependencies.enrollDependencyCommitment(
        h.base(w, {
          decisionId: parent.id,
          commitmentId: p.id,
          expectedCommitmentVersion: p.version,
        }),
      ),
    );
    await h.fulfill(p.id);
    await h.activate(w, p, child);
  }
  const sdk = instrumentCaseSdk(h.storage),
    requests = [];
  for (const method of ['actOnDecisionCommitment', 'manageCommitmentParticipation']) {
    const original = h.lifecycle[method];
    h.lifecycle[method] = async (request) => {
      for (const k of Object.keys(sdk)) sdk[k] = 0;
      const result = await original(request);
      requests.push({ method, action: request.payload.action, sdk: structuredClone(sdk) });
      return result;
    };
  }
  const native = captureNativeTransactionWire(h.storage);
  await h.fulfill(child.id);
  assert.equal(native.captured.length, 6);
  for (const wire of native.captured) {
    assert.ok(wire.set.some((o) => o.entityName === CONSISTENCY));
    assert.equal(wire.set.filter((o) => o.entityName === CONSISTENCY).length, 1);
  }
  assert.ok(
    native.captured.some((wire) =>
      wire.set.some((o) => o.entityName === 'impactledger-commitment-participant'),
    ),
  );
  const final = native.captured.at(-1),
    all = [...final.set, ...final.check];
  assert.equal(all.length, 21);
  assert.equal(new Set(all.map((o) => o.entityName + ':' + o.key)).size, 21);
  assert.ok(Buffer.byteLength(JSON.stringify(final)) <= 524288);
  const request = requests.at(-1);
  assert.equal(request.action, 'accept-completion');
  assert.equal(request.sdk.transactions, 1);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-initialized-fulfillment.json',
    JSON.stringify(
      {
        request,
        workflowRequests: requests,
        nativeSdkKeys: 21,
        nativeSdkBytes: Buffer.byteLength(JSON.stringify(final)),
        keys: all.map((o) => ({
          entity: o.entityName,
          key: o.key,
          kind: Object.hasOwn(o, 'value') ? 'set' : 'check',
        })),
      },
      null,
      2,
    ) + '\n',
  );
});

test('M3.4 combined application racing closure invalidates its captured revision', async () => {
  const h = await closureFixture();
  const other = await h.create({ candidate: h.candidate('explicit-link') }),
    child = await h.newChild();
  ok(await h.act(other.id, 'assess'));
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.enroll(h.workspaces[0], child));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(other.id, child.id)));
  await h.consent(other.id);
  const base = (extra) =>
    h.makeRequest({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      caseId: other.id,
      expectedVersion: h.current(other.id).version,
      clientRequestId: h.uuid(),
      ...extra,
    });
  const p = ok(
    await h.negotiation.createImpactProposal(
      base({
        kind: 'commitment',
        targetId: child.id,
        expectedTargetVersion: h.child(child.id).version,
        terms: { title: 'Concurrent agreed amendment' },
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
  const apply = base({
    proposalId: p.id,
    expectedProposalVersion: accepted.version,
    termsDigest: p.termsDigest,
  });
  h.storage.beforeTransactionExecute = async () => {
    ok(await h.negotiation.applyImpactProposal(apply));
  };
  assert.equal((await h.service.actImpactCase(h.request)).ok, false);
  assert.equal(h.child(child.id).title, 'Concurrent agreed amendment');
  assert.equal(h.current(h.c.id).closureHistory.length, 0);
});

test('legacy ordinary closure retains exact marker absence against real concurrent enrollment', async () => {
  const h = await dependencyHarness(),
    c = await h.create(),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.fulfill(child.id);
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const originalVersion = h.child(child.id).version;
  h.storage.beforeTransactionExecute = async () => {
    ok(await h.enroll(w, child));
  };
  assert.equal(
    (await h.act(c.id, 'resolve', { expectedCommitmentVersions: { [child.id]: originalVersion } }))
      .ok,
    false,
  );
  assert.equal(h.child(child.id).version, originalVersion);
  assert.equal(h.current(c.id).closureHistory.length, 0);
  assert.equal(h.storage.entities.get(CONSISTENCY).size, 0);
});

test('M3.8 large retained closure histories remain navigable as exact single-event timeline evidence', async () => {
  const h = await closureFixture(true);
  ok(await h.service.actImpactCase(h.request));
  for (let n = 1; n < 8; n++) {
    ok(await h.act(h.c.id, 'reopen', { reason: `Explicit historical reassessment ${n}` }));
    await h.consent(h.c.id);
    ok(await h.act(h.c.id, 'agree'));
    ok(await h.act(h.c.id, 'start-execution'));
    ok(
      await h.act(h.c.id, 'resolve', {
        expectedCommitmentVersions: Object.fromEntries(
          h.dependents.map((c) => [c.id, h.child(c.id).version]),
        ),
      }),
    );
  }
  const { createConsequenceService } = await import('../src/consequences/service.mjs');
  const { ForgeConsequenceRepository } = await import('../src/consequences/repository.mjs');
  const service = createConsequenceService({
    admission: h.admission,
    repository: new ForgeConsequenceRepository({ storage: h.storage }),
    now: h.now,
  });
  let cursor;
  const closures = [];
  let maxBytes = 0;
  for (let n = 0; n < 64; n++) {
    const result = await service.listConsequenceTimeline(
      h.makeRequest({
        decisionId: h.parent.id,
        source: 'case',
        caseId: h.c.id,
        pageSize: 1,
        ...(cursor ? { cursor } : {}),
      }),
    );
    const data = ok(result);
    maxBytes = Math.max(maxBytes, Buffer.byteLength(JSON.stringify(result)));
    for (const event of data.events) if (event.closure) closures.push(event.closure);
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  assert.equal(closures.length, 8);
  for (const original of h.current(h.c.id).closureHistory)
    assert.deepEqual(
      closures.find((c) => c.caseVersion === original.caseVersion),
      original,
    );
  assert.ok(maxBytes <= 262144);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/large-closure-timeline-navigation.json',
    JSON.stringify(
      {
        closures: closures.length,
        currentCaseBytes: Buffer.byteLength(JSON.stringify(h.current(h.c.id))),
        maximumSingleEventBytes: maxBytes,
      },
      null,
      2,
    ) + '\n',
  );
});

test('R-G03B actual maximum distinct closure retains all20 original SDK keys plus one admission condition', async () => {
  const h = await closureFixture(true, { installationId: INSTALLATION });
  const result = await exerciseHostedWriter(h, 'actImpactCase', h.request, (r) =>
    h.service.actImpactCase(r),
  );
  assert.equal(result.ledger.keys, 21);
  assert.equal(result.result.data.case.reviewStatus, 'verified');
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/hosted-maximum-closure-ledger.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});
test('R-G03B actual four-prerequisite independent fulfillment retains21 SDK keys plus one admission condition', async () => {
  const h = await initializedHarness({ installationId: INSTALLATION }),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.enroll(w, child));
  for (let n = 0; n < 4; n++) {
    const parent = ok(
      await h.decisionService.createDecision(
        h.request({
          clientRequestId: h.uuid(),
          title: `Hosted prerequisite ${n}`,
          description: 'Distinct current parent',
          rationale: 'Full admitted proof',
        }),
      ),
    ).decision;
    const p = await h.newChild(parent.id);
    ok(
      await h.dependencies.enrollDependencyCommitment(
        h.base(w, {
          decisionId: parent.id,
          commitmentId: p.id,
          expectedCommitmentVersion: p.version,
        }),
      ),
    );
    await h.fulfill(p.id);
    await h.activate(w, p, child);
  }
  let pending;
  const original = h.lifecycle.actOnDecisionCommitment;
  h.lifecycle.actOnDecisionCommitment = async (request) => {
    if (request.payload.action === 'accept-completion') {
      pending = request;
      return { ok: true, data: { commitment: h.child(child.id) } };
    }
    return original(request);
  };
  await h.fulfill(child.id);
  h.lifecycle.actOnDecisionCommitment = original;
  assert.ok(pending);
  const result = await exerciseHostedWriter(h, 'actOnDecisionCommitment', pending, original);
  assert.equal(result.ledger.keys, 22);
  assert.equal(result.result.data.commitment.status, 'fulfilled');
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/hosted-maximum-fulfillment-ledger.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});

test('R-G03C JUDGING actual maximum distinct closure retains all20 original SDK keys plus one admission condition', async () => {
  const h = await closureFixture(true, { installationId: INSTALLATION });
  const result = await exerciseJudgingWriter(h, 'actImpactCase', h.request, (r) =>
    h.service.actImpactCase(r),
  );
  assert.equal(result.ledger.keys, 21);
  assert.equal(result.result.data.case.reviewStatus, 'verified');
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-maximum-closure-ledger.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});
test('R-G03C JUDGING actual four-prerequisite independent fulfillment retains21 SDK keys plus one admission condition', async () => {
  const h = await initializedHarness({ installationId: INSTALLATION }),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.enroll(w, child));
  for (let n = 0; n < 4; n++) {
    const parent = ok(
      await h.decisionService.createDecision(
        h.request({
          clientRequestId: h.uuid(),
          title: `Hosted prerequisite ${n}`,
          description: 'Distinct current parent',
          rationale: 'Full admitted proof',
        }),
      ),
    ).decision;
    const p = await h.newChild(parent.id);
    ok(
      await h.dependencies.enrollDependencyCommitment(
        h.base(w, {
          decisionId: parent.id,
          commitmentId: p.id,
          expectedCommitmentVersion: p.version,
        }),
      ),
    );
    await h.fulfill(p.id);
    await h.activate(w, p, child);
  }
  let pending;
  const original = h.lifecycle.actOnDecisionCommitment;
  h.lifecycle.actOnDecisionCommitment = async (request) => {
    if (request.payload.action === 'accept-completion') {
      pending = request;
      return { ok: true, data: { commitment: h.child(child.id) } };
    }
    return original(request);
  };
  await h.fulfill(child.id);
  h.lifecycle.actOnDecisionCommitment = original;
  assert.ok(pending);
  const result = await exerciseJudgingWriter(h, 'actOnDecisionCommitment', pending, original);
  assert.equal(result.ledger.keys, 22);
  assert.equal(result.result.data.commitment.status, 'fulfilled');
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-maximum-fulfillment-ledger.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});
