import { invoke } from '@forge/bridge';
import { useEffect, useState } from 'react';

const GET_TEXT_RESOLVER = 'getText';

export default function App() {
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let isMounted = true;

    // Forge Bridge connects this sandboxed Custom UI document to the resolver
    // registered in manifest.yml. The guard prevents a late promise result from
    // updating state after React has unmounted this view.
    void invoke<string>(GET_TEXT_RESOLVER, { example: 'my-invoke-variable' })
      .then((response) => {
        if (isMounted) {
          // Forge Bridge can wrap a response when optional invocation metadata
          // is requested. This call does not request metadata, but normalizing
          // both documented shapes keeps the boundary accurately typed.
          const responseBody =
            typeof response === 'object' && response !== null && 'body' in response
              ? response.body
              : response;
          setMessage(responseBody);
        }
      })
      .catch(() => {
        if (isMounted) {
          setError('ImpactLedger could not load. Please try again.');
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <main className="app-shell">
      <section className="status-card" aria-live="polite">
        <p className="eyebrow">ImpactLedger</p>
        <h1>Forge app foundation</h1>
        {error ? <p role="alert">{error}</p> : <p>{message ?? 'Loading…'}</p>}
      </section>
    </main>
  );
}
