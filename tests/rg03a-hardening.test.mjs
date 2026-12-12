import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import sdkTransaction from '../node_modules/@forge/kvs/out/transaction-api.js';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { localAdmission } from './helpers/local-admission.mjs';
import { createDecisionService, stableId } from '../src/decisions/service.mjs';
import {
  ForgeDecisionRepository,
  DECISION_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
} from '../src/decisions/forge-repository.mjs';
import { auditIdentity, committedValue, OWNERSHIP } from '../src/decisions/ownership.mjs';
import { CHANGE_ENTITY, bytes } from '../src/changes/records.mjs';
import { ForgeCaseRepository } from '../src/cases/repository.mjs';
import { decision as validateParent } from '../src/consequences/validation.mjs';
import { initializeConsistency, readConsistency } from '../src/dependencies/consistency.mjs';
const requestId = '11111111-1111-4111-8111-111111111111';
const req = (payload, actor = 'owner', installation = 'local') => ({
  payload,
  context: { accountId: actor, installationId: installation },
});
function setup(storage = new FakeStorage()) {
  const repo = new ForgeDecisionRepository({ storage });
  const service = createDecisionService({
    admission: localAdmission(),
    repository: repo,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
    now: () => '2026-11-30T12:00:00.000Z',
  });
  const input = {
    title: 'Release hardening',
    description: 'Description',
    rationale: 'Rationale',
    clientRequestId: requestId,
  };
  return {
    storage,
    repo,
    service,
    input,
    create: (extra = {}) => service.createDecision(req({ ...input, ...extra })),
  };
}
const ok = (v) => {
  assert.equal(v.ok, true, JSON.stringify(v));
  return v.data;
};
for (const entity of [DECISION_ENTITY, AUDIT_ENTITY])
  for (const foreign of [
    { malformed: 'foreign' },
    {
      creationState: 'reserved',
      creationToken: 'f'.repeat(64),
      creationReceiptId: stableId('mutation', 'foreign'),
      creationFingerprint: 'e'.repeat(64),
    },
  ])
    test(`actual ${entity} occupied key cannot be overwritten (${foreign.creationState ?? 'malformed'})`, async () => {
      const h = setup(),
        id =
          entity === DECISION_ENTITY
            ? stableId('decision', 'owner', requestId)
            : auditIdentity(stableId('mutation', 'owner', requestId), 'decision.created');
      h.storage.entities.get(entity).set(id, structuredClone(foreign));
      assert.equal((await h.create()).ok, false);
      assert.deepEqual(h.storage.entities.get(entity).get(id), foreign);
      assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'reserved');
    });
for (const entity of [DECISION_ENTITY, AUDIT_ENTITY])
  test(`lost ${entity} claim acknowledgement requires explicit equivalent recovery`, async () => {
    const h = setup();
    h.storage.faults.add(
      'reservation.after',
      new Error('lost claim acknowledgement'),
      (c) => c.entity === entity,
    );
    assert.equal((await h.create()).ok, false);
    assert.equal(
      [...h.storage.entities.get(DECISION_ENTITY).values()].filter(
        (v) => v.creationState === 'committed',
      ).length,
      0,
    );
    const result = ok(await h.create());
    assert.equal(result.decision.version, 1);
    assert.equal(h.storage.entities.get(AUDIT_ENTITY).size, 1);
    const before = structuredClone([...h.storage.entities]);
    assert.equal(ok(await h.create()).duplicate, true);
    assert.deepEqual([...h.storage.entities], before);
  });
test('decision and audit reservations are excluded from direct,indexed,parent and export-facing repository reads', async () => {
  const h = setup();
  h.storage.failTransaction = true;
  assert.equal((await h.create()).ok, false);
  const id = stableId('decision', 'owner', requestId),
    raw = h.storage.entities.get(DECISION_ENTITY).get(id);
  assert.deepEqual(Object.keys(raw).sort(), OWNERSHIP.slice().sort());
  assert.ok(bytes(raw) <= 1024);
  assert.equal(await h.repo.getDecision('local', id), undefined);
  assert.equal((await h.repo.listDecisions('local', { limit: 20 })).values.length, 0);
  assert.equal((await h.repo.listAuditEvents('local', id)).values.length, 0);
  assert.equal(
    await new ForgeCaseRepository({ storage: h.storage }).raw(DECISION_ENTITY, id),
    undefined,
  );
  assert.throws(() => validateParent(raw, id));
  const publicResult = await h.service.getDecision(req({ decisionId: id }));
  assert.equal(publicResult.ok, false);
  // Even a malformed placeholder carrying authored fields cannot become a dependency parent.
  assert.equal(committedValue({ ...raw, version: 1, status: 'approved' }), undefined);
});
test('abandoned next-version mutation cannot occupy a competing audit identity;loser remains isolated', async () => {
  const h = setup(),
    d = ok(await h.create()).decision;
  const payload = {
    decisionId: d.id,
    expectedVersion: 1,
    patch: { description: 'New description' },
    clientRequestId: '22222222-2222-4222-8222-222222222222',
  };
  h.storage.failTransaction = true;
  assert.equal((await h.service.updateDecision(req(payload))).ok, false);
  const competitor = {
    ...payload,
    patch: { description: 'Competing description' },
    clientRequestId: '33333333-3333-4333-8333-333333333333',
  };
  assert.equal(ok(await h.service.updateDecision(req(competitor))).decision.version, 2);
  assert.equal((await h.service.updateDecision(req(payload))).ok, false);
  const events = [...h.storage.entities.get(AUDIT_ENTITY).values()];
  assert.equal(events.filter((v) => v.creationState === 'committed').length, 2);
  assert.equal(events.filter((v) => v.creationState === 'reserved').length, 1);
});
test('lost transaction acknowledgement recovers exact immutable result with no extra consistency advance', async () => {
  const h = setup(),
    d = ok(await h.create()).decision;
  await initializeConsistency(h.storage, 'local', { quiescentCutover: true });
  h.storage.faults.add('transaction.after', new Error('lost commit acknowledgement'));
  const p = {
    decisionId: d.id,
    expectedVersion: 1,
    patch: { rationale: 'Updated' },
    clientRequestId: '22222222-2222-4222-8222-222222222222',
  };
  const first = ok(await h.service.updateDecision(req(p)));
  assert.equal(first.duplicate, true);
  assert.equal((await readConsistency(h.storage, 'local')).revision, 2);
  assert.deepEqual(ok(await h.service.updateDecision(req(p))), first);
  assert.equal((await readConsistency(h.storage, 'local')).revision, 2);
  const audit = [...h.storage.entities.get(AUDIT_ENTITY).values()].find(
    (v) => v.decisionVersion === 2,
  );
  audit.creationToken = 'f'.repeat(64);
  assert.equal((await h.service.updateDecision(req(p))).ok, false);
});
test('maximum multibyte and escaped authored fields use supported actual SDK conditions without fourth-argument policy', async () => {
  const h = setup(),
    wires = [];
  const transact = h.storage.transact.bind(h.storage);
  h.storage.transact = () => {
    const fake = transact(),
      sdk = new sdkTransaction.TransactionBuilderImpl({
        transact: async (wire) => {
          wires.push(wire);
          await fake.execute();
        },
      });
    return {
      set(...args) {
        assert.equal(args.length, 3);
        fake.set(...args);
        sdk.set(...args);
        return this;
      },
      check(...args) {
        fake.check(...args);
        sdk.check(...args);
        return this;
      },
      execute() {
        return sdk.execute();
      },
    };
  };
  const text = '漢\\"'.repeat(1666) + '漢漢';
  assert.equal(text.length, 5000);
  const created = ok(await h.create({ description: text, rationale: text }));
  assert.equal(created.decision.description, text);
  const wire = wires[0];
  assert.equal(wire.set.length, 4);
  assert.ok(bytes(wire) <= 524288);
  for (const entity of [DECISION_ENTITY, AUDIT_ENTITY]) {
    const op = wire.set.find((x) => x.entityName === entity);
    assert.ok(op.conditions);
    const serialized = JSON.stringify(op.conditions);
    for (const field of OWNERSHIP) assert.ok(serialized.includes(field));
    assert.ok(!JSON.stringify(op).includes('FAIL_IF_EXISTS'));
  }
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()][0];
  assert.equal(receipt.changeEvidenceVersion, 2);
  assert.ok(
    [...h.storage.entities.get(CHANGE_ENTITY).values()].every((v) => v.state === 'committed'),
  );
  const detail = ok(await h.service.getDecision(req({ decisionId: created.decision.id })));
  for (const field of OWNERSHIP) assert.ok(!JSON.stringify(detail).includes(field));
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/supported-wire-ledger.json',
    JSON.stringify(
      {
        wireBytes: bytes(wire),
        transactionOperations: wire.set.length,
        authoredCharacters: text.length,
        positiveOwnedTargets: 2,
        unsupportedTransactionPolicy: false,
        hostedExecution: 'NOT RUN',
      },
      null,
      2,
    ) + '\n',
  );
});
test('separate local installation namespaces cannot recover another installation reservation', async () => {
  const a = setup(),
    b = setup();
  a.storage.failTransaction = true;
  assert.equal((await a.create()).ok, false);
  ok(await b.create());
  assert.equal(
    await a.repo.getDecision('local', stableId('decision', 'owner', requestId)),
    undefined,
  );
});

test('all parent-facing feature families fail closed on an actual decision reservation', async () => {
  const { dependencyHarness } = await import('./helpers/dependency-harness.mjs');
  const h = await dependencyHarness();
  const before = structuredClone(h.storage.entities.get(DECISION_ENTITY).get(h.parent.id));
  const marker = {
    creationState: 'reserved',
    creationToken: 'a'.repeat(64),
    creationReceiptId: stableId('mutation', 'private'),
    creationFingerprint: 'b'.repeat(64),
  };
  h.storage.entities.get(DECISION_ENTITY).set(h.parent.id, marker);
  const { createMonitoringService } = await import('../src/monitoring/service.mjs');
  const { createGraphContextService } = await import('../src/teamwork-graph/service.mjs');
  const { createImpactAssessmentService } = await import('../src/impact-assessment/service.mjs');
  const { createWorkLinkService } = await import('../src/work-links/service.mjs');
  const { createDecisionExportService } = await import('../src/export/service.mjs');
  const { createFollowThroughExportService } =
    await import('../src/follow-through-export/service.mjs');
  const { createConsequenceExportService } = await import('../src/consequence-export/service.mjs');
  const { createConsequenceService } = await import('../src/consequences/service.mjs');
  const { ForgeConsequenceRepository } = await import('../src/consequences/repository.mjs');
  const { createLifecyclePlanner } = await import('../src/lifecycle/planner.mjs');
  const raw = new ForgeConsequenceRepository({ storage: h.storage });
  const monitoring = createMonitoringService({
    admission: h.admission,
    decisions: h.decisions,
    repository: h.repository,
    changes: h.changes,
    commitments: {},
  });
  const graph = createGraphContextService({
    admission: h.admission,
    repository: h.decisions,
    provider: {},
    commitmentsRepository: {},
    changesRepository: h.changes,
    caseRepository: h.repository,
  });
  const impact = createImpactAssessmentService({
    admission: h.admission,
    repository: h.decisions,
    workItemProvider: {},
  });
  const links = createWorkLinkService({
    admission: h.admission,
    repository: h.decisions,
    workItemProvider: {},
  });
  const exp = createDecisionExportService({
    admission: h.admission,
    repository: h.decisions,
    workItemProvider: {},
  });
  const follow = createFollowThroughExportService({
    admission: h.admission,
    decisions: h.decisions,
    repository: {},
  });
  const consequences = createConsequenceService({ admission: h.admission, repository: raw });
  const exported = createConsequenceExportService({ admission: h.admission, repository: raw });
  const p = h.request({ decisionId: h.parent.id }),
    versioned = h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 });
  const cases = [
    ['detail', () => h.decisionService.getDecision(p)],
    ['work associations', () => links.listWorkLinks(p)],
    ['commitments', () => h.commitments.listDecisionCommitments(p)],
    ['cases', () => h.service.listImpactCases(p)],
    ['monitoring', () => monitoring.getDecisionMonitoring(versioned)],
    ['Graph map', () => graph.getDecisionGraphContext(versioned)],
    ['Jira impact', () => impact.generateImpactAssessment(p)],
    ['export v2', () => exp.exportDecision(p)],
    ['follow-through v1', () => follow.exportDecisionFollowThrough(p)],
    ['consequence v1', () => exported.exportDecisionConsequences(p)],
    [
      'timeline',
      () =>
        consequences.listConsequenceTimeline(
          h.request({ decisionId: h.parent.id, source: 'decision' }),
        ),
    ],
    [
      'overview',
      () =>
        consequences.getConsequenceOverview(
          h.request({ panel: 'case-directory', decisionId: h.parent.id }),
        ),
    ],
  ];
  const rows = [];
  for (const [family, run] of cases) {
    const start = h.storage.faults.calls.length;
    const result = await run();
    assert.equal(result.ok, false, family);
    assert.ok(
      h.storage.faults.calls
        .slice(start)
        .some(
          (c) =>
            c.stage === 'read' &&
            c.context.entity === DECISION_ENTITY &&
            c.context.key === h.parent.id,
        ),
      family + ' validates actual parent',
    );
    assert.ok(!JSON.stringify(result).includes(marker.creationToken));
    rows.push({ family, status: 'PASS' });
  }
  let inventoryCalls = 0;
  const inventory = Object.fromEntries(
    [
      'listDecisionCommitmentCandidates',
      'listDecisionCommitmentAuditCandidates',
      'listDecisionCommitmentReceiptCandidates',
      'listCommitmentParticipantCandidates',
    ].map((k) => [
      k,
      async () => {
        inventoryCalls++;
        throw new Error('must not collect');
      },
    ]),
  );
  const planner = createLifecyclePlanner({
    admission: h.admission,
    repository: h.decisions,
    commitmentInventory: inventory,
    installationAuthorizer: { requireInstallationAdmin: async () => true },
  });
  await assert.rejects(
    planner.planDecisionDeletion({
      installationKey: 'installation-a',
      actorAccountId: 'manager',
      targetDecisionId: h.parent.id,
    }),
    (e) => e.code === 'NOT_FOUND',
  );
  assert.equal(inventoryCalls, 0);
  rows.push({ family: 'deletion inventory', status: 'PASS' });
  const blockedDependency = await h.dependencies.createDependencyWorkspace(
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      clientRequestId: h.uuid(),
      title: 'Reserved parent blocked',
      description: 'Private incomplete parent',
    }),
  );
  assert.equal(blockedDependency.ok, false);
  assert.equal(blockedDependency.error.code, 'NOT_FOUND');
  rows.push({ family: 'dependency parent', status: 'PASS' });
  h.storage.entities.get(DECISION_ENTITY).set(h.parent.id, before);
  assert.equal((await h.decisions.getDecision('installation-a', h.parent.id)).id, h.parent.id);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/parent-reader-isolation.json',
    JSON.stringify(rows, null, 2) + '\n',
  );
});

test('new receipt malformed ownership cannot be adopted or overwritten', async () => {
  for (const mutate of [
    (r) => {
      delete r.creationToken;
    },
    (r) => {
      r.unrecognized = 'foreign';
    },
    (r) => {
      r.changeEvidenceVersion = 1;
    },
  ]) {
    const h = setup();
    h.storage.failTransaction = true;
    assert.equal((await h.create()).ok, false);
    const key = stableId('mutation', 'owner', requestId),
      stored = h.storage.entities.get(MUTATION_ENTITY).get(key);
    mutate(stored);
    const snapshot = structuredClone(stored);
    assert.equal((await h.create()).ok, false);
    assert.deepEqual(h.storage.entities.get(MUTATION_ENTITY).get(key), snapshot);
  }
});
test('SDK-facing request and record-operation ledger is bounded through fresh,recovery,replay and lost acknowledgement', async () => {
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const rows = [];
  for (const scenario of [
    'fresh-create',
    'interrupted-create-recovery',
    'lost-ack-create',
    'completed-create-replay',
    'fresh-update',
    'lost-ack-update',
  ]) {
    const h = setup();
    let payload;
    if (scenario.includes('update')) {
      const d = ok(await h.create()).decision;
      await initializeConsistency(h.storage, 'local', { quiescentCutover: true });
      payload = {
        decisionId: d.id,
        expectedVersion: 1,
        patch: { description: 'Changed' },
        clientRequestId: '22222222-2222-4222-8222-222222222222',
      };
    }
    if (scenario === 'interrupted-create-recovery') {
      h.storage.failTransaction = true;
      assert.equal((await h.create()).ok, false);
    }
    if (scenario === 'completed-create-replay') ok(await h.create());
    const sdk = instrumentCaseSdk(h.storage);
    if (scenario.startsWith('lost-ack'))
      h.storage.faults.add('transaction.after', new Error('lost ack'));
    ok(await (payload ? h.service.updateDecision(req(payload)) : h.create()));
    assert.ok(sdk.gets <= 11);
    assert.ok(sdk.claimAttempts <= 4);
    assert.ok(sdk.transactions <= 1);
    assert.equal(sdk.pages, 0);
    rows.push({
      scenario,
      ...sdk,
      apiRequests: sdk.gets + sdk.claimAttempts + sdk.transactions,
      logicalRecordOperations:
        sdk.gets + sdk.claimAttempts + sdk.transactionSets + sdk.transactionChecks,
    });
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/decision-operation-ledger.json',
    JSON.stringify(
      {
        rows,
        analyticalMaximum: {
          directReads: 11,
          standaloneClaimAttempts: 4,
          transactionOperations: 6,
          apiRequests: 15,
          logicalRecordOperations: 20,
        },
        note: 'Independent maxima are not all simultaneously reachable. Supersession/recovery paths derive from fixed branches;not hosted billing or execution.',
      },
      null,
      2,
    ) + '\n',
  );
});

test('work-association audit recovery requires the private winning receipt token,never a token adopted from the target', async () => {
  const h = setup(),
    parent = ok(await h.create()).decision;
  const link = {
    id: stableId('worklink', 'fixture'),
    decisionId: parent.id,
    jiraIssueId: '1',
    jiraIssueKey: 'IMP-1',
    relationshipIntent: 'implements',
    creatorAccountId: 'owner',
    status: 'active',
    version: 1,
    createdAt: parent.createdAt,
    updatedAt: parent.updatedAt,
  };
  const mutation = {
    id: stableId('mutation', 'link-fixture'),
    fingerprint: 'c'.repeat(64),
    actorAccountId: 'owner',
    operation: 'decision.work-link.create',
    decisionId: parent.id,
    state: 'reserved',
    createdAt: parent.createdAt,
  };
  const event = {
    id: stableId('audit', 'legacy-link'),
    decisionId: parent.id,
    workLinkId: link.id,
    workLinkVersion: 1,
    decisionVersion: 1,
    action: 'decision.work-link.created',
    actorAccountId: 'owner',
    occurredAt: parent.createdAt,
    changes: {},
  };
  const run = () =>
    h.repo.createWorkLinkWithAudit('local', link, event, mutation, {
      decisionId: parent.id,
      expectedVersion: 1,
    });
  h.storage.failTransaction = true;
  await assert.rejects(run());
  const key = auditIdentity(mutation.id, event.action),
    audit = h.storage.entities.get(AUDIT_ENTITY).get(key);
  audit.creationToken = 'f'.repeat(64);
  const before = structuredClone(audit);
  await assert.rejects(run(), (e) => e.code === 'IDEMPOTENCY_CONFLICT');
  assert.deepEqual(h.storage.entities.get(AUDIT_ENTITY).get(key), before);
});
