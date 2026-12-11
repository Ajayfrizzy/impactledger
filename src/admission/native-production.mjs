import { createHostedController, initialHostedRecords } from './hosted-controller.mjs';
import { RELEASE_IDENTITY } from './release-identity.mjs';
import { APP_ID, normalizeForgeContext } from './policy.mjs';
import { RESOLVER_CLASSES } from './registry.mjs';
import {
  CONSISTENCY,
  consistencyIdentity,
  validateConsistency,
} from '../dependencies/consistency.mjs';
import {
  CONTROL,
  LEASE,
  bindingFor,
  controlKey,
  leaseKey,
  identity,
  hash,
  token,
  canonical,
  exact,
  hex,
  text,
  utc,
  fail,
  condition,
  validateControl,
  judgingWindowMillis,
  validateLease,
  controlData,
} from './hosted-records.mjs';

// No 21st custom entity: the manifest already uses the platform maximum of 20.
// This key is never accessible to the product storage facade or a browser-selected lookup.
export const nativeReceiptKey = (binding) => `nativeinstallation_${binding}`;
const eligible = 'NATIVE_ELIGIBLE';
const preparing = 'NATIVE_PREPARING';
const bound = 'NATIVE_BOUND';
const disclosure = 'installation-visibility-v1';
const maxBootstrapAttempts = 16;
const uuid = (v) =>
  typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const denied = () => ({
  ok: false,
  error: {
    code: 'INTERNAL_ERROR',
    message: 'ImpactLedger operations are temporarily unavailable.',
  },
});
const result = (status, canAdvance = false, canClose = false) => ({
  ok: true,
  data: { status, canAdvance, canClose },
});
const operatorOf = (receipt) => JSON.parse(receipt.data).operator;
const operationNames = Object.keys(RESOLVER_CLASSES).filter(
  (name) => !['getText', 'admissionOperator'].includes(name),
);

// All review inputs are compiled into a separately reviewed candidate. No payload, environment
// variable, lifecycle event or storage value can enable this policy or choose its resource limits.
function reviewedPolicy(input, release) {
  if (input?.enabled !== true) return undefined;
  const p = JSON.parse(JSON.stringify(input));
  exact(p, [
    'enabled',
    'release',
    'environmentId',
    'appVersion',
    'lifecycleModuleKey',
    'resolverModuleKey',
    'baselineDigest',
    'approvalDigest',
    'planDigest',
    'resourcePolicyDigest',
    'validFrom',
    'validUntil',
    'budget',
    'operations',
    'resourceBudget',
    'operationResources',
  ]);
  if (
    p.release !== release ||
    ![p.release, p.baselineDigest, p.approvalDigest, p.planDigest, p.resourcePolicyDigest].every(
      hex,
    ) ||
    !uuid(p.environmentId) ||
    ![p.appVersion, p.lifecycleModuleKey, p.resolverModuleKey].every(text) ||
    p.lifecycleModuleKey === p.resolverModuleKey ||
    !utc(p.validFrom) ||
    !utc(p.validUntil) ||
    p.validFrom >= p.validUntil ||
    Date.parse(p.validUntil) - Date.parse(p.validFrom) > judgingWindowMillis(true)
  )
    fail();
  exact(p.operations, operationNames);
  exact(p.operationResources, operationNames);
  return p;
}

function profile(p, i, receipt) {
  const native = {
    baselineDigest: p.baselineDigest,
    policyDigest: hash(p),
    receiptDigest: hash(receipt),
  };
  const drainDigest = hash(['native-baseline', native, i.binding, p.release]);
  const grantDigest = hash(['native-reviewed-policy', native, i.binding, p.release]);
  return {
    enabled: true,
    identity: Object.fromEntries(
      ['appId', 'environmentId', 'environmentType', 'installationId', 'appVersion'].map((key) => [
        key,
        i[key],
      ]),
    ),
    release: p.release,
    native,
    operators: [operatorOf(receipt)],
    // Legacy validation still requires a bounded list. For native ordinary product calls only,
    // the authenticated actor is authorized by the existing domain services, not this list.
    actors: [operatorOf(receipt)],
    approvalDigest: p.approvalDigest,
    planDigest: p.planDigest,
    financial: {
      digest: p.resourcePolicyDigest,
      binding: i.binding,
      release: p.release,
      expiresAt: p.validUntil,
      allocationReviewed: true,
      basis: 'owner-approved-controlled-spend',
    },
    drain: {
      digest: drainDigest,
      binding: i.binding,
      release: p.release,
      expiresAt: p.validUntil,
      kind: 'clean-production-baseline',
      sourceEvidenceDigest: p.baselineDigest,
      inventoryDigest: p.baselineDigest,
    },
    validFrom: p.validFrom,
    validUntil: p.validUntil,
    budget: p.budget,
    operations: p.operations,
    scope: {
      roots: [],
      keys: {},
      queries: [],
      providers: { jiraReferences: [], projectKeys: [], graphSources: [] },
    },
    judging: {
      approved: true,
      grantDigest,
      validFrom: p.validFrom,
      validUntil: p.validUntil,
      initialization: {
        kind: 'native-clean-production',
        binding: i.binding,
        release: p.release,
        appVersion: p.appVersion,
        digest: drainDigest,
        writerInventoryDigest: p.baselineDigest,
        baselineDigest: p.baselineDigest,
        expiresAt: p.validUntil,
      },
      resourceBudget: p.resourceBudget,
      operationResources: p.operationResources,
    },
  };
}

export function createNativeProduction({
  storage,
  policy,
  getRuntime,
  hasAdmin,
  now = () => Date.now(),
  releaseIdentity = RELEASE_IDENTITY,
  onLedger = () => {},
}) {
  let p;
  try {
    p = reviewedPolicy(policy, releaseIdentity);
  } catch {
    p = undefined;
  }
  const clock = () => {
    const t = now();
    if (!Number.isSafeInteger(t) || t < 0) fail();
    return t;
  };
  function runtimeIdentity(runtime, module, allowExpired = false) {
    if (!p) fail();
    const i = normalizeForgeContext(runtime);
    if (
      !i ||
      i.environmentType !== 'PRODUCTION' ||
      i.environmentId !== p.environmentId ||
      i.appVersion !== p.appVersion ||
      runtime.moduleKey !== module ||
      !text(runtime.invocationId)
    )
      fail();
    const t = new Date(clock()).toISOString();
    if (t < p.validFrom || (!allowExpired && t >= p.validUntil)) fail();
    return { ...i, binding: bindingFor(i) };
  }
  function actorIdentity(request, allowExpired = false) {
    const runtime = getRuntime();
    const i = runtimeIdentity(runtime, p?.resolverModuleKey, allowExpired);
    const actor = identity(request, runtime);
    return { ...actor, binding: i.binding };
  }
  function validateReceipt(r, i) {
    exact(r, [
      'schemaVersion',
      'binding',
      'configurationDigest',
      'release',
      'authority',
      'generation',
      'revision',
      'state',
      'openedAt',
      'expiresAt',
      'data',
    ]);
    if (
      r.schemaVersion !== 1 ||
      r.binding !== i.binding ||
      r.configurationDigest !== hash(p) ||
      r.release !== p.release ||
      !hex(r.authority) ||
      r.generation !== 1 ||
      !utc(r.openedAt) ||
      r.openedAt < p.validFrom ||
      r.openedAt >= p.validUntil ||
      r.expiresAt !== p.validUntil ||
      ![eligible, preparing, bound].includes(r.state) ||
      !(r.state === eligible
        ? r.revision === 1
        : r.state === preparing
          ? r.revision >= 2 && r.revision <= maxBootstrapAttempts + 2
          : r.revision === 3) ||
      typeof r.data !== 'string' ||
      r.data.length > 2048
    )
      fail();
    const d = JSON.parse(r.data);
    exact(
      d,
      r.state === eligible
        ? ['operator']
        : ['operator', 'claimedAt', 'disclosure', ...(r.state === preparing ? ['attempts'] : [])],
    );
    if (
      r.state === eligible
        ? d.operator !== '-'
        : !text(d.operator) ||
          d.operator === '-' ||
          d.disclosure !== disclosure ||
          (r.state === preparing &&
            (!Number.isInteger(d.attempts) ||
              d.attempts < 0 ||
              d.attempts > maxBootstrapAttempts ||
              r.revision !== 2 + d.attempts)) ||
          !utc(d.claimedAt) ||
          d.claimedAt < r.openedAt ||
          d.claimedAt >= p.validUntil
    )
      fail();
    return r;
  }
  const get = (entity, key) => storage.entity(entity).get(key);
  async function receiptFor(i) {
    const r = await get(CONTROL, nativeReceiptKey(i.binding));
    return r === undefined ? undefined : validateReceipt(r, i);
  }
  async function records(i) {
    return Promise.all([
      get(CONTROL, controlKey(i.binding)),
      get(LEASE, leaseKey(i.binding, 0)),
      get(LEASE, leaseKey(i.binding, 1)),
      get(CONSISTENCY, consistencyIdentity(i.installationId).key),
    ]);
  }
  // Only exported to the manifest's dedicated lifecycle trigger; never registered as a resolver.
  async function installed(event) {
    try {
      if (!p) return false;
      const i = runtimeIdentity(getRuntime(), p.lifecycleModuleKey);
      if (
        event?.id !== i.installationId ||
        event.app?.id !== APP_ID.split('/').at(-1) ||
        event.app?.version !== i.appVersion ||
        (event.environment !== undefined && event.environment?.id !== i.environmentId)
      )
        fail();
      const previous = await receiptFor(i);
      if (previous) return true; // Duplicate/delayed event cannot overwrite an existing receipt.
      if ((await records(i)).some((r) => r !== undefined)) fail();
      const candidate = {
        schemaVersion: 1,
        binding: i.binding,
        configurationDigest: hash(p),
        release: p.release,
        authority: token(),
        generation: 1,
        revision: 1,
        state: eligible,
        openedAt: new Date(clock()).toISOString(),
        expiresAt: p.validUntil,
        data: canonical({ operator: '-' }),
      };
      validateReceipt(candidate, i);
      // Validate the compiled limits before persisting an immutable receipt. The probe operator
      // exists only in memory and cannot acquire a receipt or call the controller.
      const probe = {
        ...candidate,
        revision: 3,
        state: bound,
        data: canonical({ operator: 'validation-only', claimedAt: candidate.openedAt, disclosure }),
      };
      if (!build(i, probe).enabled) fail();
      try {
        await storage
          .entity(CONTROL)
          .set(nativeReceiptKey(i.binding), candidate, { keyPolicy: 'FAIL_IF_EXISTS' });
      } catch {
        /* Acknowledge only a valid persisted winner; never overwrite or reset. */
      }
      return Boolean(await receiptFor(i));
    } catch {
      return false;
    }
  }
  const build = (i, r, configuration = profile(p, i, r)) =>
    createHostedController({
      storage,
      configuration,
      nativeReceipt: r,
      getRuntime,
      now,
      releaseIdentity,
      onLedger,
    });
  async function established(i, r) {
    if (!r || r.state !== bound) fail();
    const configuration = profile(p, i, r);
    const [c, l0, l1, consistency] = await records(i);
    if (!c || !l0 || !l1) fail();
    validateControl(c, i.binding, true);
    validateLease(l0, i.binding, 0);
    validateLease(l1, i.binding, 1);
    if (c.configurationDigest !== hash(configuration) || c.release !== p.release) fail();
    const data = controlData(c);
    if (
      typeof data.nativeActivated !== 'boolean' ||
      typeof data.nativeRevoked !== 'boolean' ||
      (data.nativeActivated && !data.initialized)
    )
      fail();
    if (consistency !== undefined) validateConsistency(consistency, i.installationId);
    if (data.initialized && !consistency) fail();
    const controller = build(i, r, configuration);
    if (!controller.enabled) fail();
    return { c, leases: [l0, l1], data, controller, configuration };
  }
  async function claim(i, r) {
    if (r?.state === eligible) {
      if ((await records(i)).some((v) => v !== undefined)) fail();
      const candidate = {
        ...r,
        revision: 2,
        state: preparing,
        data: canonical({
          operator: i.actor,
          claimedAt: new Date(clock()).toISOString(),
          disclosure,
          attempts: 0,
        }),
      };
      validateReceipt(candidate, i);
      const boundData = {
        operator: i.actor,
        claimedAt: JSON.parse(candidate.data).claimedAt,
        disclosure,
      };
      const proposedBound = { ...candidate, state: bound, revision: 3, data: canonical(boundData) };
      if (!build(i, proposedBound).enabled) fail();
      try {
        await storage
          .transact()
          .set(nativeReceiptKey(i.binding), candidate, {
            entityName: CONTROL,
            conditions: condition(r, Object.keys(r)),
          })
          .execute();
      } catch {
        /* Read back the winning claim, including uncertain commit outcomes. */
      }
      const actual = await receiptFor(i);
      if (!actual || actual.authority !== r.authority || operatorOf(actual) !== i.actor) fail();
      r = actual;
    }
    if (r?.state === bound && operatorOf(r) === i.actor) {
      await established(i, r);
      return r;
    }
    if (!r || r.state !== preparing || operatorOf(r) !== i.actor) fail();
    const data = JSON.parse(r.data);
    if (data.attempts >= maxBootstrapAttempts) fail();
    const reserved = {
      ...r,
      revision: r.revision + 1,
      data: canonical({ ...data, attempts: data.attempts + 1 }),
    };
    try {
      await storage
        .transact()
        .set(nativeReceiptKey(i.binding), reserved, {
          entityName: CONTROL,
          conditions: condition(r, Object.keys(r)),
        })
        .execute();
    } catch {
      /* An uncertain reservation is accepted only after exact readback. */
    }
    const observed = await receiptFor(i);
    if (canonical(observed) !== canonical(reserved)) fail();
    r = observed;
    const boundData = { operator: i.actor, claimedAt: JSON.parse(r.data).claimedAt, disclosure };
    const next = { ...r, revision: 3, state: bound, data: canonical(boundData) };
    validateReceipt(next, i);
    const configuration = profile(p, i, next);
    if (!build(i, next, configuration).enabled) fail();
    // Only a positive PREPARING receipt allows repair of an incomplete bootstrap. Deterministic
    // contents make duplicate or late standalone claims harmless; FAIL_IF_EXISTS never overwrites.
    // The receipt and the three verified records are published by a single conditional transaction.
    // No transaction is assumed to support create-if-absent on a missing Custom Entity key.
    if ((await get(CONSISTENCY, consistencyIdentity(i.installationId).key)) !== undefined) fail();
    const targets = initialHostedRecords(
      i,
      configuration,
      Date.parse(JSON.parse(r.data).claimedAt),
      (label) => hash(['native-bootstrap', r.authority, label]),
    );
    for (const [entity, key, value] of targets) {
      let actual = await get(entity, key);
      if (actual === undefined) {
        try {
          await storage.entity(entity).set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
        } catch {
          /* A failed acknowledgement is not proof the claim failed. */
        }
        actual = await get(entity, key);
      }
      if (canonical(actual) !== canonical(value)) fail();
    }
    const tx = storage.transact().set(nativeReceiptKey(i.binding), next, {
      entityName: CONTROL,
      conditions: condition(r, Object.keys(r)),
    });
    for (const [entityName, key, value] of targets)
      tx.check(key, { entityName, conditions: condition(value, Object.keys(value)) });
    try {
      await tx.execute();
    } catch {
      /* A concurrent publication may have won. */
    }
    const actual = await receiptFor(i);
    if (!actual || canonical(actual) !== canonical(next)) fail();
    await established(i, actual);
    return actual;
  }
  function ready(c, data) {
    const t = clock();
    return (
      c.state === 'JUDGING' &&
      data.nativeActivated &&
      !data.nativeRevoked &&
      data.initialized &&
      t >= Date.parse(c.openedAt) &&
      t < Date.parse(c.expiresAt) &&
      t < Date.parse(p.validUntil)
    );
  }
  async function operator(request) {
    try {
      const payload = request?.payload;
      exact(payload, [
        'action',
        'requestId',
        ...(payload?.action === 'native-advance' ? ['acknowledgeVisibility'] : []),
      ]);
      if (
        !uuid(payload.requestId) ||
        !['native-status', 'native-advance', 'native-close'].includes(payload.action) ||
        (payload.action === 'native-advance' && payload.acknowledgeVisibility !== true)
      )
        fail();
      const i = actorIdentity(request, ['native-status', 'native-close'].includes(payload.action));
      const r = await receiptFor(i);
      if (!r) {
        if ((await records(i)).some((v) => v !== undefined)) return result('RECOVERY_REQUIRED');
        return result('WAITING_FOR_INSTALLATION');
      }
      if (r.state === eligible) {
        if (clock() >= Date.parse(p.validUntil)) return result('CLOSED');
        const admin = await hasAdmin();
        if (
          payload.action !== 'native-status' &&
          (payload.action !== 'native-advance' || admin !== true)
        )
          return denied();
        if ((await records(i)).some((v) => v !== undefined)) return result('RECOVERY_REQUIRED');
        if (payload.action === 'native-status') return result('SETUP_REQUIRED', admin === true);
        await claim(i, r);
        return result('INITIALIZING', true);
      }
      if (r.state === preparing) {
        if (clock() >= Date.parse(p.validUntil)) return result('RECOVERY_REQUIRED');
        if (JSON.parse(r.data).attempts >= maxBootstrapAttempts) return result('RECOVERY_REQUIRED');
        const admin = i.actor === operatorOf(r) && (await hasAdmin()) === true;
        if (payload.action === 'native-status') return result('INITIALIZING', admin);
        if (payload.action !== 'native-advance' || !admin) return denied();
        await claim(i, r);
        return result('INITIALIZING', true);
      }
      const { c, data, leases, controller, configuration } = await established(i, r);
      const active = ready(c, data);
      const admin = i.actor === operatorOf(r) && (await hasAdmin()) === true;
      const idle = leases.every((l) => l.state === 'IDLE');
      if (payload.action === 'native-status') {
        if (active) return result('READY', false, admin);
        if (data.nativeActivated || data.nativeRevoked || clock() >= Date.parse(p.validUntil))
          return result('CLOSED', false, admin && c.state !== 'CLOSED');
        return result(
          idle ? 'INITIALIZING' : 'RECOVERY_REQUIRED',
          admin && idle,
          admin && c.state !== 'CLOSED',
        );
      }
      if (!admin) return denied();
      const common = { requestId: payload.requestId, expectedGeneration: c.generation };
      const approval = {
        approvalDigest: configuration.approvalDigest,
        financeDigest: configuration.financial.digest,
        drainEvidenceDigest: configuration.drain.digest,
      };
      let action;
      if (payload.action === 'native-close') {
        action = { ...common, action: 'close', reason: 'Administrator requested closure' };
      } else {
        if (!idle || active || data.nativeActivated || data.nativeRevoked) return denied();
        if (c.state === 'CLOSED') {
          action =
            data.initialized && hex(data.primitive)
              ? {
                  ...common,
                  ...approval,
                  action: 'admit-judging',
                  judgingGrantDigest: configuration.judging.grantDigest,
                  expiresAt: p.validUntil,
                }
              : {
                  ...common,
                  ...approval,
                  action: 'enter-maintenance',
                  expiresAt: new Date(
                    Math.min(clock() + 300000, Date.parse(p.validUntil)),
                  ).toISOString(),
                };
        } else if (c.state === 'MAINTENANCE') {
          action =
            clock() >= Date.parse(c.expiresAt) || data.initialized
              ? {
                  ...common,
                  action: 'close',
                  reason: 'Maintenance checkpoint completed or expired',
                }
              : {
                  ...common,
                  action: 'run-maintenance',
                  operation: hex(data.primitive)
                    ? 'initialize-consistency'
                    : 'verify-supported-primitives',
                  fixtureVersion: 1,
                };
        } else return denied();
      }
      const response = await controller.operator({ ...request, payload: action });
      if (!response.ok) return response;
      const fresh = await established(i, r);
      return result(
        ready(fresh.c, fresh.data)
          ? 'READY'
          : fresh.data.nativeActivated || fresh.data.nativeRevoked
            ? 'CLOSED'
            : 'INITIALIZING',
        !fresh.data.nativeActivated &&
          !fresh.data.nativeRevoked &&
          payload.action !== 'native-close',
        fresh.c.state !== 'CLOSED',
      );
    } catch {
      return denied();
    }
  }
  async function invoke(name, request, fn) {
    try {
      const i = actorIdentity(request);
      const r = await receiptFor(i);
      if (!r || r.state !== bound) return denied();
      // The existing controller revalidates the exact control, leases, consistency authority,
      // resource bounds and state before business dispatch. Do not read the same four records twice.
      const controller = build(i, r);
      if (!controller.enabled) return denied();
      return await controller.invoke(name, request, fn);
    } catch {
      return denied();
    }
  }
  return Object.freeze({ enabled: Boolean(p), installed, operator, invoke });
}
