import { FakeStorage } from './fake-storage.mjs';
import {
  createHostedController,
  UNSCOPED_RESOLVERS,
} from '../../src/admission/hosted-controller.mjs';
import {
  CONTROL,
  LEASE,
  hash,
  bindingFor,
  canonical,
} from '../../src/admission/hosted-records.mjs';
import { APP_ID } from '../../src/admission/policy.mjs';
import { RESOLVER_CLASSES } from '../../src/admission/registry.mjs';
export const INSTALLATION = '11111111-1111-4111-8111-111111111111';
export const identity = {
  appId: APP_ID,
  environmentId: '22222222-2222-4222-8222-222222222222',
  environmentType: 'DEVELOPMENT',
  installationId: INSTALLATION,
  appVersion: '1.1.21',
};
export const requestId = (n) => `${n.toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;
export const ROOT = 'decision_' + 'a'.repeat(32);
export function hostedHarness({
  storage = new FakeStorage(),
  scope,
  patch = {},
  configuration,
} = {}) {
  storage.entities.set(CONTROL, storage.entities.get(CONTROL) ?? new Map());
  storage.entities.set(LEASE, storage.entities.get(LEASE) ?? new Map());
  let clock = Date.parse('2026-12-01T12:00:00.000Z'),
    seq = 0;
  const release = hash('synthetic-local-release-only'),
    binding = bindingFor(identity, release);
  const config = configuration ?? {
    enabled: true,
    identity,
    release,
    operators: ['operator'],
    actors: ['manager', 'reviewer'],
    approvalDigest: hash('synthetic-approval'),
    planDigest: hash('synthetic-plan'),
    financial: {
      digest: hash('synthetic-finance'),
      binding,
      release,
      expiresAt: '2026-12-01T13:00:00.000Z',
      zeroPersonalCharge: true,
    },
    drain: {
      digest: hash('synthetic-drain'),
      binding,
      release,
      expiresAt: '2026-12-01T13:00:00.000Z',
      allVersionsTerminated: true,
      inventoryDigest: hash('synthetic-terminated-version-inventory'),
    },
    validFrom: '2026-12-01T11:00:00.000Z',
    validUntil: '2026-12-01T13:00:00.000Z',
    budget: { requests: 100, operations: 2000000, bytes: 107374182400 },
    operations: Object.fromEntries(
      Object.keys(RESOLVER_CLASSES)
        .filter((n) => !['getText', 'admissionOperator', ...UNSCOPED_RESOLVERS].includes(n))
        .map((n) => [n, { operations: 20000, bytes: 67108864 }]),
    ),
    scope: {
      providers: { jiraReferences: [], projectKeys: [], graphSources: [] },
      ...(scope ?? { roots: [ROOT], keys: { 'impactledger-decision': [ROOT] }, queries: [] }),
    },
    ...patch,
  };
  let runtime = {
    appAri: { appId: APP_ID.split('/').at(-1) },
    environmentAri: { environmentId: identity.environmentId },
    environmentType: config.identity.environmentType,
    installationAri: { installationId: INSTALLATION },
    installation: { ari: { installationId: INSTALLATION }, contexts: [{ cloudId: INSTALLATION }] },
    appVersion: identity.appVersion,
    invocationId: 'synthetic-invocation',
  };
  const ledger = [],
    controller = createHostedController({
      storage,
      configuration: config,
      releaseIdentity: configuration?.release ?? release,
      getRuntime: () => runtime,
      now: () => clock,
      onLedger: (v) => ledger.push(v),
    });
  const request = (payload, actor = 'operator') => ({
    context: { accountId: actor, cloudId: INSTALLATION },
    payload,
  });
  const op = async (payload, actor = 'operator') => {
    runtime = { ...runtime, invocationId: 'synthetic-' + ++seq };
    return controller.operator(request({ requestId: requestId(seq), ...payload }, actor));
  };
  const inspect = () => op({ action: 'inspect' });
  const generation = async () => (await inspect()).data?.generation ?? 0;
  const open = async (state) =>
    op({
      action: state === 'TEST' ? 'admit-test' : 'enter-maintenance',
      expectedGeneration: await generation(),
      approvalDigest: config.approvalDigest,
      financeDigest: config.financial.digest,
      drainEvidenceDigest: config.drain.digest,
      ...(state === 'TEST' ? { testPlanDigest: config.planDigest } : {}),
      expiresAt: new Date(clock + 300000).toISOString(),
    });
  const close = async () =>
    op({
      action: 'close',
      expectedGeneration: await generation(),
      reason: 'End synthetic local test window',
    });
  const maintenance = async (operation) =>
    op({
      action: 'run-maintenance',
      expectedGeneration: await generation(),
      operation,
      fixtureVersion: 1,
    });
  const bootstrap = async () => {
    for (const result of [
      await open('MAINTENANCE'),
      await maintenance('verify-supported-primitives'),
      await maintenance('initialize-consistency'),
      await close(),
      await open('TEST'),
    ])
      if (!result.ok) throw Error('Synthetic bootstrap failed ' + canonical(result));
  };
  const invoke = (name, payload, fn, actor = 'manager') => {
    runtime = { ...runtime, invocationId: 'synthetic-' + ++seq };
    return controller.invoke(name, request(payload, actor), fn);
  };
  return {
    storage,
    config,
    binding,
    controller,
    ledger,
    request,
    op,
    inspect,
    generation,
    open,
    close,
    maintenance,
    bootstrap,
    invoke,
    get runtime() {
      return runtime;
    },
    setRuntime: (v) => {
      runtime = v;
    },
    tick: (ms) => {
      clock += ms;
    },
  };
}
