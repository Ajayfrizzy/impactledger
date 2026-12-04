import { createHmac } from 'node:crypto';
import {
  CONTROL,
  LEASE,
  IDLE_SENTINEL,
  bindingFor,
  canonical,
  condition,
  controlData,
  controlKey,
  hash,
  hex,
  identity,
  leaseKey,
  validateControl,
  validateLease,
} from '../../src/admission/hosted-records.mjs';
import { RESOURCE_KEYS, validateResources } from '../../src/admission/resource-window.mjs';

// Fixed worst-case reservations, not measurements of actual hosted consumption.
export const DIAGNOSTIC_RESERVATION = Object.freeze({
  sdkRequests: 4,
  readUnits: 104,
  writeUnits: 0,
  readBytes: 983040,
  writeBytes: 0,
  computeGBMillis: 16000,
  logBytes: 4096,
  retainedBytes: 0,
});
// Eight conservative operator envelopes cover the recorded incident and inspection calls.
export const INCIDENT_RESERVATION = Object.freeze({
  sdkRequests: 256,
  readUnits: 256,
  writeUnits: 128,
  readBytes: 512000,
  writeBytes: 512000,
  computeGBMillis: 128000,
  logBytes: 1638400,
  retainedBytes: 32768,
});
export const RECOVERY_RESERVATION = Object.freeze({
  sdkRequests: 64,
  readUnits: 400,
  writeUnits: 32,
  readBytes: 4000000,
  writeBytes: 1000000,
  computeGBMillis: 16000,
  logBytes: 204800,
  retainedBytes: 16384,
});
const denied = () => {
  throw Error('Recovery unavailable');
};
const sum = (a, b) => Object.fromEntries(RESOURCE_KEYS.map((k) => [k, a[k] + b[k]]));
const same = (a, b) => canonical(a) === canonical(b);

// This function is intentionally not registered with a resolver. Only a reviewed, immutable
// successor profile may call it; policy and predecessor evidence must never come from a request.
export function createPartialBootstrapRecovery({ storage, getRuntime, policy, now = Date.now }) {
  const p = structuredClone(policy);
  if (
    !p ||
    p.identity?.environmentType !== 'DEVELOPMENT' ||
    !Array.isArray(p.operators) ||
    !p.operators.length ||
    ![
      p.predecessorRelease,
      p.predecessorConfigurationDigest,
      p.predecessorAuthorityDigest,
      p.predecessorControlDigest,
      p.successorRelease,
      p.successorConfigurationDigest,
      p.reviewedEvidenceDigest,
    ].every(hex) ||
    !(
      p.noPriorOrPendingWriters === true ||
      p.predecessorFenceContract === 'existing-fenced-predecessor'
    ) ||
    p.successorJudgingApproved !== false ||
    !Number.isInteger(p.maxAttempts) ||
    p.maxAttempts < 1 ||
    p.maxAttempts > 3
  )
    denied();
  validateResources(p.resourceBudget);
  const binding = bindingFor(p.identity);
  const marker = hash([
    'partial-bootstrap-recovery-v1',
    binding,
    p.predecessorRelease,
    p.predecessorConfigurationDigest,
    p.predecessorAuthorityDigest,
    p.successorRelease,
    p.successorConfigurationDigest,
    p.reviewedEvidenceDigest,
  ]);
  const markerConfiguration = hash(['partial-bootstrap-recovery-configuration-v1', marker]);
  const ctrlKey = controlKey(binding);
  const leaseFor = (control, slot) => ({
    schemaVersion: 1,
    binding,
    authority: createHmac('sha256', control.authority)
      .update(canonical([marker, slot]))
      .digest('hex'),
    slot,
    revision: 1,
    state: 'IDLE',
    generation: 0,
    invocation: IDLE_SENTINEL,
    token: IDLE_SENTINEL,
    data: IDLE_SENTINEL,
  });
  const pristine = (c) => {
    validateControl(c, binding);
    const d = controlData(c);
    if (
      c.state !== 'CLOSED' ||
      c.generation !== 1 ||
      c.openedAt !== c.expiresAt ||
      hash(c.authority) !== p.predecessorAuthorityDigest ||
      d.last !== null ||
      d.initialized ||
      d.budgetGranted ||
      d.primitive !== '' ||
      Object.values(d.remaining).some(Boolean) ||
      !d.resourceRemaining ||
      Object.values(d.resourceRemaining).some(Boolean) ||
      d.resourceBudgetDigest !== hash(p.resourceBudget)
    )
      denied();
    return d;
  };
  const txControl = async (read, before, after, leases = [], acceptReadback = true) => {
    let tx = storage.transact().set(ctrlKey, after, {
      entityName: CONTROL,
      conditions: condition(before, [
        'schemaVersion',
        'binding',
        'release',
        'configurationDigest',
        'authority',
        'generation',
        'revision',
        'state',
        'openedAt',
        'expiresAt',
        'data',
      ]),
    });
    for (const l of leases)
      tx = tx.check(leaseKey(binding, l.slot), {
        entityName: LEASE,
        conditions: condition(l, [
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
        ]),
      });
    try {
      await tx.execute();
    } catch {
      const observed = await read(CONTROL, ctrlKey);
      if (!acceptReadback || !same(observed, after)) denied();
    }
  };
  return async (request) => {
    const actual = identity(request, getRuntime());
    if (
      actual.environmentType !== 'DEVELOPMENT' ||
      Object.entries(p.identity).some(([k, v]) => actual[k] !== v) ||
      !p.operators.includes(actual.actor)
    )
      denied();
    let reads = 0;
    const read = (entity, key) => {
      if (++reads > 15) denied();
      return storage.entity(entity).get(key);
    };
    let c = await read(CONTROL, ctrlKey);
    if (!c) denied();
    let d = pristine(c);
    if (
      c.release === p.predecessorRelease &&
      c.configurationDigest === p.predecessorConfigurationDigest
    ) {
      if (
        c.revision !== 1 ||
        hash(c) !== p.predecessorControlDigest ||
        (d.resourceDebt && Object.values(d.resourceDebt).some(Boolean)) ||
        Object.values(d.rate.current).some(Boolean) ||
        Object.values(d.rate.previous).some(Boolean)
      )
        denied();
      // A predecessor-created record has no recovery provenance; never take it over.
      for (let slot = 0; slot < 2; slot++)
        if ((await read(LEASE, leaseKey(binding, slot))) !== undefined) denied();
      let debt = sum(DIAGNOSTIC_RESERVATION, INCIDENT_RESERVATION);
      for (let n = 0; n < p.maxAttempts; n++) debt = sum(debt, RECOVERY_RESERVATION);
      if (RESOURCE_KEYS.some((k) => debt[k] > p.resourceBudget[k])) denied();
      d.resourceDebt = debt;
      d.rate = {
        epoch: Math.floor(now() / 60000),
        current: {
          sdkRequests: debt.sdkRequests,
          readUnits: debt.readUnits,
          writeUnits: debt.writeUnits,
        },
        previous: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
      };
      const next = {
        ...c,
        release: marker,
        configurationDigest: markerConfiguration,
        revision: 2,
        data: canonical(d),
      };
      await txControl(read, c, next, [], false);
      c = next;
    } else if (c.release === marker && c.configurationDigest === markerConfiguration) {
      const attempts = c.revision - 1;
      if (attempts < 1 || attempts >= p.maxAttempts) denied();
      const expected = RESOURCE_KEYS.reduce(
        (o, k) => (
          (o[k] =
            DIAGNOSTIC_RESERVATION[k] +
            INCIDENT_RESERVATION[k] +
            p.maxAttempts * RECOVERY_RESERVATION[k]),
          o
        ),
        {},
      );
      if (!same(d.resourceDebt, expected)) denied();
      if (
        !same(d.rate.current, {
          sdkRequests: expected.sdkRequests,
          readUnits: expected.readUnits,
          writeUnits: expected.writeUnits,
        }) ||
        Object.values(d.rate.previous).some(Boolean)
      )
        denied();
      // A resumed attempt consumes the reservation in its own current rate window.
      const epoch = Math.floor(now() / 60000);
      if (!Number.isSafeInteger(epoch) || epoch < d.rate.epoch) denied();
      d.rate.epoch = epoch;
      const next = { ...c, revision: c.revision + 1, data: canonical(d) };
      await txControl(read, c, next, [], false);
      c = next;
    } else denied();
    const leases = [];
    for (let slot = 0; slot < 2; slot++) {
      const key = leaseKey(binding, slot),
        expected = leaseFor(c, slot);
      let found = await read(LEASE, key);
      if (found === undefined) {
        try {
          await storage.entity(LEASE).set(key, expected, { keyPolicy: 'FAIL_IF_EXISTS' });
        } catch {
          found = await read(LEASE, key);
          if (!same(found, expected)) denied();
        }
        found = await read(LEASE, key);
      }
      if (!same(found, expected)) denied();
      validateLease(found, binding, slot);
      leases.push(found);
    }
    const next = {
      ...c,
      release: p.successorRelease,
      configurationDigest: p.successorConfigurationDigest,
      revision: c.revision + 1,
    };
    await txControl(read, c, next, leases);
    const final = await read(CONTROL, ctrlKey);
    if (!same(final, next)) denied();
    for (const l of leases) if (!same(await read(LEASE, leaseKey(binding, l.slot)), l)) denied();
    return Object.freeze({
      state: 'CLOSED',
      generation: final.generation,
      revision: final.revision,
      resourceDebt: controlData(final).resourceDebt,
    });
  };
}
