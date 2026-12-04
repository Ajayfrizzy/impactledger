import { getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { HOSTED_AUTHORIZATION } from './authorization.mjs';
import { createHostedController } from './hosted-controller.mjs';
const hosted = createHostedController({
  storage: kvs,
  configuration: HOSTED_AUTHORIZATION,
  getRuntime: getAppContext,
  onLedger: (event) => {
    // Only the bounded bootstrap classification is emitted, never native errors or identities.
    if (['bootstrap-write-error', 'bootstrap-readback-missing'].includes(event.event))
      console.warn('ImpactLedger bootstrap write:', event.entity, event.category);
  },
});
export const invokeHosted = (name, request, fn) => hosted.invoke(name, request, fn);
export const operatorHosted = (request) => hosted.operator(request);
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
