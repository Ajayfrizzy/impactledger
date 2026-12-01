import assert from 'node:assert/strict';
import { instrumentStorageResources } from './storage-resource-ledger.mjs';
import { hostedHarness } from './hosted-admission.mjs';
import { instrumentCaseSdk } from './case-sdk-ledger.mjs';
import { CONTROL, LEASE, canonical } from '../../src/admission/hosted-records.mjs';
export async function exerciseHostedRead(h, resolver, request, action) {
  const keys = new Map(),
    queries = new Set(),
    entity = h.storage.entity.bind(h.storage);
  const add = (name, key) => {
    if (!keys.has(name)) keys.set(name, new Set());
    keys.get(name).add(key);
  };
  h.storage.entity = (name) => {
    const target = entity(name);
    return {
      ...target,
      get: async (key) => {
        add(name, key);
        return target.get(key);
      },
      query() {
        const q = target.query();
        return {
          index(index, options) {
            queries.add(canonical([name, index, options?.partition ?? null]));
            const builder = q.index(index, options),
              get = builder.getMany.bind(builder);
            builder.getMany = async () => {
              const r = await get();
              for (const row of r.results) add(name, row.key);
              return r;
            };
            return builder;
          },
        };
      },
    };
  };
  assert.equal((await action(request)).ok, true);
  const scope = {
    roots: [...keys.get('impactledger-decision')],
    keys: Object.fromEntries(
      [...keys].filter(([n]) => ![CONTROL, LEASE].includes(n)).map(([n, v]) => [n, [...v]]),
    ),
    queries: [...queries],
    providers: { jiraReferences: [], projectKeys: [], graphSources: [] },
  };
  const runner = hostedHarness({ storage: h.storage, scope });
  await runner.bootstrap();
  const sdk = instrumentCaseSdk(h.storage);
  const physical = instrumentStorageResources(h.storage);
  const result = await runner.invoke(
    resolver,
    request.payload,
    (r) => action({ ...r, context: { ...request.context, ...r.context } }),
    request.context.accountId,
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  const resource = runner.ledger.find((v) => v.resolver === resolver);
  assert.equal(
    sdk.gets,
    resource.detail.controlReads +
      resource.detail.businessReads -
      resource.detail.coReadDeduplicated,
  );
  assert.equal(sdk.pages, resource.detail.businessQueries);
  assert.equal(
    sdk.transactions,
    resource.detail.controlTransactions + resource.detail.businessTransactions,
  );
  const singlePhysical = structuredClone(physical);
  const beforeConcurrent = structuredClone(physical);
  let entered, resume;
  const arrived = new Promise((r) => {
    entered = r;
  });
  const held = new Promise((r) => {
    resume = r;
  });
  const first = runner.invoke(
    resolver,
    request.payload,
    async (r) => {
      entered();
      await held;
      return action({ ...r, context: { ...request.context, ...r.context } });
    },
    request.context.accountId,
  );
  await arrived;
  const second = runner.invoke(
    resolver,
    request.payload,
    async (r) => {
      resume();
      return action({ ...r, context: { ...request.context, ...r.context } });
    },
    request.context.accountId,
  );
  const concurrentResults = await Promise.all([first, second]);
  assert.equal(
    concurrentResults.every((r) => r.ok),
    true,
  );
  const concurrentPhysical = Object.fromEntries(
    Object.entries(physical).map(([k, v]) => [
      k,
      ['maxInFlight'].includes(k) ? v : v - beforeConcurrent[k],
    ]),
  );
  assert.ok(
    concurrentPhysical.roundedReadUnits <= 3500,
    'Two maximum fixtures retain500units/minute nominal control-plane headroom',
  );
  return {
    scope:
      'Actual local maximum fixture with synthetic compiled admission;not hosted billing proof',
    business: {
      reads: resource.detail.businessReads,
      queries: resource.detail.businessQueries,
      operations: resource.detail.businessReads + resource.detail.businessQueries,
      rawQueryRows: resource.detail.businessRawRows,
      writes: resource.detail.businessClaims + resource.detail.businessTransactionSets,
    },
    admission: {
      reads: resource.detail.controlReads,
      transactions: resource.detail.controlTransactions,
      transactionSets: resource.detail.controlTransactionSets,
      requests: resource.control,
    },
    storageSdk: structuredClone(sdk),
    physicalSdk: singlePhysical,
    concurrentPhysicalSdk: concurrentPhysical,
    estimate:
      'Conservative ceil((JSON request + response bytes)/10000) per SDK read;not invoice proof',
    resource,
  };
}
