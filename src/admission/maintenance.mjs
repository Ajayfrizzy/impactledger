import { charge as chargeResource, metric } from './request-scope.mjs';
import { Buffer } from 'node:buffer';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { initializeConsistency } from '../dependencies/consistency.mjs';
import {
  CONTROL,
  LEASE,
  controlKey,
  businessFence,
  hash,
  token,
  canonical,
  condition,
  hex,
  integer,
  exact,
  fail,
} from './hosted-records.mjs';
import { sdkUsage } from './resource-window.mjs';
import { transactionWire } from './scoped-storage.mjs';
// Probe keys are compiled and isolated from both invocation slot keys; caller never chooses them.
export async function runMaintenance({ storage, cap, operation, proof }) {
  const counts = { reads: 0, claims: 0, transactions: 0, bytes: 0 };
  const charge = (kind, value) => {
    counts[kind]++;
    metric(
      { reads: 'businessReads', claims: 'businessClaims', transactions: 'businessTransactions' }[
        kind
      ],
    );
    chargeResource('business', Buffer.byteLength(canonical(value) ?? 'null'));
    counts.bytes += Buffer.byteLength(canonical(value) ?? 'null');
    if (
      counts.reads > 128 ||
      counts.claims > 32 ||
      counts.transactions > 8 ||
      counts.bytes > 8388608
    )
      fail();
  };
  const get = async (key) => {
    await cap.check();
    charge('reads', key);
    const v = await storage.entity(LEASE).get(key);
    sdkUsage(cap.meter, 'read', { entityName: LEASE, key }, v, v === undefined ? 1 : 0);
    const size = v === undefined ? 1024 : Buffer.byteLength(canonical(v));
    counts.bytes += size;
    chargeResource('business', size, 0);
    if (counts.bytes > 8388608) fail();
    return v;
  };
  if (operation === 'initialize-consistency') {
    if (!hex(proof)) fail();
    // The first operation in initializeConsistency is tracked.get, which checks the same
    // authority before its read. A second check immediately before it adds no protected work.
    const tracked = {
      entity: (name) => ({
        get: async (key) => {
          await cap.check();
          charge('reads', key);
          const v = await storage.entity(name).get(key);
          sdkUsage(cap.meter, 'read', { entityName: name, key }, v, v === undefined ? 1 : 0);
          const size = v === undefined ? 1024 : Buffer.byteLength(canonical(v));
          counts.bytes += size;
          chargeResource('business', size, 0);
          return v;
        },
        set: async (key, value, options) => {
          await cap.check();
          charge('claims', value);
          try {
            sdkUsage(cap.meter, 'write', { entityName: name, key, value, ...options });
            return await storage.entity(name).set(key, value, options);
          } catch (error) {
            cap.uncertain = true;
            throw error;
          }
        },
      }),
    };
    const authority = await initializeConsistency(tracked, cap.identity.installationId, {
      quiescentCutover: true,
    });
    await cap.check();
    cap.uncertain = false; // Actual validated authority proves the initializer's supported winning-key result.
    return {
      operation,
      verified: true,
      revision: authority.revision,
      authorityDigest: hash(authority),
      primitiveProof: proof,
      counts,
    };
  }
  const records = [],
    digests = [];
  for (let n = 0; n < 23; n++) {
    const key = `admissionprobe_${hash([cap.identity.binding, n])}`;
    let value = await get(key);
    if (value === undefined) {
      value = {
        schemaVersion: 1,
        binding: cap.identity.binding,
        authority: token(),
        slot: n,
        revision: 1,
        state: 'PROBE',
        generation: 0,
        invocation: 'fixed-fixture-v1',
        token: token(),
        data: canonical({ probe: n }),
      };
      if (n === 21)
        value = {
          ...value,
          binding: hash(['foreign-probe', cap.identity.binding]),
          state: 'FOREIGN',
          invocation: 'fixed-foreign-sentinel-v1',
        };
      if (n === 22) value = { schemaVersion: 0, data: 'fixed-malformed-sentinel-v1' };
      await cap.check();
      charge('claims', value);
      try {
        sdkUsage(cap.meter, 'write', {
          entityName: LEASE,
          key,
          value,
          keyPolicy: 'FAIL_IF_EXISTS',
        });
        await storage.entity(LEASE).set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
      } catch {
        cap.uncertain = true;
      }
      const actual = await get(key);
      if (!actual || canonical(actual) !== canonical(value)) fail();
      cap.uncertain = false;
    }
    if (n === 22) {
      exact(value, ['schemaVersion', 'data']);
      if (value.schemaVersion !== 0 || value.data !== 'fixed-malformed-sentinel-v1') fail();
    } else {
      exact(value, [
        'schemaVersion',
        'binding',
        'authority',
        'slot',
        'revision',
        'state',
        'generation',
        'invocation',
        'token',
        'data',
      ]);
      if (
        value.schemaVersion !== 1 ||
        value.binding !==
          (n === 21 ? hash(['foreign-probe', cap.identity.binding]) : cap.identity.binding) ||
        value.slot !== n ||
        value.state !== (n === 21 ? 'FOREIGN' : 'PROBE') ||
        value.invocation !== (n === 21 ? 'fixed-foreign-sentinel-v1' : 'fixed-fixture-v1') ||
        !hex(value.authority) ||
        !hex(value.token) ||
        !integer(value.revision) ||
        value.revision < 1 ||
        value.revision > 2147483644 ||
        value.generation !== 0 ||
        value.data !== canonical({ probe: n })
      )
        fail();
    }
    records.push({ key, value });
    digests.push({ probe: n, before: hash(value) });
  }
  // An existing actual key must resist a standalone replacement, including malformed proposed bytes.
  for (const n of [21, 22]) {
    const r = records[n];
    await cap.check();
    charge('claims', { schemaVersion: 999 });
    let rejected = false;
    try {
      sdkUsage(cap.meter, 'write', {
        entityName: LEASE,
        key: r.key,
        value: { schemaVersion: 999 },
        keyPolicy: 'FAIL_IF_EXISTS',
      });
      await storage
        .entity(LEASE)
        .set(r.key, { schemaVersion: 999 }, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch {
      rejected = true;
    }
    if (!rejected || canonical(await get(r.key)) !== canonical(r.value)) fail();
  }
  const execute = async (size, invalid = false) => {
    await cap.check();
    const operations = records.slice(0, size).map((r) => ({
      kind: 'set',
      key: r.key,
      value: { ...r.value, revision: r.value.revision + 1 },
      entity: {
        entityName: LEASE,
        conditions: condition(r.value, ['authority', 'token', 'revision', 'state']),
      },
    }));
    if (invalid)
      operations[0].entity.conditions = new Filter().and('schemaVersion', C.equalTo(999));
    operations.push({
      kind: 'check',
      key: controlKey(cap.identity.binding),
      entity: { entityName: CONTROL, conditions: businessFence(cap.control) },
    });
    const wire = transactionWire(operations),
      bytes = Buffer.byteLength(JSON.stringify(wire));
    if (bytes > 524288 || operations.length > 25) fail();
    metric('businessTransactionSets', operations.filter((o) => o.kind === 'set').length);
    metric('businessTransactionChecks', 1);
    charge('transactions', wire);
    const tx = storage.transact();
    for (const o of operations)
      if (o.kind === 'set') tx.set(o.key, o.value, o.entity);
      else tx.check(o.key, o.entity);
    let rejected = false;
    try {
      sdkUsage(cap.meter, 'write', wire);
      await tx.execute();
    } catch {
      rejected = true;
      if (!invalid) cap.uncertain = true;
    }
    for (let n = 0; n < size; n++) {
      const actual = await get(records[n].key),
        expected = invalid ? records[n].value : operations[n].value;
      if (canonical(actual) !== canonical(expected)) fail();
      if (!invalid) records[n].value = expected;
    }
    if (invalid ? !rejected : rejected) fail();
    return { distinctKeys: operations.length, bytes, invalid, rejected };
  };
  const shapes = [await execute(20), await execute(21), await execute(21, true)];
  for (let n = 0; n < records.length; n++) digests[n].after = hash(records[n].value);
  return { operation, verified: true, fixtureVersion: 1, fixtureKeys: 23, shapes, counts, digests };
}
