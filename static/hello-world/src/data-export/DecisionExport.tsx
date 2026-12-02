import { PortabilityDisclosure } from '../commitments/PortabilityDisclosure';
import { useEffect, useRef, useState } from 'react';

import { exportDecisionData } from './api';
import type { DecisionDataExport } from './types';

type ExportState =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; value: DecisionDataExport }
  | { state: 'error'; message: string }
  | { state: 'download-error'; message: string; value: DecisionDataExport };

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'ImpactLedger could not prepare the export.';
}

function safeFilenameId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
}

function downloadJsonExport(value: DecisionDataExport) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    anchor.href = url;
    anchor.download = `impactledger-${safeFilenameId(value.scope.decisionId)}.json`;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}

export function DecisionExport({ decisionId }: { decisionId: string }) {
  return <SelectedDecisionExport key={decisionId} decisionId={decisionId} />;
}

function SelectedDecisionExport({ decisionId }: { decisionId: string }) {
  const [state, setState] = useState<ExportState>({ state: 'idle' });
  const requestSequence = useRef(0);

  useEffect(() => {
    return () => {
      requestSequence.current += 1;
    };
  }, []);

  async function prepareExport() {
    const request = ++requestSequence.current;
    setState({ state: 'loading' });
    try {
      const value = await exportDecisionData(decisionId);
      if (request !== requestSequence.current) return;
      try {
        downloadJsonExport(value);
        setState({ state: 'ready', value });
      } catch (error) {
        setState({ state: 'download-error', message: messageFrom(error), value });
      }
    } catch (error) {
      if (request === requestSequence.current) {
        setState({ state: 'error', message: messageFrom(error) });
      }
    }
  }

  function retryDownload(value: DecisionDataExport) {
    try {
      downloadJsonExport(value);
      setState({ state: 'ready', value });
    } catch (error) {
      setState({ state: 'download-error', message: messageFrom(error), value });
    }
  }

  const value =
    state.state === 'ready' || state.state === 'download-error' ? state.value : undefined;
  return (
    <section className="decision-export" aria-labelledby="decision-export-heading">
      <div className="section-heading">
        <div>
          <h3 id="decision-export-heading">Export decision data</h3>
          <p>
            Download a JSON copy of this decision, permitted audit history, and permission-checked
            explicit Jira links.
          </p>
        </div>
        <button
          className="button button--secondary"
          type="button"
          disabled={state.state === 'loading'}
          onClick={() => void prepareExport()}
        >
          {state.state === 'loading' ? 'Preparing…' : value ? 'Refresh export' : 'Download JSON'}
        </button>
      </div>

      <PortabilityDisclosure />
      <ul className="export-scope-list">
        <li>Stored decision content and lifecycle metadata</li>
        <li>Bounded audit history</li>
        <li>Explicit links only when Jira visibility is currently verified</li>
      </ul>
      <p className="export-warning">
        Mutation receipts, reservation secrets, Jira relationship evidence, and organization-wide
        data are excluded. Downloaded files are no longer protected by Forge access controls.
      </p>

      {state.state === 'loading' && (
        <p className="inline-state" role="status">
          Preparing a bounded, permission-checked export…
        </p>
      )}
      {state.state === 'error' && (
        <div className="inline-state inline-state--error" role="alert">
          <p>{state.message}</p>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void prepareExport()}
          >
            Try again
          </button>
        </div>
      )}
      {state.state === 'download-error' && (
        <div className="inline-state inline-state--error" role="alert">
          <p>The export was prepared, but the browser could not download it. {state.message}</p>
          <button
            className="button button--secondary"
            type="button"
            onClick={() => retryDownload(state.value)}
          >
            Retry download
          </button>
        </div>
      )}
      {state.state === 'ready' && (
        <div className="export-result" role="status">
          <strong>JSON export downloaded.</strong>
          <span>
            {state.value.completeness.returned.auditEvents} audit events ·{' '}
            {state.value.completeness.returned.workLinks} work-link records
          </span>
          <span>
            Coverage: {state.value.completeness.coverage.replace('-', ' ')}. This is a best-effort,
            non-transactional snapshot.
          </span>
          {state.value.completeness.omitted.unavailableWorkLinks > 0 && (
            <span>
              Some Jira-linked details were omitted because they were unavailable or not visible to
              your account.
            </span>
          )}
          {state.value.completeness.omitted.providerUnavailableWorkLinks > 0 && (
            <span>
              Some Jira-linked details were omitted because their visibility could not be verified.
            </span>
          )}
          <button
            className="button button--link"
            type="button"
            onClick={() => retryDownload(state.value)}
          >
            Download this JSON again
          </button>
        </div>
      )}
    </section>
  );
}
