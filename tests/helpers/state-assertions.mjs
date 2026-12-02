import assert from 'node:assert/strict';
import {
  AUDIT_ENTITY,
  DECISION_ENTITY,
  MUTATION_ENTITY,
  WORK_LINK_ENTITY,
} from '../../src/decisions/forge-repository.mjs';

export function persistentSnapshot(storage) {
  return Object.fromEntries(
    [...storage.entities]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([entity, entries]) => [
        entity,
        [...entries]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([id, value]) => [id, structuredClone(value)]),
      ]),
  );
}
export const assertPersistentState = (storage, expected) =>
  assert.deepEqual(persistentSnapshot(storage), expected);

export function stateSummary(snapshot) {
  const values = (entity) => snapshot[entity].map(([id, value]) => ({ ...value, id }));
  const receipts = values(MUTATION_ENTITY);
  return {
    decisions: values(DECISION_ENTITY).filter((v) => v.creationState !== 'reserved'),
    reservedDecisions: values(DECISION_ENTITY).filter((v) => v.creationState === 'reserved'),
    links: values(WORK_LINK_ENTITY),
    audit: values(AUDIT_ENTITY).filter((v) => v.creationState !== 'reserved'),
    reservedAudit: values(AUDIT_ENTITY).filter((v) => v.creationState === 'reserved'),
    reservedReceipts: receipts.filter((value) => value.state === 'reserved'),
    completedReceipts: receipts.filter((value) => value.state === 'completed'),
    linkReservations: values(WORK_LINK_ENTITY).filter((value) => value.status === 'reserved'),
  };
}

// Supply unique fixture markers, not generic words such as "status" that may be legitimate fields.
export function assertProtectedMarkersAbsent(value, markers) {
  assert.ok(markers.length > 0, 'A privacy assertion requires explicit protected markers.');
  const serialized = JSON.stringify(value);
  for (const marker of markers) {
    assert.equal(serialized.includes(marker), false, `Protected marker leaked: ${marker}`);
  }
}
export function assertProviderCalls(fixture, { count, maximum }) {
  assert.equal(fixture.calls.length, count);
  assert.ok(fixture.maximum <= maximum);
  assert.equal(fixture.active, 0);
}
export function assertDiagnostic(record, expected) {
  assert.deepEqual(Object.keys(record).sort(), [
    'category',
    'event',
    'operation',
    'platformCode',
    'stage',
  ]);
  assert.equal(record.event, 'impactledger.unexpected_error');
  assert.ok(
    [
      'storage_read',
      'storage_reservation',
      'storage_transaction',
      'jira_authorization',
      'serialization',
      'unclassified',
    ].includes(record.category),
  );
  assert.ok(
    [
      'BAD_REQUEST',
      'INTERNAL_SERVER_ERROR',
      'INVALID_ENTITY_ATTRIBUTE',
      'INVALID_ENTITY_VALUE',
      'KEY_NOT_FOUND',
      'NOT_FOUND',
      'RATE_LIMIT_EXCEEDED',
      'STORAGE_LIMIT_EXCEEDED',
      'TOO_MANY_REQUESTS',
      'UNKNOWN_ERROR',
      'UNCLASSIFIED',
    ].includes(record.platformCode),
  );
  assert.deepEqual(record, { event: 'impactledger.unexpected_error', ...expected });
}

// Keep all recovery identity dimensions explicit; different receipt IDs can still be equivalent.
export function recoveryReceipt(original, overrides = {}) {
  return { ...structuredClone(original), ...structuredClone(overrides) };
}
