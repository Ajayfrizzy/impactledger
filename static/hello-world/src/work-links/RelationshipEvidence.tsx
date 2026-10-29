import { useCallback, useEffect, useState } from 'react';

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

function unavailableMessage(availability: string) {
  if (availability === 'permission-filtered') {
    return 'A related Jira item is hidden by your current permissions.';
  }
  if (availability === 'missing') {
    return 'A related Jira item is missing or no longer visible.';
  }
  return 'A related Jira item could not be verified. Retry before relying on this evidence.';
}

export function RelationshipEvidence({
  decisionId,
  workLinkId,
}: {
  decisionId: string;
  workLinkId: string;
}) {
  const [state, setState] = useState<EvidenceState>({ state: 'loading' });

  const load = useCallback(
    async (cursor?: string) => {
      if (!cursor) setState({ state: 'loading' });
      try {
        const page = await workLinkApi.listEvidence(decisionId, workLinkId, cursor);
        setState((current) => ({
          state: 'ready',
          values:
            cursor && current.state === 'ready' ? [...current.values, ...page.values] : page.values,
          nextCursor: page.nextCursor,
          partial: page.partial || (current.state === 'ready' && current.partial),
        }));
      } catch (error) {
        setState({ state: 'error', message: messageFrom(error) });
      }
    },
    [decisionId, workLinkId],
  );

  useEffect(() => {
    let active = true;
    void workLinkApi
      .listEvidence(decisionId, workLinkId)
      .then((page) => {
        if (active) {
          setState({
            state: 'ready',
            values: page.values,
            nextCursor: page.nextCursor,
            partial: page.partial,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) setState({ state: 'error', message: messageFrom(error) });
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
              {relationship.availability === 'available' && relationship.target ? (
                <p>
                  {relationship.label} <strong>{relationship.target.key}</strong> —{' '}
                  {relationship.target.summary}
                </p>
              ) : (
                <p>{unavailableMessage(relationship.availability)}</p>
              )}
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
          onClick={() => void load(state.nextCursor)}
        >
          Load more relationships
        </button>
      )}
    </div>
  );
}
