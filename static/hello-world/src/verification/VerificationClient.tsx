import { useState } from 'react';
import {
  createVerificationClient,
  PRODUCT_SCENARIOS,
  type OperatorAction,
  type Scenario,
  type Receipt,
} from './client';
const OPERATIONS: OperatorAction[] = [
  'inspect',
  'close',
  'enter-maintenance',
  'verify-supported-primitives',
  'initialize-consistency',
  'admit-test',
];
export function VerificationClient() {
  const [client] = useState(createVerificationClient);
  const [pending, setPending] = useState(false);
  const [receipts, setReceipts] = useState<string[]>([]);
  const step = async (label: string, fn: () => Promise<Receipt>) => {
    setPending(true);
    try {
      const r = await fn();
      setReceipts((v) => [...v, `${label}: ${r.status}${r.code ? ` (${r.code})` : ''}`]);
    } catch {
      setReceipts((v) => [...v, `${label}: ERROR`]);
    } finally {
      setPending(false);
    }
  };
  return (
    <main className="app-shell">
      <h1>Hosted verification client</h1>
      <p>
        Manual verification for a separately reviewed fixture plan. This client does not grant
        access.
      </p>
      <section aria-label="Operator steps">
        {OPERATIONS.map((action) => (
          <button
            type="button"
            key={action}
            disabled={pending}
            onClick={() => void step(action, () => client.operator(action))}
          >
            {action}
          </button>
        ))}
      </section>
      <section aria-label="Product scenarios">
        {(Object.keys(PRODUCT_SCENARIOS) as Scenario[]).map((name) => (
          <button
            type="button"
            key={name}
            disabled={pending}
            onClick={() => void step(name, () => client.product(name))}
          >
            {name}
          </button>
        ))}
      </section>
      <section aria-label="Provider-candidate case workflow">
        {(
          [
            'Read fixture history',
            'Observe Graph candidate',
            'Create Graph-derived case',
            'Refresh case evidence',
            'Assess fixture case',
            'Read case consequences',
          ] as const
        ).map((name) => (
          <button
            type="button"
            key={name}
            disabled={pending}
            onClick={() => void step(name, () => client.workflow(name))}
          >
            {name}
          </button>
        ))}
      </section>
      <ol aria-live="polite">
        {receipts.map((v, n) => (
          <li key={n}>{v}</li>
        ))}
      </ol>
    </main>
  );
}
