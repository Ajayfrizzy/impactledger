import { setTimeout, clearTimeout } from 'node:timers';
import api, { route } from '@forge/api';
import { Buffer } from 'node:buffer';
export const QUERIES = Object.freeze({
  goals: {
    field: 'jiraWorkItemGoals',
    type: 'AtlassianGoal',
    variable: 'id',
    limit: 10,
    document:
      'query ImpactLedger_IssueGoals($id: ID!) { jiraWorkItemGoals(id: $id, first: 10) { edges { node { __typename ... on AtlassianGoal { id name } } } pageInfo { hasNextPage endCursor } } }',
  },
  teams: {
    field: 'atlassianTeamsBySpace',
    type: 'AtlassianTeam',
    variable: 'spaceAri',
    limit: 5,
    document:
      'query ImpactLedger_SpaceTeams($spaceAri: ID!) { atlassianTeamsBySpace(spaceAri: $spaceAri, first: 5) { edges { node { __typename ... on AtlassianTeam { id displayName } } } pageInfo { hasNextPage endCursor } } }',
  },
  spaces: {
    field: 'spacesByAtlassianTeam',
    type: 'JiraSpace',
    variable: 'teamAri',
    limit: 5,
    document:
      'query ImpactLedger_TeamSpaces($teamAri: ID!) { spacesByAtlassianTeam(teamAri: $teamAri, first: 5) { edges { node { __typename ... on JiraSpace { id name } } } pageInfo { hasNextPage endCursor } } }',
  },
});
const unavailable = () => new Error('Organizational context is unavailable.');
async function bodyText(response, remaining, onBytes = () => {}) {
  let bytes = 0;
  const chunks = [];
  if (response.body?.[Symbol.asyncIterator]) {
    try {
      for await (const chunk of response.body) {
        const value = Buffer.from(chunk);
        bytes += value.length;
        onBytes(value.length);
        if (bytes > remaining) throw unavailable();
        chunks.push(value);
      }
    } catch {
      response.body.destroy?.();
      throw unavailable();
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  // SDK response mocks/implementations without a readable stream cannot be pre-buffer capped.
  const text = await response.text();
  onBytes(Buffer.byteLength(text, 'utf8'));
  if (Buffer.byteLength(text, 'utf8') > remaining) throw unavailable();
  return text;
}
async function timed(operation, deadline = Date.now() + 8000) {
  if (Date.now() >= deadline) throw unavailable();
  let timer;
  let expired = false;
  const work = Promise.resolve().then(operation);
  work.then(
    (response) => {
      if (expired) response?.body?.destroy?.();
    },
    () => {},
  );
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => {
            expired = true;
            reject(unavailable());
          },
          Math.max(1, Math.min(8000, deadline - Date.now())),
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export class TeamworkGraphProvider {
  constructor({ apiClient = api, routeBuilder = route } = {}) {
    this.api = apiClient;
    this.route = routeBuilder;
  }
  async jiraSource(issueId, ledger) {
    if (!/^\d+$/.test(String(issueId)) || ledger.jiraCalls >= 55) throw unavailable();
    ledger.jiraCalls++;
    const response = await timed(
      () =>
        this.api
          .asUser()
          .requestJira(
            this.route`/rest/api/3/issue/${issueId}?fields=summary,project,issuelinks,updated`,
          ),
      ledger.deadline,
    );
    if (!response.ok) {
      const error = unavailable();
      if ([401, 403].includes(response.status)) error.code = 'PROVIDER_PERMISSION_DENIED';
      throw error;
    }
    const text = await timed(() => bodyText(response, 128 * 1024), ledger.deadline).catch(() => {
      response?.body?.destroy?.();
      throw unavailable();
    });
    const value = JSON.parse(text);
    if (value.id !== String(issueId) || !/^\d+$/.test(value.fields?.project?.id))
      throw unavailable();
    if (
      typeof value.fields.updated !== 'string' ||
      !Number.isFinite(Date.parse(value.fields.updated))
    )
      throw unavailable();
    if (
      typeof value.key !== 'string' ||
      !/^\w[\w-]*-\d+$/.test(value.key) ||
      typeof value.fields.summary !== 'string' ||
      value.fields.summary.length > 1000 ||
      typeof value.fields.project.key !== 'string' ||
      typeof value.fields.project.name !== 'string'
    )
      throw unavailable();
    return {
      id: value.id,
      projectId: value.fields.project.id,
      key: value.key,
      summary: value.fields.summary,
      projectKey: value.fields.project.key,
      projectName: value.fields.project.name,
      updatedAt: new Date(value.fields.updated).toISOString(),
      relationships: Array.isArray(value.fields.issuelinks)
        ? value.fields.issuelinks
            .slice(0, 10)
            .map((v) => ({
              id: v.outwardIssue?.id ?? v.inwardIssue?.id,
              relationshipId: v.id,
              typeId: v.type?.id,
              direction: v.outwardIssue ? 'outward' : 'inward',
              type: typeof v.type?.name === 'string' ? v.type.name : 'relationship',
              label:
                typeof (v.outwardIssue ? v.type?.outward : v.type?.inward) === 'string'
                  ? v.outwardIssue
                    ? v.type.outward
                    : v.type.inward
                  : 'related work',
            }))
            .filter(
              (v) => /^\d+$/.test(v.id) && /^\d+$/.test(v.relationshipId) && /^\d+$/.test(v.typeId),
            )
        : [],
    };
  }
  async query(kind, source, cloudId, ledger) {
    const spec = Object.hasOwn(QUERIES, kind) ? QUERIES[kind] : undefined;
    if (
      !spec ||
      typeof source !== 'string' ||
      source.length > 512 ||
      ledger.graphCalls >= 5 ||
      ledger.graphBytes >= 131072
    )
      throw unavailable();
    ledger.graphCalls++;
    const response = await timed(
      () => this.api.asUser().requestTeamworkGraph(spec.document, { [spec.variable]: source }),
      ledger.deadline,
    );
    if (!response.ok) {
      const error = unavailable();
      if ([401, 403].includes(response.status)) error.code = 'PROVIDER_PERMISSION_DENIED';
      throw error;
    }
    const text = await timed(
      () =>
        bodyText(response, 131072 - ledger.graphBytes, (n) => {
          ledger.graphBytes += n;
        }),
      ledger.deadline,
    ).catch(() => {
      response?.body?.destroy?.();
      throw unavailable();
    });
    const value = JSON.parse(text);
    const connection = value.data?.[spec.field];
    if (Array.isArray(connection?.edges)) ledger.rawNodes += connection.edges.length;
    if (ledger.rawNodes > 35) throw unavailable();
    if (value.errors !== undefined && (!Array.isArray(value.errors) || value.errors.length))
      throw unavailable();
    if (
      !connection ||
      !Array.isArray(connection.edges) ||
      connection.edges.length > spec.limit ||
      typeof connection.pageInfo?.hasNextPage !== 'boolean'
    )
      throw unavailable();
    const nodes = [];
    let partial = connection.pageInfo.hasNextPage;
    for (const edge of connection.edges) {
      if (!edge || typeof edge !== 'object' || Array.isArray(edge) || !Object.hasOwn(edge, 'node'))
        throw unavailable();
      const node = edge.node;
      if (!node || node.__typename !== spec.type) {
        partial = true;
        continue;
      }
      if (typeof node.id !== 'string' || node.id.length > 512) throw unavailable();
      const allowed =
        kind === 'teams'
          ? /^ari:cloud:identity::team\/[A-Za-z0-9:-]+$/.test(node.id)
          : node.id.startsWith(
              `ari:cloud:${kind === 'spaces' ? 'jira' : 'townsquare'}:${cloudId}:${kind === 'spaces' ? 'project' : 'goal'}/`,
            ) && /^[A-Za-z0-9:/_-]+$/.test(node.id);
      if (!allowed) {
        partial = true;
        continue;
      }
      const label = kind === 'teams' ? node.displayName : node.name;
      if (
        label !== undefined &&
        label !== null &&
        (typeof label !== 'string' || label.length > 1000)
      )
        throw unavailable();
      nodes.push({
        id: node.id,
        type: spec.type,
        label: typeof label === 'string' ? label : spec.type,
      });
    }
    return {
      nodes,
      coverage: partial ? 'partial' : nodes.length ? 'observed' : 'empty-scope-ambiguous',
    };
  }
}
