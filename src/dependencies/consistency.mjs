import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { DecisionError } from '../decisions/errors.mjs';

export const CONSISTENCY = 'impactledger-dependency-consistency';
const maximum = 2147483647;
const unavailable = () => {
  throw new DecisionError('CONFLICT', 'Dependency consistency authority is unavailable.');
};
export function consistencyIdentity(tenant) {
  if (typeof tenant !== 'string' || !tenant.length || tenant.length > 512) unavailable();
  const binding = createHash('sha256')
    .update(JSON.stringify(['impactledger.dependency-consistency.v1', tenant]))
    .digest('hex');
  return { key: `dependencyconsistency_${binding}`, binding };
}
export function validateConsistency(record, tenant) {
  const { binding } = consistencyIdentity(tenant);
  if (
    !record ||
    Object.keys(record).sort().join() !==
      ['schemaVersion', 'installationBinding', 'creationIdentity', 'revision'].sort().join() ||
    record.schemaVersion !== 1 ||
    record.installationBinding !== binding ||
    !/^[a-f0-9]{64}$/.test(record.creationIdentity) ||
    !Number.isInteger(record.revision) ||
    record.revision < 1 ||
    record.revision > maximum ||
    Buffer.byteLength(JSON.stringify(record)) > 1024
  )
    unavailable();
  return record;
}
export async function readConsistency(storage, tenant) {
  const raw = await storage.entity(CONSISTENCY).get(consistencyIdentity(tenant).key);
  return raw === undefined ? undefined : validateConsistency(raw, tenant);
}
// Internal cutover only. Never called from any read resolver or implicit business initialization.
export async function initializeConsistency(storage, tenant, { quiescentCutover } = {}) {
  if (quiescentCutover !== true) unavailable();
  const { key, binding } = consistencyIdentity(tenant);
  const before = await readConsistency(storage, tenant);
  if (before) return before;
  const candidate = {
    schemaVersion: 1,
    installationBinding: binding,
    creationIdentity: randomBytes(32).toString('hex'),
    revision: 1,
  };
  try {
    await storage.entity(CONSISTENCY).set(key, candidate, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch {
    // Unknown claim acknowledgement or a competing initializer: only the actual key proves success.
  }
  const actual = await readConsistency(storage, tenant);
  if (!actual) unavailable();
  return actual;
}
export function consistencyOperation(tenant, record, advance = false) {
  validateConsistency(record, tenant);
  if (advance && record.revision === maximum) unavailable();
  const conditions = new Filter()
    .and('schemaVersion', C.equalTo(1))
    .and('installationBinding', C.equalTo(record.installationBinding))
    .and('creationIdentity', C.equalTo(record.creationIdentity))
    .and('revision', C.equalTo(record.revision));
  return {
    entityName: CONSISTENCY,
    key: consistencyIdentity(tenant).key,
    conditions,
    ...(advance ? { value: { ...record, revision: record.revision + 1 } } : {}),
  };
}
