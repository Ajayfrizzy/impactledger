import { exact, domain, version, text, hash, bytes, fail } from '../cases/records.mjs';
export const WORKSPACE = 'impactledger-dependency-workspace',
  MEMBER = 'impactledger-dependency-membership',
  EDGE = 'impactledger-dependency-edge';
const markers = [
  'installationBinding',
  'creationState',
  'creationToken',
  'creationReceiptId',
  'creationFingerprint',
];
const common = ['version', 'createdAt'];
const fields = {
  [WORKSPACE]: [
    ...common,
    'title',
    'description',
    'createdByAccountId',
    'updatedAt',
    'nodes',
    'edges',
    'pending',
  ],
  [MEMBER]: [...common, 'workspaceId', 'commitmentId', 'decisionId'],
  [EDGE]: [
    ...common,
    'workspaceId',
    'decisionId',
    'prerequisiteId',
    'dependentId',
    'prerequisiteDecisionId',
    'dependentDecisionId',
    'rationale',
    'state',
    'createdByAccountId',
    'updatedAt',
    'bindings',
    'approvals',
    'reason',
    'removal',
    'removalHistory',
  ],
};
export const iso = (v) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export function workspaceShape(w) {
  exact(w, ['id', ...fields[WORKSPACE]]);
  domain(w.id, 'dependencyworkspace');
  version(w.version);
  text(w.title, 200);
  text(w.description, 4000);
  text(w.createdByAccountId, 200);
  if (
    !iso(w.createdAt) ||
    !iso(w.updatedAt) ||
    !Array.isArray(w.nodes) ||
    w.nodes.length > 32 ||
    !Array.isArray(w.edges) ||
    w.edges.length > 64 ||
    !Array.isArray(w.pending) ||
    w.pending.length > 8
  )
    fail();
  if (
    new Set(w.nodes.map((n) => n.commitmentId)).size !== w.nodes.length ||
    new Set(w.nodes.map((n) => n.decisionId)).size > 6 ||
    new Set(w.edges.map((e) => e.edgeId)).size !== w.edges.length ||
    new Set(w.pending).size !== w.pending.length
  )
    fail();
  for (const n of w.nodes) {
    exact(n, ['commitmentId', 'decisionId']);
    domain(n.commitmentId, 'commitment');
    domain(n.decisionId, 'decision');
  }
  for (const e of w.edges) {
    exact(e, ['edgeId', 'prerequisiteId', 'dependentId']);
    domain(e.edgeId, 'dependencyedge');
    if (
      e.prerequisiteId === e.dependentId ||
      ![e.prerequisiteId, e.dependentId].every((k) => w.nodes.some((n) => n.commitmentId === k))
    )
      fail();
  }
  for (const p of w.pending) domain(p, 'dependencyedge');
  const pairs = w.edges.map((e) => e.prerequisiteId + ':' + e.dependentId);
  if (new Set(pairs).size !== pairs.length) fail();
  for (const n of w.nodes)
    if (w.edges.filter((e) => e.dependentId === n.commitmentId).length > 4) fail();
  const visited = new Set(),
    active = new Set();
  const visit = (k) => {
    if (active.has(k)) fail('DEPENDENCY_CYCLE');
    if (visited.has(k)) return;
    active.add(k);
    for (const e of w.edges) if (e.prerequisiteId === k) visit(e.dependentId);
    active.delete(k);
    visited.add(k);
  };
  for (const n of w.nodes) visit(n.commitmentId);
  if (bytes(w) > 65536) fail();
  return w;
}
function binding(b) {
  exact(b, [
    'commitmentId',
    'decisionId',
    'version',
    'assigneeCycle',
    'reviewerCycle',
    'parentVersion',
    'parentStatus',
  ]);
  domain(b.commitmentId, 'commitment');
  domain(b.decisionId, 'decision');
  version(b.version);
  version(b.parentVersion);
  if (
    !['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(b.parentStatus) ||
    ![b.assigneeCycle, b.reviewerCycle].every((v) => Number.isSafeInteger(v) && v >= 0)
  )
    fail();
}
function approvals(a) {
  if (!Array.isArray(a) || a.length > 2) fail();
  for (const p of a) {
    exact(p, ['actor', 'roles', 'at']);
    text(p.actor, 200);
    if (
      !iso(p.at) ||
      !Array.isArray(p.roles) ||
      !p.roles.length ||
      p.roles.some((r) => !['prerequisite', 'dependent'].includes(r)) ||
      new Set(p.roles).size !== p.roles.length
    )
      fail();
  }
  if (new Set(a.map((p) => p.actor)).size !== a.length) fail();
}
export function publicDependency(entity, v) {
  return Object.fromEntries(
    ['id', ...fields[entity]]
      .filter((k) => Object.hasOwn(v, k))
      .map((k) => [k, structuredClone(v[k])]),
  );
}
export function dependencyShape(entity, v) {
  if (entity === WORKSPACE) return workspaceShape(v);
  const required = [
    'id',
    ...fields[entity].filter((k) => !['reason', 'removal', 'removalHistory'].includes(k)),
  ];
  exact(v, ['id', ...fields[entity]], required);
  version(v.version);
  if (!iso(v.createdAt)) fail();
  domain(v.workspaceId, 'dependencyworkspace');
  if (entity === MEMBER) {
    domain(v.id, 'dependencymember');
    domain(v.commitmentId, 'commitment');
    domain(v.decisionId, 'decision');
    if (v.version !== 1 || bytes(v) > 2048) fail();
  } else {
    domain(v.id, 'dependencyedge');
    for (const k of ['prerequisiteId', 'dependentId']) domain(v[k], 'commitment');
    for (const k of ['decisionId', 'prerequisiteDecisionId', 'dependentDecisionId'])
      domain(v[k], 'decision');
    if (
      v.decisionId !== v.prerequisiteDecisionId ||
      v.prerequisiteId === v.dependentId ||
      !['proposed', 'active', 'rejected', 'withdrawn', 'removed'].includes(v.state) ||
      !iso(v.updatedAt)
    )
      fail();
    text(v.rationale, 1000);
    text(v.createdByAccountId, 200);
    exact(v.bindings, ['prerequisite', 'dependent']);
    binding(v.bindings.prerequisite);
    binding(v.bindings.dependent);
    if (
      v.bindings.prerequisite.commitmentId !== v.prerequisiteId ||
      v.bindings.dependent.commitmentId !== v.dependentId ||
      v.bindings.prerequisite.decisionId !== v.prerequisiteDecisionId ||
      v.bindings.dependent.decisionId !== v.dependentDecisionId
    )
      fail();
    approvals(v.approvals);
    if (
      ['active', 'removed'].includes(v.state) &&
      !['prerequisite', 'dependent'].every((role) =>
        v.approvals.some((a) => a.roles.includes(role)),
      )
    )
      fail();
    if (v.reason !== undefined) text(v.reason, 1000);
    if (
      v.removalHistory !== undefined &&
      (!Array.isArray(v.removalHistory) || v.removalHistory.length > 4)
    )
      fail();
    for (const removal of [v.removal, ...(v.removalHistory ?? [])].filter(Boolean)) {
      exact(removal, ['reason', 'bindings', 'approvals', 'proposedBy', 'at']);
      text(removal.reason, 1000);
      text(removal.proposedBy, 200);
      if (!iso(removal.at)) fail();
      exact(removal.bindings, ['prerequisite', 'dependent']);
      binding(removal.bindings.prerequisite);
      binding(removal.bindings.dependent);
      approvals(removal.approvals);
    }
    if (bytes(v) > 16384) fail();
  }
  return v;
}
export function validDependency(entity, raw, key) {
  try {
    exact(
      raw,
      [...fields[entity], ...markers],
      fields[entity]
        .filter((k) => !['reason', 'removal', 'removalHistory'].includes(k))
        .concat(markers),
    );
    if (
      !/^([a-f0-9]{64})$/.test(raw.installationBinding) ||
      raw.creationState !== 'committed' ||
      !['creationToken', 'creationFingerprint'].every((k) => /^[a-f0-9]{64}$/.test(raw[k]))
    )
      return false;
    domain(raw.creationReceiptId, 'm3mutation');
    dependencyShape(entity, publicDependency(entity, { ...raw, id: key }));
    return bytes(raw) <= { [WORKSPACE]: 65536, [MEMBER]: 2048, [EDGE]: 16384 }[entity];
  } catch {
    return false;
  }
}
export const memberId = (tenant, child) => `dependencymember_${hash([tenant, child]).slice(0, 32)}`;
const attrs = (str, int = [], any = []) =>
  Object.fromEntries([
    ...str.map((k) => [k, { type: 'string' }]),
    ...int.map((k) => [k, { type: 'integer' }]),
    ...any.map((k) => [k, { type: 'any' }]),
  ]);
export const DEPENDENCY_ENTITIES = [
  {
    name: WORKSPACE,
    attributes: attrs(
      [...markers, 'title', 'description', 'createdByAccountId', 'createdAt', 'updatedAt'],
      ['version'],
      ['nodes', 'edges', 'pending'],
    ),
    indexes: [{ name: 'by-updated', range: ['updatedAt'] }],
  },
  {
    name: MEMBER,
    attributes: attrs(
      [...markers, 'workspaceId', 'commitmentId', 'decisionId', 'createdAt'],
      ['version'],
    ),
    indexes: [{ name: 'by-workspace-created', partition: ['workspaceId'], range: ['createdAt'] }],
  },
  {
    name: EDGE,
    attributes: attrs(
      [
        ...markers,
        'workspaceId',
        'decisionId',
        'prerequisiteId',
        'dependentId',
        'prerequisiteDecisionId',
        'dependentDecisionId',
        'rationale',
        'state',
        'createdByAccountId',
        'createdAt',
        'updatedAt',
        'reason',
      ],
      ['version'],
      ['bindings', 'approvals', 'removal', 'removalHistory'],
    ),
    indexes: [
      { name: 'by-workspace-created', partition: ['workspaceId'], range: ['createdAt'] },
      { name: 'by-decision-created', partition: ['decisionId'], range: ['createdAt'] },
    ],
  },
];
