import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TeamworkGraphProvider, QUERIES } from '../src/teamwork-graph/provider.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';
import { localAdmission } from './helpers/local-admission.mjs';
const cloud = '11111111-1111-4111-8111-111111111111',
  id = 'decision_' + 'a'.repeat(32);
const request = {
  context: { accountId: 'reader', installationId: 'site', cloudId: cloud },
  payload: { decisionId: id, expectedDecisionVersion: 1 },
};
const parent = { id, version: 1, title: 'Decision title', status: 'draft' };
const links = [1, 2].map((n) => ({
  id: 'worklink_' + String(n).repeat(32),
  decisionId: id,
  status: 'active',
  version: 1,
  jiraIssueId: String(n),
}));
const ledger = () => ({ graphCalls: 0, jiraCalls: 0, graphBytes: 0, rawNodes: 0 });
function response(data, status = 200) {
  return { ok: status === 200, status, text: async () => JSON.stringify(data) };
}
function providerFixture({ failure, empty = false } = {}) {
  const calls = [];
  const provider = new TeamworkGraphProvider({
    apiClient: {
      asUser() {
        return {
          requestJira: async () =>
            response({
              id: '1',
              fields: { project: { id: '10' }, updated: '2026-11-28T12:00:00.000Z' },
            }),
          requestTeamworkGraph: async (document, variables) => {
            calls.push({ document, variables });
            if (failure) return response(failure.data, failure.status);
            const kind = Object.keys(QUERIES).find((k) => QUERIES[k].document === document);
            const spec = QUERIES[kind];
            const edges = empty
              ? []
              : Array.from({ length: spec.limit }, (_, i) => ({
                  node: {
                    __typename: spec.type,
                    id:
                      kind === 'teams'
                        ? `ari:cloud:identity::team/team-${i}`
                        : `ari:cloud:${kind === 'goals' ? 'townsquare' : 'jira'}:${cloud}:${kind === 'goals' ? 'goal' : 'project'}/${i + 1}`,
                    ...(kind === 'goals'
                      ? { name: `Goal ${i}` }
                      : kind === 'teams'
                        ? { displayName: `Team ${i}` }
                        : { name: `Space ${i}` }),
                  },
                }));
            return response({
              data: { [spec.field]: { edges, pageInfo: { hasNextPage: false, endCursor: null } } },
            });
          },
        };
      },
    },
  });
  return { provider, calls };
}
test('genuine SDK asUser static curated method, all three paths and full raw allocation', async () => {
  const { provider, calls } = providerFixture();
  const l = ledger();
  for (const [kind, source] of [
    ['goals', `ari:cloud:jira:${cloud}:issue/1`],
    ['goals', `ari:cloud:jira:${cloud}:issue/2`],
    ['teams', `ari:cloud:jira:${cloud}:project/10`],
    ['spaces', 'ari:cloud:identity::team/team-0'],
    ['spaces', 'ari:cloud:identity::team/team-1'],
  ])
    assert.ok((await provider.query(kind, source, cloud, l)).nodes.length);
  assert.equal(calls.length, 5);
  assert.equal(l.graphCalls, 5);
  assert.equal(l.rawNodes, 35);
  assert.ok(l.graphBytes <= 131072);
  assert.deepEqual(calls[0].variables, { id: `ari:cloud:jira:${cloud}:issue/1` });
  console.log('Graph synthetic allocation', JSON.stringify(l));
});
test('empty scope ambiguity, errored partial GraphQL data and HTTP failures', async () => {
  assert.equal(
    (await providerFixture({ empty: true }).provider.query('goals', 'source', cloud, ledger()))
      .coverage,
    'empty-scope-ambiguous',
  );
  for (const failure of [
    {
      status: 200,
      data: { errors: [{ message: 'private' }], data: { jiraWorkItemGoals: { edges: [] } } },
    },
    ...[401, 403, 404, 429, 500].map((status) => ({ status, data: { private: 'secret' } })),
  ])
    await assert.rejects(
      providerFixture({ failure }).provider.query('goals', 'source', cloud, ledger()),
    );
});
test('combined operation derives sources on server and stays read-only/bounded', async () => {
  const real = providerFixture();
  let measured;
  const provider = {
    query: real.provider.query.bind(real.provider),
    jiraSource: async (value, l) => {
      l.jiraCalls++;
      return {
        id: value,
        projectId: '10',
        key: `DEMO-${value}`,
        summary: 'Authorized issue',
        projectKey: 'DEMO',
        projectName: 'Demo project',
        relationships: [],
      };
    },
  };
  const service = createGraphContextService({
    admission: localAdmission(),
    repository: {
      getDecision: async () => parent,
      listWorkLinks: async () => ({ values: links }),
      getWorkLink: async (_t, key) => links.find((v) => v.id === key),
    },
    provider,
    onLedger: (l) => {
      measured = l;
    },
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(measured.graphCalls, 5);
  assert.equal(measured.rawNodes, 35);
  assert.equal(measured.storageReads, 8);
  assert.equal(measured.writes, 0);
  assert.equal(measured.jiraCalls, 4);
  assert.ok(result.data.findings.some((v) => v.kind === 'team-space'));
  console.log('Combined synthetic allocation', JSON.stringify(measured));
  assert.equal(
    (
      await service.getDecisionGraphContext({
        ...request,
        payload: { ...request.payload, sourceAri: 'untrusted' },
      })
    ).ok,
    false,
  );
});
test('default deny and unavailable trusted site do not call graph provider', async () => {
  let calls = 0;
  const provider = {
    query() {
      calls++;
      throw new Error();
    },
  };
  const blocked = createGraphContextService({
    repository: {
      getDecision() {
        calls++;
      },
    },
    provider,
  });
  assert.equal((await blocked.getDecisionGraphContext(request)).ok, false);
  assert.equal(calls, 0);
  const service = createGraphContextService({
    admission: localAdmission(),
    repository: { getDecision: async () => parent },
    provider,
  });
  const result = await service.getDecisionGraphContext({
    ...request,
    context: { ...request.context, cloudId: undefined },
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.findings.length, 0);
  assert.equal(calls, 0);
});

test('unsupported/mixed/foreign nodes are excluded and raw count is before filtering', async () => {
  const field = QUERIES.spaces.field;
  const data = {
    data: {
      [field]: {
        edges: [
          { node: null },
          { node: { __typename: 'ConfluenceSpace', id: 'protected', name: 'private' } },
          { node: { __typename: 'JiraSpace', id: `ari:cloud:jira:${cloud}:project/10` } },
          { node: { __typename: 'JiraSpace', id: 'ari:cloud:jira:foreign:project/1' } },
        ],
        pageInfo: { hasNextPage: true },
      },
    },
  };
  const provider = new TeamworkGraphProvider({
    apiClient: { asUser: () => ({ requestTeamworkGraph: async () => response(data) }) },
  });
  const l = ledger();
  const result = await provider.query('spaces', 'ari:cloud:identity::team/one', cloud, l);
  assert.equal(l.rawNodes, 4);
  assert.equal(result.nodes.length, 1);
  assert.equal(result.coverage, 'partial');
  assert.equal(JSON.stringify(result).includes('private'), false);
});
test('oversized/malformed branches fail closed and share cumulative byte budget', async () => {
  for (const data of [
    { data: {} },
    { errors: [{ message: 'secret' }] },
    { padding: 'x'.repeat(140000) },
  ]) {
    const provider = new TeamworkGraphProvider({
      apiClient: { asUser: () => ({ requestTeamworkGraph: async () => response(data) }) },
    });
    await assert.rejects(provider.query('goals', 'source', cloud, ledger()));
  }
});
test('unauthorized sources never start Graph and decision drift discards all findings', async () => {
  let graphCalls = 0;
  const repository = {
    getDecision: async () => parent,
    listWorkLinks: async () => ({ values: links }),
    getWorkLink: async (_t, key) => links.find((v) => v.id === key),
  };
  const denied = createGraphContextService({
    admission: localAdmission(),
    repository,
    provider: {
      jiraSource: async () => {
        throw new Error('denied');
      },
      query: async () => {
        graphCalls++;
      },
    },
  });
  const result = await denied.getDecisionGraphContext(request);
  assert.equal(result.ok, true);
  assert.equal(graphCalls, 0);
  assert.equal(result.data.findings.length, 0);
  let reads = 0;
  const drift = createGraphContextService({
    admission: localAdmission(),
    repository: { ...repository, getDecision: async () => ({ ...parent, version: ++reads }) },
    provider: {
      jiraSource: async (value) => ({
        id: value,
        projectId: '10',
        key: `DEMO-${value}`,
        summary: 'Authorized issue',
        projectKey: 'DEMO',
        projectName: 'Demo project',
        relationships: [],
      }),
      query: async () => ({ nodes: [], coverage: 'empty-scope-ambiguous' }),
    },
  });
  assert.equal((await drift.getDecisionGraphContext(request)).ok, false);
});

test('cross-installation missing parent denies before source/provider access', async () => {
  let providerCalls = 0;
  const service = createGraphContextService({
    admission: localAdmission(),
    repository: { getDecision: async (tenant) => (tenant === 'site' ? parent : undefined) },
    provider: {
      jiraSource: async () => {
        providerCalls++;
      },
      query: async () => {
        providerCalls++;
      },
    },
  });
  const result = await service.getDecisionGraphContext({
    ...request,
    context: { ...request.context, installationId: 'foreign' },
  });
  assert.equal(result.error.code, 'NOT_FOUND');
  assert.equal(providerCalls, 0);
});
test('duplicate provider paths are collapsed without transferring team authority', async () => {
  const node = { id: 'ari:cloud:identity::team/one', type: 'AtlassianTeam', label: 'Visible team' };
  const service = createGraphContextService({
    admission: localAdmission(),
    repository: {
      getDecision: async () => parent,
      listWorkLinks: async () => ({ values: links.slice(0, 1) }),
      getWorkLink: async () => links[0],
    },
    provider: {
      jiraSource: async (value) => ({
        id: value,
        projectId: '10',
        key: `DEMO-${value}`,
        summary: 'Authorized issue',
        projectKey: 'DEMO',
        projectName: 'Demo project',
        relationships: [],
      }),
      query: async (kind) => ({
        nodes:
          kind === 'teams'
            ? [node, node]
            : kind === 'goals'
              ? [
                  {
                    id: `ari:cloud:townsquare:${cloud}:goal/one`,
                    type: 'AtlassianGoal',
                    label: 'Goal',
                  },
                  {
                    id: `ari:cloud:townsquare:${cloud}:goal/one`,
                    type: 'AtlassianGoal',
                    label: 'Goal',
                  },
                ]
              : [{ id: `ari:cloud:jira:${cloud}:project/10`, type: 'JiraSpace', label: 'Space' }],
        coverage: 'partial',
      }),
    },
  });
  const result = await service.getDecisionGraphContext(request);
  assert.equal(result.ok, true);
  assert.equal(new Set(result.data.findings.map((v) => v.id)).size, result.data.findings.length);
  assert.ok(!JSON.stringify(result).includes('members'));
});
