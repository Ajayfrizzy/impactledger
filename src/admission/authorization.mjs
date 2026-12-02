// A separately reviewed artifact is required. Never load authorization from payloads, environment
// variables, Forge variables, local fixtures or a storage setter. No real accounts/evidence shipped.
export const HOSTED_AUTHORIZATION = Object.freeze({ enabled: false });
