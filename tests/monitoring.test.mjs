import { exerciseJudgingObservation } from './helpers/judging-observation.mjs';
import { exerciseHostedRead } from './helpers/hosted-read.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { format as formatFixture } from 'prettier';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile as writeRawFile } from 'node:fs/promises';
import { createMonitoringService } from '../src/monitoring/service.mjs';
import { ForgeCommitmentRepository } from '../src/commitments/forge-repository.mjs';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { ok } from './helpers/case-harness.mjs';
import { instrumentCaseSdk } from './helpers/case-sdk-ledger.mjs';
import {
  initializeConsistency,
  consistencyIdentity,
  CONSISTENCY,
} from '../src/dependencies/consistency.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';

async function writeFile(path, content) {
  return writeRawFile(
    path,
    path.startsWith('static/hello-world/src/')
      ? await formatFixture(content, { parser: 'json', printWidth: 100, tabWidth: 2 })
      : content,
  );
}

async function harness(options) {
  const h = await dependencyHarness(options);
  await initializeConsistency(h.storage, options?.installationId ?? 'installation-a', {
    quiescentCutover: true,
  });
  const ledgers = [];
  const monitoring = createMonitoringService({
    admission: h.admission,
    decisions: h.decisions,
    changes: h.changes,
    repository: h.repository,
    commitments: new ForgeCommitmentRepository({ storage: h.storage }),
    now: h.now,
    onLedger: (v) => ledgers.push(v),
  });
  const observe = (version = 1) =>
    monitoring.getDecisionMonitoring(
      h.request({ decisionId: h.parent.id, expectedDecisionVersion: version }),
    );
  return { ...h, monitoring, observe, monitoringLedgers: ledgers };
}

test('authored monitoring is real stored history, bounded, read-only and has no provider calls', async () => {
  const h = await harness();
  const c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  const sdk = instrumentCaseSdk(h.storage);
  const result = await h.observe();
  const data = ok(result);
  assert.equal(data.cases.length, 1);
  assert.equal(data.commitments.length, 1);
  assert.equal(
    data.indicators.some((i) => i.classification === 'baseline'),
    true,
  );
  assert.equal(
    data.indicators.some((i) => i.kind === 'commitment-change'),
    true,
  );
  assert.equal(data.cases[0].health.historicalVerified, false);
  assert.equal(h.monitoringLedgers.at(-1).reads, sdk.gets + sdk.pages);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  assert.equal(h.providerCalls.length, 2); // Earlier explicit case creation, never monitoring.
  assert.equal(JSON.stringify(data).includes('creationIdentity'), false);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/authored-monitoring-ledger.json',
    JSON.stringify({ sdk, service: h.monitoringLedgers.at(-1) }, null, 2) + '\n',
  );
  await writeFile(
    'static/hello-world/src/monitoring/monitoring.fixture.json',
    JSON.stringify(result, null, 2) + '\n',
  );
});

test('material revision and administrative freeze/cancel are distinct immutable indicators', async () => {
  const h = await harness();
  ok(
    await h.decisionService.updateDecision(
      h.request({
        decisionId: h.parent.id,
        expectedVersion: 1,
        clientRequestId: h.uuid(),
        patch: { rationale: 'Materially revised rationale' },
      }),
    ),
  );
  const material = ok(await h.observe(2));
  assert.ok(material.indicators.some((i) => i.classification === 'material' && i.version === 2));
  ok(
    await h.decisionService.requestDecisionDeletion(
      h.request({ decisionId: h.parent.id, expectedVersion: 2, clientRequestId: h.uuid() }),
    ),
  );
  ok(
    await h.decisionService.cancelDecisionDeletion(
      h.request({ decisionId: h.parent.id, expectedVersion: 3, clientRequestId: h.uuid() }),
    ),
  );
  const administrative = ok(await h.observe(4));
  assert.equal(
    administrative.indicators.filter((i) => i.classification === 'administrative').length,
    2,
  );
  assert.equal(administrative.indicators.filter((i) => i.classification === 'material').length, 1);
});

test('missing immutable audit is a historical gap, not reconstructed before-values', async () => {
  const h = await harness();
  h.storage.entities.get('impactledger-audit-event').clear();
  const data = ok(await h.observe());
  assert.equal(data.historicalCoverage, 'historical-gap');
  assert.equal(data.indicators.length, 0);
});

test('actual association additions/removal/reactivation invalidate freshness without parent version changes', async () => {
  const h = await harness();
  const service = createWorkLinkService({
    admission: h.admission,
    repository: h.decisions,
    now: h.now,
    workItemProvider: {
      getVisibleWorkItem: async () => ({
        id: '9',
        key: 'API-9',
        summary: 'Visible source',
        projectId: '10',
        projectKey: 'API',
        status: 'Open',
        issueType: 'Task',
        url: '/browse/API-9',
      }),
    },
  });
  const before = ok(await h.observe());
  const created = ok(
    await service.createWorkLink(
      h.request({
        decisionId: h.parent.id,
        jiraIssue: 'API-9',
        relationshipIntent: 'implements',
        clientRequestId: h.uuid(),
      }),
    ),
  );
  const added = ok(await h.observe());
  assert.notEqual(before.generation, added.generation);
  assert.equal(added.decisionVersion, before.decisionVersion);
  ok(
    await service.removeWorkLink(
      h.request({
        decisionId: h.parent.id,
        workLinkId: created.link.id,
        expectedVersion: created.link.version,
        clientRequestId: h.uuid(),
      }),
    ),
  );
  ok(
    await service.createWorkLink(
      h.request({
        decisionId: h.parent.id,
        jiraIssue: 'API-9',
        relationshipIntent: 'implements',
        clientRequestId: h.uuid(),
      }),
    ),
  );
  const final = ok(await h.observe());
  assert.ok(final.indicators.some((i) => i.action === 'decision.work-link.removed'));
  assert.ok(final.indicators.some((i) => i.action === 'decision.work-link.reactivated'));
});

test('consistency drift during observation fails closed with zero observation writes', async () => {
  const h = await harness();
  h.storage.faults.add('page', () => {
    h.storage.entities.get(CONSISTENCY).get(consistencyIdentity('installation-a').key).revision++;
  });
  const sdk = instrumentCaseSdk(h.storage);
  assert.equal((await h.observe()).ok, false);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
});

test('monitoring default denies before touching any dependency', async () => {
  let touches = 0;
  const dependency = new Proxy(
    {},
    {
      get() {
        touches++;
        throw new Error('unexpected');
      },
    },
  );
  const service = createMonitoringService({
    decisions: dependency,
    repository: dependency,
    changes: dependency,
    commitments: dependency,
  });
  assert.equal((await service.getDecisionMonitoring({})).ok, false);
  assert.equal(touches, 0);
});

test('explicit provider reassessment binds current viewer and consistency without observation writes', async () => {
  const h = await harness();
  const ledgers = [];
  const service = createGraphContextService({
    admission: h.admission,
    repository: h.decisions,
    provider: h.provider,
    caseRepository: h.repository,
    commitmentsRepository: new ForgeCommitmentRepository({ storage: h.storage }),
    changesRepository: h.changes,
    now: h.now,
    onLedger: (v) => ledgers.push(v),
  });
  const request = h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 });
  const sdk = instrumentCaseSdk(h.storage);
  const first = ok(await service.getDecisionGraphContext(request));
  const other = ok(
    await service.getDecisionGraphContext({
      ...request,
      context: { ...request.context, accountId: 'another-viewer' },
    }),
  );
  assert.notEqual(first.generation, other.generation);
  assert.equal(
    ledgers.every(
      (l) =>
        l.storageReads <= 22 &&
        l.jiraCalls <= 55 &&
        l.graphCalls <= 5 &&
        l.rawNodes <= 35 &&
        l.graphBytes <= 131072,
    ),
    true,
  );
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/provider-reassessment-ledgers.json',
    JSON.stringify({ sdk, ledgers }, null, 2) + '\n',
  );
  await writeFile(
    'static/hello-world/src/monitoring/provider-success.fixture.json',
    JSON.stringify({ ok: true, data: first }, null, 2) + '\n',
  );
  h.provider.query = async () => {
    const error = new Error('Private denial');
    error.code = 'PROVIDER_PERMISSION_DENIED';
    throw error;
  };
  const denied = ok(await service.getDecisionGraphContext(request));
  assert.ok(denied.branches.some((b) => b.coverage === 'permission-denied'));
  assert.equal(
    denied.findings.some((f) => f.provider === 'teamwork-graph'),
    false,
  );
  await writeFile(
    'static/hello-world/src/monitoring/provider-denied.fixture.json',
    JSON.stringify({ ok: true, data: denied }, null, 2) + '\n',
  );
});

test('three-level upstream risk reaches both current case health and monitoring without rewriting fulfillment', async () => {
  const h = await harness();
  const w = await h.newWorkspace(),
    c = await h.create();
  const a = await h.newChild(),
    b = await h.newChild(),
    child = await h.newChild();
  for (const v of [a, b, child]) ok(await h.enroll(w, v));
  await h.activate(w, a, b);
  await h.activate(w, b, child);
  await h.fulfill(a.id);
  await h.fulfill(b.id);
  await h.fulfill(child.id);
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const resolved = ok(
    await h.act(c.id, 'resolve', {
      expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
    }),
  );
  ok(await h.childAct(a.id, 'reopen', 'manager', { reason: 'Upstream context changed' }));
  const observed = ok(await h.observe());
  assert.equal(observed.cases[0].health.state, 'reassessment-needed');
  assert.ok(observed.cases[0].health.reasons.includes('indirect-upstream-risk'));
  const detail = ok(
    await h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id })),
  );
  assert.equal(detail.resolutionHealth, 'reassessment-needed');
  assert.ok(detail.reassessmentReasons.includes('indirect-upstream-risk'));
  assert.deepEqual(detail.case.closureHistory, resolved.case.closureHistory);
  assert.equal(h.child(b.id).status, 'fulfilled');
});

test('monitoring observes nine full-capacity workspaces through three three-child cases within the derived allocation', async () => {
  const h = await harness({ installationId: INSTALLATION });
  for (const [index, kind] of ['issue-relationship', 'explicit-link', 'issue-goal'].entries()) {
    const c = await h.create({ candidate: h.candidate(kind) });
    ok(await h.act(c.id, 'assess'));
    const linked = [];
    for (let group = 0; group < 3; group++) {
      const w = await h.newWorkspace(`Monitoring capacity workspace ${index}/${group}`);
      const parents = [h.parent];
      for (let n = 0; n < 5; n++)
        parents.push(
          ok(
            await h.decisionService.createDecision(
              h.request({
                clientRequestId: h.uuid(),
                title: `Monitoring parent ${index}/${group}/${n}`,
                description: 'Bounded observation authority',
                rationale: 'Full supported workspace observation',
              }),
            ),
          ).decision,
        );
      const children = [];
      for (let n = 0; n < 32; n++) {
        const parent = n < 5 ? parents[0] : parents[1 + ((n - 5) % 5)];
        const child = await h.newChild(parent.id);
        children.push(child);
        ok(
          await h.dependencies.enrollDependencyCommitment(
            h.base(w, {
              decisionId: parent.id,
              commitmentId: child.id,
              expectedCommitmentVersion: child.version,
            }),
          ),
        );
      }
      for (const dependent of children.slice(4, 20))
        for (const prerequisite of children.slice(0, 4))
          await h.activate(w, prerequisite, dependent);
      for (const prerequisite of children.slice(0, 4)) await h.fulfill(prerequisite.id);
      const child = children[4];
      ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
      await h.fulfill(child.id);
      linked.push(child);
    }
    await h.consent(c.id);
    ok(await h.act(c.id, 'agree'));
    ok(await h.act(c.id, 'start-execution'));
    ok(
      await h.act(c.id, 'resolve', {
        expectedCommitmentVersions: Object.fromEntries(
          linked.map((v) => [v.id, h.child(v.id).version]),
        ),
      }),
    );
  }
  const sdk = instrumentCaseSdk(h.storage);
  const result = ok(await h.observe());
  assert.equal(result.cases.length, 3);
  assert.equal(
    result.cases.every((c) => c.health.state === 'healthy'),
    true,
  );
  assert.equal(h.monitoringLedgers.at(-1).reads, sdk.gets + sdk.pages);
  assert.ok(sdk.gets + sdk.pages <= 1664);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-monitoring-ledger.json',
    JSON.stringify(
      {
        fixture:
          'three cases,three distinct linked-child workspaces each,nine32-node64-edge6-parent workspaces',
        sdk,
        service: h.monitoringLedgers.at(-1),
        responseBytes: Buffer.byteLength(JSON.stringify(result)),
      },
      null,
      2,
    ) + '\n',
  );
  const hosted = await exerciseHostedRead(
    h,
    'getDecisionMonitoring',
    h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 }),
    h.monitoring.getDecisionMonitoring,
  );
  assert.equal(hosted.business.reads, 1304);
  assert.equal(hosted.business.queries, 14);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/hosted-maximum-monitoring-ledger.json',
    JSON.stringify(hosted, null, 2) + '\n',
  );
  const judging = await exerciseJudgingObservation(
    h,
    h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 }),
    h.monitoring.getDecisionMonitoring,
  );
  assert.equal(judging.result.cases.length, 3);
  const overlap = await exerciseJudgingObservation(
    h,
    h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 }),
    h.monitoring.getDecisionMonitoring,
    true,
  );
  assert.equal(overlap.result.cases.length, 3);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-overlapping-maximum-monitoring.json',
    JSON.stringify(overlap, null, 2) + '\n',
  );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-maximum-monitoring-continuation.json',
    JSON.stringify(judging, null, 2) + '\n',
  );
});

test('actual challenge, decline, terms drift and pending/stale negotiations expose specific reassessment reasons', async () => {
  const h = await harness(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  ok(
    await h.negotiation.createImpactProposal(
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        caseId: c.id,
        expectedVersion: h.current(c.id).version,
        clientRequestId: h.uuid(),
        kind: 'case',
        terms: { proposedResolution: 'Explicit alternative resolution' },
      }),
    ),
  );
  let data = ok(await h.observe());
  assert.ok(data.cases[0].health.reasons.includes('unresolved-negotiation'));
  assert.equal(data.cases[0].proposals[0].state, 'proposed');
  for (const action of ['challenge', 'decline']) {
    const p = h.current(c.id).participants[0];
    ok(
      await h.act(c.id, action, {
        expectedParticipantVersion: p.version,
        consentGeneration: h.current(c.id).consentGeneration,
        reason: 'Explicit affected-party response',
      }),
    );
    data = ok(await h.observe());
    assert.ok(
      data.cases[0].health.reasons.includes(
        action === 'challenge' ? 'outstanding-challenge' : 'participant-declined',
      ),
    );
  }
  const current = h.current(c.id);
  ok(
    await h.act(c.id, 'edit', {
      title: current.title,
      description: current.description,
      proposedResolution: 'New authored terms requiring renewed consent',
    }),
  );
  data = ok(await h.observe());
  assert.ok(data.cases[0].health.reasons.includes('case-terms-or-consent-changed'));
  assert.equal(data.cases[0].proposals[0].stale, true);
  ok(
    await h.lifecycle.updateDecisionCommitment(
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        commitmentId: child.id,
        expectedVersion: h.child(child.id).version,
        clientRequestId: h.uuid(),
        patch: { title: 'Explicitly amended work' },
      }),
    ),
  );
  data = ok(await h.observe());
  assert.ok(
    data.indicators.some(
      (i) => i.action === 'commitment.updated' && i.classification === 'material',
    ),
  );
});

test('legacy dependency observations cannot claim coherent current chain health or initialize authority', async () => {
  const h = await dependencyHarness(),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.enroll(w, child));
  const sdk = instrumentCaseSdk(h.storage);
  const observation = ok(
    await h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id })),
  );
  assert.equal(observation.complete, false);
  assert.equal(observation.chainHealth[0].state, 'unavailable');
  assert.ok(observation.limitations.includes('consistency-not-initialized'));
  assert.equal(h.storage.entities.get(CONSISTENCY).size, 0);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
});

test('new independently fulfilled prerequisite versions do not silently replace historical dependency verification', async () => {
  const h = await harness(),
    c = await h.create(),
    w = await h.newWorkspace();
  const prerequisite = await h.newChild(),
    child = await h.newChild();
  for (const v of [prerequisite, child]) ok(await h.enroll(w, v));
  await h.activate(w, prerequisite, child);
  await h.fulfill(prerequisite.id);
  await h.fulfill(child.id);
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const closed = ok(
    await h.act(c.id, 'resolve', {
      expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
    }),
  );
  ok(await h.childAct(prerequisite.id, 'reopen', 'manager', { reason: 'Explicit changed scope' }));
  await h.fulfill(prerequisite.id);
  const data = ok(await h.observe());
  assert.equal(data.cases[0].health.state, 'reassessment-needed');
  assert.ok(data.cases[0].health.reasons.includes('dependency-prerequisite-version-changed'));
  assert.deepEqual(h.current(c.id).closureHistory, closed.case.closureHistory);
});

test('M3.7 strict SDK index rejects undefined partitions and monitoring supplies explicit active status', async () => {
  const h = await harness();
  const original = h.storage.entity.bind(h.storage);
  const partitions = [];
  h.storage.entity = (name) => {
    const api = original(name),
      query = api.query;
    api.query = () => {
      const q = query(),
        index = q.index;
      q.index = (key, options) => {
        if (options?.partition?.some((v) => v === undefined))
          throw new Error('Undefined SDK index partition');
        if (name === 'impactledger-work-link') partitions.push(options.partition);
        return index(key, options);
      };
      return q;
    };
    return api;
  };
  ok(await h.observe());
  assert.deepEqual(partitions, [
    [h.parent.id, 'active'],
    [h.parent.id, 'active'],
  ]);
  await assert.rejects(() =>
    h.decisions.listWorkLinks('installation-a', { decisionId: h.parent.id, limit: 20 }),
  );
});

for (const corrupt of [
  'case-parent',
  'case-malformed',
  'case-duplicate',
  'proposal-parent',
  'proposal-key',
  'proposal-malformed',
])
  test(`M3.7 monitoring rejects ${corrupt} even when page and direct record digests agree`, async () => {
    const h = await harness(),
      c = await h.create();
    ok(await h.act(c.id, 'assess'));
    await h.consent(c.id);
    ok(
      await h.negotiation.createImpactProposal(
        h.request({
          decisionId: h.parent.id,
          expectedDecisionVersion: 1,
          caseId: c.id,
          expectedVersion: h.current(c.id).version,
          clientRequestId: h.uuid(),
          kind: 'case',
          terms: { proposedResolution: 'Explicit alternative' },
        }),
      ),
    );
    const entity = corrupt.startsWith('case') ? 'impactledger-m3-case' : 'impactledger-m3-proposal';
    const [key, raw] = [...h.storage.entities.get(entity)][0];
    if (corrupt.endsWith('parent')) raw.decisionId = 'decision_' + 'f'.repeat(32);
    if (corrupt.endsWith('malformed')) raw.version = -1;
    if (corrupt === 'proposal-key') {
      h.storage.entities.get(entity).delete(key);
      h.storage.entities.get(entity).set('impactproposal_' + 'f'.repeat(32), raw);
    }
    const page = h.repository.page.bind(h.repository),
      get = h.repository.get.bind(h.repository);
    h.repository.page = async (name, ...args) => {
      if (name !== entity) return page(name, ...args);
      const values = [...h.storage.entities.get(name)].map(([id, value]) => ({ ...value, id }));
      if (corrupt === 'case-duplicate') values.push(structuredClone(values[0]));
      return { values, complete: false, coverage: 'bounded-observed-page' };
    };
    h.repository.get = async (name, id) =>
      name === entity ? { ...h.storage.entities.get(name).get(id), id } : get(name, id);
    const result = await h.observe();
    // A forged self-consistent key cannot pass the page's authoritative outstanding mapping.
    if (corrupt === 'proposal-key') assert.equal(result.ok, false);
    else assert.equal(result.ok, false);
  });
