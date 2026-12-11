import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('ImpactLedger could not find its root element.');
}

const root = createRoot(rootElement);
root.render(
  <main>
    <p role="status">Loading ImpactLedger…</p>
  </main>,
);

// Forge bridge initialization can fail while modules load, before a React error boundary exists.
// Keep this entry independent of the bridge so users get a safe message instead of a blank page.
void import('./App')
  .then(({ default: App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  })
  .catch(() => {
    root.render(
      <main>
        <p role="alert">
          ImpactLedger could not start. Open it from Jira and try again, or contact your site
          administrator.
        </p>
      </main>,
    );
  });
