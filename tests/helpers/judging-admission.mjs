import { hostedHarness } from './hosted-admission.mjs';
import { RESOLVER_CLASSES } from '../../src/admission/registry.mjs';
import { hash, bindingFor } from '../../src/admission/hosted-records.mjs';
export const ordinaryResources = () => ({
  sdkRequests: 128,
  readUnits: 128,
  writeUnits: 128,
  readBytes: 128000,
  writeBytes: 128000,
  computeGBMillis: 16000,
  logBytes: 204800,
  retainedBytes: 0,
});
export function judgingHarness({ storage, patch = {}, scope, resources = {} } = {}) {
  const base = hostedHarness().config;
  const configuration = {
    ...base,
    budget: { requests: 1000, operations: 20000000, bytes: 107374182400 },
    ...patch,
  };
  configuration.drain = {
    ...configuration.drain,
    binding: bindingFor(configuration.identity),
    release: configuration.release,
    expiresAt: configuration.validUntil,
  };
  configuration.financial = {
    digest: base.financial.digest,
    binding: bindingFor(configuration.identity),
    release: configuration.release,
    expiresAt: configuration.validUntil,
    allocationReviewed: true,
    basis: patch.financial?.basis ?? 'owner-confirmed-zero-and-no-card',
  };
  configuration.operations = Object.fromEntries(
    Object.keys(RESOLVER_CLASSES)
      .filter((n) => !['getText', 'admissionOperator'].includes(n))
      .map((n) => [n, { operations: 20000, bytes: 67108864 }]),
  );
  configuration.judging = {
    approved: true,
    grantDigest: hash('synthetic independently reviewed judging grant'),
    validFrom: configuration.validFrom,
    validUntil: configuration.validUntil,
    initialization: {
      kind: 'new-installation',
      binding: bindingFor(configuration.identity),
      release: configuration.release,
      appVersion: configuration.identity.appVersion,
      digest: hash('synthetic platform installation proof'),
      writerInventoryDigest: hash('synthetic all-version inventory'),
      expiresAt: configuration.validUntil,
      noPriorOrPendingWriters: true,
    },
    resourceBudget: {
      sdkRequests: 100000,
      readUnits: 100000,
      writeUnits: 100000,
      readBytes: 80000000,
      writeBytes: 80000000,
      computeGBMillis: 150000000,
      logBytes: 500000000,
      retainedBytes: 64000000,
    },
    operationResources: Object.fromEntries(
      Object.keys(configuration.operations).map((n) => [
        n,
        resources[n] ??
          (n === 'getDecisionMonitoring'
            ? {
                ...ordinaryResources(),
                sdkRequests: 1024,
                readUnits: 1536,
                readBytes: 5000000,
                writeBytes: 512000,
                retainedBytes: 240000,
              }
            : n === 'exportDecisionConsequences'
              ? { ...ordinaryResources(), sdkRequests: 1024, readUnits: 1536, readBytes: 8000000 }
              : n.includes('Impact') || n.includes('Dependency') || n === 'getDecisionGraphContext'
                ? { ...ordinaryResources(), sdkRequests: 512, readUnits: 512, readBytes: 512000 }
                : ordinaryResources()),
      ]),
    ),
    ...patch.judging,
  };
  for (const [name, v] of Object.entries(configuration.judging.operationResources)) {
    if (!RESOLVER_CLASSES[name]?.startsWith('mutation/') && name !== 'getDecisionMonitoring')
      v.writeBytes = Math.min(v.writeBytes, 16000);
    if (RESOLVER_CLASSES[name]?.startsWith('mutation/'))
      v.retainedBytes = Math.max(v.retainedBytes, v.writeBytes);
  }
  if (scope) configuration.scope = scope;
  const h = hostedHarness({ storage, configuration });
  const openJudging = async () =>
    h.op({
      action: 'admit-judging',
      expectedGeneration: await h.generation(),
      approvalDigest: configuration.approvalDigest,
      financeDigest: configuration.financial.digest,
      drainEvidenceDigest: configuration.drain.digest,
      judgingGrantDigest: configuration.judging.grantDigest,
      expiresAt: configuration.judging.validUntil,
    });
  const bootstrapJudging = async () => {
    for (const result of [
      await h.open('MAINTENANCE'),
      await h.maintenance('verify-supported-primitives'),
      await h.maintenance('initialize-consistency'),
      await h.close(),
      await openJudging(),
    ])
      if (!result.ok) throw Error('Synthetic JUDGING bootstrap denied ' + JSON.stringify(result));
  };
  return {
    ...h,
    binding: bindingFor(configuration.identity),
    configuration,
    openJudging,
    bootstrapJudging,
  };
}
