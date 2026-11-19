import { getAppContext } from '@forge/api';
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
