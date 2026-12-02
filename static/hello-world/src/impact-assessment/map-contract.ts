export type NodeType = 'decision' | 'work-item' | 'space' | 'goal' | 'team' | 'commitment' | 'case';
export interface MapNode {
  id: string;
  type: NodeType;
  label: string;
  recordId: string;
  siteId?: string;
  version?: number;
  status?: string;
  issueKey?: string;
}
export interface Evidence {
  id: string;
  provider: string;
  kind: string;
  source: string;
  target: string;
  observedAt: string;
  coverage: string;
  reference: Record<string, unknown>;
}
export interface MapEdge {
  id: string;
  kind: string;
  source: string;
  target: string;
  provider: string;
  label: string;
  observedAt: string;
  coverage: string;
  evidenceRefs: string[];
  pathIds: string[];
}
export interface MapPath {
  id: string;
  nodes: string[];
  evidenceRefs: string[];
}
export interface ImpactGraph {
  contractVersion: 2;
  binding: string;
  siteId: string | null;
  nodes: MapNode[];
  edges: MapEdge[];
  evidence: Evidence[];
  paths: MapPath[];
  limitations: string[];
}
export const combinations: Record<string, [string, NodeType, NodeType]> = {
  'explicit-link': ['jira-rest', 'decision', 'work-item'],
  'issue-relationship': ['jira-rest', 'work-item', 'work-item'],
  'issue-project': ['jira-rest', 'work-item', 'space'],
  'issue-goal': ['teamwork-graph', 'work-item', 'goal'],
  'space-team': ['teamwork-graph', 'space', 'team'],
  'team-space': ['teamwork-graph', 'team', 'space'],
  commitment: ['authored', 'decision', 'commitment'],
  successor: ['authored', 'decision', 'decision'],
  'case-origin': ['authored', 'decision', 'case'],
};
function object(v: unknown): asserts v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid map');
}
function exact(v: Record<string, unknown>, allowed: string[], required = allowed) {
  if (
    Object.keys(v).some((k) => !allowed.includes(k)) ||
    required.some((k) => !Object.hasOwn(v, k))
  )
    throw new Error('Invalid map fields');
}
const hex = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const iso = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const coverage = (v: unknown) => ['observed', 'partial'].includes(String(v));
export function canonicalId(type: NodeType, raw: string, site: string | null, binding: string) {
  if (type === 'decision' || type === 'commitment' || type === 'case') {
    if (!new RegExp(`^${type === 'case' ? 'impactcase' : type}_[a-f0-9]{32}$`).test(raw))
      throw new Error('Invalid authored ID');
    return `app:${binding}:${raw}`;
  }
  if (type === 'team') {
    const id = raw.startsWith('ari:')
      ? /^ari:cloud:identity::team\/([A-Za-z0-9:-]+)$/.exec(raw)?.[1]
      : raw;
    if (!id || !/^[A-Za-z0-9:-]+$/.test(id)) throw new Error('Invalid team');
    return `team:${id}`;
  }
  if (!site) throw new Error('Missing site');
  const object = type === 'work-item' ? 'issue' : type === 'space' ? 'project' : 'goal';
  const prefix = `ari:cloud:${type === 'goal' ? 'townsquare' : 'jira'}:${site}:${object}/`;
  const id = raw.startsWith('ari:')
    ? raw.startsWith(prefix)
      ? raw.slice(prefix.length)
      : ''
    : raw;
  if (!(type === 'goal' ? /^[A-Za-z0-9-]+$/ : /^\d+$/).test(id))
    throw new Error('Invalid site binding');
  return type === 'goal' ? `goal:${site}:${id}` : `jira:${site}:${object}:${id}`;
}
export function validateMap(raw: unknown): ImpactGraph {
  object(raw);
  exact(raw, [
    'contractVersion',
    'binding',
    'siteId',
    'nodes',
    'edges',
    'evidence',
    'paths',
    'limitations',
  ]);
  if (
    raw.contractVersion !== 2 ||
    !hex(raw.binding) ||
    (raw.siteId !== null &&
      (typeof raw.siteId !== 'string' ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(raw.siteId)))
  )
    throw new Error('Invalid map scope');
  const g = raw as unknown as ImpactGraph;
  for (const [name, max] of [
    ['nodes', 80],
    ['edges', 120],
    ['evidence', 192],
    ['paths', 240],
  ] as const) {
    if (
      !Array.isArray(g[name]) ||
      g[name].length > max ||
      new Set(g[name].map((v) => v.id)).size !== g[name].length
    )
      throw new Error('Invalid map allocation');
  }
  if (
    !Array.isArray(g.limitations) ||
    g.limitations.some(
      (v) => !['node-limit', 'edge-limit', 'path-limit', 'source-unavailable'].includes(v),
    )
  )
    throw new Error('Invalid limitations');
  const nodes = new Map<string, MapNode>();
  for (const n of g.nodes) {
    object(n);
    exact(
      n,
      ['id', 'type', 'label', 'recordId', 'siteId', 'version', 'status', 'issueKey'],
      ['id', 'type', 'label', 'recordId'],
    );
    if (
      !['decision', 'work-item', 'space', 'goal', 'team', 'commitment', 'case'].includes(n.type) ||
      typeof n.recordId !== 'string' ||
      n.id !== canonicalId(n.type, n.recordId, g.siteId, g.binding) ||
      typeof n.label !== 'string' ||
      n.label.length < 1 ||
      n.label.length > 1000
    )
      throw new Error('Invalid node');
    if (
      ['work-item', 'space', 'goal'].includes(n.type)
        ? n.siteId !== g.siteId
        : n.siteId !== undefined
    )
      throw new Error('Invalid node site');
    if (['decision', 'commitment', 'case'].includes(n.type)) {
      if (
        !Number.isSafeInteger(n.version) ||
        (n.version ?? 0) < 1 ||
        !(
          n.type === 'decision'
            ? ['draft', 'proposed', 'approved', 'superseded', 'archived']
            : n.type === 'case'
              ? ['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled']
              : ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled']
        ).includes(n.status ?? '')
      )
        throw new Error('Invalid authored node');
    } else if (n.version !== undefined || n.status !== undefined)
      throw new Error('Unexpected provider state');
    if (n.issueKey !== undefined && (n.type !== 'work-item' || !/^\w[\w-]*-\d+$/.test(n.issueKey)))
      throw new Error('Invalid navigation key');
    nodes.set(n.id, n);
  }
  const check = (e: Evidence | MapEdge) => {
    const spec = combinations[e.kind];
    if (
      !spec ||
      e.provider !== spec[0] ||
      nodes.get(e.source)?.type !== spec[1] ||
      nodes.get(e.target)?.type !== spec[2] ||
      !iso(e.observedAt) ||
      !coverage(e.coverage) ||
      !hex(e.id)
    )
      throw new Error('Invalid relationship');
  };
  const evidence = new Map<string, Evidence>();
  for (const e of g.evidence) {
    object(e);
    exact(e, ['id', 'provider', 'kind', 'source', 'target', 'observedAt', 'coverage', 'reference']);
    check(e);
    object(e.reference);
    const r = e.reference;
    if (r.provider !== e.provider || r.kind !== e.kind) throw new Error('Invalid evidence union');
    if (e.provider === 'authored') {
      exact(r, ['provider', 'kind', 'decisionId', 'targetId', 'version']);
      if (
        r.decisionId !== nodes.get(e.source)?.recordId ||
        r.targetId !== nodes.get(e.target)?.recordId ||
        r.version !== nodes.get(e.target)?.version
      )
        throw new Error('Invalid authored proof');
    } else {
      exact(r, [
        'provider',
        'kind',
        'workLinkId',
        'sourceId',
        'targetId',
        ...(e.provider === 'teamwork-graph'
          ? ['queryContractVersion', ...(e.kind === 'team-space' ? ['firstHopTeamId'] : [])]
          : e.kind === 'issue-relationship'
            ? ['direction', 'relationshipType', 'relationshipId']
            : []),
      ]);
      if (
        typeof r.workLinkId !== 'string' ||
        !/^worklink_[a-f0-9]{32}$/.test(r.workLinkId) ||
        typeof r.sourceId !== 'string' ||
        typeof r.targetId !== 'string'
      )
        throw new Error('Invalid reference');
      const spec = combinations[e.kind];
      if (
        canonicalId(spec[1], r.sourceId, g.siteId, g.binding) !== e.source ||
        canonicalId(spec[2], r.targetId, g.siteId, g.binding) !== e.target
      )
        throw new Error('Contradictory evidence');
      if (
        e.provider === 'teamwork-graph' &&
        (r.queryContractVersion !== 1 ||
          (e.kind === 'team-space' && r.firstHopTeamId !== r.sourceId))
      )
        throw new Error('Invalid query contract');
      if (
        e.kind === 'issue-relationship' &&
        (!['inward', 'outward'].includes(String(r.direction)) ||
          typeof r.relationshipType !== 'string' ||
          !/^\d+$/.test(String(r.relationshipType)) ||
          !/^\d+$/.test(String(r.relationshipId)))
      )
        throw new Error('Invalid relationship type');
    }
    evidence.set(e.id, e);
  }
  const edges = new Map<string, MapEdge>();
  const logical = new Set<string>();
  for (const e of g.edges) {
    object(e);
    exact(e, [
      'id',
      'kind',
      'source',
      'target',
      'provider',
      'label',
      'observedAt',
      'coverage',
      'evidenceRefs',
      'pathIds',
    ]);
    check(e);
    const proof = evidence.get(e.evidenceRefs?.[0]);
    const key = [
      e.provider,
      e.kind,
      e.source,
      e.target,
      ...(e.kind === 'issue-relationship'
        ? [
            proof?.reference.direction,
            proof?.reference.relationshipType,
            proof?.reference.relationshipId,
          ]
        : []),
    ].join('|');
    if (
      logical.has(key) ||
      typeof e.label !== 'string' ||
      e.label.length > 1000 ||
      !Array.isArray(e.evidenceRefs) ||
      !e.evidenceRefs.length ||
      e.evidenceRefs.some(
        (id) =>
          evidence.get(id)?.source !== e.source ||
          evidence.get(id)?.target !== e.target ||
          evidence.get(id)?.kind !== e.kind,
      ) ||
      !Array.isArray(e.pathIds) ||
      e.pathIds.length < 1 ||
      e.pathIds.length > 4
    )
      throw new Error('Invalid edge');
    if (
      e.kind === 'issue-relationship' &&
      e.evidenceRefs.some((id) =>
        ['direction', 'relationshipType', 'relationshipId'].some(
          (k) => evidence.get(id)?.reference[k] !== proof?.reference[k],
        ),
      )
    )
      throw new Error('Contradictory edge semantics');
    logical.add(key);
    edges.set(e.id, e);
  }
  const paths = new Map<string, MapPath>();
  for (const p of g.paths) {
    object(p);
    exact(p, ['id', 'nodes', 'evidenceRefs']);
    if (
      !hex(p.id) ||
      !Array.isArray(p.nodes) ||
      p.nodes.length < 2 ||
      p.nodes.length > 6 ||
      !Array.isArray(p.evidenceRefs) ||
      p.evidenceRefs.length !== p.nodes.length - 1 ||
      p.nodes.some((id) => !nodes.has(id)) ||
      p.evidenceRefs.some(
        (id, i) =>
          evidence.get(id)?.source !== p.nodes[i] ||
          evidence.get(id)?.target !== p.nodes[i + 1] ||
          !g.edges.some(
            (e) =>
              e.source === p.nodes[i] && e.target === p.nodes[i + 1] && e.evidenceRefs.includes(id),
          ),
      )
    )
      throw new Error('Dangling path');
    paths.set(p.id, p);
  }
  for (const e of g.edges)
    if (
      e.pathIds.some(
        (id) =>
          !paths.has(id) ||
          !paths.get(id)?.evidenceRefs.some((ref) => e.evidenceRefs.includes(ref)),
      )
    )
      throw new Error('Missing path');
  return g;
}
export interface ResolutionCandidate {
  schemaVersion: 'impactledger.resolution-candidate.v2';
  decisionId: string;
  decisionVersion: number;
  changeId?: string;
  generation: string;
  edgeId: string;
  pathId: string;
  evidenceRef: Record<string, unknown>;
}
export function candidate(
  graph: ImpactGraph,
  edge: MapEdge,
  pathId: string,
  context: {
    decisionId: string;
    decisionVersion: number;
    generation: string;
    changeContext?: { id: string };
  },
): ResolutionCandidate {
  validateMap(graph);
  if (
    !['explicit-link', 'issue-relationship', 'issue-goal', 'space-team', 'team-space'].includes(
      edge.kind,
    ) ||
    !graph.edges.some((e) => e.id === edge.id && JSON.stringify(e) === JSON.stringify(edge)) ||
    !graph.nodes.some(
      (n) =>
        n.type === 'decision' &&
        n.recordId === context.decisionId &&
        n.version === context.decisionVersion,
    ) ||
    graph.paths.find((p) => p.id === pathId)?.nodes[0] !==
      canonicalId('decision', context.decisionId, graph.siteId, graph.binding) ||
    (context.changeContext !== undefined &&
      !/^decisionchange_[a-f0-9]{32}$/.test(context.changeContext.id)) ||
    !edge.pathIds.includes(pathId) ||
    !hex(context.generation)
  )
    throw new Error('Not a provider impact candidate');
  const evidence = graph.evidence.find(
    (v) =>
      edge.evidenceRefs.includes(v.id) &&
      graph.paths.find((p) => p.id === pathId)?.evidenceRefs.includes(v.id),
  );
  if (!evidence) throw new Error('Missing candidate evidence');
  return {
    schemaVersion: 'impactledger.resolution-candidate.v2',
    decisionId: context.decisionId,
    decisionVersion: context.decisionVersion,
    ...(context.changeContext ? { changeId: context.changeContext.id } : {}),
    generation: context.generation,
    edgeId: edge.id,
    pathId,
    evidenceRef: evidence.reference,
  };
}
