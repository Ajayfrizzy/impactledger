import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { hostedHarness, INSTALLATION } from './helpers/hosted-admission.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { AllowWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createMonitoringService } from '../src/monitoring/service.mjs';
import { ForgeCommitmentRepository } from '../src/commitments/forge-repository.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';
import { initializeConsistency } from '../src/dependencies/consistency.mjs';
import { stableId } from '../src/decisions/service.mjs';
import { canonical, hash } from '../src/admission/hosted-records.mjs';

test('R-G03B.1 finite verification fixture preflight and six actual admitted product steps', async () => {
  const h = await dependencyHarness({ installationId: INSTALLATION });
  await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
  const requestId = '00000301-1111-4111-8111-111111111111',
    decisionId = stableId('decision', 'manager', requestId);
  const source = await readFile('static/hello-world/src/verification/config.ts', 'utf8');
  assert.ok(source.includes(decisionId));
  const links = createWorkLinkService({
    admission: h.admission,
    repository: h.decisions,
    workItemProvider: new AllowWorkItemProvider(),
    now: h.now,
  });
  const monitoring = createMonitoringService({
    admission: h.admission,
    decisions: h.decisions,
    changes: h.changes,
    repository: h.repository,
    commitments: new ForgeCommitmentRepository({ storage: h.storage }),
    now: h.now,
  });
  const graph = createGraphContextService({
    admission: h.admission,
    repository: h.decisions,
    provider: h.provider,
    commitmentsRepository: new ForgeCommitmentRepository({ storage: h.storage }),
    changesRepository: h.changes,
    caseRepository: h.repository,
    now: h.now,
  });
  const steps = [
    [
      'createDecision',
      {
        clientRequestId: requestId,
        title: 'R-G03B.1 fictional verification decision',
        description: 'Approved fictional authored fixture only',
        rationale: 'Verify hosted admission and current-user authorization',
      },
      h.decisionService.createDecision,
    ],
    [
      'createDecisionWorkLink',
      {
        decisionId,
        clientRequestId: '00000302-1111-4111-8111-111111111111',
        jiraIssue: 'VERIFY-1',
        relationshipIntent: 'implements',
      },
      links.createWorkLink,
    ],
    ['getDecision', { decisionId }, h.decisionService.getDecision],
    [
      'getDecisionMonitoring',
      { decisionId, expectedDecisionVersion: 1 },
      monitoring.getDecisionMonitoring,
    ],
    [
      'getDecisionGraphContext',
      { decisionId, expectedDecisionVersion: 1 },
      graph.getDecisionGraphContext,
    ],
    ['listImpactCases', { decisionId }, h.service.listImpactCases],
  ];
  const snapshot = structuredClone(h.storage.entities),
    keys = new Map(),
    queries = new Set(),
    sources = new Set();
  const add = (name, key) => {
    if (!keys.has(name)) keys.set(name, new Set());
    keys.get(name).add(key);
  };
  const entity = h.storage.entity.bind(h.storage),
    transact = h.storage.transact.bind(h.storage),
    providerQuery = h.provider.query;
  h.provider.query = (...args) => {
    sources.add(args[1]);
    return providerQuery(...args);
  };
  h.storage.entity = (name) => {
    const target = entity(name);
    return {
      ...target,
      get: (key) => {
        add(name, key);
        return target.get(key);
      },
      set: (key, ...rest) => {
        add(name, key);
        return target.set(key, ...rest);
      },
      query: () => {
        const q = target.query(),
          index = q.index.bind(q);
        q.index = (nameIndex, options) => {
          queries.add(canonical([name, nameIndex, options?.partition ?? null]));
          const b = index(nameIndex, options),
            get = b.getMany.bind(b);
          b.getMany = async () => {
            const r = await get();
            for (const row of r.results) add(name, row.key);
            return r;
          };
          return b;
        };
        return q;
      },
    };
  };
  h.storage.transact = () => {
    const tx = transact();
    for (const method of ['set', 'check']) {
      const original = tx[method].bind(tx);
      tx[method] = (...args) => {
        add(args.at(-1).entityName, args[0]);
        original(...args);
        return tx;
      };
    }
    return tx;
  };
  for (const [name, payload, action] of steps) {
    const r = await action(h.request(payload));
    assert.equal(r.ok, true, canonical({ name, r }));
  }
  const scope = {
    roots: [decisionId],
    keys: Object.fromEntries([...keys].map(([n, v]) => [n, [...v].sort()])),
    queries: [...queries].sort(),
    providers: {
      jiraReferences: ['VERIFY-1', '10001', '2'],
      projectKeys: [],
      graphSources: [...sources].sort(),
    },
  };
  h.storage.entities = snapshot;
  const runner = hostedHarness({ storage: h.storage, scope });
  await runner.bootstrap();
  const results = [];
  for (const [name, payload, action] of steps) {
    const r = await runner.invoke(name, payload, (request) =>
      action({ ...request, context: { ...h.request({}).context, ...request.context } }),
    );
    assert.equal(r.ok, true, canonical({ name, r, ledger: runner.ledger.at(-1) }));
    results.push({ resolver: name, result: 'PASS LOCAL', payload });
  }
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/fictional-fixture-plan.json',
    JSON.stringify(
      {
        status: 'SYNTHETIC LOCAL ONLY;not real authorization',
        actorRoles: ['operator', 'manager', 'reviewer'],
        installation: INSTALLATION,
        decisionId,
        scope,
        scopeDigest: hash(scope),
        steps: results,
        providerEvidence: 'Explicit local stand-ins;no hosted Jira/Graph evidence',
      },
      null,
      2,
    ) + '\n',
  );
});
