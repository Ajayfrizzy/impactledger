export interface Change {
  id: string;
  decisionId: string;
  fromVersion: number;
  toVersion: number;
  kind: string;
  changedFields: string[];
  occurredAt: string;
  actorAccountId: string;
  reassessmentNeeded: boolean;
  successorId?: string;
  successorVersion?: number;
}
export const fields = [
  'title',
  'description',
  'rationale',
  'projectKey',
  'status',
  'supersededByDecisionId',
  'deletionState',
  'deletionRequestedAt',
  'deletionRequestedByAccountId',
];
export function envelope(raw: unknown): Record<string, unknown> {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('ok' in raw) ||
    typeof raw.ok !== 'boolean' ||
    new TextEncoder().encode(JSON.stringify(raw)).length > 262144
  )
    throw new Error('Change history is unavailable. Try again.');
  if (!raw.ok) {
    if (
      Object.keys(raw).sort().join() !== 'error,ok' ||
      !('error' in raw) ||
      !raw.error ||
      typeof raw.error !== 'object' ||
      Object.keys(raw.error).some((k) => !['code', 'message', 'fieldErrors'].includes(k)) ||
      !('code' in raw.error) ||
      typeof raw.error.code !== 'string' ||
      !('message' in raw.error) ||
      typeof raw.error.message !== 'string'
    )
      throw new Error('Invalid response');
    throw new Error('Change history is unavailable. Check access and try again.');
  }
  if (
    Object.keys(raw).sort().join() !== 'data,ok' ||
    !('data' in raw) ||
    !raw.data ||
    typeof raw.data !== 'object' ||
    Array.isArray(raw.data)
  )
    throw new Error('Invalid response');
  return raw.data as Record<string, unknown>;
}
export function change(value: unknown, id: string): Change {
  if (!value || typeof value !== 'object') throw new Error('Invalid change');
  const v = value as Change;
  const allowed = [
    'id',
    'decisionId',
    'fromVersion',
    'toVersion',
    'kind',
    'changedFields',
    'occurredAt',
    'actorAccountId',
    'reassessmentNeeded',
    'successorId',
    'successorVersion',
  ];
  if (
    Object.keys(v).some((k) => !allowed.includes(k)) ||
    !/^decisionchange_[a-f0-9]{32}$/.test(v.id) ||
    v.decisionId !== id ||
    !Number.isSafeInteger(v.fromVersion) ||
    v.fromVersion < 0 ||
    v.toVersion !== v.fromVersion + 1 ||
    v.toVersion > 2147483647 ||
    !['baseline', 'revision', 'lifecycle', 'successor', 'administrative'].includes(v.kind) ||
    typeof v.actorAccountId !== 'string' ||
    !v.actorAccountId ||
    typeof v.occurredAt !== 'string' ||
    !Number.isFinite(Date.parse(v.occurredAt)) ||
    new Date(v.occurredAt).toISOString() !== v.occurredAt ||
    !Array.isArray(v.changedFields) ||
    new Set(v.changedFields).size !== v.changedFields.length ||
    v.changedFields.some((f) => !fields.includes(f)) ||
    v.reassessmentNeeded !== !['baseline', 'administrative'].includes(v.kind)
  )
    throw new Error('Invalid change');
  if (
    v.kind === 'successor'
      ? typeof v.successorId !== 'string' ||
        !/^decision_[a-f0-9]{32}$/.test(v.successorId) ||
        !Number.isSafeInteger(v.successorVersion) ||
        (v.successorVersion ?? 0) < 1
      : v.successorId !== undefined || v.successorVersion !== undefined
  )
    throw new Error('Invalid successor binding');
  return v;
}
export function history(raw: unknown, id: string) {
  const d = envelope(raw);
  if (
    Object.keys(d).some(
      (k) => !['values', 'coverage', 'hasMore', 'complete', 'nextCursor'].includes(k),
    ) ||
    d.complete !== false ||
    d.coverage !== 'bounded-observation' ||
    typeof d.hasMore !== 'boolean' ||
    d.hasMore !== Boolean(d.nextCursor) ||
    !Array.isArray(d.values) ||
    d.values.length > 20 ||
    (d.nextCursor !== undefined && (typeof d.nextCursor !== 'string' || d.nextCursor.length > 2048))
  )
    throw new Error('Invalid history');
  const values = d.values.map((v) => change(v, id));
  if (
    new Set(values.map((v) => v.id)).size !== values.length ||
    new Set(values.map((v) => v.toVersion)).size !== values.length
  )
    throw new Error('Ambiguous history');
  return { values, nextCursor: d.nextCursor as string | undefined };
}
export function comparison(raw: unknown, id: string, selected: Change) {
  const d = envelope(raw);
  if (
    Object.keys(d).some(
      (k) =>
        !['comparison', 'historyAvailable', 'coverage', 'reason', 'reassessmentNeeded'].includes(k),
    ) ||
    d.coverage !== 'bounded-observation'
  )
    throw new Error('Invalid comparison envelope');
  if (d.historyAvailable !== true) throw new Error('Historical values are unavailable.');
  const value = d.comparison as Record<string, unknown>;
  if (!value) throw new Error('Invalid comparison');
  const { changes, ...record } = value;
  const v = change(record, id);
  if (
    v.id !== selected.id ||
    v.fromVersion !== selected.fromVersion ||
    v.toVersion !== selected.toVersion ||
    !changes ||
    typeof changes !== 'object' ||
    Array.isArray(changes)
  )
    throw new Error('Invalid binding');
  for (const [k, p] of Object.entries(changes)) {
    if (
      !fields.includes(k) ||
      !p ||
      typeof p !== 'object' ||
      Object.keys(p).sort().join() !== 'from,to' ||
      !('from' in p) ||
      !('to' in p) ||
      typeof p.from !== 'string' ||
      typeof p.to !== 'string'
    )
      throw new Error('Invalid endpoints');
  }
  return changes as Record<string, { from: string; to: string }>;
}
