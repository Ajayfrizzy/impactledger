import { invoke } from '@forge/bridge';
import { useEffect, useState } from 'react';

const GET_TEXT_RESOLVER = 'getText';

type BackendStatus =
  | { state: 'checking'; message: string }
  | { state: 'connected'; message: string }
  | { state: 'error'; message: string };

export default function App() {
  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    state: 'checking',
    message: 'Checking resolver…',
  });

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

          if (typeof responseBody !== 'string') {
            throw new Error('The resolver returned an unexpected response.');
          }

          setBackendStatus({
            state: 'connected',
            message: `Connected — ${responseBody}`,
          });
        }
      })
      .catch(() => {
        if (isMounted) {
          setBackendStatus({
            state: 'error',
            message: 'Unavailable — the resolver could not be reached.',
          });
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
        <h1>Application smoke test</h1>
        <p className="summary">
          This panel confirms that the Custom UI frontend loaded inside Jira and can contact
          its Forge resolver.
        </p>

        <dl className="status-list">
          <div className="status-row">
            <dt>Application</dt>
            <dd>ImpactLedger</dd>
          </div>
          <div className="status-row">
            <dt>Frontend</dt>
            <dd>
              <span className="status-indicator status-indicator--ready" aria-hidden="true" />
              Ready
            </dd>
          </div>
          <div className="status-row">
            <dt>Backend resolver</dt>
            <dd role={backendStatus.state === 'error' ? 'alert' : undefined}>
              <span
                className={`status-indicator status-indicator--${backendStatus.state}`}
                aria-hidden="true"
              />
              {backendStatus.message}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
