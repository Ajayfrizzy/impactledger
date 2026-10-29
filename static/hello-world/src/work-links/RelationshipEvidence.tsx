import { useCallback, useEffect, useRef, useState } from 'react';

import { workLinkApi } from './api';
import type { ObservedRelationshipView } from './types';

type EvidenceState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | {
      state: 'ready';
      values: ObservedRelationshipView[];
      nextCursor?: string;
      partial: boolean;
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
  const [state, setState] = useState<EvidenceState>({ state: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);
  const requestSequence = useRef(0);

  const load = useCallback(
    async (cursor?: string) => {
      const request = ++requestSequence.current;
      if (!cursor) setState({ state: 'loading' });
      else setLoadingMore(true);
      try {
        const page = await workLinkApi.listEvidence(decisionId, workLinkId, cursor);
        if (request !== requestSequence.current) return;
        setState((current) => ({
          state: 'ready',
          values:
            cursor && current.state === 'ready' ? [...current.values, ...page.values] : page.values,
          nextCursor: page.nextCursor,
          partial: page.partial || (current.state === 'ready' && current.partial),
        }));
      } catch (error) {
        if (request === requestSequence.current) {
          setState({ state: 'error', message: messageFrom(error) });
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
            partial: page.partial,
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
      {state.partial && (
        <div className="banner banner--warning" role="status">
          Partial results: one or more relationships could not be displayed or the safety limit was
          reached.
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
      {state.nextCursor && (
        <button
          className="button button--secondary"
          type="button"
          disabled={loadingMore}
          onClick={() => void load(state.nextCursor)}
        >
          {loadingMore ? 'Loading relationships…' : 'Load more relationships'}
        </button>
      )}
    </div>
  );
}
