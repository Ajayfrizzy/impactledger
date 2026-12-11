import { fail, integer } from './hosted-records.mjs';

// Invocation-local, monotonic escrow. Bounds must be established by the caller before using this;
// response-size samples and post-read measurements are not admissible bounds.
export function createReadEscrow({ sdkRequests, readUnits, readBytes }) {
  const remaining = { sdkRequests, readUnits, readBytes };
  if (!Object.values(remaining).every((n) => integer(n, Number.MAX_SAFE_INTEGER))) fail();
  return Object.freeze({
    async dispatch(maximum, operation) {
      if (!maximum || typeof maximum !== 'object' || Array.isArray(maximum)) fail();
      if (Object.keys(maximum).sort().join() !== 'readBytes,readUnits,sdkRequests') fail();
      if (!Object.values(maximum).every((n) => integer(n, Number.MAX_SAFE_INTEGER))) fail();
      if (maximum.sdkRequests < 1 || maximum.readUnits < 1 || maximum.readBytes < 1) fail();
      if (typeof operation !== 'function') fail();
      for (const key of Object.keys(remaining)) if (remaining[key] < maximum[key]) fail();
      // Synchronous subtraction makes concurrent dispatches compete for the same local allowance.
      // Unknown outcomes and failures are never refunded.
      for (const key of Object.keys(remaining)) remaining[key] -= maximum[key];
      return operation();
    },
    remaining() {
      return { ...remaining };
    },
  });
}
