import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { captureNativeTransactionWire } from './helpers/native-transaction-wire.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KvsImpl } from '@forge/kvs/out/kvs.js';
import { hostedHarness, ROOT, requestId } from './helpers/hosted-admission.mjs';
import {
  CONTROL,
  LEASE,
  controlKey,
  leaseKey,
  canonical,
} from '../src/admission/hosted-records.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { protectService } from '../src/admission/boundary.mjs';

for (const timing of [
  'before-check',
  'between-check-and-read',
  'after-read-before-execute',
  'uninterrupted',
  'equivalent-ack',
  'unknown-ack',
]) {
  test(`R-G03B.1 maintenance completion ${timing}`, async () => {
    const h = hostedHarness();
    assert.equal((await h.open('MAINTENANCE')).ok, true);
    assert.equal((await h.maintenance('verify-supported-primitives')).ok, true);
    assert.equal((await h.maintenance('initialize-consistency')).ok, true);
    const nativeCapture = captureNativeTransactionWire(h.storage);
    const previousCompletionId = JSON.parse(
      h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data,
    ).last.requestId;
    const batch = h.storage.batchGet.bind(h.storage),
      entity = h.storage.entity.bind(h.storage),
      transact = h.storage.transact.bind(h.storage);
    let checks = 0,
      completionRead = false,
      closed,
      fired = false;
    const close = async () => {
      fired = true;
      assert.equal((await h.close()).ok, true);
      closed = await entity(CONTROL).get(controlKey(h.binding));
    };
    h.storage.batchGet = async (items) => {
      const n = ++checks;
      if (n === 4 && timing === 'before-check') await close();
      const value = await batch(items);
      if (n === 4 && timing === 'between-check-and-read') await close();
      return value;
    };
    h.storage.entity = (name) => {
      const target = entity(name);
      return {
        ...target,
        get: async (key) => {
          const value = await target.get(key);
          if (name === CONTROL && checks === 4 && !fired) completionRead = true;
          return value;
        },
      };
    };
    h.storage.transact = () => {
      const tx = transact(),
        set = tx.set.bind(tx),
        execute = tx.execute.bind(tx);
      let completion = false;
      tx.set = (key, value, options) => {
        if (
          options.entityName === CONTROL &&
          JSON.parse(value.data).last?.result?.operation === 'initialize-consistency' &&
          JSON.parse(value.data).last.requestId !== previousCompletionId
        )
          completion = true;
        set(key, value, options);
        return tx;
      };
      tx.execute = async () => {
        if (completion && !fired && timing === 'after-read-before-execute') {
          assert.equal(completionRead, true);
          await close();
        }
        if (completion && timing === 'unknown-ack') throw Error('unknown before acknowledgement');
        const result = await execute();
        if (completion && timing === 'equivalent-ack')
          throw Error('lost committed acknowledgement');
        return result;
      };
      return tx;
    };
    const result = await h.maintenance('initialize-consistency');
    if (timing === 'uninterrupted') {
      const wire = nativeCapture.captured.find(
        (v) =>
          v.set?.some((o) => o.entityName === CONTROL) &&
          v.check?.some((o) => o.entityName === LEASE),
      );
      assert.ok(wire);
      assert.equal(wire.set.length, 1);
      assert.equal(wire.check.length, 1);
      await writeFile(
        'docs/archive/reports/evidence/R-G03C/maintenance-completion-native-ledger.json',
        JSON.stringify(
          {
            scope: 'Installed SDK capture/local synthetic only',
            requests: nativeCapture.captured.length,
            publication: {
              distinctKeys: 2,
              bytes: Buffer.byteLength(JSON.stringify(wire)),
              sets: 1,
              checks: 1,
              fields: wire.check.map((o) =>
                Object.values(o.conditions)
                  .flat()
                  .map((f) => f.property),
              ),
            },
          },
          null,
          2,
        ) + '\n',
      );
    }
    assert.equal(result.ok, ['uninterrupted', 'equivalent-ack'].includes(timing));
    if (closed)
      assert.equal(canonical(await entity(CONTROL).get(controlKey(h.binding))), canonical(closed));
    const ls = [0, 1].map((n) => h.storage.entities.get(LEASE).get(leaseKey(h.binding, n)));
    assert.equal(ls.filter((v) => v.state === 'OCCUPIED').length, timing === 'unknown-ack' ? 1 : 0);
  });
}

function read(h) {
  return protectService('decision', {
    getDecision: async () => ({
      ok: true,
      data: await scopeStorage(h.storage).entity('impactledger-decision').get(ROOT),
    }),
  }).getDecision;
}
for (const defect of [
  'metadata-failed',
  'missing-member',
  'duplicate',
  'unexpected',
  'business-failed',
  'malformed',
]) {
  test(`R-G03B.1 batch fails closed on ${defect} with no published data`, async () => {
    const h = hostedHarness();
    await h.bootstrap();
    const batch = h.storage.batchGet.bind(h.storage);
    h.storage.batchGet = async (items) => {
      const r = await batch(items);
      if (!items.some((v) => v.entityName === 'impactledger-decision')) return r;
      if (defect === 'metadata-failed') {
        const v = r.successfulKeys.shift();
        r.failedKeys.push({ ...v, error: { code: 'KEY_NOT_FOUND' } });
      }
      if (defect === 'missing-member') r.successfulKeys.shift();
      if (defect === 'duplicate') r.successfulKeys.push(r.successfulKeys[0]);
      if (defect === 'unexpected')
        r.successfulKeys.push({ entityName: 'foreign', key: 'foreign', value: {} });
      if (defect === 'business-failed')
        r.failedKeys.find((v) => v.entityName === 'impactledger-decision').error.code =
          'TOO_MANY_REQUESTS';
      if (defect === 'malformed') return {};
      return r;
    };
    const result = await h.invoke('getDecision', { decisionId: ROOT }, read(h));
    assert.equal(result.ok, false);
    assert.equal(result.data, undefined);
  });
}
test('R-G03B.1 batch returns unordered associated records through installed SDK interface', async () => {
  const items = [
    { entityName: 'one', key: 'a' },
    { entityName: 'two', key: 'b' },
  ];
  let received;
  const sdk = new KvsImpl({
    batchGet: async (v) => {
      received = v;
      return {
        successfulKeys: [
          { ...v[1], value: 2 },
          { ...v[0], value: 1 },
        ],
        failedKeys: [],
      };
    },
  });
  assert.deepEqual(
    (await sdk.batchGet(items)).successfulKeys.map((v) => v.value),
    [2, 1],
  );
  assert.deepEqual(received, items);
  const h = hostedHarness();
  await h.bootstrap();
  const batch = h.storage.batchGet.bind(h.storage);
  h.storage.batchGet = async (items) => {
    const r = await batch(items);
    r.successfulKeys.reverse();
    return r;
  };
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, read(h))).ok, true);
});
test('R-G03B.1 new checks never reuse prior batch authorization and deadline denies publication', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let reads = 0;
  const batch = h.storage.batchGet.bind(h.storage);
  h.storage.batchGet = async (items) => {
    reads++;
    const r = await batch(items);
    if (items.some((v) => v.entityName === 'impactledger-decision')) h.tick(20000);
    return r;
  };
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, read(h))).ok, false);
  assert.ok(reads >= 3);
});
test('R-G03B.1 maintenance lease replacement prevents completion without overwriting control', async () => {
  const h = hostedHarness();
  await h.open('MAINTENANCE');
  await h.maintenance('verify-supported-primitives');
  await h.maintenance('initialize-consistency');
  const batch = h.storage.batchGet.bind(h.storage);
  let count = 0;
  h.storage.batchGet = async (items) => {
    const r = await batch(items);
    if (++count === 4) {
      const m = h.storage.entities.get(LEASE),
        key = leaseKey(h.binding, 0);
      m.set(key, { ...m.get(key), token: 'f'.repeat(64) });
    }
    return r;
  };
  const id = requestId(999);
  assert.equal(
    (
      await h.op({
        action: 'run-maintenance',
        requestId: id,
        expectedGeneration: await h.generation(),
        operation: 'initialize-consistency',
        fixtureVersion: 1,
      })
    ).ok,
    false,
  );
  const actual = h.storage.entities.get(CONTROL).get(controlKey(h.binding));
  assert.notEqual(JSON.parse(actual.data).last.requestId, id);
  assert.equal(h.ledger.findLast((v) => v.event === 'admitted-invocation').uncertain, true);
});
test('R-G03B.1 reservation latency consumes the same twenty-second invocation deadline', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const transact = h.storage.transact.bind(h.storage);
  let fired = false,
    calls = 0;
  h.storage.transact = () => {
    const tx = transact(),
      execute = tx.execute.bind(tx);
    tx.execute = async () => {
      const result = await execute();
      if (!fired) {
        fired = true;
        h.tick(20000);
      }
      return result;
    };
    return tx;
  };
  assert.equal(
    (
      await h.invoke('getDecision', { decisionId: ROOT }, () => {
        calls++;
        return { ok: true };
      })
    ).ok,
    false,
  );
  assert.equal(calls, 0);
  assert.equal(h.storage.entities.get(LEASE).get(leaseKey(h.binding, 0)).state, 'IDLE');
});
test('R-G03B.1 close after co-read snapshot cannot publish a product result', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const batch = h.storage.batchGet.bind(h.storage);
  let fired = false;
  h.storage.batchGet = async (items) => {
    const result = await batch(items);
    if (!fired && items.some((v) => v.entityName === 'impactledger-decision')) {
      fired = true;
      await h.close();
    }
    return result;
  };
  const result = await h.invoke('getDecision', { decisionId: ROOT }, read(h));
  assert.equal(fired, true);
  assert.equal(result.ok, false);
  assert.equal(result.data, undefined);
});
test('R-G03B.1 final maintenance transaction conditions the exact lease even after its read', async () => {
  const h = hostedHarness();
  await h.open('MAINTENANCE');
  await h.maintenance('verify-supported-primitives');
  await h.maintenance('initialize-consistency');
  const prior = h.storage.entities.get(CONTROL).get(controlKey(h.binding)),
    oldRequest = JSON.parse(prior.data).last.requestId,
    transact = h.storage.transact.bind(h.storage);
  let fenced = false;
  h.storage.transact = () => {
    const tx = transact(),
      set = tx.set.bind(tx),
      check = tx.check.bind(tx),
      execute = tx.execute.bind(tx);
    let completion = false,
      leaseGuard = false;
    tx.set = (key, value, options) => {
      const last = JSON.parse(value.data || 'null')?.last;
      if (
        options.entityName === CONTROL &&
        last?.result?.operation === 'initialize-consistency' &&
        last.requestId !== oldRequest
      )
        completion = true;
      set(key, value, options);
      return tx;
    };
    tx.check = (key, options) => {
      if (options.entityName === LEASE) leaseGuard = true;
      check(key, options);
      return tx;
    };
    tx.execute = async () => {
      if (completion) {
        assert.equal(leaseGuard, true);
        fenced = true;
        const map = h.storage.entities.get(LEASE),
          key = leaseKey(h.binding, 0);
        map.set(key, { ...map.get(key), token: 'e'.repeat(64) });
      }
      return execute();
    };
    return tx;
  };
  assert.equal((await h.maintenance('initialize-consistency')).ok, false);
  assert.equal(fenced, true);
  const actual = h.storage.entities.get(CONTROL).get(controlKey(h.binding));
  assert.equal(JSON.parse(actual.data).last.requestId, oldRequest);
  assert.equal(h.ledger.findLast((v) => v.event === 'admitted-invocation').uncertain, true);
});
