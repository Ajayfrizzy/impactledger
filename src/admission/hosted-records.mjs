import { createHash, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { DecisionError } from '../decisions/errors.mjs';
import { validateResources } from './resource-window.mjs';
import { APP_ID, normalizeForgeContext } from './policy.mjs';
export const CONTROL = 'impactledger-admission-control';
export const LEASE = 'impactledger-admission-lease';
// Forge Custom Entity string attributes cannot be empty or whitespace-only.
export const IDLE_SENTINEL = '-';
export const fail = () => {
  throw new DecisionError('INTERNAL_ERROR', 'ImpactLedger operations are temporarily unavailable.');
};
export const canonical = (v) =>
  JSON.stringify(v, (_k, x) =>
    x && !Array.isArray(x) && typeof x === 'object'
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
export const hash = (v) => createHash('sha256').update(canonical(v)).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export const hex = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export const integer = (v, max = 2147483647) => Number.isInteger(v) && v >= 0 && v <= max;
export const text = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512;
export function exact(v, keys) {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).sort().join() !== keys.slice().sort().join()
  )
    fail();
}
export function utc(v) {
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
}
export function identity(request, runtime) {
  const normalized = normalizeForgeContext(runtime),
    c = request?.context;
  if (!normalized || !text(c?.accountId) || !text(runtime?.invocationId)) fail();
  let cloudId;
  if (runtime.installation !== undefined) {
    const installation = runtime.installation;
    if (
      !installation ||
      installation.ari?.installationId !== normalized.installationId ||
      !Array.isArray(installation.contexts)
    )
      fail();
    const clouds = new Set();
    for (const context of installation.contexts) {
      if (context?.cloudId === undefined) continue;
      if (
        typeof context.cloudId !== 'string' ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(context.cloudId)
      )
        fail();
      clouds.add(context.cloudId);
    }
    if (clouds.size > 1) fail();
    cloudId = [...clouds][0];
    if (cloudId && c.cloudId !== undefined && c.cloudId !== cloudId) fail();
  }
  const i = { ...normalized, actor: c.accountId, invocation: runtime.invocationId, cloudId };
  for (const [k, v] of [
    ['installationId', i.installationId],
    ['environmentId', i.environmentId],
    ['environmentType', i.environmentType],
    ['appId', APP_ID],
  ])
    if (c[k] !== undefined && c[k] !== v) fail();
  return Object.freeze(i);
}
export const bindingFor = (identity) =>
  hash([identity.appId, identity.environmentId, identity.environmentType, identity.installationId]);
export const controlKey = (binding) => `admissioncontrol_${binding}`;
export const leaseKey = (binding, slot) => `admissionlease_${hash([binding, slot])}`;
function validateOutcome(r) {
  if (r?.state !== undefined) {
    exact(r, ['state', 'generation']);
    if (
      !['CLOSED', 'TEST', 'MAINTENANCE', 'JUDGING', 'STAGING'].includes(r.state) ||
      !integer(r.generation) ||
      r.generation < 1
    )
      fail();
    return;
  }
  if (r?.operation === 'initialize-consistency') {
    exact(r, ['operation', 'verified', 'revision', 'authorityDigest', 'primitiveProof', 'counts']);
    if (
      r.verified !== true ||
      !integer(r.revision) ||
      r.revision < 1 ||
      !hex(r.authorityDigest) ||
      !hex(r.primitiveProof)
    )
      fail();
  } else if (r?.operation === 'verify-supported-primitives') {
    exact(r, [
      'operation',
      'verified',
      'fixtureVersion',
      'fixtureKeys',
      'shapes',
      'counts',
      'digests',
    ]);
    if (
      r.verified !== true ||
      r.fixtureVersion !== 1 ||
      r.fixtureKeys !== 23 ||
      !Array.isArray(r.shapes) ||
      r.shapes.length !== 3 ||
      !Array.isArray(r.digests) ||
      r.digests.length !== 23
    )
      fail();
    for (let n = 0; n < 3; n++) {
      const x = r.shapes[n];
      exact(x, ['distinctKeys', 'bytes', 'invalid', 'rejected']);
      if (
        x.distinctKeys !== (n === 0 ? 21 : 22) ||
        !integer(x.bytes, 524288) ||
        x.bytes < 1 ||
        x.invalid !== (n === 2) ||
        x.rejected !== (n === 2)
      )
        fail();
    }
    for (let n = 0; n < 23; n++) {
      const x = r.digests[n];
      exact(x, ['probe', 'before', 'after']);
      if (x.probe !== n || !hex(x.before) || !hex(x.after)) fail();
    }
  } else fail();
  exact(r.counts, ['reads', 'claims', 'transactions', 'bytes']);
  for (const [key, max] of Object.entries({
    reads: 128,
    claims: 32,
    transactions: 8,
    bytes: 8388608,
  }))
    if (!integer(r.counts[key], max)) fail();
}
export function controlData(record) {
  let d;
  try {
    d = JSON.parse(record.data);
  } catch {
    fail();
  }
  exact(d, [
    'remaining',
    'primitive',
    'initialized',
    'budgetGranted',
    'last',
    ...(Object.hasOwn(d, 'nativeActivated') ? ['nativeActivated'] : []),
    ...(Object.hasOwn(d, 'nativeRevoked') ? ['nativeRevoked'] : []),
    ...(Object.hasOwn(d, 'resourceRemaining')
      ? [
          'resourceRemaining',
          'rate',
          ...(Object.hasOwn(d, 'resourceDebt') ? ['resourceDebt'] : []),
          ...(Object.hasOwn(d, 'resourceBudgetDigest') ? ['resourceBudgetDigest'] : []),
        ]
      : []),
  ]);
  if (d.resourceRemaining) {
    validateResources(d.resourceRemaining);
    exact(d.rate, ['epoch', 'current', 'previous']);
    if (!integer(d.rate.epoch, Number.MAX_SAFE_INTEGER)) fail();
    for (const v of [d.rate.current, d.rate.previous]) {
      exact(v, ['sdkRequests', 'readUnits', 'writeUnits']);
      if (!Object.values(v).every((n) => integer(n, Number.MAX_SAFE_INTEGER))) fail();
    }
    if (d.resourceDebt) validateResources(d.resourceDebt);
    if (d.resourceBudgetDigest !== undefined && !hex(d.resourceBudgetDigest)) fail();
  }
  if (Object.hasOwn(d, 'nativeActivated') && typeof d.nativeActivated !== 'boolean') fail();
  if (Object.hasOwn(d, 'nativeRevoked') && typeof d.nativeRevoked !== 'boolean') fail();
  if (d.nativeActivated && (!d.initialized || !d.budgetGranted || !hex(d.primitive))) fail();
  if (typeof d.initialized !== 'boolean' || typeof d.budgetGranted !== 'boolean') fail();
  exact(d.remaining, ['requests', 'operations', 'bytes']);
  if (
    !Object.values(d.remaining).every((v) => integer(v, Number.MAX_SAFE_INTEGER)) ||
    !(d.primitive === '' || hex(d.primitive))
  )
    fail();
  if (d.last !== null) {
    exact(d.last, ['requestId', 'intent', 'result']);
    if (
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(d.last.requestId) ||
      !hex(d.last.intent) ||
      typeof d.last.result !== 'object'
    )
      fail();
  }
  if (d.last !== null) validateOutcome(d.last.result);
  if (d.initialized && !hex(d.primitive)) fail();
  if (
    !d.budgetGranted &&
    (Object.values(d.remaining).some((v) => v !== 0) || d.primitive !== '' || d.initialized)
  )
    fail();
  if (
    d.last?.result?.operation === 'verify-supported-primitives' &&
    d.primitive !== hash(d.last.result)
  )
    fail();
  return d;
}
// Only the receipt-bound native production controller may select the longer judging window.
export function judgingWindowMillis(nativeProduction) {
  return (nativeProduction === true ? 60 : 31) * 86400000;
}

export function validateControl(v, binding, nativeProduction = false) {
  exact(v, [
    'schemaVersion',
    'binding',
    'authority',
    'generation',
    'revision',
    'state',
    'openedAt',
    'expiresAt',
    'configurationDigest',
    'release',
    'data',
  ]);
  if (
    v.schemaVersion !== 1 ||
    !hex(v.configurationDigest) ||
    !hex(v.release) ||
    v.binding !== binding ||
    !hex(v.authority) ||
    !integer(v.generation) ||
    v.generation < 1 ||
    !integer(v.revision) ||
    v.revision < 1 ||
    !['CLOSED', 'MAINTENANCE', 'TEST', 'JUDGING', 'STAGING'].includes(v.state) ||
    !utc(v.openedAt) ||
    !utc(v.expiresAt) ||
    Buffer.byteLength(canonical(v)) > 16384
  )
    fail();
  if (
    v.state !== 'CLOSED' &&
    (v.openedAt >= v.expiresAt ||
      Date.parse(v.expiresAt) - Date.parse(v.openedAt) >
        (['JUDGING', 'STAGING'].includes(v.state)
          ? judgingWindowMillis(nativeProduction && v.state === 'JUDGING')
          : 570000))
  )
    fail();
  const d = controlData(v);
  if (Object.hasOwn(d, 'nativeActivated') || Object.hasOwn(d, 'nativeRevoked')) {
    if (
      typeof d.nativeActivated !== 'boolean' ||
      typeof d.nativeRevoked !== 'boolean' ||
      !['CLOSED', 'MAINTENANCE', 'JUDGING'].includes(v.state) ||
      (d.nativeRevoked && v.state !== 'CLOSED') ||
      (v.state === 'JUDGING' && !d.nativeActivated) ||
      (d.nativeActivated && v.state === 'MAINTENANCE')
    )
      fail();
  }
  return v;
}
export function validateLease(v, binding, slot) {
  exact(v, [
    'schemaVersion',
    'binding',
    'authority',
    'slot',
    'revision',
    'state',
    'generation',
    'invocation',
    'token',
    'data',
  ]);
  if (
    v.schemaVersion !== 1 ||
    v.binding !== binding ||
    v.slot !== slot ||
    !hex(v.authority) ||
    !integer(v.revision) ||
    v.revision < 1 ||
    !integer(v.generation) ||
    !['IDLE', 'OCCUPIED'].includes(v.state) ||
    typeof v.data !== 'string' ||
    Buffer.byteLength(canonical(v)) > 8192
  )
    fail();
  if (
    v.state === 'IDLE'
      ? v.invocation !== IDLE_SENTINEL || v.token !== IDLE_SENTINEL || v.data !== IDLE_SENTINEL
      : !text(v.invocation) || v.invocation === IDLE_SENTINEL || !hex(v.token)
  )
    fail();
  if (v.state === 'OCCUPIED') {
    let d;
    try {
      d = JSON.parse(v.data);
    } catch {
      fail();
    }
    exact(d, ['actor', 'resolver', 'authorizationDigest', 'limits']);
    if (!text(d.actor) || !text(d.resolver) || !hex(d.authorizationDigest)) fail();
    exact(d.limits, ['operations', 'bytes']);
    if (!Object.values(d.limits).every((n) => integer(n, Number.MAX_SAFE_INTEGER) && n > 0)) fail();
  }
  return v;
}
export function condition(record, fields) {
  let f = new Filter();
  for (const k of fields) f = f.and(k, C.equalTo(record[k]));
  return f;
}
export const controlCAS = (r) =>
  condition(r, [
    'schemaVersion',
    'binding',
    'release',
    'configurationDigest',
    'authority',
    'generation',
    'revision',
    'state',
  ]);
// Budget revision is deliberately absent: parallel reservations cannot invalidate an admitted writer.
export const businessFence = (r) =>
  condition(r, [
    'schemaVersion',
    'binding',
    'release',
    'configurationDigest',
    'authority',
    'generation',
    'state',
  ]);
export const leaseCAS = (r) =>
  condition(r, [
    'schemaVersion',
    'binding',
    'authority',
    'slot',
    'revision',
    'state',
    'generation',
    'invocation',
    'token',
  ]);
