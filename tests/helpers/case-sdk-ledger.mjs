// Independent instrumentation at the SDK-facing adapter boundary. Local fake only, no hosted calls.
export function instrumentCaseSdk(storage) {
  const ledger = {
    gets: 0,
    pages: 0,
    rawRows: 0,
    claimAttempts: 0,
    transactions: 0,
    transactionSets: 0,
    transactionChecks: 0,
  };
  const entity = storage.entity.bind(storage);
  storage.entity = (name) => {
    const api = entity(name),
      get = api.get,
      set = api.set,
      query = api.query;
    api.get = async (key) => {
      ledger.gets++;
      const value = await get(key);
      if (value !== undefined) ledger.rawRows++;
      return value;
    };
    api.set = (...args) => {
      ledger.claimAttempts++;
      return set(...args);
    };
    api.query = (...args) => {
      const q = query(...args),
        index = q.index;
      q.index = (...values) => {
        const b = index(...values),
          getMany = b.getMany;
        b.getMany = async () => {
          ledger.pages++;
          const page = await getMany();
          ledger.rawRows += page.results.length;
          return page;
        };
        return b;
      };
      return q;
    };
    return api;
  };
  const transact = storage.transact.bind(storage);
  storage.transact = () => {
    const b = transact(),
      set = b.set,
      check = b.check,
      execute = b.execute;
    b.set = (...args) => {
      ledger.transactionSets++;
      return set(...args);
    };
    b.check = (...args) => {
      ledger.transactionChecks++;
      return check(...args);
    };
    b.execute = () => {
      ledger.transactions++;
      return execute();
    };
    return b;
  };
  return ledger;
}
