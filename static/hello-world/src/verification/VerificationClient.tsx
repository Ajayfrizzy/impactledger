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
  const [pending, setPending] = useState(0);
  const [receipts, setReceipts] = useState<string[]>([]);
  const step = async (label: string, fn: () => Promise<Receipt>) => {
    setPending((n) => n + 1);
    try {
      const r = await fn();
      const details = r.inspection
        ? ' · ' +
          r.inspection.state +
          ', generation ' +
          r.generation +
          (r.inspection.controlInitialized ? ', initialized control' : ', uninitialized control') +
          ', idle leases ' +
          r.inspection.idleLeases +
          ', missing leases ' +
          r.inspection.missingLeases +
          ', occupied leases ' +
          r.inspection.activeLeases +
          (r.inspection.remaining ? ', remaining ' + r.inspection.remaining : '')
        : '';
      const evidence = r.maintenance ? ' ' + JSON.stringify(r.maintenance) : '';
      setReceipts((v) => [
        ...v,
        `${label}: ${r.status}${r.code ? ` (${r.code})` : ''}${details}${evidence}`,
      ]);
    } catch {
      setReceipts((v) => [...v, `${label}: ERROR`]);
    } finally {
      setPending((n) => n - 1);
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
            disabled={pending > 0 && action !== 'close'}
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
            disabled={pending > 0}
            onClick={() => void step(name, () => client.product(name))}
          >
            {name}
          </button>
        ))}
      </section>
      <section aria-label="Participant scenarios">
        {(
          ['Nominate participant', 'Accept responsibility', 'Check non-manager denial'] as const
        ).map((name) => (
          <button
            type="button"
            key={name}
            disabled={pending > 0}
            onClick={() => void step(name, () => client.participant(name))}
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
            disabled={pending > 0}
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
