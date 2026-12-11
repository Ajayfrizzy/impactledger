import { DecisionError } from '../decisions/errors.mjs';
import { Buffer } from 'node:buffer';
import { exact, integer, fail } from './hosted-records.mjs';
export const RESOURCE_KEYS = [
  'sdkRequests',
  'readUnits',
  'writeUnits',
  'readBytes',
  'writeBytes',
  'computeGBMillis',
  'logBytes',
  'retainedBytes',
];
export const emptyResources = () => Object.fromEntries(RESOURCE_KEYS.map((k) => [k, 0]));
export function validateResources(value) {
  exact(value, RESOURCE_KEYS);
  if (!Object.values(value).every((v) => integer(v, Number.MAX_SAFE_INTEGER))) fail();
  return value;
}
export function reserveResources(data, limits, now, emergency = false) {
  validateResources(limits);
  validateResources(data.resourceRemaining);
  const epoch = Math.floor(now / 60000),
    old = data.rate;
  exact(old, ['epoch', 'current', 'previous']);
  if (!integer(old.epoch, Number.MAX_SAFE_INTEGER) || epoch < old.epoch) fail();
  for (const v of [old.current, old.previous]) {
    exact(v, ['sdkRequests', 'readUnits', 'writeUnits']);
    if (!Object.values(v).every((n) => integer(n, Number.MAX_SAFE_INTEGER))) fail();
  }
  const zero = { sdkRequests: 0, readUnits: 0, writeUnits: 0 };
  const current = epoch === old.epoch ? { ...old.current } : { ...zero };
  const previous =
    epoch === old.epoch
      ? { ...old.previous }
      : epoch === old.epoch + 1
        ? { ...old.current }
        : { ...zero };
  for (const [k, max] of Object.entries({ sdkRequests: 30000, readUnits: 3500, writeUnits: 3000 }))
    if (!emergency && current[k] + previous[k] + limits[k] > max)
      throw new DecisionError(
        'RATE_LIMITED',
        'The reviewed resource window is full. Wait for the next window, then retry the same action.',
      );
  for (const k of RESOURCE_KEYS) {
    if (data.resourceRemaining[k] < limits[k] && !emergency)
      throw new DecisionError(
        'ALLOCATION_EXHAUSTED',
        'The reviewed resource allocation is exhausted. Ask the owner to review available free allocation.',
      );
    const debt = Math.max(0, limits[k] - data.resourceRemaining[k]);
    data.resourceRemaining[k] = Math.max(0, data.resourceRemaining[k] - limits[k]);
    if (debt) {
      data.resourceDebt ??= emptyResources();
      data.resourceDebt[k] += debt;
    }
  }
  for (const k of Object.keys(current)) current[k] += limits[k];
  data.rate = { epoch, current, previous };
  return data;
}
export function sdkUsage(m, kind, request, result, missing = 0) {
  const u = (m.usage ??= emptyResources());
  const size = (v) => Buffer.byteLength(JSON.stringify(v) ?? 'null');
  u.sdkRequests++;
  const estimate = (m.billableEstimate ??= {
    readDataBytes: 0,
    writeDataBytes: 0,
    emptyReads: 0,
    transactionConditionMetering: 'not established locally',
  });
  if (kind === 'read') {
    const members = result?.successfulKeys ?? result?.results;
    estimate.readDataBytes +=
      (Array.isArray(members)
        ? members.reduce((n, row) => n + size(row.value), 0)
        : result === undefined
          ? 0
          : size(result)) +
      missing * 1000;
    estimate.emptyReads += missing;
  } else {
    const sets = request?.set;
    estimate.writeDataBytes += Array.isArray(sets)
      ? sets.reduce((n, row) => n + size(row.value), 0)
      : request?.value !== undefined
        ? size(request.value)
        : size(request);
  }

  if (kind === 'read') {
    u.readBytes += Math.max(size(result), missing * 1000);
    u.readUnits += Math.max(
      1,
      Math.ceil((size(request) + Math.max(size(result), missing * 1000)) / 10000),
    );
  } else {
    u.writeBytes += size(request);
    u.writeUnits += Math.max(1, Math.ceil(size(request) / 10000));
  }
  if (
    m.resourceReservation &&
    (u.sdkRequests + (m.pendingSdkReads ?? 0) > m.resourceReservation.sdkRequests ||
      RESOURCE_KEYS.some((k) => u[k] > m.resourceReservation[k]))
  )
    fail();
}

// Reserve an SDK request before issuing a read. This accounts for concurrent in-flight reads and
// retains a failed/unknown attempt; byte and unit safety still require a separate proven bound.
export async function meteredSdkRead(m, request, operation, missing = () => 0) {
  const pending = m.pendingSdkReads ?? 0;
  if (
    m.resourceReservation &&
    (m.usage?.sdkRequests ?? 0) + pending >= m.resourceReservation.sdkRequests
  )
    fail();
  m.pendingSdkReads = pending + 1;
  const result = await operation();
  const missingCount = missing(result);
  // The completed attempt is transferred synchronously to sdkUsage before another task can run.
  m.pendingSdkReads--;
  sdkUsage(m, 'read', request, result, missingCount);
  return result;
}
export const OPERATOR_RESOURCES = Object.freeze({
  sdkRequests: 450,
  readUnits: 400,
  writeUnits: 128,
  readBytes: 2000000,
  writeBytes: 512000,
  computeGBMillis: 16000,
  logBytes: 204800,
  retainedBytes: 128000,
});

export const CONTROL_RESOURCES = Object.freeze({
  sdkRequests: 16,
  readUnits: 16,
  writeUnits: 8,
  readBytes: 64000,
  writeBytes: 16000,
  computeGBMillis: 16000,
  logBytes: 204800,
  retainedBytes: 0,
});
