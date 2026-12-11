import { invoke } from '../bridge';
import { exact, str, positive, domain, iso } from '../cases/api';
export interface Workspace {
  id: string;
  version: number;
  title: string;
  description: string;
  createdByAccountId: string;
  createdAt: string;
  updatedAt: string;
  nodes: { commitmentId: string; decisionId: string }[];
  edges: { edgeId: string; prerequisiteId: string; dependentId: string }[];
  pending: string[];
}
export interface EndpointBinding {
  commitmentId: string;
  decisionId: string;
  version: number;
  assigneeCycle: number;
  reviewerCycle: number;
  parentVersion: number;
  parentStatus: string;
}
export interface Approval {
  actor: string;
  roles: string[];
  at: string;
}
export interface Edge {
  id: string;
  workspaceId: string;
  decisionId: string;
  prerequisiteId: string;
  dependentId: string;
  prerequisiteDecisionId: string;
  dependentDecisionId: string;
  rationale: string;
  state: 'proposed' | 'active' | 'rejected' | 'withdrawn' | 'removed';
  version: number;
  createdByAccountId: string;
  createdAt: string;
  updatedAt: string;
  bindings: { prerequisite: EndpointBinding; dependent: EndpointBinding };
  approvals: Approval[];
  reason?: string;
  removalHistory?: NonNullable<Edge['removal']>[];
  removal?: {
    reason: string;
    bindings: Edge['bindings'];
    approvals: Approval[];
    proposedBy: string;
    at: string;
  };
}
export interface Observation {
  workspace: Workspace;
  binding: string;
  nodes: {
    commitmentId: string;
    decisionId: string;
    availability: 'available' | 'unavailable';
    title?: string;
    status?: string;
    version?: number;
    parentVersion?: number;
  }[];
  edges: Pick<
    Edge,
    | 'id'
    | 'workspaceId'
    | 'prerequisiteId'
    | 'dependentId'
    | 'rationale'
    | 'state'
    | 'version'
    | 'approvals'
  >[];
  health: {
    commitmentId: string;
    state: 'ready' | 'blocked' | 'fulfilled-historically' | 'reassessment-needed' | 'unavailable';
    reasons: string[];
  }[];
  chainHealth?: {
    commitmentId: string;
    directState: 'satisfied' | 'blocked' | 'unavailable';
    historicalFulfillment: boolean;
    state: 'no-observed-risk' | 'direct-blocked' | 'upstream-risk' | 'unavailable';
    upstreamRiskIds: string[];
  }[];
  coverage: 'bounded-authoritative-workspace';
  complete: boolean;
  limitations: string[];
}
export interface DependencyEvent {
  id: string;
  aggregateVersion: number;
  actorAccountId: string;
  action: string;
  occurredAt: string;
  changes: {
    workspaceVersion: number;
    command: string;
    edgeId?: string;
    commitmentId?: string;
    reason?: string;
  };
}
export interface Page<T> {
  values: T[];
  nextCursor?: string;
  coverage: 'bounded-observed-page';
  complete: false;
}
export function workspace(v: unknown): Workspace {
  exact(v, [
    'id',
    'version',
    'title',
    'description',
    'createdByAccountId',
    'createdAt',
    'updatedAt',
    'nodes',
    'edges',
    'pending',
  ]);
  if (
    !domain(v.id, 'dependencyworkspace') ||
    !positive(v.version) ||
    !str(v.title, 200) ||
    !str(v.description) ||
    !str(v.createdByAccountId, 200) ||
    !iso(v.createdAt) ||
    !iso(v.updatedAt) ||
    !Array.isArray(v.nodes) ||
    v.nodes.length > 32 ||
    !Array.isArray(v.edges) ||
    v.edges.length > 64 ||
    !Array.isArray(v.pending) ||
    v.pending.length > 8
  )
    throw new Error('Invalid workspace');
  for (const n of v.nodes) {
    exact(n, ['commitmentId', 'decisionId']);
    if (!domain(n.commitmentId, 'commitment') || !domain(n.decisionId, 'decision'))
      throw new Error('Invalid membership');
  }
  if (
    new Set(v.nodes.map((n) => n.commitmentId)).size !== v.nodes.length ||
    new Set(v.nodes.map((n) => n.decisionId)).size > 6
  )
    throw new Error('Invalid capacity');
  for (const e of v.edges) {
    exact(e, ['edgeId', 'prerequisiteId', 'dependentId']);
    if (
      !domain(e.edgeId, 'dependencyedge') ||
      e.prerequisiteId === e.dependentId ||
      ![e.prerequisiteId, e.dependentId].every((id) =>
        (v.nodes as Workspace['nodes']).some((n) => n.commitmentId === id),
      )
    )
      throw new Error('Invalid edge');
  }
  if (
    new Set(v.edges.map((e) => e.edgeId)).size !== v.edges.length ||
    new Set(v.edges.map((e) => e.prerequisiteId + ':' + e.dependentId)).size !== v.edges.length ||
    v.pending.some((p) => !domain(p, 'dependencyedge')) ||
    new Set(v.pending).size !== v.pending.length
  )
    throw new Error('Invalid edge identities');
  const graph = v as unknown as Workspace;
  for (const n of graph.nodes)
    if (graph.edges.filter((e) => e.dependentId === n.commitmentId).length > 4)
      throw new Error('Prerequisite capacity');
  const active = new Set(),
    seen = new Set();
  const visit = (key: string) => {
    if (active.has(key)) throw new Error('Cycle');
    if (seen.has(key)) return;
    active.add(key);
    for (const e of graph.edges.filter((e) => e.prerequisiteId === key)) visit(e.dependentId);
    active.delete(key);
    seen.add(key);
  };
  graph.nodes.forEach((n) => visit(n.commitmentId));
  return graph;
}
function bindings(v: unknown) {
  exact(v, ['prerequisite', 'dependent']);
  for (const b of Object.values(v)) {
    exact(b, [
      'commitmentId',
      'decisionId',
      'version',
      'assigneeCycle',
      'reviewerCycle',
      'parentVersion',
      'parentStatus',
    ]);
    if (
      !domain(b.commitmentId, 'commitment') ||
      !domain(b.decisionId, 'decision') ||
      !positive(b.version) ||
      !positive(b.parentVersion) ||
      !['draft', 'proposed', 'approved', 'archived', 'superseded'].includes(
        String(b.parentStatus),
      ) ||
      ![b.assigneeCycle, b.reviewerCycle].every((v) => Number.isSafeInteger(v) && Number(v) >= 0)
    )
      throw new Error('Invalid approval binding');
  }
}
function approvals(v: unknown) {
  if (!Array.isArray(v) || v.length > 2 || new Set(v.map((a) => a.actor)).size !== v.length)
    throw new Error('Invalid approvals');
  for (const a of v) {
    exact(a, ['actor', 'roles', 'at']);
    if (
      !str(a.actor, 200) ||
      !iso(a.at) ||
      !Array.isArray(a.roles) ||
      a.roles.length < 1 ||
      a.roles.length > 2 ||
      a.roles.some((r) => !['prerequisite', 'dependent'].includes(r))
    )
      throw new Error('Invalid manager role');
  }
}
export function edge(v: unknown, wid: string): Edge {
  const keys = [
    'id',
    'workspaceId',
    'decisionId',
    'prerequisiteId',
    'dependentId',
    'prerequisiteDecisionId',
    'dependentDecisionId',
    'rationale',
    'state',
    'version',
    'createdByAccountId',
    'createdAt',
    'updatedAt',
    'bindings',
    'approvals',
    'reason',
    'removal',
    'removalHistory',
  ];
  exact(
    v,
    keys,
    keys.filter((k) => !['reason', 'removal', 'removalHistory'].includes(k)),
  );
  if (
    !domain(v.id, 'dependencyedge') ||
    v.workspaceId !== wid ||
    !domain(v.prerequisiteId, 'commitment') ||
    !domain(v.dependentId, 'commitment') ||
    v.prerequisiteId === v.dependentId ||
    !domain(v.prerequisiteDecisionId, 'decision') ||
    !domain(v.dependentDecisionId, 'decision') ||
    v.decisionId !== v.prerequisiteDecisionId ||
    !positive(v.version) ||
    !str(v.rationale, 1000) ||
    !str(v.createdByAccountId, 200) ||
    !iso(v.createdAt) ||
    !iso(v.updatedAt) ||
    !['proposed', 'active', 'rejected', 'withdrawn', 'removed'].includes(String(v.state)) ||
    (v.reason !== undefined && !str(v.reason, 1000))
  )
    throw new Error('Invalid dependency');
  bindings(v.bindings);
  approvals(v.approvals);
  if (
    v.removalHistory !== undefined &&
    (!Array.isArray(v.removalHistory) || v.removalHistory.length > 4)
  )
    throw new Error('Invalid removal history');
  for (const removal of [
    v.removal,
    ...(Array.isArray(v.removalHistory) ? v.removalHistory : []),
  ].filter(Boolean)) {
    exact(removal, ['reason', 'bindings', 'approvals', 'proposedBy', 'at']);
    bindings(removal.bindings);
    approvals(removal.approvals);
    if (!str(removal.reason, 1000) || !str(removal.proposedBy, 200) || !iso(removal.at))
      throw new Error('Invalid removal');
  }
  return v as unknown as Edge;
}
export function observation(v: unknown): Observation {
  exact(
    v,
    [
      'workspace',
      'binding',
      'nodes',
      'edges',
      'health',
      'chainHealth',
      'coverage',
      'complete',
      'limitations',
    ],
    ['workspace', 'binding', 'nodes', 'edges', 'health', 'coverage', 'complete', 'limitations'],
  );
  const w = workspace(v.workspace);
  if (
    typeof v.binding !== 'string' ||
    !/^[a-f0-9]{64}$/.test(v.binding) ||
    !Array.isArray(v.nodes) ||
    v.nodes.length !== w.nodes.length ||
    !Array.isArray(v.edges) ||
    v.edges.length > 64 ||
    !Array.isArray(v.health) ||
    v.health.length !== w.nodes.length ||
    v.coverage !== 'bounded-authoritative-workspace' ||
    typeof v.complete !== 'boolean' ||
    JSON.stringify(v.limitations) !==
      JSON.stringify([
        'point-in-time-observation',
        'historical-fulfillment-not-rewritten',
        'legacy-proof-may-be-unavailable',
        ...(Array.isArray(v.limitations) && v.limitations.includes('consistency-not-initialized')
          ? ['consistency-not-initialized']
          : []),
      ])
  )
    throw new Error('Invalid observation');
  if (
    new Set(v.nodes.map((n) => n.commitmentId)).size !== v.nodes.length ||
    new Set(v.health.map((h) => h.commitmentId)).size !== v.health.length ||
    new Set(v.edges.map((e) => e.id)).size !== v.edges.length
  )
    throw new Error('Duplicate observation identities');
  for (const n of v.nodes) {
    exact(
      n,
      ['commitmentId', 'decisionId', 'availability', 'title', 'status', 'version', 'parentVersion'],
      ['commitmentId', 'decisionId', 'availability'],
    );
    if (
      !w.nodes.some((r) => r.commitmentId === n.commitmentId && r.decisionId === n.decisionId) ||
      !['available', 'unavailable'].includes(String(n.availability))
    )
      throw new Error('Invalid observed node');
    if (n.availability === 'unavailable') {
      exact(n, ['commitmentId', 'decisionId', 'availability']);
    } else if (
      !str(n.title, 200) ||
      !['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'].includes(String(n.status)) ||
      !positive(n.version) ||
      !positive(n.parentVersion)
    )
      throw new Error('Invalid child');
  }
  for (const e of v.edges) {
    exact(e, [
      'id',
      'workspaceId',
      'prerequisiteId',
      'dependentId',
      'rationale',
      'state',
      'version',
      'approvals',
    ]);
    if (
      !domain(e.id, 'dependencyedge') ||
      e.workspaceId !== w.id ||
      !str(e.rationale, 1000) ||
      !positive(e.version)
    )
      throw new Error('Invalid edge observation');
    approvals(e.approvals);
    const proof = e;
    if (
      !w.edges.some(
        (r) =>
          r.edgeId === proof.id &&
          r.prerequisiteId === proof.prerequisiteId &&
          r.dependentId === proof.dependentId,
      ) ||
      proof.state !== 'active'
    )
      throw new Error('Unobserved edge');
  }
  for (const h of v.health) {
    exact(h, ['commitmentId', 'state', 'reasons']);
    if (
      !w.nodes.some((n) => n.commitmentId === h.commitmentId) ||
      ![
        'ready',
        'blocked',
        'fulfilled-historically',
        'reassessment-needed',
        'unavailable',
      ].includes(String(h.state)) ||
      !Array.isArray(h.reasons) ||
      h.reasons.length > 4 ||
      h.reasons.some((r) => !str(r, 200))
    )
      throw new Error('Invalid health');
  }
  if (v.chainHealth !== undefined) {
    if (
      !Array.isArray(v.chainHealth) ||
      v.chainHealth.length !== w.nodes.length ||
      new Set(v.chainHealth.map((h) => h.commitmentId)).size !== w.nodes.length
    )
      throw new Error('Invalid chain health');
    for (const h of v.chainHealth) {
      exact(h, [
        'commitmentId',
        'directState',
        'historicalFulfillment',
        'state',
        'upstreamRiskIds',
      ]);
      if (
        !w.nodes.some((n) => n.commitmentId === h.commitmentId) ||
        !['satisfied', 'blocked', 'unavailable'].includes(String(h.directState)) ||
        typeof h.historicalFulfillment !== 'boolean' ||
        !['no-observed-risk', 'direct-blocked', 'upstream-risk', 'unavailable'].includes(
          String(h.state),
        ) ||
        !Array.isArray(h.upstreamRiskIds) ||
        h.upstreamRiskIds.length > 32 ||
        new Set(h.upstreamRiskIds).size !== h.upstreamRiskIds.length ||
        h.upstreamRiskIds.some((id) => !w.nodes.some((n) => n.commitmentId === id))
      )
        throw new Error('Invalid chain health');
    }
  }
  return v as unknown as Observation;
}
export function page<T>(raw: unknown, parse: (v: unknown) => T): Page<T> {
  exact(raw, ['values', 'nextCursor', 'coverage', 'complete'], ['values', 'coverage', 'complete']);
  if (
    !Array.isArray(raw.values) ||
    raw.values.length > 20 ||
    raw.coverage !== 'bounded-observed-page' ||
    raw.complete !== false ||
    (raw.nextCursor !== undefined && !str(raw.nextCursor, 4096))
  )
    throw new Error('Invalid page');
  return {
    values: raw.values.map(parse),
    ...(raw.nextCursor ? { nextCursor: String(raw.nextCursor) } : {}),
    coverage: 'bounded-observed-page',
    complete: false,
  };
}
export function event(v: unknown): DependencyEvent {
  exact(v, ['id', 'aggregateVersion', 'actorAccountId', 'action', 'occurredAt', 'changes']);
  if (
    !domain(v.id, 'm3audit') ||
    !positive(v.aggregateVersion) ||
    !str(v.actorAccountId, 200) ||
    !str(v.action, 100) ||
    !String(v.action).startsWith('dependency.') ||
    !iso(v.occurredAt)
  )
    throw new Error('Invalid event');
  exact(
    v.changes,
    ['workspaceVersion', 'command', 'edgeId', 'commitmentId', 'reason'],
    ['workspaceVersion', 'command'],
  );
  if (
    !positive(v.changes.workspaceVersion) ||
    !str(v.changes.command, 100) ||
    (v.changes.edgeId !== undefined && !domain(v.changes.edgeId, 'dependencyedge')) ||
    (v.changes.commitmentId !== undefined && !domain(v.changes.commitmentId, 'commitment')) ||
    (v.changes.reason !== undefined && !str(v.changes.reason, 1000))
  )
    throw new Error('Invalid event changes');
  return v as unknown as DependencyEvent;
}
export class DependencyApiError extends Error {
  constructor(
    message: string,
    readonly code = 'UNAVAILABLE',
  ) {
    super(message);
  }
}
export async function call(method: string, payload: Record<string, unknown>): Promise<unknown> {
  const raw: unknown = await invoke(method, payload);
  exact(raw, ['ok', 'data', 'error'], ['ok']);
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 524288)
    throw new DependencyApiError('Dependency response exceeds its bounded allocation.');
  if (raw.ok === true) {
    exact(raw, ['ok', 'data']);
    return raw.data;
  }
  exact(raw, ['ok', 'error']);
  exact(raw.error, ['code', 'message', 'fieldErrors'], ['code', 'message']);
  if (!str(raw.error.code, 100) || !str(raw.error.message, 4000))
    throw new DependencyApiError('Dependency response is unavailable.');
  const messages: Record<string, string> = {
    DEPENDENCY_CYCLE: 'This dependency would create a directed cycle and was rejected.',
    DEPENDENCY_BLOCKED: 'A prerequisite is cancelled,unfulfilled or not independently verified.',
    DEPENDENCY_UNAVAILABLE: 'Authoritative dependency proof is unavailable. Refresh and reassess.',
    DEPENDENCY_BUDGET:
      'This combined dependency verification exceeds the atomic allocation and cannot proceed.',
    VALIDATION_ERROR: 'The workspace request failed validation.',
    INTERNAL_ERROR: 'Dependency operation is unavailable.',
    IDEMPOTENCY_CONFLICT: 'The request identifier conflicts with an earlier command.',
    RATE_LIMITED: 'The reviewed request rate is exhausted.',
    ALLOCATION_EXHAUSTED: 'The reviewed allocation is exhausted.',
    CONFLICT: 'Workspace, endpoint or approval context changed.',
    FORBIDDEN: 'Current endpoint management authority is required.',
    DELETION_PENDING: 'A participating decision is frozen for deletion review.',
  };
  const code = String(raw.error.code);
  const message = String(raw.error.message);
  const reference = message.match(/ Reference [a-f0-9-]{36}\.$/)?.[0] ?? '';
  const safeReadConflicts = [
    'Dependency consistency changed during observation.',
    'Dependency workspace changed during observation.',
    'Dependency observation exceeded its read bound.',
    'Dependency consistency authority is unavailable.',
  ];
  const detail = reference ? message.slice(0, -reference.length) : message;
  const text =
    method === 'getDependencyWorkspace' && code === 'CONFLICT' && safeReadConflicts.includes(detail)
      ? detail + ' (CONFLICT)'
      : Object.hasOwn(messages, code)
        ? messages[code] + ' (' + code + ')'
        : 'Dependency operation is unavailable.';
  throw new DependencyApiError(text + reference, code);
}
export function mutation(raw: unknown) {
  exact(raw, ['workspace', 'duplicate', 'historical']);
  if (typeof raw.duplicate !== 'boolean' || typeof raw.historical !== 'boolean')
    throw new Error('Invalid mutation');
  return {
    workspace: workspace(raw.workspace),
    duplicate: raw.duplicate,
    historical: raw.historical,
  };
}
