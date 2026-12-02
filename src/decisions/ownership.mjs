import { Filter, FilterConditions as C } from '@forge/kvs';
import { randomBytes, createHash } from 'node:crypto';
import { DecisionError } from './errors.mjs';
const stableId = (prefix, ...parts) =>
  prefix + '_' + createHash('sha256').update(parts.join('\u001f')).digest('hex').slice(0, 32);
export const OWNERSHIP = [
  'creationState',
  'creationToken',
  'creationReceiptId',
  'creationFingerprint',
];
export const auditIdentity = (mutationId, action) =>
  stableId('audit', 'impactledger.audit.v2', mutationId, action);
export function ownershipFields(raw) {
  return Object.fromEntries(
    OWNERSHIP.filter((k) => Object.hasOwn(raw ?? {}, k)).map((k) => [k, raw[k]]),
  );
}
export function committedValue(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  if (!OWNERSHIP.some((k) => Object.hasOwn(raw, k))) return raw; // Genuine legacy shape remains valid.
  if (raw.creationState !== 'committed' || !validOwnership(raw)) return undefined;
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !OWNERSHIP.includes(k)));
}
export function committedDecision(raw) {
  const value = committedValue(raw);
  if (!value || raw.creationState === undefined) return value;
  const required = [
    'title',
    'description',
    'rationale',
    'status',
    'ownerAccountId',
    'createdByAccountId',
    'createdAt',
    'updatedAt',
  ];
  const allowed = [
    ...required,
    'id',
    'version',
    'projectKey',
    'supersededByDecisionId',
    'deletionState',
    'deletionRequestedAt',
    'deletionRequestedByAccountId',
  ];
  if (
    Object.keys(value).some((k) => !allowed.includes(k)) ||
    required.some((k) => typeof value[k] !== 'string' || !value[k].length) ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    value.version > 2147483647 ||
    !['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(value.status) ||
    !['createdAt', 'updatedAt'].every(
      (k) => Number.isFinite(Date.parse(value[k])) && new Date(value[k]).toISOString() === value[k],
    )
  )
    return undefined;
  return value;
}
export function committedAudit(raw) {
  const value = committedValue(raw);
  if (!value || raw.creationState === undefined) return value;
  if (
    !['decisionId', 'action', 'actorAccountId', 'occurredAt'].every(
      (k) => typeof value[k] === 'string' && value[k].length,
    ) ||
    !Number.isInteger(value.decisionVersion) ||
    value.decisionVersion < 1 ||
    !value.changes ||
    typeof value.changes !== 'object'
  )
    return undefined;
  return value;
}
export function validOwnership(raw) {
  return (
    ['reserved', 'committed'].includes(raw?.creationState) &&
    ['creationToken', 'creationReceiptId', 'creationFingerprint'].every(
      (k) => typeof raw[k] === 'string',
    ) &&
    /^[a-f0-9]{64}$/.test(raw.creationToken) &&
    /^mutation_[a-f0-9]{32}$/.test(raw.creationReceiptId) &&
    /^[a-f0-9]{64}$/.test(raw.creationFingerprint) &&
    OWNERSHIP.every((k) => Object.hasOwn(raw, k))
  );
}
export const reservation = (mutation, fingerprint, token = randomBytes(32).toString('hex')) => ({
  creationState: 'reserved',
  creationToken: token,
  creationReceiptId: mutation.id,
  creationFingerprint: fingerprint,
});
export const ownedCondition = (r) =>
  new Filter()
    .and('creationState', C.equalTo(r.creationState))
    .and('creationToken', C.equalTo(r.creationToken))
    .and('creationReceiptId', C.equalTo(r.creationReceiptId))
    .and('creationFingerprint', C.equalTo(r.creationFingerprint));
export async function claimActual(storage, entity, key, expected) {
  const actual = await storage.entity(entity).get(key);
  if (actual !== undefined) {
    if (
      Object.keys(actual ?? {})
        .sort()
        .join() !== OWNERSHIP.slice().sort().join() ||
      OWNERSHIP.some((k) => actual[k] !== expected[k])
    )
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This storage target is unavailable.');
    return expected;
  }
  // The pre-read only classifies recovery. FAIL_IF_EXISTS still protects an intervening insertion.
  // Unknown claim acknowledgement ends this invocation; explicit retry reads the durable marker.
  await storage.entity(entity).set(key, expected, { keyPolicy: 'FAIL_IF_EXISTS' });
  return expected;
}
export function validAuditIdentity(raw, key) {
  if (!committedAudit(raw)) return false;
  if (raw.creationState !== undefined)
    return key === auditIdentity(raw.creationReceiptId, raw.action);
  return (
    key ===
    stableId(
      'audit',
      raw.workLinkId ?? raw.decisionId,
      String(raw.workLinkVersion ?? raw.decisionVersion),
      raw.action,
    )
  );
}
