import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { DecisionError } from '../decisions/errors.mjs';
import { DECISION_STATUSES } from '../decisions/validation.mjs';
import { committed, validReceipt } from '../commitments/storage-shapes.mjs';
import { CREATION_FIELDS } from '../commitments/schema.mjs';

export const INVENTORY_LIMITS = Object.freeze({
  storageReads: 14,
  indexedPages: 12,
  rows: 600,
  children: 3,
  outputBytes: 262144,
});
export const INVENTORY_LIMITATIONS = Object.freeze([
  'm35a-installation-consistency-identity-and-fenced-historical-proofs-unverified',
  'm35-workspace-membership-and-private-enrollment-markers-unverified',
  'm35-cross-decision-inbound-dependencies-unverified',
  'm35-edge-review-proof-reservations-and-shared-receipts-unverified',
  'm34-proposals-participation-requests-and-reservations-unverified',
  'm34-acceptance-application-and-shared-receipt-references-unverified',
  'm3-case-records-and-reservations-unverified',
  'm3-case-audits-unverified',
  'm3-case-receipts-and-reservations-unverified',
  'm3-case-membership-and-reservations-unverified',
  'raw-unindexed-records-unverified',
  'inbound-references-unverified',
  'index-consistency-unverified',
  'non-atomic-observation',
  'retention-policy-unresolved',
]);
export function inventoryFailure() {
  return new DecisionError('INTERNAL_ERROR', 'The deletion inventory could not be verified.');
}
export const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 128) =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= max &&
  ![...v].some((c) => c.codePointAt(0) < 32 || c.codePointAt(0) === 127);
export const version = (v) => Number.isInteger(v) && v > 0 && v <= 2147483647;
export const timestamp = (v) =>
  typeof v === 'string' &&
  v.length <= 30 &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v;
const id = (v, prefix) => typeof v === 'string' && new RegExp(`^${prefix}_[a-f0-9]{32}$`).test(v);
const parentFields = [
  'id',
  'version',
  'status',
  'ownerAccountId',
  'createdByAccountId',
  'deletionState',
  'deletionRequestedAt',
  'deletionRequestedByAccountId',
  'createdAt',
  'updatedAt',
  'supersededByDecisionId',
];
export function validParent(p, expected) {
  return (
    object(p) &&
    p.id === expected &&
    id(p.id, 'decision') &&
    version(p.version) &&
    DECISION_STATUSES.includes(p.status) &&
    text(p.ownerAccountId) &&
    text(p.createdByAccountId) &&
    ['createdAt', 'updatedAt'].every((k) => !Object.hasOwn(p, k) || timestamp(p[k])) &&
    (!Object.hasOwn(p, 'supersededByDecisionId') ||
      (id(p.supersededByDecisionId, 'decision') && p.supersededByDecisionId !== p.id)) &&
    (p.status !== 'superseded' || Object.hasOwn(p, 'supersededByDecisionId')) &&
    (!Object.hasOwn(p, 'deletionState')
      ? !Object.hasOwn(p, 'deletionRequestedAt') &&
        !Object.hasOwn(p, 'deletionRequestedByAccountId')
      : p.deletionState === 'requested' &&
        timestamp(p.deletionRequestedAt) &&
        text(p.deletionRequestedByAccountId) &&
        [p.ownerAccountId, p.createdByAccountId].includes(p.deletionRequestedByAccountId) &&
        (!p.updatedAt || p.deletionRequestedAt <= p.updatedAt))
  );
}
export const parentStamp = (p) =>
  object(p)
    ? Object.fromEntries(parentFields.filter((k) => Object.hasOwn(p, k)).map((k) => [k, p[k]]))
    : undefined;
export function validatePage(page, limit) {
  if (
    !object(page) ||
    Object.keys(page).some((k) => !['values', 'nextCursor'].includes(k)) ||
    !Array.isArray(page.values) ||
    page.values.length > limit
  )
    throw inventoryFailure();
  if (page.nextCursor !== undefined && !text(page.nextCursor, 2048)) throw inventoryFailure();
  return page;
}
export function boundedInventoryResult(result) {
  // Measure the complete envelope; never remove blockers or truncate a projection to fit.
  if (
    Buffer.byteLength(JSON.stringify({ ok: true, data: result }), 'utf8') >
    INVENTORY_LIMITS.outputBytes
  )
    throw inventoryFailure();
  return result;
}
const legacyActions = [
  'decision.created',
  'decision.updated',
  'decision.transitioned',
  'decision.deletion-requested',
  'decision.deletion-cancelled',
  'decision.work-link.created',
  'decision.work-link.removed',
];
const legacyOperations = [
  'decision.create',
  'decision.update',
  'decision.transition',
  'decision.deletion-request',
  'decision.deletion-cancel',
  'decision.work-link.create',
  'decision.work-link.remove',
];
const pick = (v, fields) =>
  Object.fromEntries(fields.filter((k) => Object.hasOwn(v, k)).map((k) => [k, v[k]]));
const projections = {
  commitments: ['id', 'decisionId', 'status', 'version', 'updatedAt'],
  commitmentAuditEvents: [
    'id',
    'decisionId',
    'commitmentId',
    'action',
    'commitmentVersion',
    'occurredAt',
  ],
  commitmentParticipants: [
    'id',
    'decisionId',
    'commitmentId',
    'role',
    'state',
    'version',
    'consentCycle',
    'updatedAt',
  ],
  commitmentMutations: [
    'id',
    'decisionId',
    'commitmentId',
    'operation',
    'state',
    'createdAt',
    'completedAt',
  ],
  auditEvents: ['id', 'action', 'occurredAt'],
  activeWorkLinks: ['id', 'version', 'updatedAt'],
  removedWorkLinks: ['id', 'version', 'updatedAt'],
  reservedMutations: ['id', 'operation', 'createdAt'],
  completedMutations: ['id', 'operation', 'createdAt', 'completedAt'],
};
function legacyValid(v, category) {
  if (category === 'auditEvents')
    return id(v.id, 'audit') && legacyActions.includes(v.action) && timestamp(v.occurredAt);
  if (category === 'activeWorkLinks' || category === 'removedWorkLinks')
    return (
      id(v.id, 'worklink') &&
      version(v.version) &&
      timestamp(v.updatedAt) &&
      v.status === (category === 'activeWorkLinks' ? 'active' : 'removed')
    );
  return (
    id(v.id, 'mutation') &&
    legacyOperations.includes(v.operation) &&
    timestamp(v.createdAt) &&
    (category === 'completedMutations'
      ? v.state === 'completed' && timestamp(v.completedAt)
      : v.state === 'reserved')
  );
}
function reservedMarker(v) {
  return (
    object(v) &&
    Object.keys(v).length === CREATION_FIELDS.length &&
    CREATION_FIELDS.every((k) => Object.hasOwn(v, k)) &&
    v.creationState === 'reserved' &&
    /^[a-f0-9]{64}$/.test(v.creationToken) &&
    /^[a-f0-9]{64}$/.test(v.creationFingerprint) &&
    id(v.creationReceiptId, 'commitmentmutation')
  );
}
function signature(value) {
  // Only validated values are hashed. The digest is private comparison state, never projected.
  return createHash('sha256')
    .update(
      JSON.stringify(value, (_key, v) =>
        object(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, v[k]]),
            )
          : v,
      ),
    )
    .digest('hex');
}
export function summarizeInventoryPage(
  page,
  { category, parentId, childId, state, legacy = false, limit },
) {
  validatePage(page, limit);
  const values = [];
  const anomalies = [];
  const seen = new Map();
  const contradicted = new Set();
  const anomaly = (ordinal, reason) => anomalies.push({ category, reason, ordinal });
  for (const [ordinal, raw] of page.values.entries()) {
    let key;
    let record;
    let valid = false;
    let reason = 'invalid-record';
    if (legacy) {
      record = raw;
      key = raw?.id;
    } else if (
      object(raw) &&
      Object.keys(raw).length === 2 &&
      Object.hasOwn(raw, 'key') &&
      Object.hasOwn(raw, 'value')
    ) {
      key = raw.key;
      if (object(raw.value) && !Object.hasOwn(raw.value, 'id')) record = { ...raw.value, id: key };
      // A structurally correct reservation is still unverified: no ownership lookup/claim is performed.
      if (reservedMarker(raw.value)) reason = 'reserved-unverified';
    }
    const prefix =
      category === 'commitments'
        ? 'commitment'
        : category === 'commitmentAuditEvents'
          ? 'commitmentaudit'
          : category === 'commitmentParticipants'
            ? 'commitmentparticipant'
            : category === 'commitmentMutations'
              ? 'commitmentmutation'
              : category === 'auditEvents'
                ? 'audit'
                : category.includes('WorkLinks')
                  ? 'worklink'
                  : 'mutation';
    if (!id(key, prefix)) {
      anomaly(ordinal, 'invalid-candidate');
      continue;
    }
    if (record && reason !== 'reserved-unverified') {
      if (record.decisionId !== parentId || (childId && record.commitmentId !== childId))
        reason = 'association-mismatch';
      else {
        try {
          valid = legacy
            ? legacyValid(record, category)
            : category === 'commitmentMutations'
              ? record.state === state && validReceipt(record)
              : committed(
                  record,
                  category === 'commitments'
                    ? 'commitment'
                    : category === 'commitmentAuditEvents'
                      ? 'audit'
                      : 'participant',
                );
        } catch {
          valid = false;
        }
      }
    }
    // Ownership markers missing partition fields cannot be classified as same-parent records.
    if (reason === 'reserved-unverified') valid = false;
    const digest = valid ? signature(record) : undefined;
    if (seen.has(key)) {
      if (!valid || seen.get(key) !== digest) {
        contradicted.add(key);
        anomaly(ordinal, 'inconsistent-duplicate');
      }
      continue;
    }
    seen.set(key, digest);
    if (valid) values.push(pick(record, projections[category]));
    else anomaly(ordinal, reason);
  }
  const projected = values.filter((v) => !contradicted.has(v.id));
  return {
    values: projected,
    source: 'indexed-observation',
    validationState: anomalies.length ? 'contains-invalid' : 'valid',
    truncated: page.nextCursor !== undefined,
    ...(page.nextCursor !== undefined ? { nextCursor: page.nextCursor } : {}),
    anomalies,
    observedCounts: {
      returned: page.values.length,
      valid: projected.length,
      anomalies: anomalies.length,
    },
  };
}
