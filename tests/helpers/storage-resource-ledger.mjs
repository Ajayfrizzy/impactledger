import { Buffer } from 'node:buffer';
import { AsyncLocalStorage } from 'node:async_hooks';
// SDK request-boundary instrumentation. Fake batch members are NOT counted as network calls.
export function instrumentStorageResources(storage) {
  const ledger = {
    requests: 0,
    readRequests: 0,
    roundedReadUnits: 0,
    writeRequests: 0,
    roundedWriteUnits: 0,
    requestBytes: 0,
    responseBytes: 0,
    batches: 0,
    batchMembers: 0,
    singles: 0,
    queries: 0,
    transactions: 0,
    maxInFlight: 0,
    criticalPathRequests: 0,
  };
  const batchContext = new AsyncLocalStorage();
  let inFlight = 0;
  const size = (v) => Buffer.byteLength(JSON.stringify(v) ?? 'null');
  async function call(kind, request, fn) {
    ledger.requests++;
    ledger.requestBytes += size(request);
    inFlight++;
    ledger.maxInFlight = Math.max(ledger.maxInFlight, inFlight);
    // Ordered maximum fixture has one request chain. Overlapping fixture reports an upper bound.
    ledger.criticalPathRequests++;
    let response;
    try {
      response = await fn();
      return response;
    } finally {
      inFlight--;
      const bytes = size(response);
      ledger.responseBytes += bytes;
      const read = ['singles', 'batches', 'queries'].includes(kind);
      ledger[read ? 'readRequests' : 'writeRequests']++;
      ledger[read ? 'roundedReadUnits' : 'roundedWriteUnits'] += Math.max(
        1,
        Math.ceil((size(request) + bytes) / 10000),
      );
    }
  }
  const batch = storage.batchGet.bind(storage);
  storage.batchGet = async (items) => {
    ledger.batches++;
    ledger.batchMembers += items.length;
    return call('batches', items, () => batchContext.run(true, () => batch(items)));
  };
  const entity = storage.entity.bind(storage);
  storage.entity = (name) => {
    const target = entity(name);
    return {
      ...target,
      get: (key) => {
        if (batchContext.getStore()) return target.get(key);
        ledger.singles++;
        return call('singles', { entityName: name, key }, () => target.get(key));
      },
      set: (key, value, options) =>
        call('claims', { entityName: name, key, value, options }, () =>
          target.set(key, value, options),
        ),
      query: () => {
        const q = target.query(),
          index = q.index.bind(q);
        q.index = (...args) => {
          const b = index(...args),
            get = b.getMany.bind(b);
          b.getMany = () => {
            ledger.queries++;
            return call('queries', { entityName: name, index: args }, get);
          };
          return b;
        };
        return q;
      },
    };
  };
  const transact = storage.transact.bind(storage);
  storage.transact = () => {
    const tx = transact(),
      operations = [],
      set = tx.set.bind(tx),
      check = tx.check.bind(tx),
      execute = tx.execute.bind(tx);
    tx.set = (key, value, entity) => {
      operations.push({ key, value, entityName: entity.entityName });
      set(key, value, entity);
      return tx;
    };
    tx.check = (key, entity) => {
      operations.push({ key, entityName: entity.entityName });
      check(key, entity);
      return tx;
    };
    tx.execute = () => {
      ledger.transactions++;
      return call('transactions', operations, execute);
    };
    return tx;
  };
  return ledger;
}
