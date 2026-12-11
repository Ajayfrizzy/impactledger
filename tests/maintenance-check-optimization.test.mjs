import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMaintenance } from '../src/admission/maintenance.mjs';
import { runRequest } from '../src/admission/request-scope.mjs';

function fixture() {
  const records = new Map();
  let checks = 0;
  const calls = [];
  const storage = {
    entity(name) {
      return {
        async get(key) {
          calls.push(['read', name, checks]);
          return records.get(key);
        },
        async set(key, value, options) {
          calls.push(['write', name, checks]);
          if (options.keyPolicy !== 'FAIL_IF_EXISTS' || records.has(key)) throw Error('conflict');
          records.set(key, value);
        },
      };
    },
  };
  const cap = {
    identity: { installationId: 'synthetic-installation' },
    limits: { bytes: 8388608, operations: 1000 },
    meter: {
      bytes: 0,
      control: 0,
      business: 0,
      phases: 0,
      projection: 0,
      detail: { businessReads: 0, businessClaims: 0, businessTransactions: 0 },
    },
    check: async () => {
      checks++;
    },
  };
  return { storage, cap, calls, checks: () => checks };
}

test('consistency initialization checks authority immediately before each storage operation', async () => {
  const f = fixture();
  const result = await runRequest(f.cap, () =>
    runMaintenance({ ...f, operation: 'initialize-consistency', proof: 'a'.repeat(64) }),
  );
  assert.equal(result.verified, true);
  assert.deepEqual(
    f.calls.map((v) => [v[0], v[2]]),
    [
      ['read', 1],
      ['write', 2],
      ['read', 3],
    ],
  );
  assert.equal(f.checks(), 4); // Includes final authority check after the verified readback.
});

test('preexisting consistency still checks before read and after verification', async () => {
  const f = fixture();
  await runRequest(f.cap, () =>
    runMaintenance({ ...f, operation: 'initialize-consistency', proof: 'a'.repeat(64) }),
  );
  f.calls.length = 0;
  const before = f.checks();
  const result = await runRequest(f.cap, () =>
    runMaintenance({ ...f, operation: 'initialize-consistency', proof: 'a'.repeat(64) }),
  );
  assert.equal(result.verified, true);
  assert.deepEqual(
    f.calls.map((v) => v[0]),
    ['read'],
  );
  assert.equal(f.checks() - before, 2);
});
