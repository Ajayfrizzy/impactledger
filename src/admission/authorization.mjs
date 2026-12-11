// A separately reviewed artifact is required. Never load authorization from payloads, environment
// variables, Forge variables, local fixtures or a storage setter. No real accounts/evidence shipped.
export const HOSTED_AUTHORIZATION = Object.freeze({ enabled: false });

// Separate production-native review contract. Remains disabled in the ordinary artifact.
// The release tooling must verify the exact approved policy and runtime tuple before enabling it.
export const NATIVE_PRODUCTION_POLICY = Object.freeze({ enabled: false });
