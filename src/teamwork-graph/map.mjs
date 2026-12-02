import { digest } from '../changes/records.mjs';
const combinations = {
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
export function canonicalRef(type, value, site, binding) {
  if (type === 'decision' || type === 'commitment' || type === 'case') {
    if (!new RegExp(`^${type === 'case' ? 'impactcase' : type}_[a-f0-9]{32}$`).test(value))
      throw new Error('Invalid authored reference');
    return { id: `app:${binding}:${value}`, type, recordId: value };
  }
  if (type === 'team') {
    const match = /^ari:cloud:identity::team\/([A-Za-z0-9:-]+)$/.exec(value);
    if (!match) throw new Error('Invalid team reference');
    return { id: `team:${match[1]}`, type, recordId: match[1] };
  }
  const object = type === 'work-item' ? 'issue' : type === 'space' ? 'project' : 'goal';
  const app = type === 'goal' ? 'townsquare' : 'jira';
  const prefix = `ari:cloud:${app}:${site}:${object}/`;
  let recordId = value;
  if (typeof recordId !== 'string') throw new Error('Invalid provider reference');
  if (recordId.startsWith('ari:')) {
    if (!recordId.startsWith(prefix)) throw new Error('Foreign site reference');
    recordId = recordId.slice(prefix.length);
  }
  if (!(type === 'goal' ? /^[A-Za-z0-9-]+$/ : /^\d+$/).test(recordId))
    throw new Error('Invalid provider identifier');
  return {
    id: type === 'goal' ? `goal:${site}:${recordId}` : `jira:${site}:${object}:${recordId}`,
    type,
    recordId,
    siteId: site,
  };
}
export function buildMap({
  parent,
  cloud,
  binding,
  findings,
  commitments = [],
  cases = [],
  successor,
  observedAt,
}) {
  if (findings.length > 96) throw new Error('Evidence allocation exceeded');
  const unique = new Map();
  for (const f of findings) {
    if (unique.has(f.id) && digest(unique.get(f.id)) !== digest(f))
      throw new Error('Contradictory finding identity');
    unique.set(f.id, f);
  }
  findings = [...unique.values()];
  const authoredCount =
    new Set(commitments.map((v) => v.id)).size + cases.length + (successor ? 1 : 0);
  const nodes = new Map(),
    edges = new Map(),
    evidence = new Map(),
    paths = new Map(),
    limitations = [];
  const addNode = (ref, label, extra = {}) => {
    if (typeof label !== 'string' || label.length < 1 || label.length > 1000)
      throw new Error('Invalid map label');
    if (
      !nodes.has(ref.id) &&
      nodes.size >=
        (['decision', 'commitment', 'case'].includes(ref.type) ? 80 : 80 - authoredCount)
    ) {
      limitations.push('node-limit');
      return undefined;
    }
    if (!nodes.has(ref.id)) nodes.set(ref.id, { ...ref, label, ...extra });
    return ref.id;
  };
  const root = canonicalRef('decision', parent.id, cloud, binding);
  addNode(root, parent.title, { version: parent.version, status: parent.status ?? 'draft' });
  const sourceRoot = new Map();
  for (const f of findings) if (f.kind === 'explicit-link') sourceRoot.set(f.path[0], f);
  const refs = new Map();
  for (const f of findings) {
    const spec = combinations[f.kind];
    if (!spec || spec[0] !== f.provider || f.contractVersion !== 2)
      throw new Error('Invalid provider relationship');
    if (
      !/^[a-f0-9]{64}$/.test(f.id) ||
      !['observed', 'partial'].includes(f.coverage) ||
      typeof f.observedAt !== 'string' ||
      new Date(f.observedAt).toISOString() !== f.observedAt ||
      !Array.isArray(f.path) ||
      f.path.length < 1 ||
      f.path.length > 3 ||
      !/^worklink_[a-f0-9]{32}$/.test(f.path[0])
    )
      throw new Error('Invalid evidence metadata');
    if (
      f.kind === 'issue-relationship' &&
      (!/^\d+$/.test(f.relationship?.typeId) ||
        !/^\d+$/.test(f.relationship?.relationshipId) ||
        !['inward', 'outward'].includes(f.relationship?.direction))
    )
      throw new Error('Invalid Jira relationship identity');
    const source = canonicalRef(spec[1], f.source, cloud, binding),
      target = canonicalRef(spec[2], f.target.id, cloud, binding);
    const expectedType = {
      'work-item': 'JiraWorkItem',
      space: 'JiraSpace',
      team: 'AtlassianTeam',
      goal: 'AtlassianGoal',
    }[spec[2]];
    if (expectedType !== f.target.type) throw new Error('Invalid provider target type');
    if (source.type === 'decision' && source.id !== root.id)
      throw new Error('Foreign decision source');
    const targetId = addNode(
      target,
      f.target.label,
      f.target.key ? { issueKey: f.target.key } : {},
    );
    if (!targetId) continue;
    refs.set(f.id, { f, source, target });
  }
  // Every provider source must already be authorized by an explicit association or another fact.
  for (const [id, { f, source, target }] of refs) {
    if (!nodes.has(source.id)) {
      limitations.push('source-unavailable');
      continue;
    }
    const key = digest([
      f.provider,
      f.kind,
      source.id,
      target.id,
      f.relationship
        ? [f.relationship.direction, f.relationship.typeId, f.relationship.relationshipId]
        : null,
    ]);
    if (!edges.has(key) && edges.size >= 120 - authoredCount) {
      limitations.push('edge-limit');
      continue;
    }
    let edge = edges.get(key);
    if (!edge) {
      edge = {
        id: key,
        kind: f.kind,
        source: source.id,
        target: target.id,
        provider: f.provider,
        label: f.relationship?.label ?? f.kind.replaceAll('-', ' '),
        observedAt: f.observedAt,
        coverage: f.coverage,
        evidenceRefs: [],
        pathIds: [],
      };
      edges.set(key, edge);
    }
    const reference = {
      provider: f.provider,
      kind: f.kind,
      workLinkId: f.path[0],
      sourceId: f.source,
      targetId: f.target.id,
      ...(f.relationship
        ? {
            direction: f.relationship.direction,
            relationshipType: f.relationship.typeId,
            relationshipId: f.relationship.relationshipId,
          }
        : {}),
      ...(f.provider === 'teamwork-graph' ? { queryContractVersion: 1 } : {}),
      ...(f.kind === 'team-space' ? { firstHopTeamId: f.source } : {}),
    };
    evidence.set(id, {
      id,
      provider: f.provider,
      kind: f.kind,
      source: source.id,
      target: target.id,
      observedAt: f.observedAt,
      coverage: f.coverage,
      reference,
    });
    edge.evidenceRefs.push(id);
  }
  const edgeForEvidence = (id) => [...edges.values()].find((e) => e.evidenceRefs.includes(id));
  for (const [id, { f, source, target }] of refs) {
    const edge = edgeForEvidence(id);
    if (!edge) continue;
    const origin = sourceRoot.get(f.path[0]);
    let chain = [source.id, target.id],
      chainEvidence = [id];
    if (origin && f.kind !== 'explicit-link') {
      const originRef = refs.get(origin.id);
      const prefix = originRef ? [root.id, originRef.target.id] : [];
      let extras = [];
      if (f.kind === 'issue-project' && prefix.at(-1) !== source.id) {
        const relationship = findings.find(
          (v) =>
            v.kind === 'issue-relationship' &&
            v.path[0] === f.path[0] &&
            (!f.path[1] || v.relationship?.relationshipId === f.path[1]) &&
            refs.get(v.id)?.target.id === source.id,
        );
        if (relationship) {
          prefix.push(source.id);
          extras.push(relationship.id);
        }
      }
      if (f.kind === 'space-team' || f.kind === 'team-space') {
        const project = findings.find(
          (v) => v.kind === 'issue-project' && v.path[0] === f.path[0] && refs.has(v.id),
        );
        if (project) {
          const p = refs.get(project.id);
          prefix.push(p.target.id);
          extras.push(project.id);
        }
        if (f.kind === 'team-space') {
          const team = findings.find(
            (v) =>
              v.kind === 'space-team' &&
              v.path[0] === f.path[0] &&
              refs.get(v.id)?.target.id === source.id,
          );
          if (team) {
            prefix.push(source.id);
            extras.push(team.id);
          }
        }
      }
      if (prefix.at(-1) === source.id) {
        chain = [...prefix, target.id];
        chainEvidence = [origin.id, ...extras, id];
      }
    }
    const connected =
      chain.every((v) => nodes.has(v)) &&
      chain
        .slice(1)
        .every((v, i) => [...edges.values()].some((e) => e.source === chain[i] && e.target === v));
    if (!connected) throw new Error('Dangling evidence path');
    const pathId = digest([chain, chainEvidence]);
    if (edge.pathIds.length >= 4 || paths.size >= 240 - authoredCount) {
      limitations.push('path-limit');
      continue;
    }
    paths.set(pathId, { id: pathId, nodes: chain, evidenceRefs: chainEvidence });
    if (!edge.pathIds.includes(pathId)) edge.pathIds.push(pathId);
  }
  const authored = (kind, ref, label, version, status) => {
    if (edges.size >= 120) {
      limitations.push('edge-limit');
      return;
    }
    const target = canonicalRef(
      kind === 'commitment' ? 'commitment' : kind === 'case-origin' ? 'case' : 'decision',
      ref,
      cloud,
      binding,
    );
    if (!addNode(target, label, { version, status })) return;
    const key = digest([kind, root.id, target.id]);
    const eid = digest(['authored', key, version]);
    const pathId = digest([root.id, target.id, eid]);
    edges.set(key, {
      id: key,
      kind,
      source: root.id,
      target: target.id,
      provider: 'authored',
      label: kind,
      observedAt,
      coverage: 'observed',
      evidenceRefs: [eid],
      pathIds: [pathId],
    });
    evidence.set(eid, {
      id: eid,
      provider: 'authored',
      kind,
      source: root.id,
      target: target.id,
      observedAt: edges.get(key).observedAt,
      coverage: 'observed',
      reference: { provider: 'authored', kind, decisionId: parent.id, targetId: ref, version },
    });
    paths.set(pathId, { id: pathId, nodes: [root.id, target.id], evidenceRefs: [eid] });
  };
  for (const c of commitments) authored('commitment', c.id, c.title, c.version, c.status);
  for (const c of cases) authored('case-origin', c.id, c.title, c.version, c.state);
  if (successor)
    authored('successor', successor.id, successor.title, successor.version, successor.status);
  for (let pass = 0; pass < 121; pass++) {
    let changed = false;
    for (const [key, path] of paths)
      if (
        path.nodes
          .slice(1)
          .some(
            (node, i) =>
              ![...edges.values()].some((e) => e.source === path.nodes[i] && e.target === node),
          )
      ) {
        paths.delete(key);
        changed = true;
      }
    for (const [key, edge] of edges) {
      edge.pathIds = edge.pathIds.filter((v) => paths.has(v));
      edge.evidenceRefs = [...new Set(edge.evidenceRefs)];
      if (!edge.pathIds.length) {
        edges.delete(key);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const usedEvidence = new Set([...edges.values()].flatMap((e) => e.evidenceRefs));
  for (const key of evidence.keys()) if (!usedEvidence.has(key)) evidence.delete(key);
  const usedNodes = new Set([root.id, ...[...edges.values()].flatMap((e) => [e.source, e.target])]);
  for (const key of nodes.keys()) if (!usedNodes.has(key)) nodes.delete(key);
  return {
    contractVersion: 2,
    binding,
    siteId: cloud ?? null,
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: [...edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
    evidence: [...evidence.values()],
    paths: [...paths.values()],
    limitations: [...new Set(limitations)],
  };
}
