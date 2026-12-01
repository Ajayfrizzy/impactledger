import { TransactionBuilderImpl } from '@forge/kvs/out/transaction-api.js';

// Execute the installed SDK's request builder against a local capture sink, then the existing
// atomic storage fake. The sink performs no HTTP request and makes no hosted atomicity claim.
export function captureNativeTransactionWire(storage) {
  const transact = storage.transact.bind(storage);
  const captured = [];
  storage.transact = () => {
    const fake = transact();
    const native = new TransactionBuilderImpl({ transact: async (wire) => captured.push(wire) });
    const dual = {
      set(...args) {
        native.set(...args);
        fake.set(...args);
        return dual;
      },
      check(...args) {
        native.check(...args);
        fake.check(...args);
        return dual;
      },
      async execute() {
        await native.execute();
        return fake.execute();
      },
    };
    return dual;
  };
  return { captured };
}
