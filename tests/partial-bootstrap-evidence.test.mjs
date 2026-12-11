import test from 'node:test';
import assert from 'node:assert/strict';
import { hostedHarness } from './helpers/hosted-admission.mjs';
import { CONTROL, LEASE, canonical, hash } from '../src/admission/hosted-records.mjs';
import { emptyResources } from '../src/admission/resource-window.mjs';
import { inspectPartialBootstrap } from '../src/admission/partial-bootstrap-evidence.mjs';

test('read-only bootstrap evidence requires exact development identity, predecessor and missing leases', async () => {
  const h = hostedHarness();
  // Create only a local synthetic CLOSED predecessor, then simulate the observed missing leases.
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  assert.equal((await h.close()).ok, true);
  const [key, original] = [...h.storage.entities.get(CONTROL)][0];
  const data = JSON.parse(original.data);
  data.last = null;
  data.budgetGranted = false;
  data.remaining = { requests: 0, operations: 0, bytes: 0 };
  data.resourceRemaining = emptyResources();
  data.rate = {
    epoch: 0,
    current: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
    previous: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
  };
  const record = {
    ...original,
    generation: 1,
    revision: 1,
    openedAt: original.expiresAt,
    data: canonical(data),
  };
  h.storage.entities.get(CONTROL).set(key, record);
  h.storage.entities.get(LEASE).clear();
  const policy = {
    identity: h.config.identity,
    operators: ['operator'],
    predecessorRelease: record.release,
    predecessorConfigurationDigest: record.configurationDigest,
  };
  const inspect = (overrides = {}) =>
    inspectPartialBootstrap({
      storage: h.storage,
      getRuntime: () => h.runtime,
      request: h.request({}),
      policy,
      ...overrides,
    });
  const result = await inspect();
  assert.equal(result.authorityDigest, hash(record.authority));
  assert.deepEqual(result.leases, ['missing', 'missing']);
  assert.equal(JSON.stringify(result).includes(record.authority), false);
  await assert.rejects(inspect({ request: h.request({}, 'other') }));
  await assert.rejects(inspect({ policy: { ...policy, predecessorRelease: hash('wrong') } }));
  h.storage.entities.get(LEASE).set('unrelated', {}); // unrelated keys do not affect fixed-key reads
  const leaseKey = (await import('../src/admission/hosted-records.mjs')).leaseKey;
  h.storage.entities.get(LEASE).set(leaseKey(result.binding, 0), { foreign: true });
  await assert.rejects(inspect());
  h.storage.entities.get(LEASE).clear();
  h.storage.entities.get(CONTROL).set(key, { ...record, revision: 2 });
  await assert.rejects(inspect());
});
