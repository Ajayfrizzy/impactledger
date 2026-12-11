import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { hostedHarness } from './helpers/hosted-admission.mjs';
import { LEASE, IDLE_SENTINEL, validateLease } from '../src/admission/hosted-records.mjs';

test('documented string constraints permit corrected initialization', async () => {
  const storage = new FakeStorage({ enforceStringAttributes: true });
  const h = hostedHarness({ storage });
  const opened = await h.open('MAINTENANCE');
  assert.equal(opened.ok, true, JSON.stringify(opened));
  const leases = [...storage.entities.get(LEASE).values()];
  assert.equal(leases.length, 2);
  for (const lease of leases) {
    assert.equal(lease.invocation, IDLE_SENTINEL);
    assert.equal(lease.token, IDLE_SENTINEL);
    assert.equal(lease.data, IDLE_SENTINEL);
    assert.doesNotThrow(() => validateLease(lease, lease.binding, lease.slot));
  }
});

test('declared string attributes reject empty or whitespace in single and transactional writes', async () => {
  const storage = new FakeStorage({ enforceStringAttributes: true });
  storage.entities.set(LEASE, new Map());
  for (const value of ['', '  ']) {
    await assert.rejects(storage.entity(LEASE).set('key', { invocation: value }), {
      code: 'INVALID_ENTITY_VALUE',
    });
    await assert.rejects(
      storage.transact().set('key', { invocation: value }, { entityName: LEASE }).execute(),
      { code: 'INVALID_ENTITY_VALUE' },
    );
  }
});

test('strict Forge strings permit guarded lease acquisition and release', async () => {
  const storage = new FakeStorage({ enforceStringAttributes: true });
  const h = hostedHarness({ storage });
  await h.bootstrap();
  const result = await h.invoke('getDecision', {}, async () => ({ ok: true, data: {} }));
  assert.equal(result.ok, true, JSON.stringify(result));
  const leases = [...storage.entities.get(LEASE).values()].filter((v) => v.state === 'IDLE');
  assert.equal(leases.length, 2);
  for (const lease of leases) {
    assert.equal(lease.invocation, IDLE_SENTINEL);
    assert.equal(lease.token, IDLE_SENTINEL);
    assert.equal(lease.data, IDLE_SENTINEL);
  }
});

test('bootstrap write rejection is redacted and never reports successful initialization', async () => {
  const storage = new FakeStorage({ enforceStringAttributes: true });
  const h = hostedHarness({ storage });
  const error = new Error('sensitive native details');
  error.code = 'INVALID_ENTITY_VALUE';
  storage.faults.add('reservation.before', error, ({ entity }) => entity === LEASE);
  const result = await h.open('MAINTENANCE');
  assert.equal(result.ok, false);
  assert.equal(storage.entities.get(LEASE).size, 0);
  const evidence = h.ledger.find((event) => event.event === 'bootstrap-write-error');
  assert.deepEqual(evidence, {
    event: 'bootstrap-write-error',
    category: 'validation',
    entity: 'lease',
  });
  assert.doesNotMatch(JSON.stringify(h.ledger), /sensitive native details/);
});
