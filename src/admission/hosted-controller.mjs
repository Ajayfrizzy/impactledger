import { randomUUID } from 'node:crypto';
import {
  acceptsFinancialBasis,
  resourceCeilings,
  STAGING_NO_WRITER,
  reviewedStagingPredecessor,
} from './staging-policy.mjs';
import predecessorRecord from './development-predecessors.json' with { type: 'json' };
import { DecisionError } from '../decisions/errors.mjs';
import { runMonitoringPage } from '../monitoring/continuation.mjs';
import { setTimeout as pause } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { transactionWire } from './scoped-storage.mjs';
import { createJudgingScope } from './judging-scope.mjs';
import { validateJudging } from './judging-configuration.mjs';
import {
  emptyResources,
  reserveResources,
  sdkUsage,
  meteredSdkRead,
  OPERATOR_RESOURCES,
  CONTROL_RESOURCES,
  validateResources,
} from './resource-window.mjs';
import {
  CONSISTENCY,
  consistencyIdentity,
  validateConsistency,
} from '../dependencies/consistency.mjs';
import { RELEASE_IDENTITY } from './release-identity.mjs';
import { Buffer } from 'node:buffer';
import { RESOLVER_CLASSES } from './registry.mjs';
import { runRequest, responseBytes } from './request-scope.mjs';
import {
  CONTROL,
  LEASE,
  IDLE_SENTINEL,
  fail,
  canonical,
  hash,
  token,
  hex,
  integer,
  text,
  exact,
  utc,
  identity,
  bindingFor,
  controlKey,
  leaseKey,
  validateControl,
  judgingWindowMillis,
  validateLease,
  controlData,
  controlCAS,
  leaseCAS,
} from './hosted-records.mjs';
import { runMaintenance } from './maintenance.mjs';
const unavailable = () => ({
  ok: false,
  error: {
    code: 'INTERNAL_ERROR',
    message: 'ImpactLedger operations are temporarily unavailable.',
  },
});
export const UNSCOPED_RESOLVERS = Object.freeze([
  'listDecisions',
  'listMyCommitments',
  'listDependencyWorkspaces',
  'getConsequenceOverview',
]);
const uuid = (v) =>
  typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const emptyBudget = () => ({ requests: 0, operations: 0, bytes: 0 });
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function validateConfiguration(input) {
  if (input?.enabled !== true) return undefined;
  const c = JSON.parse(JSON.stringify(input));
  exact(c, [
    'enabled',
    'identity',
    'release',
    'operators',
    'actors',
    'approvalDigest',
    'planDigest',
    'financial',
    'drain',
    'validFrom',
    'validUntil',
    'budget',
    'operations',
    'scope',
    ...(c.judging ? ['judging'] : []),
    ...(c.staging ? ['staging'] : []),
    ...(c.native ? ['native'] : []),
  ]);
  if (
    !hex(c.release) ||
    !hex(c.approvalDigest) ||
    !hex(c.planDigest) ||
    !utc(c.validFrom) ||
    !utc(c.validUntil) ||
    c.validFrom >= c.validUntil
  )
    fail();
  for (const [a, max] of [
    [c.operators, 2],
    [c.actors, 8],
  ])
    if (
      !Array.isArray(a) ||
      !a.length ||
      a.length > max ||
      !a.every(text) ||
      new Set(a).size !== a.length
    )
      fail();
  exact(c.identity, ['appId', 'environmentId', 'environmentType', 'installationId', 'appVersion']);
  if (
    !['DEVELOPMENT', 'STAGING', ...(c.judging ? ['PRODUCTION'] : [])].includes(
      c.identity.environmentType,
    )
  )
    fail();
  if (c.native) {
    exact(c.native, ['baselineDigest', 'receiptDigest', 'policyDigest']);
    if (
      !Object.values(c.native).every(hex) ||
      c.identity.environmentType !== 'PRODUCTION' ||
      c.judging?.approved !== true ||
      c.judging.predecessor ||
      c.staging ||
      c.operators.length !== 1 ||
      c.actors.length !== 1 ||
      c.actors[0] !== c.operators[0]
    )
      fail();
  }
  const b = bindingFor(c.identity, c.release);
  exact(c.financial, [
    'digest',
    'binding',
    'release',
    'expiresAt',
    ...(c.judging ? ['allocationReviewed', 'basis'] : ['zeroPersonalCharge']),
  ]);
  const nativeBaseline = Boolean(c.native);
  const noWriter = c.drain?.kind === 'existing-no-writer-capability';
  const fencedPredecessor = c.drain?.kind === 'existing-fenced-predecessor';
  exact(c.drain, [
    'digest',
    'binding',
    'release',
    'expiresAt',
    ...(c.drain.kind === STAGING_NO_WRITER || noWriter || fencedPredecessor || nativeBaseline
      ? ['kind', 'sourceEvidenceDigest']
      : ['allVersionsTerminated']),
    ...(fencedPredecessor ? ['controlDigest'] : []),
    'inventoryDigest',
  ]);
  if (
    !hex(c.financial.digest) ||
    c.financial.binding !== b ||
    c.financial.release !== c.release ||
    !utc(c.financial.expiresAt) ||
    (c.judging
      ? c.financial.allocationReviewed !== true || !acceptsFinancialBasis(c)
      : c.financial.zeroPersonalCharge !== true) ||
    !hex(c.drain.digest) ||
    !hex(c.drain.inventoryDigest) ||
    c.drain.binding !== b ||
    c.drain.release !== c.release ||
    !utc(c.drain.expiresAt) ||
    (nativeBaseline
      ? c.drain.kind !== 'clean-production-baseline' ||
        c.drain.sourceEvidenceDigest !== c.native.baselineDigest ||
        c.drain.inventoryDigest !== c.native.baselineDigest ||
        c.drain.digest !== hash(['native-baseline', c.native, b, c.release])
      : c.drain.kind === STAGING_NO_WRITER
        ? !reviewedStagingPredecessor(c)
        : noWriter
          ? predecessorRecord.classificationEnabled !== true ||
            b !== bindingFor(predecessorRecord) ||
            c.identity.appVersion !== '3.1.0' ||
            c.judging?.approved !== false ||
            c.judging?.predecessor !== undefined ||
            c.judging.initialization?.kind !== c.drain.kind ||
            c.drain.inventoryDigest !== hash(predecessorRecord.inventory) ||
            c.drain.sourceEvidenceDigest !== hash(predecessorRecord.sourceEvidence) ||
            c.drain.digest !== hash(predecessorRecord)
          : fencedPredecessor
            ? c.identity.environmentType !== 'DEVELOPMENT' ||
              c.identity.appVersion !== '3.2.0' ||
              c.judging?.approved !== false ||
              !c.judging?.predecessor ||
              !hex(c.drain.sourceEvidenceDigest) ||
              !hex(c.drain.controlDigest) ||
              c.judging.predecessor.drainDigest !== c.drain.digest ||
              c.drain.digest !==
                hash({
                  kind: c.drain.kind,
                  binding: c.drain.binding,
                  expiresAt: c.drain.expiresAt,
                  inventoryDigest: c.drain.inventoryDigest,
                  sourceEvidenceDigest: c.drain.sourceEvidenceDigest,
                  controlDigest: c.drain.controlDigest,
                  predecessorRelease: c.judging.predecessor.release,
                  predecessorConfigurationDigest: c.judging.predecessor.configurationDigest,
                  predecessorAuthorityDigest: c.judging.predecessor.authorityDigest,
                })
            : c.drain.allVersionsTerminated !== true)
  )
    fail();
  exact(c.budget, ['requests', 'operations', 'bytes']);
  if (!Object.values(c.budget).every((v) => integer(v, Number.MAX_SAFE_INTEGER) && v > 0)) fail();
  if (
    c.budget.requests > (c.judging ? 5000 : 256) ||
    c.budget.operations > 25600000 ||
    c.budget.bytes > 274877906944
  )
    fail();
  for (const [name, limits] of Object.entries(c.operations)) {
    if (
      !Object.hasOwn(RESOLVER_CLASSES, name) ||
      ['getText', 'admissionOperator', ...(!c.judging ? UNSCOPED_RESOLVERS : [])].includes(name)
    )
      fail();
    exact(limits, ['operations', 'bytes']);
    if (
      !integer(limits.operations, 100000) ||
      limits.operations < 32 ||
      !integer(limits.bytes, 1073741824) ||
      limits.bytes < 16384
    )
      fail();
  }
  exact(c.scope, ['roots', 'keys', 'queries', 'providers']);
  exact(c.scope.providers, ['jiraReferences', 'projectKeys', 'graphSources']);
  if (
    !Object.values(c.scope.providers).every(
      (v) => Array.isArray(v) && v.length <= 32 && v.every(text),
    )
  )
    fail();
  if (
    !Array.isArray(c.scope.roots) ||
    (!c.native && !c.scope.roots.length) ||
    c.scope.roots.length > 64 ||
    !c.scope.roots.every((v) => /^decision_[a-f0-9]{32}$/.test(v))
  )
    fail();
  let keys = 0;
  for (const [entity, values] of Object.entries(c.scope.keys)) {
    if (
      !/^impactledger-/.test(entity) ||
      [CONTROL, LEASE].includes(entity) ||
      !Array.isArray(values) ||
      !values.every(text)
    )
      fail();
    keys += values.length;
  }
  if (
    keys > 8192 ||
    !Array.isArray(c.scope.queries) ||
    c.scope.queries.length > 128 ||
    !c.scope.queries.every(text)
  )
    fail();
  if (
    c.native &&
    (c.scope.roots.length ||
      keys ||
      c.scope.queries.length ||
      Object.values(c.scope.providers).some((v) => v.length))
  )
    fail();
  if (c.judging) validateJudging(c);
  if (c.staging) {
    exact(c.staging, [
      'approved',
      'grantDigest',
      'validFrom',
      'validUntil',
      'availableResources',
      'allocationDigest',
    ]);
    validateResources(c.staging.availableResources);
    if (
      c.identity.environmentType !== 'STAGING' ||
      c.staging.approved !== true ||
      !hex(c.staging.allocationDigest) ||
      Object.entries(c.judging?.resourceBudget ?? {}).some(
        ([key, value]) => value > c.staging.availableResources[key],
      ) ||
      c.judging?.approved !== false ||
      !hex(c.staging.grantDigest) ||
      !utc(c.staging.validFrom) ||
      !utc(c.staging.validUntil) ||
      c.staging.validFrom < c.validFrom ||
      c.staging.validUntil > c.validUntil ||
      c.staging.validFrom >= c.staging.validUntil ||
      Date.parse(c.staging.validUntil) - Date.parse(c.staging.validFrom) > 2678400000
    )
      fail();
  }
  return freeze(c);
}
export function initialHostedRecords(i, config, now, makeToken = token) {
  const at = new Date(now).toISOString(),
    candidate = {
      schemaVersion: 1,
      binding: i.binding,
      configurationDigest: hash(config),
      release: config.release,
      authority: makeToken('control'),
      generation: 1,
      revision: 1,
      state: 'CLOSED',
      openedAt: at,
      expiresAt: at,
      data: canonical({
        remaining: emptyBudget(),
        primitive: '',
        initialized: false,
        budgetGranted: false,
        last: null,
        ...(config.native ? { nativeActivated: false, nativeRevoked: false } : {}),
        ...(config.judging
          ? {
              resourceRemaining: emptyResources(),
              resourceBudgetDigest: hash(config.judging.resourceBudget),
              rate: {
                epoch: Math.floor(now / 60000),
                current: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
                previous: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
              },
            }
          : {}),
      }),
    };
  return [
    [CONTROL, controlKey(i.binding), candidate],
    ...[0, 1].map((slot) => [
      LEASE,
      leaseKey(i.binding, slot),
      {
        schemaVersion: 1,
        binding: i.binding,
        authority: makeToken(`lease-${slot}`),
        slot,
        revision: 1,
        state: 'IDLE',
        generation: 0,
        invocation: IDLE_SENTINEL,
        token: IDLE_SENTINEL,
        data: IDLE_SENTINEL,
      },
    ]),
  ];
}
export function createHostedController({
  storage,
  configuration = { enabled: false },
  releaseIdentity = RELEASE_IDENTITY,
  getRuntime,
  now = () => Date.now(),
  onLedger = () => {},
  nativeReceipt,
}) {
  if (configuration?.profiles !== undefined) {
    let entries = [];
    try {
      exact(configuration, ['enabled', 'profiles']);
      if (
        configuration.enabled !== true ||
        !Array.isArray(configuration.profiles) ||
        !configuration.profiles.length ||
        configuration.profiles.length > 4
      )
        fail();
      const bindings = new Set();
      const totals = {};
      entries = configuration.profiles.map((profile) => {
        const validated = validateConfiguration(profile);
        if (!validated) fail();
        if (!validated.judging || validated.native) fail();
        // One staging profile per artifact prevents multiplying its reviewed remaining pool.
        if (validated.staging && configuration.profiles.length !== 1) fail();
        for (const [key, value] of Object.entries(validated.judging.resourceBudget))
          totals[key] = (totals[key] ?? 0) + value;
        const maxima = resourceCeilings(validated);
        if (Object.entries(totals).some(([key, value]) => value > maxima[key])) fail();
        const binding = bindingFor(validated.identity);
        if (bindings.has(binding)) fail();
        bindings.add(binding);
        const controller = createHostedController({
          storage,
          configuration: profile,
          releaseIdentity,
          getRuntime,
          now,
          onLedger,
        });
        if (!controller.enabled) fail();
        return { identity: validated.identity, controller };
      });
    } catch {
      entries = [];
    }
    const dispatch = (request) => {
      if (!entries.length) return;
      try {
        const i = identity(request, getRuntime());
        return entries.find((entry) => Object.entries(entry.identity).every(([k, v]) => i[k] === v))
          ?.controller;
      } catch {
        return;
      }
    };
    return Object.freeze({
      enabled: entries.length > 0,
      authorizationDigest: entries.length ? hash(configuration) : undefined,
      invoke: (name, request, fn) =>
        dispatch(request)?.invoke(name, request, fn) ?? Promise.resolve(unavailable()),
      operator: (request) => dispatch(request)?.operator(request) ?? Promise.resolve(unavailable()),
    });
  }
  let config;
  try {
    config = validateConfiguration(configuration);
    if (config && config.release !== releaseIdentity) fail();
    if (
      config?.native &&
      (!nativeReceipt ||
        hash(nativeReceipt) !== config.native.receiptDigest ||
        nativeReceipt.state !== 'NATIVE_BOUND' ||
        nativeReceipt.binding !== bindingFor(config.identity))
    )
      fail();
    // The actual current release requires durable resource accounting even for a TEST-only grant.
    // Historical synthetic controller fixtures explicitly inject their own release identity.
    if (config && !config.judging && releaseIdentity === RELEASE_IDENTITY) fail();
  } catch {
    config = undefined;
  }
  const authorizationDigest = config ? hash(config) : undefined;
  function trusted(request, operator = false) {
    if (!config) fail();
    const i = identity(request, getRuntime());
    if (
      Object.entries(config.identity).some(([k, v]) => i[k] !== v) ||
      (!(config.native && !operator) &&
        !(operator ? config.operators : config.actors).includes(i.actor)) ||
      (i.environmentType === 'PRODUCTION' && config.judging?.approved !== true)
    )
      fail();
    return Object.freeze({ ...i, binding: bindingFor(i, config.release) });
  }
  const time = () => {
    const n = now();
    if (!Number.isSafeInteger(n) || n < 0) fail();
    return n;
  };
  function evidence() {
    const at = new Date(time()).toISOString();
    if (
      at < config.validFrom ||
      at >= config.validUntil ||
      at >= config.financial.expiresAt ||
      at >= config.drain.expiresAt
    )
      fail();
  }
  const meter = () => ({
    usage: emptyResources(),
    control: 0,
    business: 0,
    phases: 0,
    projection: 0,
    bytes: 0,
    detail: {
      controlReads: 0,
      controlBatches: 0,
      coReadBusiness: 0,
      coReadDeduplicated: 0,
      controlClaims: 0,
      controlTransactions: 0,
      controlTransactionSets: 0,
      businessReads: 0,
      businessClaims: 0,
      businessQueries: 0,
      businessRawRows: 0,
      businessTransactions: 0,
      businessTransactionSets: 0,
      businessTransactionChecks: 0,
      providerPhases: 0,
    },
  });
  function counted(m, kind, bytes = 0, n = 1, limits) {
    m[kind] += n;
    m.bytes += bytes;
    if (
      limits &&
      (m.bytes > limits.bytes ||
        m.control + m.business + m.phases + m.projection > limits.operations)
    )
      fail();
  }
  async function read(entity, key, m, limits) {
    m.detail.controlReads++;
    counted(m, 'control', 0, 1, limits);
    const v = await meteredSdkRead(
      m,
      { entityName: entity, key },
      () => storage.entity(entity).get(key),
      (value) => (value === undefined ? 1 : 0),
    );
    counted(m, 'control', v === undefined ? 1024 : Buffer.byteLength(canonical(v)), 0, limits);
    return v;
  }
  async function getControl(i, m, limits, allowPredecessor = false) {
    const v = await read(CONTROL, controlKey(i.binding), m, limits);
    if (v === undefined) return undefined;
    validateControl(v, i.binding, Boolean(config.native));
    if (
      config.native &&
      (typeof controlData(v).nativeActivated !== 'boolean' ||
        typeof controlData(v).nativeRevoked !== 'boolean')
    )
      fail();
    if (v.configurationDigest !== authorizationDigest || v.release !== config.release) {
      const p = config.judging?.predecessor;
      if (
        !allowPredecessor ||
        v.state !== 'CLOSED' ||
        !p ||
        p.release !== v.release ||
        p.configurationDigest !== v.configurationDigest ||
        p.authorityDigest !== hash(v.authority) ||
        time() >= Date.parse(p.expiresAt)
      )
        fail();
    }
    return Object.freeze(v);
  }
  async function getLeases(i, m, limits) {
    const values = [];
    for (let slot = 0; slot < 2; slot++) {
      const v = await read(LEASE, leaseKey(i.binding, slot), m, limits);
      values.push(v === undefined ? undefined : validateLease(v, i.binding, slot));
    }
    return values;
  }
  async function initialize(i, m) {
    // Native bootstrap must be published atomically with its lifecycle receipt. Never repair
    // missing native control or lease records through the legacy piecemeal initializer.
    if (config.native) fail();
    const staging = config.drain.kind === STAGING_NO_WRITER;
    if (
      staging &&
      (time() >= Date.parse(config.drain.expiresAt) ||
        !reviewedStagingPredecessor(config) ||
        (await read(CONSISTENCY, consistencyIdentity(i.installationId).key, m)) !== undefined)
    )
      fail();
    const targets = initialHostedRecords(
      i,
      config,
      time(),
      staging ? (label) => hash([authorizationDigest, i.binding, label]) : token,
    );
    if (staging) {
      // Publish control last. Only exact grant-bound idle leases may resume a partial claim.
      targets.push(targets.shift());
      for (const [entity, key, value] of targets) {
        const old = await read(entity, key, m);
        if (old !== undefined && (entity === CONTROL || canonical(old) !== canonical(value)))
          fail();
      }
    }
    for (const [entity, key, value] of targets) {
      const old = await read(entity, key, m);
      if (staging && old !== undefined && canonical(old) !== canonical(value)) fail();
      if (old === undefined) {
        m.detail.controlClaims++;
        counted(m, 'control', Buffer.byteLength(canonical(value)));
        try {
          sdkUsage(m, 'write', { entityName: entity, key, value, keyPolicy: 'FAIL_IF_EXISTS' });
          await storage.entity(entity).set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
        } catch (error) {
          // A write may have committed despite a lost acknowledgement. A validated readback below
          // is the only way to accept it; never expose the native error or private key in logs.
          const code = typeof error?.code === 'string' ? error.code : '';
          const category = /VALIDATION|INVALID/.test(code)
            ? 'validation'
            : /CONFLICT|EXISTS|CONDITION/.test(code)
              ? 'conflict'
              : /RATE|THROTTL/.test(code)
                ? 'rate-limited'
                : 'unknown-write';
          onLedger({
            event: 'bootstrap-write-error',
            category,
            entity: entity === CONTROL ? 'control' : 'lease',
          });
          const observed = await read(entity, key, m);
          if (observed === undefined) {
            onLedger({
              event: 'bootstrap-readback-missing',
              category: 'missing-record',
              entity: entity === CONTROL ? 'control' : 'lease',
            });
            fail();
          }
          if (canonical(observed) !== canonical(value)) fail();
        }
      }
    }
    const c = await getControl(i, m),
      ls = await getLeases(i, m);
    if (!c || ls.some((v) => !v)) fail();
    return c;
  }
  async function transition(i, current, next, m, cap) {
    if (current.revision === 2147483647 || next.generation > 2147483647) fail();
    next.revision = current.revision + 1;
    counted(m, 'control', Buffer.byteLength(canonical(next)));
    const tx = storage
      .transact()
      .set(controlKey(i.binding), next, { entityName: CONTROL, conditions: controlCAS(current) });
    if (cap)
      tx.check(leaseKey(i.binding, cap.lease.slot), {
        entityName: LEASE,
        conditions: leaseCAS(cap.lease),
      });
    m.detail.controlTransactions++;
    m.detail.controlTransactionSets++;
    sdkUsage(
      m,
      'write',
      transactionWire([
        {
          kind: 'set',
          key: controlKey(i.binding),
          value: next,
          entity: { entityName: CONTROL, conditions: controlCAS(current) },
        },
        ...(cap
          ? [
              {
                kind: 'check',
                key: leaseKey(i.binding, cap.lease.slot),
                entity: { entityName: LEASE, conditions: leaseCAS(cap.lease) },
              },
            ]
          : []),
      ]),
    );
    const previouslyUncertain = cap?.uncertain;
    try {
      await tx.execute();
    } catch {
      if (cap) cap.uncertain = true;
      const actual = await getControl(i, m);
      if (!actual || canonical(actual) !== canonical(next)) {
        // A positively superseded monotonic CAS target cannot commit later. An unchanged target
        // is not rejection proof: retain the lease for an unresolved submitted transaction.
        if (cap && actual && canonical(actual) !== canonical(current))
          cap.uncertain = previouslyUncertain;
        fail();
      }
      if (cap) cap.uncertain = previouslyUncertain;
    }
    return next;
  }
  async function reserve(i, resolver, limits, expectedState, m, started = time(), attempt = 0) {
    evidence();
    const c = await getControl(i, m, limits);
    if (
      !c ||
      c.state !== expectedState ||
      time() < Date.parse(c.openedAt) ||
      time() >= Date.parse(c.expiresAt)
    )
      fail();
    let consistency;
    if (['TEST', 'JUDGING', 'STAGING'].includes(expectedState)) {
      const raw = await read(CONSISTENCY, consistencyIdentity(i.installationId).key, m, limits);
      if (!raw) fail();
      consistency = validateConsistency(raw, i.installationId);
    }
    const ls = await getLeases(i, m, limits);
    if (ls.some((v) => !v)) fail();
    if (expectedState === 'MAINTENANCE' && ls.some((v) => v.state !== 'IDLE')) fail();
    const l = ls.find((v) => v.state === 'IDLE');
    if (!l) fail();
    const d = controlData(c);
    if (config.native && expectedState === 'JUDGING' && (!d.nativeActivated || d.nativeRevoked))
      fail();
    if (
      d.remaining.requests < 1 ||
      d.remaining.operations < limits.operations ||
      d.remaining.bytes < limits.bytes ||
      c.revision === 2147483647 ||
      l.revision === 2147483647
    )
      fail();
    const resourceReservation = config.judging
      ? resolver === 'admissionOperator'
        ? OPERATOR_RESOURCES
        : config.judging.operationResources[resolver]
      : undefined;
    if (resourceReservation) {
      reserveResources(d, resourceReservation, time());
      // Keep lease completion capacity independent of the business invocation. This reservation
      // is persisted atomically with acquisition and is not refunded on failure or ambiguity.
      reserveResources(d, CONTROL_RESOURCES, time());
    }
    d.remaining.requests--;
    d.remaining.operations -= limits.operations;
    d.remaining.bytes -= limits.bytes;
    const nextControl = { ...c, revision: c.revision + 1, data: canonical(d) },
      nextLease = {
        ...l,
        revision: l.revision + 1,
        state: 'OCCUPIED',
        generation: c.generation,
        invocation: i.invocation,
        token: token(),
        data: canonical({ actor: i.actor, resolver, authorizationDigest, limits }),
      };
    counted(m, 'control', Buffer.byteLength(canonical([nextControl, nextLease])), 1, limits);
    m.detail.controlTransactions++;
    m.detail.controlTransactionSets += 2;
    sdkUsage(
      m,
      'write',
      transactionWire([
        {
          kind: 'set',
          key: controlKey(i.binding),
          value: nextControl,
          entity: { entityName: CONTROL, conditions: controlCAS(c) },
        },
        {
          kind: 'set',
          key: leaseKey(i.binding, l.slot),
          value: nextLease,
          entity: { entityName: LEASE, conditions: leaseCAS(l) },
        },
      ]),
    );
    try {
      await storage
        .transact()
        .set(controlKey(i.binding), nextControl, { entityName: CONTROL, conditions: controlCAS(c) })
        .set(leaseKey(i.binding, l.slot), nextLease, { entityName: LEASE, conditions: leaseCAS(l) })
        .execute();
    } catch {
      const actual = await read(LEASE, leaseKey(i.binding, l.slot), m, limits);
      if (!actual || canonical(actual) !== canonical(nextLease)) {
        if (config.judging && attempt < 1 && actual) {
          validateLease(actual, i.binding, l.slot);
          const winner = await getControl(i, m, limits);
          // A strictly advanced positive CAS revision proves this acquisition cannot commit later.
          if (
            winner &&
            winner.revision >= nextControl.revision &&
            winner.generation === c.generation &&
            winner.authority === c.authority &&
            winner.state === expectedState
          )
            return reserve(i, resolver, limits, expectedState, m, started, attempt + 1);
        }
        fail();
      }
    }
    if (resourceReservation) m.resourceReservation = resourceReservation;
    let lastChecked = started;
    let lastIssued = 0;
    const cap = {
      identity: i,
      mode: expectedState,
      resolver,
      control: c,
      lease: nextLease,
      limits,
      scope: config.scope,
      meter: m,
      closureMeter: resourceReservation
        ? { ...meter(), resourceReservation: CONTROL_RESOURCES }
        : m,
      uncertain: false,
      finished: false,
      sealed: false,
      inFlight: 0,
      check: async (business) => {
        if (cap.sealed || cap.finished) fail();
        cap.inFlight++;
        try {
          if (config.judging) {
            const remaining = 6 - (performance.now() - lastIssued);
            if (remaining > 0) await pause(remaining);
            lastIssued = performance.now();
          }
          const checked = time();
          if (checked < lastChecked || checked - started >= 20000) fail();
          lastChecked = checked;
          evidence();
          if (checked < Date.parse(c.openedAt) || checked >= Date.parse(c.expiresAt)) fail();
          const targets = [
            { entityName: CONTROL, key: controlKey(i.binding) },
            { entityName: LEASE, key: leaseKey(i.binding, l.slot) },
            ...(consistency
              ? [{ entityName: CONSISTENCY, key: consistencyIdentity(i.installationId).key }]
              : []),
          ];
          if (
            business &&
            !(cap.dynamic
              ? (cap.dynamic.beforeGet(business.entityName, business.key), true)
              : config.scope.keys[business.entityName]?.includes(business.key))
          )
            fail();
          const id = (v) => canonical([v.entityName, v.key]);
          const requested = [...targets];
          if (business && !requested.some((v) => id(v) === id(business))) requested.push(business);
          m.detail.controlReads += targets.length;
          m.detail.controlBatches++;
          if (business) {
            m.detail.coReadBusiness++;
            if (targets.some((v) => id(v) === id(business))) m.detail.coReadDeduplicated++;
          }
          counted(m, 'control', 0, 1, limits);
          const batch = await meteredSdkRead(
            m,
            requested,
            () => storage.batchGet(requested),
            (value) =>
              value?.failedKeys?.filter((v) => v.error?.code === 'KEY_NOT_FOUND').length ?? 0,
          );
          if (!batch || !Array.isArray(batch.successfulKeys) || !Array.isArray(batch.failedKeys))
            fail();
          const values = new Map();
          for (const row of [...batch.successfulKeys, ...batch.failedKeys]) {
            const k = id(row);
            if (!requested.some((v) => id(v) === k) || values.has(k)) fail();
            if (
              batch.failedKeys.includes(row) &&
              (!business ||
                k !== id(business) ||
                targets.some((v) => id(v) === k) ||
                row.error?.code !== 'KEY_NOT_FOUND')
            )
              fail();
            if (batch.successfulKeys.includes(row) && !Object.hasOwn(row, 'value')) fail();
            values.set(k, batch.failedKeys.includes(row) ? undefined : row.value);
          }
          if (values.size !== requested.length) fail();
          counted(m, 'control', Buffer.byteLength(canonical(batch)), 0, limits);
          const active = values.get(id(targets[0])),
            lease = values.get(id(targets[1]));
          if (!active || !lease) fail();
          validateControl(active, i.binding, Boolean(config.native));
          validateLease(lease, i.binding, l.slot);
          if (consistency) {
            const actual = values.get(id(targets[2]));
            if (
              !actual ||
              validateConsistency(actual, i.installationId).creationIdentity !==
                consistency.creationIdentity
            )
              fail();
          }
          const completedAt = time();
          if (
            completedAt < checked ||
            active.binding !== c.binding ||
            active.release !== c.release ||
            active.configurationDigest !== c.configurationDigest ||
            active.generation !== c.generation ||
            active.authority !== c.authority ||
            active.state !== expectedState ||
            completedAt < Date.parse(active.openedAt) ||
            completedAt >= Date.parse(active.expiresAt) ||
            completedAt - started >= 20000 ||
            canonical(lease) !== canonical(nextLease) ||
            cap.sealed ||
            cap.finished
          )
            fail();
          evidence();
          return business ? values.get(id(business)) : undefined;
        } finally {
          cap.inFlight--;
        }
      },
    };
    for (const key of [
      'identity',
      'mode',
      'resolver',
      'control',
      'lease',
      'limits',
      'scope',
      'check',
    ])
      Object.defineProperty(cap, key, {
        value: freeze(cap[key]),
        writable: false,
        configurable: false,
        enumerable: true,
      });
    try {
      await cap.check();
    } catch (error) {
      // No business callback has started. An exactly owned, acknowledged reservation can finish
      // definitively even when expiry/close won immediately after acquisition.
      cap.sealed = true;
      try {
        await release(cap);
      } catch {
        cap.uncertain = true;
      }
      cap.finished = true;
      throw error;
    }
    return cap;
  }
  async function release(cap) {
    if (cap.uncertain) return false;
    const i = cap.identity,
      l = cap.lease,
      m = cap.closureMeter;
    const actual = await read(LEASE, leaseKey(i.binding, l.slot), m, cap.limits);
    if (!actual || canonical(actual) !== canonical(l)) fail();
    const idle = {
      ...l,
      revision: l.revision + 1,
      state: 'IDLE',
      invocation: IDLE_SENTINEL,
      token: IDLE_SENTINEL,
      data: IDLE_SENTINEL,
    };
    counted(m, 'control', Buffer.byteLength(canonical(idle)), 1, cap.limits);
    m.detail.controlTransactions++;
    m.detail.controlTransactionSets++;
    sdkUsage(
      m,
      'write',
      transactionWire([
        {
          kind: 'set',
          key: leaseKey(i.binding, l.slot),
          value: idle,
          entity: { entityName: LEASE, conditions: leaseCAS(l) },
        },
      ]),
    );
    try {
      await storage
        .transact()
        .set(leaseKey(i.binding, l.slot), idle, { entityName: LEASE, conditions: leaseCAS(l) })
        .execute();
    } catch {
      const winner = await read(LEASE, leaseKey(i.binding, l.slot), m, cap.limits);
      if (!winner || canonical(winner) !== canonical(idle)) fail();
    }
    return true;
  }
  async function execute(cap, fn) {
    let result, error;
    try {
      result = await runRequest(cap, async () => {
        const value = await fn();
        if (cap.inFlight) {
          cap.sealed = true;
          cap.uncertain = true;
          fail();
        }
        await cap.check();
        if (cap.inFlight) {
          cap.sealed = true;
          cap.uncertain = true;
          fail();
        }
        cap.sealed = true;
        responseBytes(value);
        return value;
      });
    } catch (e) {
      error = e;
    }
    cap.sealed = true;
    if (cap.inFlight) cap.uncertain = true;
    try {
      await release(cap);
    } catch {
      cap.uncertain = true;
      error = error ?? new Error('Lease completion uncertain');
    }
    cap.finished = true;
    onLedger({
      event: 'admitted-invocation',
      mode: cap.mode,
      resolver: cap.resolver,
      generation: cap.control.generation,
      slot: cap.lease.slot,
      uncertain: cap.uncertain,
      transactions: cap.transactions ?? [],
      ...(cap.closureMeter !== cap.meter ? { closureUsage: cap.closureMeter.usage } : {}),
      ...cap.meter,
    });
    if (error) throw error;
    return result;
  }
  async function invoke(name, request, fn) {
    const m = meter();
    let issued = false;
    let authorized = false;
    let failurePhase = 'admission';
    function diagnosed(result) {
      if (
        !authorized ||
        result?.ok !== false ||
        !['createDependencyWorkspace', 'getDependencyWorkspace', 'listDecisions'].includes(name)
      )
        return result;
      const reference = randomUUID();
      const code = [
        'INTERNAL_ERROR',
        'RATE_LIMITED',
        'ALLOCATION_EXHAUSTED',
        'CONFLICT',
        'VALIDATION_ERROR',
        'FORBIDDEN',
        'DELETION_PENDING',
        'IDEMPOTENCY_CONFLICT',
        'NOT_FOUND',
        'STORAGE_UNAVAILABLE',
        'UNAUTHENTICATED',
      ].includes(result.error?.code)
        ? result.error.code
        : 'UNCLASSIFIED';
      onLedger({
        event: 'operation-failure',
        resolver: name,
        phase: failurePhase,
        code,
        reference,
      });
      return {
        ...result,
        error: { ...result.error, message: result.error.message + ' Reference ' + reference + '.' },
      };
    }
    try {
      const started = time();
      const i = trusted(request);
      authorized = true;
      const state = config.judging ? (await getControl(i, m))?.state : 'TEST';
      if (
        !['TEST', 'JUDGING', 'STAGING'].includes(state) ||
        (state === 'STAGING' && config.staging?.approved !== true) ||
        (state === 'JUDGING' && config.judging?.approved !== true) ||
        !config.operations[name] ||
        (config.native && state !== 'JUDGING') ||
        (state === 'TEST' && UNSCOPED_RESOLVERS.includes(name))
      )
        fail();
      const p = request?.payload ?? {};
      if (
        state === 'TEST' &&
        p.decisionId !== undefined &&
        !config.scope.roots.includes(p.decisionId)
      )
        fail();
      if (p.clientRequestId !== undefined && !uuid(p.clientRequestId)) fail();
      const cap = await reserve(i, name, config.operations[name], state, m, started);
      const admittedRequest = {
        ...request,
        context: { ...request.context, installationId: i.installationId, cloudId: i.cloudId },
      };
      if (['JUDGING', 'STAGING'].includes(state))
        cap.dynamic = createJudgingScope(cap, p, admittedRequest.context);
      issued = true;
      failurePhase = 'service';
      const response = await execute(cap, async () => {
        const result = await (['JUDGING', 'STAGING'].includes(state) &&
        name === 'getDecisionMonitoring'
          ? runMonitoringPage({ storage, cap, request: admittedRequest, fn, now: time })
          : fn(admittedRequest));
        failurePhase = 'completion';
        return result;
      });
      failurePhase = 'service';
      return diagnosed(response);
    } catch (error) {
      if (!issued)
        onLedger({ event: 'denied-product-request', resolver: name, denied: true, ...m });
      if (
        error instanceof DecisionError &&
        ['RATE_LIMITED', 'ALLOCATION_EXHAUSTED'].includes(error.code)
      )
        return diagnosed({ ok: false, error: { code: error.code, message: error.message } });
      return diagnosed(unavailable());
    }
  }
  async function operator(request) {
    const m = meter();
    try {
      const started = time();
      const i = trusted(request, true),
        p = request?.payload;
      const common = ['action', 'requestId'];
      if (!uuid(p?.requestId)) fail();
      const fields = {
        inspect: [],
        close: ['expectedGeneration', 'reason'],
        'enter-maintenance': [
          'expectedGeneration',
          'approvalDigest',
          'financeDigest',
          'drainEvidenceDigest',
          'expiresAt',
        ],
        'admit-test': [
          'expectedGeneration',
          'approvalDigest',
          'financeDigest',
          'drainEvidenceDigest',
          'testPlanDigest',
          'expiresAt',
        ],
        'run-maintenance': ['expectedGeneration', 'operation', 'fixtureVersion'],
        ...(config.judging
          ? {
              'admit-judging': [
                'expectedGeneration',
                'approvalDigest',
                'financeDigest',
                'drainEvidenceDigest',
                'judgingGrantDigest',
                'expiresAt',
              ],
              ...(config.staging
                ? {
                    'admit-staging': [
                      'expectedGeneration',
                      'approvalDigest',
                      'financeDigest',
                      'drainEvidenceDigest',
                      'stagingGrantDigest',
                      'expiresAt',
                    ],
                  }
                : {}),
              handoff: ['expectedGeneration', 'approvalDigest', 'drainEvidenceDigest'],
            }
          : {}),
      };
      if (!Object.hasOwn(fields, p.action)) fail();
      if (
        config.native &&
        !['inspect', 'close', 'enter-maintenance', 'run-maintenance', 'admit-judging'].includes(
          p.action,
        )
      )
        fail();
      exact(p, [...common, ...fields[p.action]]);
      let c = await getControl(i, m, undefined, ['handoff', 'inspect'].includes(p.action));
      if (
        config.judging &&
        c &&
        c.release === config.release &&
        controlData(c).budgetGranted &&
        !['run-maintenance', 'handoff'].includes(p.action)
      ) {
        const data = controlData(c);
        reserveResources(data, CONTROL_RESOURCES, time(), p.action === 'close');
        c = await transition(i, c, { ...c, data: canonical(data) }, m);
      }
      if (p.action === 'inspect') {
        const ls = await getLeases(i, m);
        return {
          ok: true,
          data: {
            state: c?.state ?? 'CLOSED',
            controlInitialized: Boolean(c),
            idleLeases: ls.filter((v) => v?.state === 'IDLE').length,
            missingLeases: ls.filter((v) => !v).length,
            generation: c?.generation ?? 0,
            expiresAt: c?.expiresAt ?? null,
            activeLeases: ls.filter((v) => v?.state === 'OCCUPIED').length,
            ...(c && controlData(c).resourceRemaining
              ? { resourceRemaining: controlData(c).resourceRemaining }
              : {}),
            authorizationDigest,
            ...(c && c.release !== config.release ? { handoffRequired: true } : {}),
          },
        };
      }
      if (!integer(p.expectedGeneration)) fail();
      const intent = hash(p);
      if (c) {
        const last = controlData(c).last;
        if (last?.requestId === p.requestId) {
          if (last.intent !== intent) fail();
          return { ok: true, data: last.result };
        }
      }
      if (p.action === 'handoff') {
        const approved = config.judging.predecessor;
        const ls = await getLeases(i, m);
        if (
          !approved ||
          !c ||
          c.state !== 'CLOSED' ||
          c.generation !== p.expectedGeneration ||
          p.approvalDigest !== config.approvalDigest ||
          p.drainEvidenceDigest !== approved.drainDigest ||
          ls.some((v) => !v || v.state !== 'IDLE')
        )
          fail();
        const d = controlData(c),
          result = { state: 'CLOSED', generation: c.generation + 1 };
        if (!d.resourceRemaining || d.resourceBudgetDigest !== hash(config.judging.resourceBudget))
          fail();
        reserveResources(d, CONTROL_RESOURCES, time(), true);
        d.last = { requestId: p.requestId, intent, result };
        await transition(
          i,
          c,
          {
            ...c,
            ...result,
            release: config.release,
            configurationDigest: authorizationDigest,
            data: canonical(d),
          },
          m,
        );
        return { ok: true, data: result };
      }
      if (
        config.native &&
        (!c ||
          ((controlData(c).nativeActivated || controlData(c).nativeRevoked) &&
            !['inspect', 'close'].includes(p.action)))
      )
        fail();
      if (p.action === 'close') {
        if (!text(p.reason)) fail();
        if (!c) {
          if (p.expectedGeneration !== 0) fail();
          c = await initialize(i, m);
          if (c.state !== 'CLOSED' || c.generation !== 1) fail();
        } else if (c.generation !== p.expectedGeneration) fail();
        const d = controlData(c),
          result = { state: 'CLOSED', generation: c.generation + 1 };
        // Closing revokes admission, not the remaining approved allocation. Never refund or reset it.
        if (config.native && p.reason === 'Administrator requested closure') d.nativeRevoked = true;
        d.last = { requestId: p.requestId, intent, result };
        await transition(
          i,
          c,
          {
            ...c,
            state: 'CLOSED',
            generation: result.generation,
            expiresAt: new Date(time()).toISOString(),
            data: canonical(d),
          },
          m,
        );
        return { ok: true, data: result };
      }
      evidence();
      if (
        ['enter-maintenance', 'admit-test', 'admit-judging', 'admit-staging'].includes(p.action)
      ) {
        if (
          p.approvalDigest !== config.approvalDigest ||
          p.financeDigest !== config.financial.digest ||
          p.drainEvidenceDigest !== config.drain.digest ||
          (p.action === 'admit-test' && p.testPlanDigest !== config.planDigest) ||
          (p.action === 'admit-judging' &&
            (config.judging?.approved !== true ||
              p.judgingGrantDigest !== config.judging?.grantDigest ||
              new Date(time()).toISOString() < config.judging.validFrom ||
              p.expiresAt > config.judging.validUntil)) ||
          (p.action === 'admit-staging' &&
            (config.staging?.approved !== true ||
              p.stagingGrantDigest !== config.staging?.grantDigest ||
              new Date(time()).toISOString() < config.staging.validFrom ||
              p.expiresAt > config.staging.validUntil)) ||
          !utc(p.expiresAt) ||
          Date.parse(p.expiresAt) <= time() ||
          Date.parse(p.expiresAt) - time() >
            (['admit-judging', 'admit-staging'].includes(p.action)
              ? judgingWindowMillis(Boolean(config.native) && p.action === 'admit-judging')
              : 570000) ||
          p.expiresAt > config.validUntil ||
          p.expiresAt > config.financial.expiresAt ||
          p.expiresAt > config.drain.expiresAt
        )
          fail();
        if (!c) {
          if (p.expectedGeneration !== 0) fail();
          c = await initialize(i, m);
        } else if (c.generation !== p.expectedGeneration) fail();
        const ls = await getLeases(i, m);
        if (ls.some((v) => !v || v.state !== 'IDLE') || c.state !== 'CLOSED') fail();
        const result = {
          state:
            p.action === 'admit-staging'
              ? 'STAGING'
              : p.action === 'admit-judging'
                ? 'JUDGING'
                : p.action === 'admit-test'
                  ? 'TEST'
                  : 'MAINTENANCE',
          generation: c.generation + 1,
        };
        const d = controlData(c);
        if (
          ['admit-test', 'admit-judging', 'admit-staging'].includes(p.action) &&
          (!hex(d.primitive) || !d.initialized)
        )
          fail();
        if (
          config.judging &&
          (new Date(time()).toISOString() >= config.judging.initialization.expiresAt ||
            config.judging.initialization.appVersion !== i.appVersion)
        )
          fail();
        if (!d.budgetGranted) {
          d.remaining = { ...config.budget };
          d.budgetGranted = true;
          if (config.judging) {
            d.resourceRemaining = { ...config.judging.resourceBudget };
            // Recovery reserves its bounded pre-admission and diagnostic consumption as debt.
            // Apply it exactly once, when this installation's allocation is first granted.
            if (d.resourceDebt) {
              for (const [key, amount] of Object.entries(d.resourceDebt)) {
                if (amount > d.resourceRemaining[key]) fail();
                d.resourceRemaining[key] -= amount;
              }
              // The final recovery transaction may have been submitted long before its
              // acknowledgement. Rebook its full prepaid debt in the first grant's actual
              // window, rather than trusting a timestamp from a possibly delayed write.
              const epoch = Math.floor(time() / 60000);
              if (epoch < d.rate.epoch) fail();
              const oldRate = d.rate;
              const prepaid = {
                sdkRequests: d.resourceDebt.sdkRequests,
                readUnits: d.resourceDebt.readUnits,
                writeUnits: d.resourceDebt.writeUnits,
              };
              d.rate = {
                epoch,
                current: Object.fromEntries(
                  Object.keys(prepaid).map((key) => [
                    key,
                    Math.max(prepaid[key], epoch === oldRate.epoch ? oldRate.current[key] : 0),
                  ]),
                ),
                previous:
                  epoch === oldRate.epoch
                    ? oldRate.previous
                    : epoch === oldRate.epoch + 1
                      ? oldRate.current
                      : { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
              };
            }
            reserveResources(d, { ...CONTROL_RESOURCES, retainedBytes: 32768 }, time());
          }
        }
        if (d.remaining.requests < 1 || d.remaining.operations < 1024 || d.remaining.bytes < 16384)
          fail();
        if (config.native && p.action === 'admit-judging') d.nativeActivated = true;
        d.last = { requestId: p.requestId, intent, result };
        await transition(
          i,
          c,
          {
            ...c,
            ...result,
            openedAt: new Date(time()).toISOString(),
            expiresAt: p.expiresAt,
            data: canonical(d),
          },
          m,
        );
        return { ok: true, data: result };
      }
      if (
        !c ||
        c.generation !== p.expectedGeneration ||
        c.state !== 'MAINTENANCE' ||
        p.fixtureVersion !== 1 ||
        !['verify-supported-primitives', 'initialize-consistency'].includes(p.operation)
      )
        fail();
      const cap = await reserve(
        i,
        'admissionOperator',
        { operations: 1024, bytes: 16777216 },
        'MAINTENANCE',
        m,
        started,
      );
      return await execute(cap, async () => {
        const result = await runMaintenance({
          storage,
          cap,
          operation: p.operation,
          proof: controlData(c).primitive,
        });
        await cap.check();
        const active = await getControl(i, m);
        // The completion target is independently read after check(): close may have won between
        // those awaits. Never publish against a different admitted generation or authority.
        if (
          !active ||
          active.state !== 'MAINTENANCE' ||
          ['generation', 'binding', 'release', 'configurationDigest', 'authority'].some(
            (key) => active[key] !== cap.control[key],
          )
        )
          fail();
        const actualLease = await read(LEASE, leaseKey(i.binding, cap.lease.slot), m, cap.limits);
        if (!actualLease || canonical(actualLease) !== canonical(cap.lease)) fail();
        const d = controlData(active);
        if (p.operation === 'verify-supported-primitives') d.primitive = hash(result);
        if (p.operation === 'initialize-consistency') d.initialized = true;
        d.last = { requestId: p.requestId, intent, result };
        await transition(i, active, { ...active, data: canonical(d) }, m, cap);
        return { ok: true, data: result };
      });
    } catch (error) {
      if (
        error instanceof DecisionError &&
        ['RATE_LIMITED', 'ALLOCATION_EXHAUSTED'].includes(error.code)
      )
        return { ok: false, error: { code: error.code, message: error.message } };
      return unavailable();
    } finally {
      onLedger({ event: 'operator-request', resolver: 'admissionOperator', ...m });
    }
  }
  return Object.freeze({ invoke, operator, enabled: Boolean(config), authorizationDigest });
}
