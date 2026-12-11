import assert from 'node:assert/strict';

import {
  createNativeProduction,
  nativeReceiptKey,
} from '../../src/admission/native-production.mjs';
import {
  CONTROL,
  LEASE,
  bindingFor,
  canonical,
  controlKey,
  hash,
} from '../../src/admission/hosted-records.mjs';
import { APP_ID } from '../../src/admission/policy.mjs';
import { FakeStorage } from './fake-storage.mjs';
import { judgingHarness } from './judging-admission.mjs';

export function fixture() {
  const config = judgingHarness().configuration;
  const id = { ...config.identity, environmentType: 'PRODUCTION' };
  const storage = new FakeStorage({ enforceStringAttributes: true, rejectUndeclaredId: true });
  storage.entities.set(CONTROL, new Map());
  storage.entities.set(LEASE, new Map());
  const binding = bindingFor(id);
  const policy = {
    enabled: true,
    release: config.release,
    environmentId: id.environmentId,
    appVersion: id.appVersion,
    lifecycleModuleKey: 'synthetic-install-trigger',
    resolverModuleKey: 'synthetic-product-resolver',
    baselineDigest: hash('synthetic clean production baseline'),
    approvalDigest: config.approvalDigest,
    planDigest: config.planDigest,
    resourcePolicyDigest: hash('synthetic resource review'),
    validFrom: config.validFrom,
    validUntil: config.validUntil,
    budget: config.budget,
    operations: config.operations,
    resourceBudget: config.judging.resourceBudget,
    operationResources: config.judging.operationResources,
  };
  let clock = Date.parse('2026-12-01T12:00:00.000Z'),
    n = 0,
    isAdmin = true;
  const runtime = {
    appAri: { appId: APP_ID.split('/').at(-1) },
    environmentAri: { environmentId: id.environmentId },
    environmentType: 'PRODUCTION',
    installationAri: { installationId: id.installationId },
    installation: {
      ari: { installationId: id.installationId },
      contexts: [{ cloudId: id.installationId }],
    },
    appVersion: id.appVersion,
    invocationId: 'synthetic-native-invocation',
    moduleKey: policy.resolverModuleKey,
  };
  const ledger = [];
  const options = {
    storage,
    policy,
    getRuntime: () => runtime,
    hasAdmin: async () => isAdmin,
    now: () => clock,
    releaseIdentity: policy.release,
    onLedger: (v) => ledger.push(v),
  };
  const native = createNativeProduction(options);
  const requestId = () => `${(++n).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;
  const request = (payload, actor = 'admin') => ({
    context: { accountId: actor, installationId: id.installationId, cloudId: id.installationId },
    payload,
  });
  const op = (action, actor, payload = {}) =>
    native.operator(
      request(
        {
          action,
          requestId: requestId(),
          ...(action === 'native-advance' ? { acknowledgeVisibility: true } : {}),
          ...payload,
        },
        actor,
      ),
    );
  const event = {
    id: id.installationId,
    app: { id: runtime.appAri.appId, version: id.appVersion },
    environment: { id: id.environmentId },
  };
  const install = async (e = event) => {
    runtime.moduleKey = policy.lifecycleModuleKey;
    try {
      return await native.installed(e);
    } finally {
      runtime.moduleKey = policy.resolverModuleKey;
    }
  };
  const receipt = () => storage.entities.get(CONTROL).get(nativeReceiptKey(binding));
  const control = () => storage.entities.get(CONTROL).get(controlKey(binding));
  const advance = async () => {
    const r = await op('native-advance');
    assert.equal(
      r.ok,
      true,
      canonical({ r, ledger: ledger.at(-1), control: control(), receipt: receipt() }),
    );
    return r.data.status;
  };
  const bootstrap = async () => {
    assert.equal(await install(), true);
    for (let i = 0; i < 8; i++) {
      if ((await advance()) === 'READY') return;
    }
    assert.fail('setup did not finish');
  };
  return {
    storage,
    id,
    binding,
    policy,
    runtime,
    ledger,
    native,
    options,
    requestId,
    request,
    op,
    install,
    event,
    receipt,
    control,
    advance,
    bootstrap,
    admin: (v) => {
      isAdmin = v;
    },
    tick: (ms) => {
      clock += ms;
    },
  };
}
