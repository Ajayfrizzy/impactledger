import { useCallback, useEffect, useRef, useState } from 'react';

import { workLinkApi } from './api';
import type { EvidenceCoverage, ObservedRelationshipView } from './types';

type EvidenceState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | {
      state: 'ready';
      values: ObservedRelationshipView[];
      nextCursor?: string;
      coverage: EvidenceCoverage;
      pageError?: string;
    };

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'Jira relationship evidence is unavailable.';
}

export function RelationshipEvidence({
  decisionId,
  workLinkId,
}: {
  decisionId: string;
  workLinkId: string;
}) {
  // Scope pending requests and retained pages to one decision/link selection.
  return (
    <SelectedRelationshipEvidence
      key={`${decisionId}:${workLinkId}`}
      decisionId={decisionId}
      workLinkId={workLinkId}
    />
  );
}

function SelectedRelationshipEvidence({
  decisionId,
  workLinkId,
}: {
  decisionId: string;
  workLinkId: string;
}) {
  const [state, setState] = useState<EvidenceState>({ state: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);
  const requestSequence = useRef(0);

  const load = useCallback(
    async (cursor?: string) => {
      const request = ++requestSequence.current;
      if (!cursor) setState({ state: 'loading' });
      else {
        setLoadingMore(true);
        setState((current) =>
          current.state === 'ready' ? { ...current, pageError: undefined } : current,
        );
      }
      try {
        const page = await workLinkApi.listEvidence(decisionId, workLinkId, cursor);
        if (request !== requestSequence.current) return;
        setState((current) => ({
          state: 'ready',
          values:
            cursor && current.state === 'ready'
              ? [
                  ...new Map(
                    [...current.values, ...page.values].map((value) => [value.evidence.id, value]),
                  ).values(),
                ]
              : page.values,
          nextCursor: page.nextCursor,
          coverage: {
            ...page.coverage,
            processingState:
              page.coverage.processingState === 'partial' ||
              (current.state === 'ready' && current.coverage.processingState === 'partial')
                ? 'partial'
                : 'complete',
          },
        }));
      } catch (error) {
        if (request === requestSequence.current) {
          setState((current) =>
            cursor && current.state === 'ready'
              ? { ...current, pageError: messageFrom(error) }
              : { state: 'error', message: messageFrom(error) },
          );
        }
      } finally {
        if (request === requestSequence.current) setLoadingMore(false);
      }
    },
    [decisionId, workLinkId],
  );

  useEffect(() => {
    let active = true;
    const request = ++requestSequence.current;
    void workLinkApi
      .listEvidence(decisionId, workLinkId)
      .then((page) => {
        if (active && request === requestSequence.current) {
          setState({
            state: 'ready',
            values: page.values,
            nextCursor: page.nextCursor,
            coverage: page.coverage,
          });
        }
      })
      .catch((error: unknown) => {
        if (active && request === requestSequence.current) {
          setState({ state: 'error', message: messageFrom(error) });
        }
      });
    return () => {
      active = false;
      requestSequence.current += 1;
    };
  }, [decisionId, workLinkId]);

  if (state.state === 'loading') {
    return (
      <p className="relationship-state" role="status">
        Loading Jira relationship evidence…
      </p>
    );
  }
  if (state.state === 'error') {
    return (
      <div className="relationship-state relationship-state--error" role="alert">
        <p>{state.message}</p>
        <button className="button button--secondary" type="button" onClick={() => void load()}>
          Retry evidence
        </button>
      </div>
    );
  }

  return (
    <div className="relationship-evidence">
      <h4>Observed Jira relationships</h4>
      <p>
        These labels come from Jira. They may warrant review but do not prove that this decision
        caused the related work.
      </p>
      <div className="assessment-limitation" role="note">
        Results reflect the Jira relationships available to your current account. Jira permissions
        may limit what appears, so the absence of a relationship does not guarantee that none
        exists.
      </div>
      {state.coverage.processingState === 'partial' && (
        <div className="banner banner--warning" role="status">
          Some available relationship evidence could not be fully processed. Results may be
          incomplete.
        </div>
      )}
      {state.values.length === 0 ? (
        <p className="relationship-state">Jira reports no visible issue-link relationships.</p>
      ) : (
        <ul className="relationship-list">
          {state.values.map(({ evidence, relationship }) => (
            <li key={evidence.id}>
              <div className="relationship-label-row">
                <strong>{relationship.typeName}</strong>
                <span>{relationship.direction} label</span>
              </div>
              <p>
                {relationship.label} <strong>{relationship.target.key}</strong> —{' '}
                {relationship.target.summary}
              </p>
              <p className="evidence-provenance">Source: Jira REST issue-link observation</p>
              {evidence.explanation && (
                <p className="evidence-explanation">{evidence.explanation}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {state.pageError && <p role="alert">{state.pageError}</p>}
      {state.nextCursor && (
        <button
          className="button button--secondary"
          type="button"
          disabled={loadingMore}
          onClick={() => void load(state.nextCursor)}
        >
          {loadingMore
            ? 'Loading relationships…'
            : state.pageError
              ? 'Retry evidence'
              : 'Load more relationships'}
        </button>
      )}
    </div>
  );
}
