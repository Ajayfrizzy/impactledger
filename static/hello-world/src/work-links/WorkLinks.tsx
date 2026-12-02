import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { DecisionApiError } from '../decisions/api';
import { workLinkApi } from './api';
import { RelationshipEvidence } from './RelationshipEvidence';
import type { RelationshipIntent, WorkLinkView } from './types';

const INTENT_LABELS: Record<RelationshipIntent, string> = {
  implements: 'Implements',
  'depends-on': 'Depends on',
  'affected-by': 'Affected by',
};

type LinksState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; values: WorkLinkView[]; nextCursor?: string };

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'ImpactLedger could not complete the request.';
}

function availabilityMessage(link: WorkLinkView) {
  switch (link.workItem.availability) {
    case 'unavailable':
      return 'Jira work-item details are unavailable or not visible to you.';
    case 'provider-unavailable':
      return 'Jira metadata is temporarily unavailable. The durable link is unchanged.';
    case 'stale':
      return 'Jira metadata is stale. Refresh before relying on it.';
    default:
      return undefined;
  }
}

export function WorkLinks({
  decisionId,
  canCreate,
  canRemove,
  mutationsFrozen = false,
  onMutated,
}: {
  decisionId: string;
  canCreate: boolean;
  canRemove: boolean;
  mutationsFrozen?: boolean;
  onMutated?: () => void;
}) {
  const [state, setState] = useState<LinksState>({ state: 'loading' });
  const [showForm, setShowForm] = useState(false);
  const [jiraIssue, setJiraIssue] = useState('');
  const [intent, setIntent] = useState<RelationshipIntent>('implements');
  const [createRequestId, setCreateRequestId] = useState(() => globalThis.crypto.randomUUID());
  const [confirming, setConfirming] = useState<string>();
  const [removeRequestId, setRemoveRequestId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [expandedEvidence, setExpandedEvidence] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const loadRequest = useRef(0);
  const jiraIssueInput = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (cursor?: string) => {
      const request = ++loadRequest.current;
      if (!cursor) setState({ state: 'loading' });
      try {
        const page = await workLinkApi.list(decisionId, cursor);
        if (request !== loadRequest.current) return;
        setState((current) => ({
          state: 'ready',
          values:
            cursor && current.state === 'ready' ? [...current.values, ...page.values] : page.values,
          nextCursor: page.nextCursor,
        }));
      } catch (caught) {
        if (request === loadRequest.current) {
          setState({ state: 'error', message: messageFrom(caught) });
        }
      }
    },
    [decisionId],
  );

  useEffect(() => {
    let active = true;
    const request = ++loadRequest.current;
    void workLinkApi
      .list(decisionId)
      .then((page) => {
        if (active && request === loadRequest.current) {
          setState({ state: 'ready', values: page.values, nextCursor: page.nextCursor });
        }
      })
      .catch((caught: unknown) => {
        if (active && request === loadRequest.current) {
          setState({ state: 'error', message: messageFrom(caught) });
        }
      });
    return () => {
      active = false;
    };
  }, [decisionId]);

  useEffect(() => {
    if (showForm) jiraIssueInput.current?.focus();
  }, [showForm]);

  async function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    setFieldErrors({});
    try {
      const result = await workLinkApi.create({
        decisionId,
        jiraIssue,
        relationshipIntent: intent,
        clientRequestId: createRequestId,
      });
      setShowForm(false);
      setJiraIssue('');
      setCreateRequestId(globalThis.crypto.randomUUID());
      setNotice(result.duplicate ? 'This link was already saved.' : 'Jira work item linked.');
      onMutated?.();
      await load();
    } catch (caught) {
      if (caught instanceof DecisionApiError) setFieldErrors(caught.fieldErrors ?? {});
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  async function removeLink(link: WorkLinkView) {
    if (pending || !removeRequestId) return;
    setPending(true);
    setError(undefined);
    try {
      await workLinkApi.remove({
        decisionId,
        workLinkId: link.link.id,
        expectedVersion: link.link.version,
        clientRequestId: removeRequestId,
      });
      setConfirming(undefined);
      setRemoveRequestId(undefined);
      setNotice('Jira work-item link removed.');
      onMutated?.();
      await load();
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="work-links" aria-labelledby="work-links-heading">
      <div className="section-heading">
        <div>
          <h3 id="work-links-heading">Linked Jira work items</h3>
          <p>Explicit links are confirmed; Jira metadata is permission-checked for each viewer.</p>
        </div>
        {canCreate && (
          <button
            className="button button--secondary"
            type="button"
            onClick={() => {
              setShowForm((visible) => !visible);
              setCreateRequestId(globalThis.crypto.randomUUID());
              setError(undefined);
            }}
          >
            {showForm ? 'Cancel linking' : 'Add Jira link'}
          </button>
        )}
      </div>

      {mutationsFrozen && (
        <p className="inline-state">
          Link changes are frozen while the deletion request is under review.
        </p>
      )}

      {notice && (
        <div className="banner banner--success" role="status">
          {notice}
          <button
            type="button"
            aria-label="Dismiss link notification"
            onClick={() => setNotice(undefined)}
          >
            ×
          </button>
        </div>
      )}
      {error && (
        <div className="banner banner--error" role="alert">
          {error}
        </div>
      )}

      {showForm && (
        <form className="link-form" onSubmit={addLink} noValidate>
          <div className="field">
            <label htmlFor="jira-work-item">Jira work-item key or ID</label>
            <input
              ref={jiraIssueInput}
              id="jira-work-item"
              value={jiraIssue}
              placeholder="IMP-123"
              required
              aria-invalid={Boolean(fieldErrors.jiraIssue)}
              aria-describedby={fieldErrors.jiraIssue ? 'jira-work-item-error' : undefined}
              onChange={(event) => {
                setJiraIssue(event.target.value.toUpperCase());
                setCreateRequestId(globalThis.crypto.randomUUID());
              }}
            />
            {fieldErrors.jiraIssue && (
              <p className="field-error" id="jira-work-item-error">
                {fieldErrors.jiraIssue}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="relationship-intent">Relationship</label>
            <select
              id="relationship-intent"
              value={intent}
              onChange={(event) => {
                setIntent(event.target.value as RelationshipIntent);
                setCreateRequestId(globalThis.crypto.randomUUID());
              }}
            >
              {Object.entries(INTENT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <button className="button button--primary" type="submit" disabled={pending}>
            {pending ? 'Linking…' : 'Link work item'}
          </button>
        </form>
      )}

      {state.state === 'loading' && (
        <p className="inline-state" role="status">
          Loading Jira links…
        </p>
      )}
      {state.state === 'error' && (
        <div className="inline-state inline-state--error" role="alert">
          <p>{state.message}</p>
          <button className="button button--secondary" type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}
      {state.state === 'ready' && state.values.length === 0 && (
        <p className="inline-state">No Jira work items are linked to this decision.</p>
      )}
      {state.state === 'ready' && state.values.length > 0 && (
        <ul className="work-link-list">
          {state.values.map((link) => {
            const unavailable = availabilityMessage(link);
            return (
              <li key={link.link.id}>
                <div className="work-link-heading">
                  <div>
                    <span className="relationship-label">
                      {INTENT_LABELS[link.link.relationshipIntent]}
                    </span>
                    {link.workItem.availability === 'available' ? (
                      <>
                        <strong>{link.workItem.key}</strong>
                        <p>
                          Evidence work-link ID: <code>{link.link.id}</code>
                        </p>
                        <p>{link.workItem.summary}</p>
                        <span>
                          {link.workItem.projectKey} · {link.workItem.statusName}
                        </span>
                      </>
                    ) : (
                      <p>{unavailable}</p>
                    )}
                  </div>
                  {canRemove && (
                    <button
                      className="button button--subtle"
                      type="button"
                      onClick={() => {
                        setConfirming(link.link.id);
                        setRemoveRequestId(globalThis.crypto.randomUUID());
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
                {confirming === link.link.id && (
                  <div
                    className="remove-confirmation"
                    role="group"
                    aria-label="Confirm link removal"
                  >
                    <p>Remove this durable link? Its audit event will be retained.</p>
                    <div className="button-row">
                      <button
                        className="button button--danger"
                        type="button"
                        disabled={pending}
                        onClick={() => void removeLink(link)}
                      >
                        {pending ? 'Removing…' : 'Confirm removal'}
                      </button>
                      <button
                        className="button button--subtle"
                        type="button"
                        onClick={() => {
                          setConfirming(undefined);
                          setRemoveRequestId(undefined);
                        }}
                      >
                        Keep link
                      </button>
                    </div>
                  </div>
                )}
                {link.workItem.availability === 'available' && (
                  <div className="evidence-controls">
                    <button
                      className="button button--subtle"
                      type="button"
                      aria-expanded={expandedEvidence === link.link.id}
                      onClick={() =>
                        setExpandedEvidence((current) =>
                          current === link.link.id ? undefined : link.link.id,
                        )
                      }
                    >
                      {expandedEvidence === link.link.id
                        ? 'Hide Jira relationships'
                        : 'Show Jira relationships'}
                    </button>
                    {expandedEvidence === link.link.id && (
                      <RelationshipEvidence decisionId={decisionId} workLinkId={link.link.id} />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {state.state === 'ready' && state.nextCursor && (
        <button
          className="button button--secondary"
          type="button"
          disabled={pending}
          onClick={() => void load(state.nextCursor)}
        >
          Load more Jira links
        </button>
      )}
    </section>
  );
}
