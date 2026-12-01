import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildMap, canonicalRef } from '../src/teamwork-graph/map.mjs';
import { digest } from '../src/changes/records.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';
import { localAdmission } from './helpers/local-admission.mjs';
const fixture = JSON.parse(
  await readFile(
    new URL('../static/hello-world/src/impact-assessment/impact-map.fixture.json', import.meta.url),
  ),
);
const data = fixture.data,
  cloud = data.siteId,
  binding = data.graph.binding;
const parent = {
  id: data.decisionId,
  version: data.decisionVersion,
  title: 'Fictional decision',
  status: 'superseded',
};
const args = { parent, cloud, binding, findings: data.findings, observedAt: data.observedAt };
test('canonical provider identities unify only exact trusted site identifiers', () => {
  assert.equal(
    canonicalRef('work-item', '1', cloud, binding).id,
    canonicalRef('work-item', `ari:cloud:jira:${cloud}:issue/1`, cloud, binding).id,
  );
  assert.throws(() => canonicalRef('work-item', 'ari:cloud:jira:foreign:issue/1', cloud, binding));
  assert.notEqual(
    canonicalRef('work-item', '1', cloud, binding).id,
    canonicalRef('work-item', '2', cloud, binding).id,
  );
});
test('map keeps actual project connections and alternative routes to shared goals', () => {
  const map = buildMap(args);
  const shared = map.nodes.find((v) => v.type === 'goal');
  assert.equal(map.nodes.filter((v) => v.type === 'goal').length, 1);
  assert.equal(map.edges.filter((v) => v.target === shared.id).length, 2);
  assert.equal(map.edges.filter((v) => v.kind === 'issue-project').length, 3);
  assert.ok(map.edges.some((v) => v.pathIds.length > 1));
  for (const path of map.paths) assert.ok(path.nodes.length <= 6);
});
test('projection rejects forged provider combinations, foreign endpoints and conflicting evidence IDs', () => {
  const f = data.findings.find((v) => v.kind === 'issue-goal');
  assert.throws(() => buildMap({ ...args, findings: [{ ...f, provider: 'jira-rest' }] }));
  assert.throws(() =>
    buildMap({
      ...args,
      findings: [{ ...f, target: { ...f.target, id: 'ari:cloud:townsquare:foreign:goal/one' } }],
    }),
  );
  assert.throws(() => buildMap({ ...args, findings: [f, { ...f, coverage: 'partial' }] }));
  const missingSource = buildMap({ ...args, findings: [f] });
  assert.equal(missingSource.edges.length, 0);
  assert.equal(missingSource.nodes.length, 1);
});
test('node allocation discloses truncation and reserves authored context at saturation', () => {
  const origin = data.findings.find((v) => v.kind === 'explicit-link');
  const findings = [
    origin,
    ...Array.from({ length: 95 }, (_, i) => ({
      id: digest(['max', i]),
      contractVersion: 2,
      provider: 'teamwork-graph',
      kind: 'issue-goal',
      source: origin.target.id,
      target: {
        id: `ari:cloud:townsquare:${cloud}:goal/goal-${i}`,
        type: 'AtlassianGoal',
        label: 'G'.repeat(1000),
      },
      path: origin.path,
      observedAt: data.observedAt,
      coverage: 'observed',
    })),
  ];
  const commitments = Array.from({ length: 5 }, (_, i) => ({
    id: `commitment_${String(i).repeat(32)}`,
    title: 'Authored commitment',
    version: 1,
    status: 'open',
  }));
  const successor = { ...parent, id: `decision_${'b'.repeat(32)}` };
  const map = buildMap({ ...args, findings, commitments, successor });
  assert.equal(map.nodes.length, 80);
  assert.equal(map.nodes.filter((v) => v.type === 'commitment').length, 5);
  assert.equal(map.nodes.filter((v) => v.type === 'decision').length, 2);
  assert.ok(map.edges.length <= 120 && map.paths.length <= 240);
  assert.ok(map.limitations.includes('node-limit'));
  const bytes = Buffer.byteLength(
    JSON.stringify({ ok: true, data: { ...data, findings, graph: map } }),
  );
  assert.ok(bytes <= 524288);
  console.log(
    'Saturated normalized fixture',
    JSON.stringify({
      nodes: map.nodes.length,
      edges: map.edges.length,
      paths: map.paths.length,
      bytes,
    }),
  );
});
const link = {
  id: `worklink_${'a'.repeat(32)}`,
  decisionId: parent.id,
  version: 1,
  status: 'active',
  jiraIssueId: '1',
};
const request = {
  context: { accountId: 'reader', installationId: 'site', cloudId: cloud },
  payload: { decisionId: parent.id, expectedDecisionVersion: parent.version },
};
const issue = {
  id: '1',
  projectId: '10',
  key: 'API-12',
  summary: 'Current authorized summary',
  projectKey: 'API',
  projectName: 'Gateway',
  updatedAt: data.observedAt,
  relationships: [],
};
function serviceFixture({ list, source, query } = {}) {
  return createGraphContextService({
    admission: localAdmission(),
    repository: {
      getDecision: async () => parent,
      getWorkLink: async () => link,
      listWorkLinks: list ?? (async () => ({ values: [link] })),
    },
    provider: {
      jiraSource: source ?? (async () => issue),
      query: query ?? (async () => ({ nodes: [], coverage: 'empty-scope-ambiguous' })),
    },
  });
}
test('source association drift invalidates observation without a decision version change', async () => {
  let pages = 0;
  const service = serviceFixture({ list: async () => ({ values: ++pages === 1 ? [link] : [] }) });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CONFLICT');
});
test('current viewer source permission loss discards all earlier labels', async () => {
  let reads = 0;
  const service = serviceFixture({
    source: async () => {
      if (++reads > 1) throw new Error('private diagnostic');
      return issue;
    },
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, false);
  assert.ok(!JSON.stringify(result).includes(issue.summary));
  assert.ok(!JSON.stringify(result).includes('private diagnostic'));
});
test('cumulative oversized Graph consumption stops later traversal', async () => {
  let queries = 0;
  const service = serviceFixture({
    query: async (_kind, _source, _cloud, ledger) => {
      queries++;
      ledger.graphBytes = 131073;
      throw new Error('private');
    },
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, false);
  assert.equal(queries, 1);
});
test('failed Graph branches retain authorized Jira without calling it Graph success', async () => {
  const service = serviceFixture({
    query: async () => {
      throw new Error('private');
    },
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, true);
  assert.equal(result.data.findings.filter((v) => v.provider === 'teamwork-graph').length, 0);
  assert.ok(result.data.graph.edges.some((v) => v.kind === 'issue-project'));
  assert.ok(result.data.branches.some((v) => v.coverage === 'unavailable'));
});
test('context rejects conflicting duplicate finding bodies before destructive deduplication', async () => {
  const service = serviceFixture({
    query: async (kind) => ({
      coverage: 'observed',
      nodes:
        kind === 'goals'
          ? [
              {
                id: `ari:cloud:townsquare:${cloud}:goal/one`,
                type: 'AtlassianGoal',
                label: 'First label',
              },
              {
                id: `ari:cloud:townsquare:${cloud}:goal/one`,
                type: 'AtlassianGoal',
                label: 'Conflicting label',
              },
            ]
          : [],
    }),
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, false);
  assert.ok(!JSON.stringify(result).includes('Conflicting label'));
});
