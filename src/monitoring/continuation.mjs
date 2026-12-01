import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { DecisionError } from '../decisions/errors.mjs';
import {
  LEASE,
  CONTROL,
  canonical,
  hash,
  token,
  controlKey,
  leaseKey,
  businessFence,
  leaseCAS,
} from '../admission/hosted-records.mjs';
import { CONSISTENCY, consistencyIdentity } from '../dependencies/consistency.mjs';
import { sdkUsage } from '../admission/resource-window.mjs';
import { transactionWire } from '../admission/scoped-storage.mjs';
const MAX_NEW = 192,
  MAX_KEYS = 1536,
  MAX_PAGES = 32,
  MAX_AGE = 900000,
  MAX_BYTES = 235000;
const fingerprint = (value) => hash(value === undefined ? ['absent'] : ['record', value]);
const keyFor = (entity, key) => canonical([entity, key]);
const conflict = () => {
  throw new DecisionError(
    'CONFLICT',
    'Monitoring changed or continuation expired. Restart the observation.',
  );
};
// Only key/hash references persist. Fresh values exist in request memory, never in a browser journal.
export async function runMonitoringPage({ storage, cap, request, fn, now }) {
  const input = { ...request.payload };
  delete input.continuation;
  const selected = hash(input),
    actor = hash([cap.identity.binding, cap.identity.actor, cap.resolver]);
  const sign = (value) =>
    createHmac('sha256', cap.control.authority)
      .update(
        canonical([
          cap.identity.binding,
          cap.control.generation,
          cap.control.release,
          cap.control.configurationDigest,
          actor,
          selected,
          value,
        ]),
      )
      .digest('hex');
  let previous, record, state, key;
  await cap.check();
  if (request.payload.continuation !== undefined) {
    let cursor;
    try {
      cursor = JSON.parse(Buffer.from(request.payload.continuation, 'base64url').toString());
    } catch {
      conflict();
    }
    if (
      !Array.isArray(cursor) ||
      cursor.length !== 3 ||
      !/^admissionobservation_[a-f0-9]{64}$/.test(cursor[0]) ||
      !Number.isInteger(cursor[1]) ||
      cursor[2] !== sign(cursor.slice(0, 2))
    )
      conflict();
    key = cursor[0];
    record = await storage.entity(LEASE).get(key);
    sdkUsage(cap.meter, 'read', { entityName: LEASE, key }, record, record === undefined ? 1 : 0);
    if (
      !record ||
      record.state !== 'OBSERVATION' ||
      record.binding !== cap.identity.binding ||
      record.generation !== cap.control.generation ||
      record.invocation !== actor ||
      record.revision !== cursor[1] ||
      record.authority !== sign({ ...record, authority: undefined })
    )
      conflict();
    try {
      state = JSON.parse(record.data);
    } catch {
      conflict();
    }
    if (
      state.selected !== selected ||
      state.status !== 'partial' ||
      !Array.isArray(state.journal) ||
      !Array.isArray(state.queries) ||
      !Number.isSafeInteger(state.createdAt) ||
      now() < state.createdAt ||
      now() - state.createdAt >= MAX_AGE ||
      state.pages >= MAX_PAGES ||
      state.journal.length > MAX_KEYS
    )
      conflict();
    previous = record;
  } else {
    key = 'admissionobservation_' + token();
    state = { selected, createdAt: now(), pages: 0, status: 'partial', journal: [], queries: [] };
    record = {
      schemaVersion: 1,
      binding: cap.identity.binding,
      authority: '',
      slot: 0,
      revision: 0,
      state: 'OBSERVATION',
      generation: cap.control.generation,
      invocation: actor,
      token: token(),
      data: '',
    };
  }
  const journal = new Map(
    state.journal.map(([entity, k, d]) => [keyFor(entity, k), { entity, key: k, digest: d }]),
  );
  if (journal.size !== state.journal.length) conflict();
  const queries = new Map(state.queries),
    cache = new Map(),
    queryChecks = new Map();
  let newlyRead = 0,
    paused = false;
  async function refresh(entries, remember) {
    for (let offset = 0; offset < entries.length; offset += 16) {
      const group = entries.slice(offset, offset + 16),
        items = group.map((v) => ({ entityName: v.entity, key: v.key }));
      await cap.check();
      const result = await storage.batchGet(items);
      sdkUsage(
        cap.meter,
        'read',
        items,
        result,
        result?.failedKeys?.filter((v) => v.error?.code === 'KEY_NOT_FOUND').length ?? 0,
      );
      if (!result || !Array.isArray(result.successfulKeys) || !Array.isArray(result.failedKeys))
        conflict();
      const values = new Map();
      for (const row of [...result.successfulKeys, ...result.failedKeys]) {
        const id = keyFor(row.entityName, row.key),
          expected = group.find((v) => keyFor(v.entity, v.key) === id);
        if (!expected || values.has(id) || ('error' in row && row.error?.code !== 'KEY_NOT_FOUND'))
          conflict();
        const value = 'error' in row ? undefined : row.value;
        if (fingerprint(value) !== expected.digest) conflict();
        values.set(id, value);
      }
      if (values.size !== group.length) conflict();
      if (remember) for (const [id, value] of values) cache.set(id, value);
      cap.meter.business++;
      cap.meter.bytes += Buffer.byteLength(canonical(result));
      cap.meter.detail.businessReads += items.length;
    }
  }
  await refresh([...journal.values()], true);
  cap.observation = Object.freeze({
    has: (entity, k) => cache.has(keyFor(entity, k)),
    replay: (entity, k) => structuredClone(cache.get(keyFor(entity, k))),
    beforeRead() {
      if (newlyRead >= MAX_NEW) {
        paused = true;
        throw new DecisionError('CONFLICT', 'Monitoring page boundary reached.');
      }
      newlyRead++;
    },
    record(entity, k, value) {
      const id = keyFor(entity, k),
        digest = fingerprint(value),
        old = journal.get(id);
      if (old && old.digest !== digest) conflict();
      journal.set(id, { entity, key: k, digest });
      cache.set(id, structuredClone(value));
      if (journal.size > MAX_KEYS) conflict();
    },
    query(plan, result, revalidate) {
      const id = hash(plan),
        digest = hash(result);
      queryChecks.set(id, revalidate);
      if (queries.has(id) && queries.get(id) !== digest) conflict();
      queries.set(id, digest);
      if (queries.size > 32) conflict();
    },
  });
  let result;
  try {
    result = await fn({ ...request, payload: input });
  } finally {
    cap.observation = undefined;
  }
  if (!paused && result?.ok !== true) return result;
  if (!paused) {
    await refresh([...journal.values()], false);
    for (const [id, revalidate] of queryChecks)
      if (hash(await revalidate()) !== queries.get(id)) conflict();
    const fences = [
      keyFor(CONSISTENCY, consistencyIdentity(cap.identity.installationId).key),
      keyFor('impactledger-decision', input.decisionId),
    ]
      .map((id) => journal.get(id))
      .filter(Boolean);
    await refresh(fences, false);
  }
  await cap.check();
  state = {
    ...state,
    pages: state.pages + 1,
    status: paused ? 'partial' : 'complete',
    journal: [...journal.values()].map((v) => [v.entity, v.key, v.digest]),
    queries: [...queries],
  };
  let next = { ...record, revision: record.revision + 1, data: canonical(state) };
  next.authority = sign({ ...next, authority: undefined });
  if (Buffer.byteLength(canonical(next)) > MAX_BYTES) conflict();
  if (!previous) {
    try {
      sdkUsage(cap.meter, 'write', { entityName: LEASE, key, value: next });
      await storage.entity(LEASE).set(key, next, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (error) {
      cap.uncertain = true;
      const actual = await storage.entity(LEASE).get(key);
      sdkUsage(cap.meter, 'read', { entityName: LEASE, key }, actual, actual === undefined ? 1 : 0);
      if (canonical(actual) !== canonical(next)) throw error;
      cap.uncertain = false;
    }
  } else {
    const condition = new Filter()
      .and('revision', C.equalTo(previous.revision))
      .and('token', C.equalTo(previous.token))
      .and('authority', C.equalTo(previous.authority));
    const operations = [
      { kind: 'set', key, value: next, entity: { entityName: LEASE, conditions: condition } },
      {
        kind: 'check',
        key: controlKey(cap.identity.binding),
        entity: { entityName: CONTROL, conditions: businessFence(cap.control) },
      },
      {
        kind: 'check',
        key: leaseKey(cap.identity.binding, cap.lease.slot),
        entity: { entityName: LEASE, conditions: leaseCAS(cap.lease) },
      },
    ];
    const wire = transactionWire(operations);
    if (Buffer.byteLength(JSON.stringify(wire)) > 524288) conflict();
    const tx = storage
      .transact()
      .set(key, next, operations[0].entity)
      .check(operations[1].key, operations[1].entity)
      .check(operations[2].key, operations[2].entity);
    sdkUsage(cap.meter, 'write', wire);
    try {
      await tx.execute();
    } catch (error) {
      cap.uncertain = true;
      const actual = await storage.entity(LEASE).get(key);
      sdkUsage(cap.meter, 'read', { entityName: LEASE, key }, actual, actual === undefined ? 1 : 0);
      if (canonical(actual) !== canonical(next)) throw error;
      cap.uncertain = false;
    }
  }
  await cap.check();
  if (paused) {
    const cursor = Buffer.from(
      JSON.stringify([key, next.revision, sign([key, next.revision])]),
    ).toString('base64url');
    return {
      ok: true,
      data: {
        contractVersion: 1,
        decisionId: input.decisionId,
        decisionVersion: input.expectedDecisionVersion,
        observation: {
          status: 'partial',
          pages: state.pages,
          observedKeys: journal.size,
          continuation: cursor,
        },
        coverage: 'incomplete-observation',
        complete: false,
      },
    };
  }
  return {
    ...result,
    data: {
      ...result.data,
      observation: { status: 'complete', pages: state.pages, observedKeys: journal.size },
    },
  };
}
