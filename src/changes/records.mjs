import { committedValue, validAuditIdentity } from '../decisions/ownership.mjs';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
export const CHANGE_ENTITY = 'impactledger-decision-change';
export const MAX_CHANGE_RECORD_BYTES = 160 * 1024;
export const CHANGE_FIELDS = [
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
export const bytes = (value) => Buffer.byteLength(JSON.stringify(value), 'utf8');
export function assertChangeRecordSize(entity, value) {
  if (entity !== CHANGE_ENTITY) return;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    bytes(value) > MAX_CHANGE_RECORD_BYTES
  )
    throw new Error('Change evidence exceeds its safe resource budget.');
}
export const canonical = (value) => JSON.stringify(normalize(value));
function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter((k) => value[k] !== undefined)
        .map((k) => [k, normalize(value[k])]),
    );
  return value;
}
export const digest = (value) => createHash('sha256').update(canonical(value)).digest('hex');
export const changeKey = (mutationId) => `decisionchange_${digest(mutationId).slice(0, 32)}`;
export const snapshot = (decision) =>
  Object.fromEntries(
    ['id', 'version', ...CHANGE_FIELDS]
      .filter((k) => decision[k] !== undefined)
      .map((k) => [k, decision[k]]),
  );
export function makeChange(decision, event, mutation, expectedVersion, successor) {
  const kind =
    expectedVersion === 0
      ? 'baseline'
      : successor
        ? 'successor'
        : event.action.includes('deletion')
          ? 'administrative'
          : event.action === 'decision.updated'
            ? 'revision'
            : 'lifecycle';
  const evidence = {
    auditId: event.id,
    changes: event.changes,
    actor: event.actorAccountId,
    version: event.decisionVersion,
  };
  const record = {
    decisionId: decision.id,
    mutationId: mutation.id,
    actorAccountId: mutation.actorAccountId,
    operation: mutation.operation,
    fingerprint: mutation.fingerprint,
    fromVersion: expectedVersion,
    toVersion: decision.version,
    kind,
    changedFields: Object.keys(event.changes).sort(),
    auditId: event.id,
    evidenceDigest: digest(evidence),
    occurredAt: event.occurredAt,
    ...(kind === 'baseline' ? { baseline: snapshot(decision) } : {}),
    ...(successor
      ? {
          successor: snapshot(successor),
          predecessor: snapshot({
            ...decision,
            version: expectedVersion,
            status: event.changes.status?.from ?? decision.status,
            supersededByDecisionId: undefined,
          }),
          successorId: successor.id,
          successorVersion: successor.version,
        }
      : {}),
  };
  const intent = { ...record };
  delete intent.occurredAt;
  return { ...record, intentDigest: digest(intent) };
}
export function publicChange(record, id) {
  if (!record || record.state !== 'committed') return undefined;
  const fields = [
    'decisionId',
    'fromVersion',
    'toVersion',
    'kind',
    'changedFields',
    'occurredAt',
    'actorAccountId',
    'successorId',
    'successorVersion',
  ];
  return {
    id,
    ...Object.fromEntries(fields.filter((k) => record[k] !== undefined).map((k) => [k, record[k]])),
    reassessmentNeeded: !['baseline', 'administrative'].includes(record.kind),
  };
}

export function validCommitted(record, key) {
  try {
    if (!record || typeof record !== 'object' || record.state !== 'committed') return false;
    const required = [
      'decisionId',
      'mutationId',
      'actorAccountId',
      'operation',
      'fingerprint',
      'fromVersion',
      'toVersion',
      'kind',
      'changedFields',
      'auditId',
      'evidenceDigest',
      'occurredAt',
      'intentDigest',
      'state',
      'token',
    ];
    const extra =
      record.kind === 'baseline'
        ? ['baseline']
        : record.kind === 'successor'
          ? ['successor', 'predecessor', 'successorId', 'successorVersion']
          : [];
    if (
      Object.keys(record).length !== required.length + extra.length ||
      [...required, ...extra].some((k) => !Object.hasOwn(record, k))
    )
      return false;
    if (key !== undefined && key !== changeKey(record.mutationId)) return false;
    if ((record.fromVersion === 0) !== (record.kind === 'baseline')) return false;
    const operation = {
      baseline: ['decision.create'],
      revision: ['decision.update'],
      lifecycle: ['decision.transition'],
      successor: ['decision.transition'],
      administrative: ['decision.deletion-request', 'decision.deletion-cancel'],
    }[record.kind];
    if (!operation?.includes(record.operation)) return false;
    if (
      !Number.isSafeInteger(record.fromVersion) ||
      record.fromVersion < 0 ||
      record.toVersion !== record.fromVersion + 1 ||
      record.toVersion > 2147483647
    )
      return false;
    if (
      !['baseline', 'revision', 'lifecycle', 'successor', 'administrative'].includes(record.kind) ||
      !/^decision_[a-f0-9]{32}$/.test(record.decisionId)
    )
      return false;
    if (
      !['intentDigest', 'evidenceDigest', 'token'].every(
        (k) => typeof record[k] === 'string' && /^[a-f0-9]{64}$/.test(record[k]),
      )
    )
      return false;
    if (
      !['mutationId', 'actorAccountId', 'operation', 'fingerprint', 'auditId'].every(
        (k) => typeof record[k] === 'string' && record[k].length > 0,
      )
    )
      return false;
    if (
      typeof record.occurredAt !== 'string' ||
      new Date(record.occurredAt).toISOString() !== record.occurredAt
    )
      return false;
    if (
      !Array.isArray(record.changedFields) ||
      new Set(record.changedFields).size !== record.changedFields.length ||
      record.changedFields.some((k) => !CHANGE_FIELDS.includes(k))
    )
      return false;
    for (const name of ['baseline', 'predecessor', 'successor'])
      if (record[name] !== undefined) {
        const v = record[name];
        if (
          !v ||
          typeof v !== 'object' ||
          Array.isArray(v) ||
          Object.entries(v).some(
            ([k, x]) =>
              !['id', 'version', ...CHANGE_FIELDS].includes(k) ||
              (k === 'version' ? !Number.isSafeInteger(x) : typeof x !== 'string'),
          )
        )
          return false;
        if (
          !/^decision_[a-f0-9]{32}$/.test(v.id) ||
          !Number.isSafeInteger(v.version) ||
          v.version < 1 ||
          v.version > 2147483647 ||
          typeof v.title !== 'string' ||
          v.title.length > 120 ||
          typeof v.description !== 'string' ||
          v.description.length > 5000 ||
          typeof v.rationale !== 'string' ||
          v.rationale.length > 5000
        )
          return false;
        if (!['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(v.status))
          return false;
      }
    if (
      record.kind === 'baseline' &&
      (record.fromVersion !== 0 ||
        record.baseline.id !== record.decisionId ||
        record.baseline.version !== 1)
    )
      return false;
    if (
      record.kind === 'successor' &&
      (record.predecessor.id !== record.decisionId ||
        record.predecessor.version !== record.fromVersion ||
        record.successor.id !== record.successorId ||
        record.successor.version !== record.successorVersion ||
        record.successor.status !== 'approved' ||
        record.successorId === record.decisionId)
    )
      return false;
    const intent = { ...record };
    for (const k of ['state', 'token', 'intentDigest', 'occurredAt']) delete intent[k];
    return digest(intent) === record.intentDigest && bytes(record) <= MAX_CHANGE_RECORD_BYTES;
  } catch {
    return false;
  }
}
export function validatedAudit(record, audit) {
  if (!validAuditIdentity(audit, record.auditId)) throw new Error('Invalid audit identity');
  if (
    audit.creationState !== undefined &&
    (audit.creationToken !== record.token ||
      audit.creationReceiptId !== record.mutationId ||
      audit.creationFingerprint !== record.intentDigest)
  )
    throw new Error('Invalid audit ownership binding');
  audit = committedValue(audit);
  if (
    !audit ||
    audit.decisionId !== record.decisionId ||
    audit.actorAccountId !== record.actorAccountId ||
    audit.decisionVersion !== record.toVersion ||
    audit.occurredAt !== record.occurredAt
  )
    throw new Error('Invalid historical evidence');
  const action = {
    baseline: 'decision.created',
    revision: 'decision.updated',
    successor: 'decision.transitioned',
    lifecycle: 'decision.transitioned',
  }[record.kind];
  if (
    action
      ? audit.action !== action
      : !['decision.deletion-requested', 'decision.deletion-cancelled'].includes(audit.action)
  )
    throw new Error('Invalid historical action');
  if (
    !audit.changes ||
    typeof audit.changes !== 'object' ||
    Array.isArray(audit.changes) ||
    Object.keys(audit.changes).sort().join() !== record.changedFields.slice().sort().join()
  )
    throw new Error('Invalid historical changes');
  for (const [k, v] of Object.entries(audit.changes)) {
    if (
      !CHANGE_FIELDS.includes(k) ||
      !v ||
      typeof v !== 'object' ||
      Object.keys(v).sort().join() !== 'from,to' ||
      typeof v.from !== 'string' ||
      typeof v.to !== 'string'
    )
      throw new Error('Invalid historical endpoints');
  }
  if (
    record.kind === 'baseline' &&
    (audit.changes.status?.from !== '(unset)' || audit.changes.status?.to !== 'draft')
  )
    throw new Error('Invalid baseline history');
  if (
    record.kind === 'successor' &&
    (audit.changes.status?.from !== 'approved' ||
      audit.changes.status?.to !== 'superseded' ||
      audit.changes.supersededByDecisionId?.to !== record.successorId)
  )
    throw new Error('Invalid supersession history');
  const permitted =
    record.kind === 'revision'
      ? ['title', 'description', 'rationale', 'projectKey']
      : record.kind === 'baseline'
        ? ['status']
        : record.kind === 'administrative'
          ? ['deletionState']
          : ['status', 'supersededByDecisionId'];
  for (const [field, pair] of Object.entries(audit.changes)) {
    if (!permitted.includes(field)) throw new Error('Invalid action changes');
    for (const value of Object.values(pair)) {
      if (value === '(unset)') continue;
      if (
        field === 'status' &&
        !['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(value)
      )
        throw new Error('Invalid status history');
      if (field === 'deletionState' && value !== 'requested')
        throw new Error('Invalid freeze history');
      if (field === 'supersededByDecisionId' && !/^decision_[a-f0-9]{32}$/.test(value))
        throw new Error('Invalid successor history');
      if (field === 'projectKey' && !/^[A-Z][A-Z0-9_]{1,19}$/.test(value))
        throw new Error('Invalid project history');
      if (
        value.length >
        (field === 'title' ? 120 : ['description', 'rationale'].includes(field) ? 5000 : 512)
      )
        throw new Error('Invalid historical size');
    }
  }
  if (
    digest({
      auditId: record.auditId,
      changes: audit.changes,
      actor: audit.actorAccountId,
      version: audit.decisionVersion,
    }) !== record.evidenceDigest
  )
    throw new Error('Historical digest mismatch');
  return structuredClone(audit.changes);
}
