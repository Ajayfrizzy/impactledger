import { writeFile } from 'node:fs/promises';
import { FakeStorage } from './fake-storage.mjs';
import { localAdmission } from './local-admission.mjs';
import {
  ForgeDecisionRepository,
  WORK_LINK_ENTITY,
} from '../../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../../src/decisions/service.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { COMMITMENT_ENTITIES } from '../../src/commitments/schema.mjs';
import { createCommitmentService } from '../../src/commitments/service.mjs';
import { ForgeChangeRepository } from '../../src/changes/service.mjs';
import { createGraphContextService } from '../../src/teamwork-graph/service.mjs';
import { TeamworkGraphProvider, QUERIES } from '../../src/teamwork-graph/provider.mjs';
const cloud = '11111111-1111-4111-8111-111111111111';
const storage = new FakeStorage();
for (const entity of COMMITMENT_ENTITIES) storage.entities.set(entity.name, new Map());
const repository = new ForgeDecisionRepository({ storage });
const admission = localAdmission();
const now = () => '2026-11-28T12:00:00.000Z';
const service = createDecisionService({
  admission,
  repository,
  now,
  projectAuthorizer: { requireBrowsePermission: async () => {} },
});
let sequence = 0;
const request = (payload) => ({
  context: {
    accountId: 'fictional-manager',
    installationId: 'fictional-installation',
    cloudId: cloud,
  },
  payload,
});
const command = (payload) =>
  request({
    ...payload,
    clientRequestId: `${String(++sequence).padStart(8, '0')}-1111-4111-8111-111111111111`,
  });
const ok = (result) => {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.data;
};
const original = ok(
  await service.createDecision(
    command({
      title: 'Retain synchronous token validation',
      description: 'Fictional local multi-project fixture.',
      rationale: 'Accountable credential rollout.',
    }),
  ),
).decision;
const successor = ok(
  await service.createDecision(
    command({
      title: 'Introduce short-lived signed tokens',
      description: 'Fictional successor affecting gateway, browser and security projects.',
      rationale: 'Reduce exposed credential lifetime.',
    }),
  ),
).decision;
const commitmentsRepository = new ForgeCommitmentRepository({ storage });
const commitments = createCommitmentService({
  admission,
  repository: commitmentsRepository,
  decisions: repository,
  now,
});
ok(
  await commitments.createDecisionCommitment(
    command({
      decisionId: original.id,
      expectedDecisionVersion: 1,
      title: 'Validate gateway migration',
      assigneeAccountId: 'fictional-manager',
    }),
  ),
);
for (const decision of [original, successor]) {
  ok(
    await service.transitionDecision(
      command({ decisionId: decision.id, expectedVersion: 1, status: 'proposed' }),
    ),
  );
  ok(
    await service.transitionDecision(
      command({ decisionId: decision.id, expectedVersion: 2, status: 'approved' }),
    ),
  );
}
ok(
  await service.transitionDecision(
    command({
      decisionId: original.id,
      expectedVersion: 3,
      status: 'superseded',
      successorDecisionId: successor.id,
    }),
  ),
);
for (const [index, issue] of ['1', '2'].entries())
  storage.entities.get(WORK_LINK_ENTITY).set(`worklink_${String(index + 1).repeat(32)}`, {
    decisionId: original.id,
    jiraIssueId: issue,
    status: 'active',
    version: 1,
    relationshipIntent: 'implements',
    creatorAccountId: 'fictional-manager',
    createdAt: now(),
    updatedAt: `2026-11-28T12:00:0${2 - index}.000Z`,
  });
const projects = {
  1: { id: '10', key: 'API', name: 'Gateway platform' },
  2: { id: '20', key: 'WEB', name: 'Web experience' },
  3: { id: '30', key: 'SEC', name: 'Security review' },
};
const issues = {
  1: { key: 'API-12', summary: 'Migrate gateway token issuer' },
  2: { key: 'WEB-8', summary: 'Update browser session handling' },
  3: { key: 'SEC-4', summary: 'Validate short-lived token verifier' },
};
const response = (data) => ({ ok: true, text: async () => JSON.stringify(data) });
const provider = new TeamworkGraphProvider({
  routeBuilder: (parts, ...values) => parts.reduce((s, p, i) => s + p + (values[i] ?? ''), ''),
  apiClient: {
    asUser: () => ({
      requestJira: async (route) => {
        const id = /issue\/(\d+)/.exec(route)?.[1];
        return response({
          id,
          ...issues[id],
          fields: {
            project: projects[id],
            summary: issues[id].summary,
            updated: now(),
            issuelinks:
              id === '3'
                ? []
                : ['10000', '10001'].map((typeId, index) => ({
                    id: `${id}${index + 1}`,
                    type: {
                      id: typeId,
                      name: index ? 'Relates' : 'Blocks',
                      outward: index ? 'relates to' : 'blocks',
                      inward: index ? 'relates to' : 'is blocked by',
                    },
                    outwardIssue: { id: '3' },
                  })),
          },
        });
      },
      requestTeamworkGraph: async (document) => {
        const kind = Object.keys(QUERIES).find((k) => QUERIES[k].document === document);
        const nodes =
          kind === 'goals'
            ? [
                {
                  __typename: 'AtlassianGoal',
                  id: `ari:cloud:townsquare:${cloud}:goal/safer-tokens`,
                  name: 'Safer credential lifetime',
                },
              ]
            : kind === 'teams'
              ? [
                  {
                    __typename: 'AtlassianTeam',
                    id: 'ari:cloud:identity::team/platform-security',
                    displayName: 'Platform security',
                  },
                ]
              : Object.values(projects).map((p) => ({
                  __typename: 'JiraSpace',
                  id: `ari:cloud:jira:${cloud}:project/${p.id}`,
                  name: p.name,
                }));
        return response({
          data: {
            [QUERIES[kind].field]: {
              edges: nodes.map((node) => ({ node })),
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        });
      },
    }),
  },
});
const sdk = { gets: 0, pages: 0, rawRows: 0, writes: 0, operations: [] };
const entity = storage.entity.bind(storage);
storage.entity = (name) => {
  const api = entity(name);
  const get = api.get;
  api.get = async (key) => {
    sdk.gets++;
    sdk.operations.push({ operation: 'entity.get', entity: name });
    const value = await get(key);
    if (value !== undefined) sdk.rawRows++;
    return value;
  };
  const set = api.set;
  api.set = (...args) => {
    sdk.writes++;
    return set(...args);
  };
  const query = api.query;
  api.query = (...args) => {
    const q = query(...args),
      index = q.index;
    q.index = (...values) => {
      const builder = index(...values),
        getMany = builder.getMany;
      builder.getMany = async () => {
        sdk.pages++;
        sdk.operations.push({ operation: 'query.getMany', entity: name });
        const page = await getMany();
        sdk.rawRows += page.results.length;
        return page;
      };
      return builder;
    };
    return q;
  };
  return api;
};
const transact = storage.transact.bind(storage);
storage.transact = (...args) => {
  sdk.writes++;
  return transact(...args);
};
let ledger;
const context = createGraphContextService({
  admission,
  repository,
  provider,
  commitmentsRepository,
  changesRepository: new ForgeChangeRepository({ storage }),
  now,
  onLedger: (v) => {
    ledger = v;
  },
});
const result = await context.getDecisionGraphContext(
  request({ decisionId: original.id, expectedDecisionVersion: 4 }),
);
ok(result);
await writeFile(
  'static/hello-world/src/impact-assessment/impact-map.fixture.json',
  JSON.stringify(result, null, 2) + '\n',
);
console.log('Fictional local map allocation', JSON.stringify(ledger));

const measurement = {
  ledger,
  sdk,
  graph: Object.fromEntries(
    ['nodes', 'edges', 'paths', 'evidence'].map((k) => [k, result.data.graph[k].length]),
  ),
};
if (ledger.storageReads !== sdk.gets + sdk.pages || sdk.writes !== 0)
  throw new Error('SDK ledger mismatch');
await writeFile(
  'docs/archive/reports/evidence/M3.3/resource-measurements.json',
  JSON.stringify(measurement, null, 2) + '\n',
);
console.log('Actual fake-SDK operation instrumentation', JSON.stringify(measurement));
// Saturate authored allocation through the real adapters; only fixture setup mutates local memory.
const commitmentRows = storage.entities.get('impactledger-commitment');
const template = structuredClone([...commitmentRows.values()][0]);
for (let i = 2; i <= 5; i++)
  commitmentRows.set(`commitment_${String(i).repeat(32)}`, structuredClone(template));
const selected = [...storage.entities.get('impactledger-decision-change')].find(
  ([, v]) => v.decisionId === original.id && v.state === 'committed',
);
if (!selected) throw new Error('Missing real committed change fixture');
sdk.gets = 0;
sdk.pages = 0;
sdk.rawRows = 0;
sdk.writes = 0;
sdk.operations = [];
const maximum = await context.getDecisionGraphContext(
  request({ decisionId: original.id, expectedDecisionVersion: 4, changeId: selected[0] }),
);
ok(maximum);
if (ledger.storageReads !== 16 || sdk.gets + sdk.pages !== 16 || sdk.writes !== 0)
  throw new Error('Maximum read allocation mismatch');
const maximumMeasurement = {
  ledger,
  sdk,
  graph: Object.fromEntries(
    ['nodes', 'edges', 'paths', 'evidence'].map((k) => [k, maximum.data.graph[k].length]),
  ),
};
await writeFile(
  'docs/archive/reports/evidence/M3.3/maximum-authored-resource-measurements.json',
  JSON.stringify(maximumMeasurement, null, 2) + '\n',
);
console.log('Maximum authored allocation with selected change', JSON.stringify(maximumMeasurement));
