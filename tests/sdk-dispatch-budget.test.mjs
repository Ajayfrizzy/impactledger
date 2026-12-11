import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runRequest } from '../src/admission/request-scope.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { canonical } from '../src/admission/hosted-records.mjs';
import { emptyResources, meteredSdkRead, sdkUsage } from '../src/admission/resource-window.mjs';

const entity = 'impactledger-decision';
function setup(limit) {
  let dispatched = 0;
  const query = {
    index() {
      return this;
    },
    limit() {
      return this;
    },
    async getMany() {
      dispatched++;
      return { results: [] };
    },
  };
  const storage = scopeStorage({ entity: () => ({ query: () => query }) });
  const capability = {
    resolver: 'listDecisions',
    finished: false,
    sealed: false,
    inFlight: 0,
    scope: { queries: [canonical([entity, 'all', null])], keys: {} },
    limits: { bytes: 100000, operations: 1000 },
    meter: {
      control: 0,
      business: 0,
      phases: 0,
      projection: 0,
      bytes: 0,
      usage: emptyResources(),
      resourceReservation: {
        ...emptyResources(),
        sdkRequests: limit,
        readBytes: 100000,
        readUnits: 1000,
      },
      detail: { businessQueries: 0, businessRawRows: 0 },
    },
    check: async () => {},
  };
  const run = () =>
    runRequest(capability, () => storage.entity(entity).query().index('all').limit(1).getMany());
  return { capability, run, dispatched: () => dispatched };
}

test('actual scoped query refuses before SDK dispatch when SDK allowance is exhausted', async () => {
  const h = setup(1);
  await h.run();
  await assert.rejects(h.run());
  assert.equal(h.dispatched(), 1);
});

test('concurrent reads cannot spend the same SDK attempt; failed outcome retains liability', async () => {
  const m = {
    usage: emptyResources(),
    resourceReservation: { ...emptyResources(), sdkRequests: 1, readBytes: 1000, readUnits: 100 },
  };
  let complete,
    calls = 0;
  const first = meteredSdkRead(m, {}, () => {
    calls++;
    return new Promise((resolve) => {
      complete = resolve;
    });
  });
  await assert.rejects(
    meteredSdkRead(m, {}, () => {
      calls++;
    }),
  );
  complete({});
  await first;
  assert.equal(calls, 1);
  const failed = {
    usage: emptyResources(),
    resourceReservation: { ...emptyResources(), sdkRequests: 1, readBytes: 1000, readUnits: 100 },
  };
  await assert.rejects(
    meteredSdkRead(failed, {}, () => {
      throw Error('unknown');
    }),
  );
  await assert.rejects(
    meteredSdkRead(failed, {}, () => {
      calls++;
    }),
  );
  assert.equal(calls, 1);
});

test('pending reads are considered before dispatching a separately metered write', async () => {
  const m = {
    usage: emptyResources(),
    resourceReservation: { ...emptyResources(), sdkRequests: 1, readBytes: 1000, readUnits: 100 },
  };
  let release;
  const read = meteredSdkRead(m, {}, () => new Promise((resolve) => (release = resolve)));
  assert.throws(() => sdkUsage(m, 'write', {}));
  release({});
  await assert.rejects(read);
});

test('malformed result accounting retains the SDK attempt', async () => {
  const m = {
    usage: emptyResources(),
    resourceReservation: { ...emptyResources(), sdkRequests: 1, readBytes: 1000, readUnits: 100 },
  };
  await assert.rejects(
    meteredSdkRead(
      m,
      {},
      async () => ({}),
      () => {
        throw Error('malformed response');
      },
    ),
  );
  await assert.rejects(meteredSdkRead(m, {}, async () => ({})));
});
