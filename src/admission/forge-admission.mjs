import { getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { HOSTED_AUTHORIZATION, NATIVE_PRODUCTION_POLICY } from './authorization.mjs';
import { createHostedController } from './hosted-controller.mjs';
import { createNativeProduction } from './native-production.mjs';
import { hasCurrentGlobalJiraAdmin } from './jira-global-admin.mjs';
const hosted = createHostedController({
  storage: kvs,
  configuration: HOSTED_AUTHORIZATION,
  getRuntime: getAppContext,
  onLedger: (event) => {
    if (event.event === 'operation-failure')
      console.warn(
        'ImpactLedger operation failure',
        event.resolver,
        event.phase,
        event.code,
        event.reference,
      );
    // Only the bounded bootstrap classification is emitted, never native errors or identities.
    if (['bootstrap-write-error', 'bootstrap-readback-missing'].includes(event.event))
      console.warn('ImpactLedger bootstrap write:', event.entity, event.category);
  },
});
const native = createNativeProduction({
  storage: kvs,
  policy: NATIVE_PRODUCTION_POLICY,
  getRuntime: getAppContext,
  hasAdmin: hasCurrentGlobalJiraAdmin,
});
function selectedController() {
  if (NATIVE_PRODUCTION_POLICY.enabled !== true) return hosted;
  try {
    // A native production failure must not fall back to an older exact production profile.
    return getAppContext()?.environmentType === 'PRODUCTION' ? native : hosted;
  } catch {
    return native;
  }
}
export const invokeHosted = (name, request, fn) => selectedController().invoke(name, request, fn);
export const operatorHosted = (request) => selectedController().operator(request);
export const installedHosted = (event) => native.installed(event);
import { normalizeForgeContext } from './policy.mjs';

// No runtime setter or ACTIVE configuration path. References/flags/payloads cannot activate Forge.
export const PRODUCTION_CONTROL = Object.freeze({ schemaVersion: 1, mode: 'BLOCKED' });
export function productionAdmitted() {
  try {
    if (!normalizeForgeContext(getAppContext())) return false;
    return false;
  } catch {
    return false;
  }
}
