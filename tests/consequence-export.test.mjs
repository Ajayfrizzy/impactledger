import { judgingHarness } from './helpers/judging-admission.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { ok } from './helpers/case-harness.mjs';
import { instrumentCaseSdk } from './helpers/case-sdk-ledger.mjs';
import { initializeConsistency } from '../src/dependencies/consistency.mjs';
import { ForgeConsequenceRepository } from '../src/consequences/repository.mjs';
import { createConsequenceExportService } from '../src/consequence-export/service.mjs';
import { bound } from '../src/consequence-export/projection.mjs';
import { bytes } from '../src/changes/records.mjs';
async function harness(options = {}) {
  const h = await dependencyHarness(options);
  await initializeConsistency(h.storage, options.installationId ?? 'installation-a', {
    quiescentCutover: true,
  });
  const ledgers = [];
  const service = createConsequenceExportService({
    admission: h.admission,
    repository: new ForgeConsequenceRepository({ storage: h.storage }),
    now: h.now,
    onLedger: (v) => ledgers.push(v),
  });
  return {
    ...h,
    exportService: service,
    export: () => service.exportDecisionConsequences(h.request({ decisionId: h.parent.id })),
    exportLedgers: ledgers,
  };
}
async function populated(options = {}) {
  const h = await harness(options),
    c = await h.create(),
    w = await h.newWorkspace(),
    a = await h.newChild(),
    b = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, b.id)));
  for (const child of [a, b]) ok(await h.enroll(w, child));
  await h.fulfill(a.id);
  await h.activate(w, a, b);
  await h.fulfill(b.id);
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
      base({ kind: 'case', terms: { proposedResolution: 'Explicit accepted resolution' } }),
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
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  ok(
    await h.act(c.id, 'resolve', { expectedCommitmentVersions: { [b.id]: h.child(b.id).version } }),
  );
  return { ...h, c, w, a, b };
}

test('populated consequence export validates real authored history,applied terms,closure and same-parent dependencies without provider data', async () => {
  const h = await populated(),
    sdk = instrumentCaseSdk(h.storage),
    result = await h.export(),
    d = ok(result);
  assert.equal(d.schemaVersion, 'impactledger.consequence-export.v1');
  assert.equal(d.cases.length, 1);
  assert.equal(d.proposals[0].state, 'applied');
  assert.equal(d.dependencies.length, 1);
  assert.equal(
    d.cases[0].closureHistory[0].dependencyEvidence.disclosure,
    'source-references-excluded',
  );
  for (const word of [
    'creationToken',
    'creationReceiptId',
    'creationIdentity',
    'evidenceRef',
    'ari:cloud:',
    'mutationId',
    'commitmentMutationId',
    'findingSignature',
  ])
    assert.ok(!JSON.stringify(d).includes(word), word);
  assert.equal(d.completeness.complete, false);
  assert.equal(sdk.pages, 4);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  assert.ok(sdk.gets <= 134);
  assert.equal(h.exportLedgers.at(-1).directReads, sdk.gets);
  assert.ok(bytes(result) <= 524288);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/consequence-export-ledger.json',
    JSON.stringify(
      {
        sdk,
        service: h.exportLedgers.at(-1),
        caseBytes: bytes(d.cases),
        responseBytes: bytes(result),
      },
      null,
      2,
    ) + '\n',
  );
  await writeFile(
    'static/hello-world/src/data-export/consequence.fixture.json',
    await format(JSON.stringify(result), { parser: 'json', printWidth: 100 }),
  );
});

test('owner and original creator remain separately authorized;unauthorized actor fails before category queries', async () => {
  const h = await harness();
  h.storage.entities.get('impactledger-decision').get(h.parent.id).ownerAccountId = 'new-owner';
  assert.equal((await h.export()).ok, true);
  assert.equal(
    (
      await h.exportService.exportDecisionConsequences(
        h.request({ decisionId: h.parent.id }, 'new-owner'),
      )
    ).ok,
    true,
  );
  const sdk = instrumentCaseSdk(h.storage);
  assert.equal(
    (
      await h.exportService.exportDecisionConsequences(
        h.request({ decisionId: h.parent.id }, 'outsider'),
      )
    ).ok,
    false,
  );
  assert.equal(sdk.gets, 1);
  assert.equal(sdk.pages, 0);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
});
for (const drift of ['disappeared', 'authority'])
  test(`parent ${drift} during collection cannot publish an export`, async () => {
    const h = await harness();
    h.storage.faults.add('page', () => {
      const values = h.storage.entities.get('impactledger-decision');
      if (drift === 'disappeared') values.delete(h.parent.id);
      else {
        const r = values.get(h.parent.id);
        r.ownerAccountId = 'other';
        r.createdByAccountId = 'other';
      }
    });
    assert.equal((await h.export()).ok, false);
  });

test('cross-parent dependency content is excluded without granting shared-workspace export authority', async () => {
  const h = await populated();
  const parent = ok(
    await h.decisionService.createDecision(
      h.request({
        clientRequestId: h.uuid(),
        title: 'Unrelated confidential authored context',
        description: 'Not exportable via shared workspace',
        rationale: 'Separate ownership',
      }),
    ),
  ).decision;
  const foreign = await h.newChild(parent.id);
  ok(
    await h.dependencies.enrollDependencyCommitment(
      h.base(h.w, {
        decisionId: parent.id,
        commitmentId: foreign.id,
        expectedCommitmentVersion: foreign.version,
      }),
    ),
  );
  await h.fulfill(foreign.id);
  await h.activate(h.w, foreign, h.a);
  const d = ok(await h.export());
  assert.equal(d.dependencies.length, 1);
  assert.ok(!JSON.stringify(d).includes(parent.id));
  assert.ok(!JSON.stringify(d).includes(foreign.id));
  assert.ok(!JSON.stringify(d).includes(parent.title));
});

test('whole-record deterministic pruning preserves all retained values and repairs referential integrity', async () => {
  const h = await populated(),
    original = ok(await h.export());
  const a = structuredClone(original),
    b = structuredClone(original),
    budget = bytes({ ok: true, data: original }) - 3000;
  bound(a, bytes, budget);
  bound(b, bytes, budget);
  assert.deepEqual(a, b);
  assert.equal(a.completeness.payloadLimited, true);
  assert.ok(bytes({ ok: true, data: a }) <= budget);
  const caseIds = new Set(a.cases.map((c) => c.id)),
    proposalIds = new Set(a.proposals.map((p) => p.id));
  assert.ok(a.proposals.every((p) => caseIds.has(p.caseId)));
  assert.ok(
    a.auditHistory.every(
      (e) =>
        caseIds.has(e.aggregateId) &&
        (!e.changes.proposalId || proposalIds.has(e.changes.proposalId)),
    ),
  );
  for (const key of ['cases', 'changes', 'proposals', 'auditHistory', 'dependencies'])
    for (const record of a[key])
      assert.deepEqual(
        record,
        original[key].find((r) => r.id === record.id),
      );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/consequence-pruning-ledger.json',
    JSON.stringify(
      {
        initialBytes: bytes({ ok: true, data: original }),
        budget,
        resultBytes: bytes({ ok: true, data: a }),
        categories: a.completeness.categories,
      },
      null,
      2,
    ) + '\n',
  );
});

test('missing consistency authority excludes dependencies without bootstrap;cross-installation and admission remain closed', async () => {
  const h = await populated();
  h.storage.entities.get('impactledger-dependency-consistency').clear();
  const sdk = instrumentCaseSdk(h.storage);
  const d = ok(await h.export());
  assert.equal(d.dependencies.length, 0);
  assert.equal(d.completeness.categories.dependencies.coverage, 'unavailable');
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  let calls = 0;
  const denied = createConsequenceExportService({
    repository: new Proxy(
      {},
      {
        get() {
          calls++;
          throw Error('private');
        },
      },
    ),
  });
  assert.equal(
    (await denied.exportDecisionConsequences(h.request({ decisionId: h.parent.id }))).ok,
    false,
  );
  assert.equal(calls, 0);
  const other = await harness();
  const foreign = ok(
    await other.decisionService.createDecision(
      other.request({
        clientRequestId: other.uuid(),
        title: 'Other installation decision',
        description: 'Separate namespace',
        rationale: 'Isolation',
      }),
    ),
  ).decision;
  assert.equal(
    (await h.exportService.exportDecisionConsequences(h.request({ decisionId: foreign.id }))).ok,
    false,
  );
});

test('actual512KiB export pruning handles maximum escaped/multibyte history and retained verified closures as whole records', async () => {
  const h = await populated({ installationId: INSTALLATION });
  for (let n = 1; n < 8; n++) {
    ok(await h.act(h.c.id, 'reopen', { reason: `Explicit retained reassessment ${n}` }));
    await h.consent(h.c.id);
    ok(await h.act(h.c.id, 'agree'));
    ok(await h.act(h.c.id, 'start-execution'));
    ok(
      await h.act(h.c.id, 'resolve', {
        expectedCommitmentVersions: { [h.b.id]: h.child(h.b.id).version },
      }),
    );
  }
  const text = '雪"\\\n'.repeat(1250).trim();
  for (let n = 0; n < 20; n++)
    ok(
      await h.decisionService.updateDecision(
        h.request({
          decisionId: h.parent.id,
          expectedVersion: n + 1,
          clientRequestId: h.uuid(),
          patch: {
            description: `${n}${text.slice(String(n).length)}`,
            rationale: `${n}${text.slice(String(n).length)}`,
          },
        }),
      ),
    );
  const sdk = instrumentCaseSdk(h.storage),
    result = await h.export(),
    data = ok(result);
  assert.equal(data.completeness.payloadLimited, true);
  assert.ok(bytes(result) <= 524288);
  assert.equal(sdk.claimAttempts + sdk.transactions, 0);
  assert.equal(sdk.pages, 4);
  assert.ok(sdk.gets <= 134);
  for (const change of data.changes) {
    const raw = h.storage.entities.get('impactledger-decision-change').get(change.id);
    assert.deepEqual(
      change.changes,
      h.storage.entities.get('impactledger-audit-event').get(raw.auditId).changes,
    );
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maximum-consequence-export-ledger.json',
    JSON.stringify(
      {
        sdk,
        service: h.exportLedgers.at(-1),
        responseBytes: bytes(result),
        categories: data.completeness.categories,
        wholeValuesRetained: true,
      },
      null,
      2,
    ) + '\n',
  );
  const judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  judge.tick(120000);
  const admitted = await judge.invoke(
    'exportDecisionConsequences',
    { decisionId: h.parent.id },
    h.exportService.exportDecisionConsequences,
  );
  assert.equal(admitted.ok, true, JSON.stringify({ admitted, ledger: judge.ledger.at(-1) }));
  assert.equal(admitted.data.completeness.payloadLimited, true);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-maximum-consequence-export-ledger.json',
    JSON.stringify(judge.ledger.at(-1), null, 2) + '\n',
  );
});
