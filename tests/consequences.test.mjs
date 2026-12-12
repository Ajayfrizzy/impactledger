import { format as formatFixture } from 'prettier';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile as writeRawFile } from 'node:fs/promises';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { ok } from './helpers/case-harness.mjs';
import { instrumentCaseSdk } from './helpers/case-sdk-ledger.mjs';
import { createConsequenceService } from '../src/consequences/service.mjs';
import { ForgeConsequenceRepository } from '../src/consequences/repository.mjs';
import { PANELS } from '../src/consequences/overview.mjs';
import { SOURCES } from '../src/consequences/timeline.mjs';
import { initializeConsistency } from '../src/dependencies/consistency.mjs';
async function writeFile(path, content) {
  return writeRawFile(
    path,
    path.startsWith('static/hello-world/src/')
      ? await formatFixture(content, { parser: 'json', printWidth: 100, tabWidth: 2 })
      : content,
  );
}

async function harness() {
  const h = await dependencyHarness(),
    ledgers = [];
  await initializeConsistency(h.storage, 'installation-a', { quiescentCutover: true });
  const repository = new ForgeConsequenceRepository({ storage: h.storage });
  const service = createConsequenceService({
    admission: h.admission,
    repository,
    now: h.now,
    onLedger: (v) => ledgers.push(v),
  });
  return {
    ...h,
    repository: repository,
    caseRepository: h.repository,
    consequences: service,
    ledgers,
    overview: (input) => service.getConsequenceOverview(h.request(input)),
    timeline: (input) =>
      service.listConsequenceTimeline(h.request({ decisionId: h.parent.id, ...input })),
  };
}
async function caseWithProposal(h) {
  const c = await h.create();
  ok(await h.act(c.id, 'assess'));
  await h.consent(c.id);
  const p = ok(
    await h.negotiation.createImpactProposal(
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        caseId: c.id,
        expectedVersion: h.current(c.id).version,
        clientRequestId: h.uuid(),
        kind: 'case',
        terms: { proposedResolution: 'Explicit new resolution' },
      }),
    ),
  ).proposal;
  return { c, p };
}

test('all overview panels are one raw bounded query with zero hidden hydration, writes or provider calls', async () => {
  const h = await harness();
  await caseWithProposal(h);
  await h.newWorkspace();
  const sdk = instrumentCaseSdk(h.storage),
    outputs = {};
  for (const panel of PANELS) {
    for (const k of Object.keys(sdk)) sdk[k] = 0;
    const data = ok(await h.overview({ panel }));
    outputs[panel] = { data, sdk: structuredClone(sdk), service: h.ledgers.at(-1) };
    assert.equal(data.observedMetrics.records, data.values.length);
    assert.equal(data.complete, false);
    assert.equal(sdk.pages, 1);
    assert.ok(sdk.gets <= 4);
    assert.equal(sdk.claimAttempts + sdk.transactions, 0);
    assert.ok(sdk.rawRows <= 40);
    assert.equal(h.ledgers.at(-1).queries, sdk.pages);
    assert.equal(h.ledgers.at(-1).directReads, sdk.gets);
    assert.equal(h.ledgers.at(-1).providerCalls, 0);
    assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, data })) <= 262144);
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/overview-ledgers.json',
    JSON.stringify(outputs, null, 2) + '\n',
  );
  await writeFile(
    'static/hello-world/src/consequences/overview.fixture.json',
    JSON.stringify({ ok: true, data: outputs.negotiations.data }, null, 2) + '\n',
  );
});

test('accepted-but-unapplied proposals come from authoritative outstanding case refs,not historical accepted states', async () => {
  const h = await harness(),
    { c, p } = await caseWithProposal(h);
  const request = (extra) =>
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      caseId: c.id,
      expectedVersion: h.current(c.id).version,
      clientRequestId: h.uuid(),
      proposalId: p.id,
      termsDigest: p.termsDigest,
      ...extra,
    });
  const accepted = ok(
    await h.negotiation.actImpactProposal(
      request({ action: 'accept', expectedProposalVersion: p.version }),
    ),
  ).proposal;
  let data = ok(await h.overview({ panel: 'negotiations' }));
  assert.equal(data.values[0].related[0].state, 'accepted-but-unapplied');
  ok(
    await h.negotiation.applyImpactProposal(request({ expectedProposalVersion: accepted.version })),
  );
  data = ok(await h.overview({ panel: 'negotiations' }));
  assert.equal(data.values.length, 0);
});

test('overview historical verification is not current verified health;direct health requires explicit drill-down', async () => {
  const h = await harness(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.fulfill(child.id);
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  ok(
    await h.act(c.id, 'resolve', {
      expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
    }),
  );
  const data = ok(await h.overview({ panel: 'historical' }));
  assert.equal(data.values[0].historicalVerified, true);
  assert.equal(data.values[0].health, 'requires-detailed-assessment');
  ok(await h.act(c.id, 'reopen', { reason: 'New explicit reassessment' }));
  const reassess = ok(await h.overview({ panel: 'reassessment' }));
  assert.equal(reassess.values[0].health, 'reassessment-needed');
  const t = ok(await h.timeline({ source: 'case' }));
  assert.ok(t.events.some((e) => e.action === 'resolve' && e.closure));
  assert.equal(
    t.events.find((e) => e.action === 'resolve').closure.commitments[0].version,
    child.version + 6,
  );
});

test('timeline source pages retain actor,time,version and stable distinct event identity at equal timestamps', async () => {
  const h = await harness();
  await caseWithProposal(h);
  const child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  const sdk = instrumentCaseSdk(h.storage),
    outputs = {};
  for (const source of SOURCES.filter((v) => v !== 'dependency')) {
    for (const k of Object.keys(sdk)) sdk[k] = 0;
    const data = ok(await h.timeline({ source }));
    outputs[source] = { data, sdk: structuredClone(sdk), service: h.ledgers.at(-1) };
    assert.equal(sdk.pages, 1);
    assert.equal(sdk.claimAttempts + sdk.transactions, 0);
    assert.equal(new Set(data.events.map((e) => e.id)).size, data.events.length);
    assert.deepEqual(
      data.events.map((e) => e.id),
      [...data.events]
        .sort(
          (a, b) =>
            b.occurredAt.localeCompare(a.occurredAt) || a.recordId.localeCompare(b.recordId),
        )
        .map((e) => e.id),
    );
    assert.equal(data.complete, false);
    assert.ok(data.events.every((e) => e.actorAccountId && e.version > 0));
    const json = JSON.stringify(data);
    for (const secret of [
      'creationToken',
      'creationReceiptId',
      'creationIdentity',
      'evidenceRef',
      'ari:cloud:',
    ])
      assert.ok(!json.includes(secret));
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/timeline-ledgers.json',
    JSON.stringify(outputs, null, 2) + '\n',
  );
  await writeFile(
    'static/hello-world/src/consequences/timeline.fixture.json',
    JSON.stringify({ ok: true, data: outputs.case.data }, null, 2) + '\n',
  );
});

test('read-only consequence methods default deny before any storage dependency callback', async () => {
  let calls = 0;
  const repository = new Proxy(
    {},
    {
      get() {
        calls++;
        throw new Error('private');
      },
    },
  );
  const service = createConsequenceService({ repository });
  for (const name of ['getConsequenceOverview', 'listConsequenceTimeline'])
    assert.equal((await service[name]({})).ok, false);
  assert.equal(calls, 0);
});

test('dependency timeline uses exact authorized workspace aggregate and retains bilateral history', async () => {
  const h = await harness(),
    w = await h.newWorkspace(),
    a = await h.newChild(),
    b = await h.newChild();
  for (const c of [a, b]) ok(await h.enroll(w, c));
  await h.activate(w, a, b);
  const data = ok(await h.timeline({ source: 'dependency', workspaceId: w.id }));
  assert.ok(data.events.some((e) => e.action === 'dependency.enroll'));
  assert.ok(data.events.some((e) => e.action === 'dependency.activate'));
  assert.equal(
    data.events.every((e) => e.aggregateId === w.id),
    true,
  );
  const ledger = h.ledgers.at(-1);
  assert.equal(ledger.queries, 1);
  assert.equal(ledger.directReads, 2);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/dependency-timeline-ledger.json',
    JSON.stringify({ ledger, data }, null, 2) + '\n',
  );
  assert.equal(
    (
      await h.timeline({
        source: 'dependency',
        workspaceId: 'dependencyworkspace_' + 'f'.repeat(32),
      })
    ).ok,
    false,
  );
});

test('timeline source continuation retains all raw pages and category-empty pages never skip later history', async () => {
  const h = await harness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  for (let n = 0; n < 24; n++) {
    const current = h.current(c.id);
    ok(
      await h.act(c.id, 'edit', {
        title: current.title,
        description: `Explicit authored revision ${n}`,
        proposedResolution: current.proposedResolution,
      }),
    );
  }
  const first = ok(await h.timeline({ source: 'case' }));
  assert.equal(first.events.length, 20);
  assert.ok(first.nextCursor);
  const second = ok(await h.timeline({ source: 'case', cursor: first.nextCursor }));
  await writeFile(
    'static/hello-world/src/consequences/timeline-pages.fixture.json',
    JSON.stringify(
      { first: { ok: true, data: first }, second: { ok: true, data: second } },
      null,
      2,
    ) + '\n',
  );
  assert.equal(first.events.length + second.events.length, 26);
  assert.equal(new Set([...first.events, ...second.events].map((e) => e.id)).size, 26);
  const empty = ok(await h.timeline({ source: 'case', category: 'verified' }));
  assert.equal(empty.events.length, 0);
  assert.ok(empty.nextCursor);
  assert.equal((await h.timeline({ source: 'commitment', cursor: first.nextCursor })).ok, false);
  const sdk = instrumentCaseSdk(h.storage);
  const overview = ok(await h.overview({ panel: 'historical' }));
  assert.equal(overview.complete, false);
  assert.equal(sdk.pages, 1);
});

test('timeline historical gaps never fabricate current before-values and conflicting actual keys fail', async () => {
  const h = await harness();
  const [key, raw] = [...h.storage.entities.get('impactledger-audit-event')][0];
  h.storage.entities
    .get('impactledger-audit-event')
    .set(key, { ...raw, actorAccountId: '', creationToken: 'private' });
  const gap = ok(await h.timeline({ source: 'decision' }));
  assert.equal(gap.historicalCoverage, 'historical-gap');
  assert.equal(gap.events.length, 0);
  const original = h.repository.page.bind(h.repository);
  h.repository.page = async (plan) => {
    const p = await original(plan);
    if (plan.entity === 'impactledger-audit-event')
      p.results.push({
        ...p.results[0],
        value: { ...p.results[0].value, actorAccountId: 'other' },
      });
    return p;
  };
  assert.equal((await h.timeline({ source: 'decision' })).ok, false);
});

test('overdue semantics use validated authored dueDate strictly before UTC today and never count fulfilled or cancelled', async () => {
  const h = await harness();
  const dates = ['2026-11-28', '2026-11-29', '2026-11-30'];
  const children = [];
  for (const date of dates) {
    const c = await h.newChild();
    children.push(c);
    ok(
      await h.lifecycle.updateDecisionCommitment(
        h.request({
          decisionId: h.parent.id,
          expectedDecisionVersion: 1,
          commitmentId: c.id,
          expectedVersion: h.child(c.id).version,
          clientRequestId: h.uuid(),
          patch: { dueDate: date },
        }),
      ),
    );
  }
  let data = ok(await h.overview({ panel: 'overdue', ownedByMe: true }));
  assert.equal(data.values.length, 1);
  assert.equal(data.values[0].dueDate, dates[0]);
  ok(
    await h.childAct(children[0].id, 'cancel', 'manager', {
      reason: 'No longer required',
      cancellationDisposition: 'ordinary',
    }),
  );
  data = ok(await h.overview({ panel: 'overdue' }));
  assert.equal(data.values.length, 0);
});

test('observed page metrics and unsupported filters never imply installation totals or perform scans', async () => {
  const h = await harness();
  await caseWithProposal(h);
  const data = ok(await h.overview({ panel: 'awaiting-response' }));
  assert.equal(data.observedMetrics.records, 0);
  assert.ok(data.limitations.includes('eventual-index-empty-is-not-absence'));
  for (const input of [
    { panel: 'negotiations', projectKey: 'API' },
    { panel: 'dependency-risk', state: 'active' },
    { panel: 'overdue', state: 'made-up' },
  ]) {
    const sdk = instrumentCaseSdk(h.storage);
    assert.equal((await h.overview(input)).ok, false);
    assert.equal(sdk.pages + sdk.gets, 0);
  }
});

test('cross-installation roots and foreign source aggregates cannot disclose events', async () => {
  const h = await harness(),
    other = await harness();
  const foreign = ok(
    await other.decisionService.createDecision(
      other.request({
        clientRequestId: other.uuid(),
        title: 'Other installation only',
        description: 'Unrelated namespace',
        rationale: 'Authority isolation',
      }),
    ),
  ).decision;
  assert.equal(
    (
      await h.consequences.listConsequenceTimeline(
        h.request({ decisionId: foreign.id, source: 'decision' }),
      )
    ).ok,
    false,
  );
  const c = await h.create(),
    elsewhere = await other.create({ candidate: other.candidate('explicit-link') });
  assert.equal((await h.timeline({ source: 'case', caseId: elsewhere.id })).ok, false);
  const raw = h.storage.entities.get('impactledger-m3-case').get(c.id);
  raw.decisionId = foreign.id;
  assert.equal((await h.timeline({ source: 'case', caseId: c.id })).ok, false);
});

test('four actual outstanding proposal targets fit the explicit five-read decision-filtered overview plan', async () => {
  const h = await harness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  const children = [];
  for (let n = 0; n < 3; n++) {
    const child = await h.newChild();
    children.push(child);
    ok(await h.childAct(child.id, 'accept'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  }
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
  for (const child of children)
    ok(
      await h.negotiation.createImpactProposal(
        base({
          kind: 'commitment',
          targetId: child.id,
          expectedTargetVersion: h.child(child.id).version,
          terms: { title: 'Explicit agreed proposed scope' },
        }),
      ),
    );
  ok(
    await h.negotiation.createImpactProposal(
      base({ kind: 'case', terms: { proposedResolution: 'Proposed case resolution' } }),
    ),
  );
  // Populate the same raw page through real material revisions and case creation,not schema-only seeds.
  for (let n = 0; n < 19; n++) {
    ok(
      await h.decisionService.updateDecision(
        h.request({
          decisionId: h.parent.id,
          expectedVersion: n + 1,
          clientRequestId: h.uuid(),
          patch: { rationale: `Authored capacity context ${n}` },
        }),
      ),
    );
    const [changeId] = [...h.storage.entities.get('impactledger-decision-change')].at(-1);
    await h.create({
      expectedDecisionVersion: n + 2,
      candidate: { ...h.candidate(), decisionVersion: n + 2, changeId },
    });
  }
  const sdk = instrumentCaseSdk(h.storage);
  const data = ok(await h.overview({ panel: 'negotiations', decisionId: h.parent.id }));
  assert.equal(data.values[0].related.length, 4);
  assert.equal(sdk.gets, 5);
  assert.equal(sdk.pages, 1);
  assert.equal(
    data.values[0].related.every((r) => r.state === 'awaiting-response'),
    true,
  );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-negotiation-overview.json',
    JSON.stringify({ sdk, ledger: h.ledgers.at(-1), data }, null, 2) + '\n',
  );
});

test('full20-row overview bounds raw candidates without health hydration and preserves explicit continuation', async () => {
  const h = await harness();
  for (let n = 0; n < 25; n++) await h.newWorkspace(`Authored bounded workspace ${n}`);
  const sdk = instrumentCaseSdk(h.storage);
  const first = ok(await h.overview({ panel: 'dependency-risk' }));
  assert.equal(first.values.length, 20);
  assert.equal(first.observedMetrics.records, 20);
  assert.ok(first.nextCursor);
  assert.equal(sdk.pages, 1);
  assert.equal(sdk.gets, 0);
  assert.equal(sdk.rawRows, 20);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-overview-page.json',
    JSON.stringify(
      {
        sdk: structuredClone(sdk),
        ledger: h.ledgers.at(-1),
        responseBytes: Buffer.byteLength(JSON.stringify({ ok: true, data: first })),
      },
      null,
      2,
    ) + '\n',
  );
  const second = ok(await h.overview({ panel: 'dependency-risk', cursor: first.nextCursor }));
  assert.equal(second.values.length, 5);
  assert.equal(new Set([...first.values, ...second.values].map((v) => v.id)).size, 25);
  await writeFile(
    'static/hello-world/src/consequences/overview-pages.fixture.json',
    JSON.stringify(
      { first: { ok: true, data: first }, second: { ok: true, data: second } },
      null,
      2,
    ) + '\n',
  );
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
});

test('timeline distinguishes participation request and manager approval from self consent', async () => {
  const h = await harness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  const base = (extra, actor = 'requester') =>
    h.request(
      {
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        caseId: c.id,
        expectedVersion: h.current(c.id).version,
        clientRequestId: h.uuid(),
        ...extra,
      },
      actor,
    );
  const p = ok(
    await h.negotiation.createImpactProposal(base({ kind: 'participation', terms: {} })),
  ).proposal;
  ok(
    await h.negotiation.actImpactProposal(
      base(
        {
          proposalId: p.id,
          expectedProposalVersion: p.version,
          termsDigest: p.termsDigest,
          action: 'approve-participation',
          reason: 'Explicit manager approval',
        },
        'manager',
      ),
    ),
  );
  const data = ok(await h.timeline({ source: 'case', caseId: c.id }));
  assert.ok(
    data.events.some(
      (e) => e.action === 'proposal-created' && e.details.proposalKind === 'participation',
    ),
  );
  assert.ok(data.events.some((e) => e.description.includes('Manager explicitly approved')));
  assert.equal(
    data.events.some((e) => e.action === 'accept-responsibility'),
    false,
  );
});

test('timeline malformed/foreign parent events are gaps and never expose protected/private payloads', async () => {
  const h = await harness(),
    { c } = await caseWithProposal(h);
  const values = h.storage.entities.get('impactledger-m3-audit');
  const [key, raw] = [...values][0];
  values.set(key, { ...raw, aggregateId: 'impactcase_' + 'f'.repeat(32) });
  const data = ok(await h.timeline({ source: 'case', caseId: c.id }));
  assert.ok(data.events.every((e) => e.aggregateId === c.id));
  const original = h.repository.page.bind(h.repository);
  h.repository.page = async (plan) => {
    const p = await original(plan);
    if (plan.entity === 'impactledger-m3-audit')
      p.results = p.results.map((r) =>
        r.key === key ? { key, value: { ...raw, decisionId: 'decision_' + 'f'.repeat(32) } } : r,
      );
    return p;
  };
  const response = ok(await h.timeline({ source: 'case' }));
  assert.equal(response.historicalCoverage, 'historical-gap');
  assert.ok(!JSON.stringify(response).includes('creationToken'));
});

test('maximum change timeline verifies20immutable source audits in exactly21direct reads plus1query', async () => {
  const h = await harness();
  for (let n = 0; n < 24; n++)
    ok(
      await h.decisionService.updateDecision(
        h.request({
          decisionId: h.parent.id,
          expectedVersion: n + 1,
          clientRequestId: h.uuid(),
          patch: { rationale: `Immutable material rationale ${n}` },
        }),
      ),
    );
  const sdk = instrumentCaseSdk(h.storage);
  const data = ok(await h.timeline({ source: 'change' }));
  assert.equal(data.events.length, 20);
  assert.equal(sdk.gets, 21);
  assert.equal(sdk.pages, 1);
  assert.equal(sdk.rawRows, 41);
  assert.ok(data.nextCursor);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-change-timeline.json',
    JSON.stringify(
      {
        sdk,
        ledger: h.ledgers.at(-1),
        responseBytes: Buffer.byteLength(JSON.stringify({ ok: true, data })),
      },
      null,
      2,
    ) + '\n',
  );
});

test('maximum scoped M3 timeline directly validates20distinct immutable proposal kinds without confusing historical states', async () => {
  const h = await harness(),
    { c, p } = await caseWithProposal(h);
  let previous = p;
  for (let n = 0; n < 44; n++)
    previous = ok(
      await h.negotiation.createImpactProposal(
        h.request({
          decisionId: h.parent.id,
          expectedDecisionVersion: 1,
          caseId: c.id,
          expectedVersion: h.current(c.id).version,
          clientRequestId: h.uuid(),
          kind: 'case',
          terms: { proposedResolution: `Immutable alternative ${n}` },
          predecessorId: previous.id,
          expectedPredecessorVersion: previous.version,
        }),
      ),
    ).proposal;
  const first = ok(await h.timeline({ source: 'case', caseId: c.id }));
  const sdk = instrumentCaseSdk(h.storage);
  const data = ok(await h.timeline({ source: 'case', caseId: c.id, cursor: first.nextCursor }));
  // Oldest rows are valid too;event-time kind never depends on a proposal's later superseded state.
  assert.equal(data.events.length, 20);
  assert.equal(sdk.gets, 22);
  assert.equal(sdk.pages, 1);
  assert.equal(
    data.events.every(
      (e) =>
        e.action === 'proposal-created' ||
        ['created', 'assess', 'nominate', 'join', 'accept-responsibility'].includes(e.action),
    ),
    true,
  );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-case-timeline.json',
    JSON.stringify(
      {
        sdk,
        ledger: h.ledgers.at(-1),
        responseBytes: Buffer.byteLength(JSON.stringify({ ok: true, data })),
      },
      null,
      2,
    ) + '\n',
  );
});

test('selected case timeline still rejects a valid-shaped event with a foreign decision binding', async () => {
  const h = await harness(),
    c = await h.create();
  const original = h.repository.page.bind(h.repository);
  h.repository.page = async (plan) => {
    const p = await original(plan);
    if (plan.entity === 'impactledger-m3-audit')
      p.results = p.results.map((r) => ({
        ...r,
        value: { ...r.value, decisionId: 'decision_' + 'e'.repeat(32) },
      }));
    return p;
  };
  const data = ok(await h.timeline({ source: 'case', caseId: c.id }));
  assert.equal(data.events.length, 0);
  assert.equal(data.historicalCoverage, 'historical-gap');
});

test('cross-parent dependency history retains actual authored parent instead of relabeling it as the viewer root', async () => {
  const h = await harness(),
    w = await h.newWorkspace(),
    child = await h.newChild();
  ok(await h.enroll(w, child));
  const parent = ok(
    await h.decisionService.createDecision(
      h.request({
        clientRequestId: h.uuid(),
        title: 'Other participating parent',
        description: 'Authored distinct authority',
        rationale: 'Cross-parent dependency',
      }),
    ),
  ).decision;
  const other = await h.newChild(parent.id);
  ok(
    await h.dependencies.enrollDependencyCommitment(
      h.base(w, {
        decisionId: parent.id,
        commitmentId: other.id,
        expectedCommitmentVersion: other.version,
      }),
    ),
  );
  const data = ok(await h.timeline({ source: 'dependency', workspaceId: w.id }));
  assert.ok(data.events.some((e) => e.decisionId === parent.id));
  assert.equal(data.decisionId, h.parent.id);
});

test('required self-response filters use actual authored duty and never treat acknowledgement as execution consent', async () => {
  const h = await harness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  await h.consent(c.id);
  const p = h.current(c.id).participants[0];
  ok(
    await h.act(c.id, 'acknowledge', {
      expectedParticipantVersion: p.version,
      consentGeneration: h.current(c.id).consentGeneration,
    }),
  );
  const mine = ok(await h.overview({ panel: 'awaiting-response', requiresMyResponse: true }));
  assert.equal(mine.values.length, 1);
  assert.ok(mine.values[0].explanation.includes('acknowledgement is not execution consent'));
  const other = ok(
    await h.consequences.getConsequenceOverview(
      h.request({ panel: 'awaiting-response', requiresMyResponse: true }, 'other'),
    ),
  );
  assert.equal(other.values.length, 0);
  const participant = h.current(c.id).participants[0];
  ok(
    await h.act(c.id, 'challenge', {
      expectedParticipantVersion: participant.version,
      consentGeneration: h.current(c.id).consentGeneration,
      reason: 'Authored objection',
    }),
  );
  assert.equal(ok(await h.overview({ panel: 'challenges' })).values.length, 1);
  ok(await h.act(c.id, 'cancel', { reason: 'Explicitly cancelled case' }));
  assert.equal(ok(await h.overview({ panel: 'challenges' })).values.length, 0);
});

test('M3.8 maximum multibyte and escaped events navigate at pageSize1 without truncation or undisclosed cursor advance', async () => {
  const h = await harness();
  const text = '雪"\\\n'.repeat(1250).trim();
  for (let n = 0; n < 8; n++)
    ok(
      await h.decisionService.updateDecision(
        h.request({
          decisionId: h.parent.id,
          expectedVersion: n + 1,
          clientRequestId: h.uuid(),
          patch: { description: `${n}${text.slice(1)}`, rationale: `${n}${text.slice(1)}` },
        }),
      ),
    );
  const large = await h.timeline({ source: 'decision', pageSize: 20 });
  assert.equal(large.ok, false);
  const ids = new Set();
  let cursor;
  let maximumBytes = 0;
  for (let n = 0; n < 16; n++) {
    const result = await h.timeline({
      source: 'decision',
      pageSize: 1,
      ...(cursor ? { cursor } : {}),
    });
    const data = ok(result);
    maximumBytes = Math.max(maximumBytes, Buffer.byteLength(JSON.stringify(result)));
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 262144);
    for (const e of data.events) {
      ids.add(e.id);
      if (e.action === 'decision.updated')
        assert.equal(e.details.description.to, `${e.version - 2}${text.slice(1)}`);
    }
    if (!data.nextCursor) break;
    cursor = data.nextCursor;
  }
  assert.equal(ids.size, 9);
  const first = ok(await h.timeline({ source: 'decision', pageSize: 1 }));
  const following = ok(
    await h.timeline({ source: 'decision', pageSize: 2, cursor: first.nextCursor }),
  );
  assert.equal(following.events.length, 2);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-timeline-navigation.json',
    JSON.stringify(
      {
        records: ids.size,
        maximumBytes,
        default20Response: 'rejected-without-continuation',
        size1: 'all-authored-values-retained',
        cursorSizeChange: 'PASS',
      },
      null,
      2,
    ) + '\n',
  );
});
