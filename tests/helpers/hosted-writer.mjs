import { judgingHarness, ordinaryResources } from './judging-admission.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { captureNativeTransactionWire } from './native-transaction-wire.mjs';
import { hostedHarness } from './hosted-admission.mjs';
import { CONTROL, LEASE, canonical } from '../../src/admission/hosted-records.mjs';
// Compile a synthetic test plan from an isolated local preflight, then restore the exact checkpoint.
// This is test setup only: production never discovers or authorizes keys from a business dry run.
export async function exerciseHostedWriter(h, resolver, request, action, judging = false) {
  const snapshot = structuredClone(h.storage.entities),
    queries = new Set(),
    graphSources = new Set();
  if (h.provider?.query) {
    const query = h.provider.query;
    h.provider.query = (...args) => {
      graphSources.add(args[1]);
      return Reflect.apply(query, h.provider, args);
    };
  }
  const entity = h.storage.entity.bind(h.storage);
  h.storage.entity = (name) => {
    const target = entity(name);
    return {
      ...target,
      query() {
        const q = target.query();
        return {
          index(index, options) {
            queries.add(canonical([name, index, options?.partition ?? null]));
            return q.index(index, options);
          },
        };
      },
    };
  };
  const expected = await action(request);
  assert.equal(expected.ok, true, JSON.stringify(expected));
  const keys = Object.fromEntries(
    [...h.storage.entities]
      .filter(([n]) => ![CONTROL, LEASE].includes(n))
      .map(([n, values]) => [n, [...values.keys()]]),
  );
  h.storage.entities = snapshot;
  const runner = (judging ? judgingHarness : hostedHarness)({
    storage: h.storage,
    ...(judging
      ? {
          resources: {
            [resolver]: {
              ...ordinaryResources(),
              sdkRequests: 1024,
              readUnits: 1536,
              readBytes: 8000000,
            },
          },
        }
      : {}),
    scope: {
      roots: keys['impactledger-decision'],
      keys,
      queries: [...queries],
      providers: {
        jiraReferences: ['1', '2', 'IMP-1'],
        projectKeys: [],
        graphSources: [...graphSources],
      },
    },
  });
  if (judging) {
    await runner.bootstrapJudging();
    runner.tick(120000);
  } else await runner.bootstrap();
  const native = captureNativeTransactionWire(h.storage);
  const result = await runner.invoke(
    resolver,
    request.payload,
    (r) => action({ ...r, context: { ...request.context, ...r.context } }),
    request.context.accountId,
  );
  assert.equal(result.ok, true, JSON.stringify({ result, ledger: runner.ledger }));
  const wire = native.captured.find((v) => (v.check ?? []).some((o) => o.entityName === CONTROL));
  assert.ok(wire, 'Actual final SDK transaction carries admission fence');
  const all = [...(wire.set ?? []), ...(wire.check ?? [])];
  assert.equal(all.filter((o) => o.entityName === CONTROL).length, 1);
  assert.equal(new Set(all.map((o) => o.entityName + ':' + o.key)).size, all.length);
  assert.ok(all.length <= 25);
  const bytes = Buffer.byteLength(JSON.stringify(wire));
  assert.ok(bytes <= 524288);
  const ledger = runner.ledger.find((v) => v.resolver === resolver);
  assert.equal(ledger.transactions[0].keys, all.length);
  assert.equal(ledger.transactions[0].bytes, bytes);
  if (judging) runner.tick(60000);
  const replay = await runner.invoke(
    resolver,
    request.payload,
    (r) => action({ ...r, context: { ...request.context, ...r.context } }),
    request.context.accountId,
  );
  assert.equal(replay.ok, true, JSON.stringify(replay));
  return {
    result,
    runner,
    ledger: {
      resolver,
      keys: all.length,
      bytes,
      conditions: all.map((o) => ({
        entity: o.entityName,
        kind: Object.hasOwn(o, 'value') ? 'set' : 'check',
        fields: o.conditions
          ? Object.values(o.conditions)
              .flat()
              .map((c) => c.property)
          : [],
      })),
      resource: ledger,
      replay: { ok: replay.ok, duplicate: replay.data?.duplicate },
    },
    wire,
  };
}

export const exerciseJudgingWriter = (h, resolver, request, action) =>
  exerciseHostedWriter(h, resolver, request, action, true);
