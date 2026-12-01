import { validateMap, canonicalId, combinations, type ImpactGraph } from './map-contract';
export interface Finding {
  id: string;
  provider: 'jira-rest' | 'teamwork-graph';
  kind: string;
  source: string;
  target: { id: string; type: string; label: string; key?: string };
  path: string[];
  observedAt: string;
  coverage: string;
  contractVersion: number;
  relationship?: {
    direction: string;
    type: string;
    typeId: string;
    relationshipId: string;
    label: string;
  };
}
export interface GraphContext {
  contractVersion: 3;
  decisionId: string;
  decisionVersion: number;
  observedAt: string;
  findings: Finding[];
  branches: { kind: string; coverage: string }[];
  coverage: string;
  complete: false;
  limitations: string[];
  siteId: string | null;
  generation: string;
  sourceBindings: { workLinkId: string; version: number }[];
  graph: ImpactGraph;
  changeContext?: { id: string; decisionId: string; fromVersion: number; toVersion: number };
}
const iso = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const fixedLimitations = [
  'current-viewer-only',
  'scope-withheld-empty-is-ambiguous',
  'non-transactional',
  'no-causation',
  'no-persistent-snapshot',
  'source-associations-sampled',
  'jira-relationships-sampled',
  'project-team-sampled',
  'commitments-sampled',
  'cases-sampled',
  'inbound-predecessors-not-enumerated',
  'association-index-eventually-consistent',
  'successor-unavailable',
  'team-traversal-sampled',
  'node-limit',
  'edge-limit',
  'path-limit',
  'source-unavailable',
];
export function graphContext(raw: unknown, id: string, version: number): GraphContext {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Object.keys(raw).sort().join() !== 'data,ok' ||
    !('ok' in raw) ||
    raw.ok !== true ||
    !('data' in raw) ||
    new TextEncoder().encode(JSON.stringify(raw)).length > 524288
  )
    throw new Error('Organizational context is unavailable.');
  const d = raw.data as GraphContext;
  const required = [
    'contractVersion',
    'decisionId',
    'decisionVersion',
    'observedAt',
    'findings',
    'branches',
    'coverage',
    'complete',
    'limitations',
    'siteId',
    'generation',
    'sourceBindings',
    'graph',
  ];
  if (
    !d ||
    required.some((k) => !Object.hasOwn(d, k)) ||
    Object.keys(d).some((k) => ![...required, 'changeContext'].includes(k)) ||
    d.contractVersion !== 3 ||
    d.decisionId !== id ||
    d.decisionVersion !== version ||
    d.complete !== false ||
    d.coverage !== 'bounded-observation' ||
    !iso(d.observedAt) ||
    !Array.isArray(d.findings) ||
    d.findings.length > 96 ||
    !Array.isArray(d.branches) ||
    d.branches.length > 30 ||
    !Array.isArray(d.limitations) ||
    d.limitations.some((v) => !fixedLimitations.includes(v)) ||
    typeof d.generation !== 'string' ||
    !/^[a-f0-9]{64}$/.test(d.generation)
  )
    throw new Error('Invalid observation');
  const graph = validateMap(d.graph);
  if (
    graph.siteId !== d.siteId ||
    !graph.nodes.some((n) => n.type === 'decision' && n.recordId === id && n.version === version)
  )
    throw new Error('Invalid map root');
  if (
    !Array.isArray(d.sourceBindings) ||
    d.sourceBindings.length > 2 ||
    d.sourceBindings.some(
      (v) =>
        !v ||
        Object.keys(v).sort().join() !== 'version,workLinkId' ||
        !/^worklink_[a-f0-9]{32}$/.test(v.workLinkId) ||
        !Number.isSafeInteger(v.version) ||
        v.version < 1,
    ) ||
    new Set(d.sourceBindings.map((v) => v.workLinkId)).size !== d.sourceBindings.length
  )
    throw new Error('Invalid source bindings');
  for (const f of d.findings) {
    const spec = combinations[f.kind];
    if (
      !f ||
      !spec ||
      f.provider !== spec[0] ||
      !['jira-rest', 'teamwork-graph'].includes(f.provider) ||
      Object.keys(f).some(
        (k) =>
          ![
            'id',
            'provider',
            'contractVersion',
            'kind',
            'source',
            'target',
            'path',
            'observedAt',
            'coverage',
            'relationship',
          ].includes(k),
      ) ||
      f.contractVersion !== 2 ||
      !/^[a-f0-9]{64}$/.test(f.id) ||
      !f.target ||
      Object.keys(f.target).some((k) => !['id', 'type', 'label', 'key'].includes(k)) ||
      typeof f.target.label !== 'string' ||
      f.target.label.length > 1000 ||
      !iso(f.observedAt) ||
      f.observedAt !== d.observedAt ||
      !['observed', 'partial'].includes(f.coverage) ||
      !Array.isArray(f.path) ||
      f.path.length < 1 ||
      f.path.length > 3 ||
      f.path.some((v) => typeof v !== 'string' || v.length > 512) ||
      !d.sourceBindings.some((v) => v.workLinkId === f.path[0])
    )
      throw new Error('Invalid evidence union');
    if (
      f.target.type !==
      (
        {
          'work-item': 'JiraWorkItem',
          space: 'JiraSpace',
          goal: 'AtlassianGoal',
          team: 'AtlassianTeam',
        } as Record<string, string>
      )[spec[2]]
    )
      throw new Error('Invalid target type');
    canonicalId(spec[1], f.source, d.siteId, graph.binding);
    canonicalId(spec[2], f.target.id, d.siteId, graph.binding);
    if (
      f.provider === 'teamwork-graph' &&
      (!f.source.startsWith('ari:cloud:') || !f.target.id.startsWith('ari:cloud:'))
    )
      throw new Error('Invalid Graph ARI');
    if (f.kind === 'issue-relationship') {
      if (
        !f.relationship ||
        Object.keys(f.relationship).sort().join() !==
          'direction,label,relationshipId,type,typeId' ||
        !['inward', 'outward'].includes(f.relationship.direction) ||
        typeof f.relationship.type !== 'string' ||
        !/^\d+$/.test(f.relationship.typeId) ||
        !/^\d+$/.test(f.relationship.relationshipId) ||
        typeof f.relationship.label !== 'string'
      )
        throw new Error('Invalid relationship');
    } else if (f.relationship !== undefined) throw new Error('Unexpected relationship');
  }
  for (const b of d.branches) {
    if (
      !b ||
      Object.keys(b).sort().join() !== 'coverage,kind' ||
      !['source', 'relationship', 'goals', 'teams', 'spaces'].includes(b.kind) ||
      ![
        'unavailable',
        'permission-denied',
        'observed',
        'partial',
        'empty-scope-ambiguous',
      ].includes(b.coverage)
    )
      throw new Error('Invalid coverage');
    if (
      b.coverage === 'empty-scope-ambiguous' &&
      d.findings.some(
        (f) =>
          f.kind ===
          (
            { goals: 'issue-goal', teams: 'space-team', spaces: 'team-space' } as Record<
              string,
              string
            >
          )[b.kind],
      )
    ) {
      if (
        !d.branches.some(
          (other) => other.kind === b.kind && ['observed', 'partial'].includes(other.coverage),
        )
      )
        throw new Error('Contradictory empty branch');
    }
  }
  if (new Set(d.findings.map((v) => v.id)).size !== d.findings.length)
    throw new Error('Duplicate evidence');
  const rootId = canonicalId('decision', id, d.siteId, graph.binding);
  if (
    graph.edges.some((e) => e.observedAt !== d.observedAt) ||
    graph.paths.some((p) => p.nodes[0] !== rootId)
  )
    throw new Error('Invalid observation path');
  for (const e of graph.evidence) {
    if (e.observedAt !== d.observedAt) throw new Error('Invalid evidence time');
    if (e.provider === 'authored') continue;
    const f = d.findings.find((v) => v.id === e.id);
    if (
      !f ||
      f.provider !== e.provider ||
      f.kind !== e.kind ||
      f.coverage !== e.coverage ||
      f.source !== e.reference.sourceId ||
      f.target.id !== e.reference.targetId ||
      f.path[0] !== e.reference.workLinkId
    )
      throw new Error('Contradictory normalized evidence');
    if (
      f.kind === 'issue-relationship' &&
      (f.relationship?.typeId !== e.reference.relationshipType ||
        f.relationship?.relationshipId !== e.reference.relationshipId ||
        f.relationship?.direction !== e.reference.direction)
    )
      throw new Error('Contradictory relationship semantics');
  }
  if (d.changeContext) {
    const c = d.changeContext;
    if (
      Object.keys(c).sort().join() !== 'decisionId,fromVersion,id,toVersion' ||
      c.decisionId !== id ||
      !/^decisionchange_[a-f0-9]{32}$/.test(c.id) ||
      !Number.isSafeInteger(c.fromVersion) ||
      c.fromVersion < 0 ||
      c.toVersion !== c.fromVersion + 1 ||
      c.toVersion > version
    )
      throw new Error('Invalid change binding');
  }
  return d;
}
