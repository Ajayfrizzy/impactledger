import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { KvsImpl } from '@forge/kvs/out/kvs.js';
import { StorageApi } from '@forge/kvs/out/storage-api.js';
const requests = [],
  items = [
    { entityName: 'impactledger-admission-control', key: 'synthetic-control' },
    { entityName: 'impactledger-admission-lease', key: 'synthetic-lease' },
  ];
const result = {
  successfulKeys: [{ ...items[1], value: { synthetic: true } }],
  failedKeys: [{ ...items[0], error: { code: 'KEY_NOT_FOUND', message: 'Synthetic missing key' } }],
};
const sdk = new KvsImpl(
  new StorageApi(async (path, options) => {
    requests.push({ path, body: JSON.parse(options.body) });
    return new globalThis.Response(JSON.stringify(result), { status: 200 });
  }),
);
assert.deepEqual(await sdk.batchGet(items), result);
assert.equal(requests.length, 1);
assert.equal(requests[0].path, '/api/v1/batch/get');
assert.deepEqual(requests[0].body, items);
await writeFile(
  'docs/archive/reports/evidence/R-G03C/installed-native-batch-capture.json',
  JSON.stringify(
    { scope: 'Installed SDK against local response sink;no HTTP/provider call', requests, result },
    null,
    2,
  ) + '\n',
);
console.log(
  'PASS installed KVS2.1.1 mixed-entity batch payload,unordered/partial response and API path',
);
