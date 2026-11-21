import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';

import { decisionApi, DecisionApiError } from './decisions/api';
import type { Decision, DecisionDetail, DecisionFilters, DecisionStatus } from './decisions/types';
import { DecisionExport } from './data-export/DecisionExport';
import { ImpactAssessmentPanel } from './impact-assessment/ImpactAssessmentPanel';
import { Commitments, MyCommitments } from './commitments/Commitments';
import { WorkLinks } from './work-links/WorkLinks';

const EMPTY_FILTERS: DecisionFilters = { status: '', projectKey: '', ownedByMe: false };
const STATUS_LABELS: Record<DecisionStatus, string> = {
  draft: 'Draft',
  proposed: 'Proposed',
  approved: 'Approved',
  superseded: 'Superseded',
  archived: 'Archived',
};
type ListState =
  | { state: 'loading' }
  | { state: 'error'; message: string; code: string }
  | { state: 'ready'; decisions: Decision[]; nextCursor?: string };

type DetailState =
  | { state: 'closed' }
  | { state: 'loading'; decisionId: string }
  | { state: 'error'; message: string }
  | { state: 'ready'; detail: DecisionDetail };

function newRequestId() {
  return globalThis.crypto.randomUUID();
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'ImpactLedger could not complete the request.';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

interface DecisionFormValues {
  title: string;
  description: string;
  rationale: string;
  projectKey: string;
}

function DecisionForm({
  initial,
  submitLabel,
  pending,
  fieldErrors,
  onSubmit,
  onCancel,
}: {
  initial?: DecisionFormValues;
  submitLabel: string;
  pending: boolean;
  fieldErrors: Record<string, string>;
  onSubmit: (values: DecisionFormValues) => void;
  onCancel?: () => void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<DecisionFormValues>(
    initial ?? { title: '', description: '', rationale: '', projectKey: '' },
  );

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) onSubmit(values);
  }

  return (
    <form className="decision-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${submitLabel}-title`}>Title</label>
        <input
          ref={titleRef}
          id={`${submitLabel}-title`}
          value={values.title}
          maxLength={120}
          required
          aria-describedby={fieldErrors.title ? `${submitLabel}-title-error` : undefined}
          aria-invalid={Boolean(fieldErrors.title)}
          onChange={(event) => setValues({ ...values, title: event.target.value })}
        />
        {fieldErrors.title && (
          <p className="field-error" id={`${submitLabel}-title-error`}>
            {fieldErrors.title}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={`${submitLabel}-description`}>Description</label>
        <textarea
          id={`${submitLabel}-description`}
          value={values.description}
          maxLength={5000}
          required
          rows={5}
          aria-describedby={
            fieldErrors.description ? `${submitLabel}-description-error` : undefined
          }
          aria-invalid={Boolean(fieldErrors.description)}
          onChange={(event) => setValues({ ...values, description: event.target.value })}
        />
        {fieldErrors.description && (
          <p className="field-error" id={`${submitLabel}-description-error`}>
            {fieldErrors.description}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={`${submitLabel}-rationale`}>Rationale</label>
        <textarea
          id={`${submitLabel}-rationale`}
          value={values.rationale}
          maxLength={5000}
          required
          rows={5}
          aria-describedby={fieldErrors.rationale ? `${submitLabel}-rationale-error` : undefined}
          aria-invalid={Boolean(fieldErrors.rationale)}
          onChange={(event) => setValues({ ...values, rationale: event.target.value })}
        />
        {fieldErrors.rationale && (
          <p className="field-error" id={`${submitLabel}-rationale-error`}>
            {fieldErrors.rationale}
          </p>
        )}
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${submitLabel}-project`}>
            Jira project key <span>(optional)</span>
          </label>
          <input
            id={`${submitLabel}-project`}
            value={values.projectKey}
            maxLength={20}
            placeholder="IMP"
            aria-describedby={fieldErrors.projectKey ? `${submitLabel}-project-error` : undefined}
            aria-invalid={Boolean(fieldErrors.projectKey)}
            onChange={(event) =>
              setValues({ ...values, projectKey: event.target.value.toUpperCase() })
            }
          />
          {fieldErrors.projectKey && (
            <p className="field-error" id={`${submitLabel}-project-error`}>
              {fieldErrors.projectKey}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${submitLabel}-owner`}>Owner</label>
          <input id={`${submitLabel}-owner`} value="Current signed-in user" readOnly />
          <p className="field-hint">Ownership is assigned from your trusted Forge identity.</p>
        </div>
      </div>

      <div className="button-row">
        <button className="button button--primary" type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button className="button button--subtle" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function DecisionList({
  decisions,
  onSelect,
  loadingId,
}: {
  loadingId?: string;
  decisions: Decision[];
  onSelect: (id: string, trigger: HTMLButtonElement) => void;
}) {
  return (
    <div className="decision-list">
      {decisions.map((decision) => (
        <article className="decision-card" key={decision.id}>
          <div className="decision-card__heading">
            <span className={`lozenge lozenge--${decision.status}`}>
              {STATUS_LABELS[decision.status]}
            </span>
            {decision.projectKey && <span className="project-key">{decision.projectKey}</span>}
          </div>
          <h3>{decision.title}</h3>
          <p>{decision.description}</p>
          <div className="decision-card__footer">
            <span>Updated {formatDate(decision.updatedAt)}</span>
            <button
              className="button button--link"
              type="button"
              disabled={loadingId === decision.id}
              onClick={(event) => onSelect(decision.id, event.currentTarget)}
            >
              View details
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

export default function App() {
  const [filters, setFilters] = useState<DecisionFilters>(EMPTY_FILTERS);
  const [listState, setListState] = useState<ListState>({ state: 'loading' });
  const [detailState, setDetailState] = useState<DetailState>({ state: 'closed' });
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string>();
  const [mutationError, setMutationError] = useState<string>();
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const createButton = useRef<HTMLButtonElement>(null);
  const createOpener = useRef<HTMLButtonElement | null>(null);
  const detailOpener = useRef<HTMLButtonElement | null>(null);
  const register = useRef<HTMLDivElement>(null);
  const listLoading = useRef<HTMLDivElement>(null);
  const listError = useRef<HTMLDivElement>(null);
  const noticeTarget = useRef<HTMLDivElement>(null);
  const noticeFocusSource = useRef<HTMLElement | null>(null);
  const listFocus = useRef<{ source: HTMLElement; handoff: HTMLElement | null } | null>(null);

  function startCreate(event: MouseEvent<HTMLButtonElement>) {
    createOpener.current = event.currentTarget;
    setShowCreate(true);
  }
  function cancelCreate() {
    setShowCreate(false);
    (createOpener.current?.isConnected ? createOpener.current : createButton.current)?.focus();
  }

  // Restore only focus owned by a control that this read removed. Initial reads and a user
  // moving elsewhere never opt in; a loading handoff can then move to the final result/error.
  useEffect(() => {
    const pending = listFocus.current;
    if (!pending) return;
    const active = document.activeElement;
    if (active !== document.body && active !== pending.source && active !== pending.handoff) {
      listFocus.current = null;
      return;
    }
    if (pending.source.isConnected && !pending.handoff) {
      if (listState.state !== 'loading') listFocus.current = null;
      return;
    }
    const target =
      listState.state === 'loading'
        ? listLoading.current
        : listState.state === 'error'
          ? listError.current
          : register.current;
    target?.focus();
    if (listState.state === 'loading') pending.handoff = target;
    else listFocus.current = null;
  }, [listState]);

  // A successful save removes its form. Announce its existing status without stealing focus
  // from a user who left the form while the request was pending. The intent is consumed once.
  useEffect(() => {
    const source = noticeFocusSource.current;
    // Fast fixture/bridge responses can resolve before the previous passive effects run.
    // Do not consume the intent until the form is actually removed and its status is mounted.
    if (!source || source.isConnected || !noticeTarget.current) return;
    noticeFocusSource.current = null;
    if (document.activeElement === document.body) noticeTarget.current.focus();
  });

  const loadDecisions = useCallback(async (activeFilters: DecisionFilters, cursor?: string) => {
    const request = ++listRequest.current;
    if (!cursor) {
      const source = document.activeElement;
      listFocus.current =
        source instanceof HTMLElement && register.current?.contains(source)
          ? { source, handoff: null }
          : null;
      setListState({ state: 'loading' });
    }
    try {
      const page = await decisionApi.list(activeFilters, cursor);
      if (request !== listRequest.current) return;
      setListState((current) => ({
        state: 'ready',
        decisions:
          cursor && current.state === 'ready'
            ? [...current.decisions, ...page.values]
            : page.values,
        nextCursor: page.nextCursor,
      }));
    } catch (error) {
      if (request !== listRequest.current) return;
      setListState({
        state: 'error',
        message: messageFrom(error),
        code: error instanceof DecisionApiError ? error.code : 'CONNECTION_ERROR',
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const request = ++listRequest.current;
    void decisionApi
      .list(EMPTY_FILTERS)
      .then((page) => {
        if (active && request === listRequest.current) {
          setListState({ state: 'ready', decisions: page.values, nextCursor: page.nextCursor });
        }
      })
      .catch((error: unknown) => {
        if (active && request === listRequest.current) {
          setListState({
            state: 'error',
            message: messageFrom(error),
            code: error instanceof DecisionApiError ? error.code : 'CONNECTION_ERROR',
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function openDetail(id: string) {
    const request = ++detailRequest.current;
    setDetailState({ state: 'loading', decisionId: id });
    setShowEdit(false);
    setMutationError(undefined);
    try {
      const detail = await decisionApi.get(id);
      if (request === detailRequest.current) setDetailState({ state: 'ready', detail });
    } catch (error) {
      if (request === detailRequest.current) {
        setDetailState({ state: 'error', message: messageFrom(error) });
      }
    }
  }

  async function createDecision(values: DecisionFormValues) {
    const focusSource = document.activeElement;
    setPending(true);
    setFieldErrors({});
    setMutationError(undefined);
    try {
      const result = await decisionApi.create({ ...values, clientRequestId: newRequestId() });
      noticeFocusSource.current =
        focusSource instanceof HTMLElement && focusSource.closest('.decision-form')
          ? focusSource
          : null;
      setShowCreate(false);
      setNotice(result.duplicate ? 'This request was already saved.' : 'Decision created.');
      await loadDecisions(filters);
      await openDetail(result.decision.id);
    } catch (error) {
      if (error instanceof DecisionApiError) setFieldErrors(error.fieldErrors ?? {});
      setMutationError(messageFrom(error));
    } finally {
      setPending(false);
    }
  }

  async function updateDecision(values: DecisionFormValues) {
    const focusSource = document.activeElement;
    if (detailState.state !== 'ready') return;
    setPending(true);
    setFieldErrors({});
    setMutationError(undefined);
    try {
      const result = await decisionApi.update({
        decisionId: detailState.detail.decision.id,
        expectedVersion: detailState.detail.decision.version,
        patch: values,
        clientRequestId: newRequestId(),
      });
      noticeFocusSource.current =
        focusSource instanceof HTMLElement && focusSource.closest('.decision-form')
          ? focusSource
          : null;
      setShowEdit(false);
      setNotice(result.duplicate ? 'This update was already saved.' : 'Decision updated.');
      await loadDecisions(filters);
      await openDetail(result.decision.id);
    } catch (error) {
      if (error instanceof DecisionApiError) setFieldErrors(error.fieldErrors ?? {});
      setMutationError(messageFrom(error));
    } finally {
      setPending(false);
    }
  }

  async function transition(status: DecisionStatus, successorDecisionId?: string) {
    if (detailState.state !== 'ready') return;
    setPending(true);
    setMutationError(undefined);
    try {
      const result = await decisionApi.transition({
        decisionId: detailState.detail.decision.id,
        expectedVersion: detailState.detail.decision.version,
        status,
        ...(successorDecisionId ? { successorDecisionId } : {}),
        clientRequestId: newRequestId(),
      });
      setNotice(`Decision moved to ${STATUS_LABELS[status]}.`);
      await loadDecisions(filters);
      await openDetail(result.decision.id);
    } catch (error) {
      setMutationError(messageFrom(error));
    } finally {
      setPending(false);
    }
  }

  async function changeDeletionRequest(action: 'request' | 'cancel') {
    if (detailState.state !== 'ready') return;
    setPending(true);
    setMutationError(undefined);
    try {
      const input = {
        decisionId: detailState.detail.decision.id,
        expectedVersion: detailState.detail.decision.version,
        clientRequestId: newRequestId(),
      };
      const result =
        action === 'request'
          ? await decisionApi.requestDeletion(input)
          : await decisionApi.cancelDeletion(input);
      setNotice(
        action === 'request'
          ? 'Deletion request recorded. The decision is frozen pending review.'
          : 'Deletion request cancelled.',
      );
      await loadDecisions(filters);
      await openDetail(result.decision.id);
    } catch (error) {
      setMutationError(messageFrom(error));
    } finally {
      setPending(false);
    }
  }

  async function loadMoreAudit() {
    if (detailState.state !== 'ready' || !detailState.detail.auditNextCursor) return;
    setPending(true);
    setMutationError(undefined);
    try {
      const page = await decisionApi.audit(
        detailState.detail.decision.id,
        detailState.detail.auditNextCursor,
      );
      setDetailState({
        state: 'ready',
        detail: {
          ...detailState.detail,
          auditEvents: [...detailState.detail.auditEvents, ...page.values],
          auditNextCursor: page.nextCursor,
        },
      });
    } catch (error) {
      setMutationError(messageFrom(error));
    } finally {
      setPending(false);
    }
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (listState.state !== 'loading') void loadDecisions(filters);
  }

  return (
    <main className="app-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">ImpactLedger</p>
          <h1>Decision register</h1>
          <p className="summary">
            Capture accountable decisions, their rationale, and lifecycle in one auditable register.
          </p>
        </div>
        <button
          className="button button--primary"
          type="button"
          ref={createButton}
          onClick={(event) => {
            startCreate(event);
            setMutationError(undefined);
          }}
        >
          Create decision
        </button>
      </header>

      {notice && (
        <div className="banner banner--success" role="status" ref={noticeTarget} tabIndex={-1}>
          {notice}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={(event) => {
              if (document.activeElement === event.currentTarget) createButton.current?.focus();
              setNotice(undefined);
            }}
          >
            ×
          </button>
        </div>
      )}

      {showCreate && (
        <section className="panel" aria-labelledby="create-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">New record</p>
              <h2 id="create-heading">Create a decision</h2>
            </div>
          </div>
          {mutationError && (
            <div className="banner banner--error" role="alert">
              {mutationError}
            </div>
          )}
          <DecisionForm
            submitLabel="Create decision"
            pending={pending}
            fieldErrors={fieldErrors}
            onSubmit={createDecision}
            onCancel={cancelCreate}
          />
        </section>
      )}

      <MyCommitments />
      <section className="workspace">
        <div
          className="register-column"
          ref={register}
          tabIndex={-1}
          role="region"
          aria-label="Decision register results"
        >
          <form className="filters" onSubmit={applyFilters} aria-label="Decision filters">
            <div className="field field--compact">
              <label htmlFor="status-filter">Status</label>
              <select
                id="status-filter"
                value={filters.status}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    status: event.target.value as DecisionFilters['status'],
                  })
                }
              >
                <option value="">All statuses</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field field--compact">
              <label htmlFor="project-filter">Project key</label>
              <input
                id="project-filter"
                value={filters.projectKey}
                placeholder="All projects"
                onChange={(event) =>
                  setFilters({ ...filters, projectKey: event.target.value.toUpperCase() })
                }
              />
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={filters.ownedByMe}
                onChange={(event) => setFilters({ ...filters, ownedByMe: event.target.checked })}
              />
              Owned by me
            </label>
            <button
              className="button button--secondary"
              type="submit"
              disabled={listState.state === 'loading'}
            >
              Apply filters
            </button>
          </form>

          {listState.state === 'loading' && (
            <div className="state-panel" role="status" ref={listLoading} tabIndex={-1}>
              <span className="spinner" />
              Loading decisions…
            </div>
          )}
          {listState.state === 'error' && (
            <div
              className="state-panel state-panel--error"
              role="alert"
              ref={listError}
              tabIndex={-1}
            >
              <h2>
                {listState.code === 'STORAGE_UNAVAILABLE'
                  ? 'Decision storage is not enabled'
                  : 'Decisions are unavailable'}
              </h2>
              <p>{listState.message}</p>
              <button
                className="button button--secondary"
                type="button"
                onClick={() => void loadDecisions(filters)}
              >
                Try again
              </button>
            </div>
          )}
          {listState.state === 'ready' && listState.decisions.length === 0 && (
            <div className="state-panel">
              <h2>No decisions yet</h2>
              <p>Create the first decision or adjust the active filters.</p>
              <button className="button button--primary" type="button" onClick={startCreate}>
                Create decision
              </button>
            </div>
          )}
          {listState.state === 'ready' && listState.decisions.length > 0 && (
            <>
              <DecisionList
                decisions={listState.decisions}
                loadingId={detailState.state === 'loading' ? detailState.decisionId : undefined}
                onSelect={(id, trigger) => {
                  detailOpener.current = trigger;
                  void openDetail(id);
                }}
              />
              {listState.nextCursor && (
                <button
                  className="button button--secondary load-more"
                  type="button"
                  onClick={() => void loadDecisions(filters, listState.nextCursor)}
                >
                  Load more
                </button>
              )}
            </>
          )}
        </div>

        <aside className="detail-column" aria-label="Decision details">
          {detailState.state === 'closed' && (
            <div className="detail-placeholder">
              <h2>Select a decision</h2>
              <p>Review its rationale, lifecycle, ownership, and audit history.</p>
            </div>
          )}
          {detailState.state === 'loading' && (
            <div className="state-panel" role="status">
              <span className="spinner" />
              Loading decision…
            </div>
          )}
          {detailState.state === 'error' && (
            <div className="state-panel state-panel--error" role="alert">
              <h2>Decision unavailable</h2>
              <p>{detailState.message}</p>
            </div>
          )}
          {detailState.state === 'ready' && (
            <DecisionDetailPanel
              key={`${detailState.detail.decision.id}:${detailState.detail.decision.deletionState ?? 'active'}`}
              detail={detailState.detail}
              showEdit={showEdit}
              pending={pending}
              fieldErrors={fieldErrors}
              mutationError={mutationError}
              onClose={() => {
                detailRequest.current += 1;
                setDetailState({ state: 'closed' });
                (detailOpener.current?.isConnected
                  ? detailOpener.current
                  : register.current
                )?.focus();
              }}
              onStartEdit={() => {
                setShowEdit(true);
                setFieldErrors({});
              }}
              onCancelEdit={() => setShowEdit(false)}
              onUpdate={updateDecision}
              onTransition={(status, successorDecisionId) =>
                void transition(status, successorDecisionId)
              }
              onChangeDeletionRequest={(action) => void changeDeletionRequest(action)}
              onLoadMoreAudit={() => void loadMoreAudit()}
            />
          )}
        </aside>
      </section>
    </main>
  );
}

function DecisionDetailPanel({
  detail,
  showEdit,
  pending,
  fieldErrors,
  mutationError,
  onClose,
  onStartEdit,
  onCancelEdit,
  onUpdate,
  onTransition,
  onChangeDeletionRequest,
  onLoadMoreAudit,
}: {
  detail: DecisionDetail;
  showEdit: boolean;
  pending: boolean;
  fieldErrors: Record<string, string>;
  mutationError?: string;
  onClose: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onUpdate: (values: DecisionFormValues) => void;
  onTransition: (status: DecisionStatus, successorDecisionId?: string) => void;
  onChangeDeletionRequest: (action: 'request' | 'cancel') => void;
  onLoadMoreAudit: () => void;
}) {
  const decision = detail.decision;
  const capabilities = detail.capabilities;
  const [successorDecisionId, setSuccessorDecisionId] = useState('');
  const [confirmDeletionRequest, setConfirmDeletionRequest] = useState(false);
  const deletionPending = decision.deletionState === 'requested';
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreEditFocus = useRef(false);
  useEffect(() => {
    if (!showEdit && restoreEditFocus.current) {
      restoreEditFocus.current = false;
      editButton.current?.focus();
    }
  }, [showEdit]);

  return (
    <section className="detail-panel">
      <div className="detail-heading">
        <div>
          <span className={`lozenge lozenge--${decision.status}`}>
            {STATUS_LABELS[decision.status]}
          </span>
          <h2>{decision.title}</h2>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label="Close decision details"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {mutationError && (
        <div className="banner banner--error" role="alert">
          {mutationError}
        </div>
      )}
      {deletionPending && (
        <div className="banner banner--warning" role="status">
          Deletion requested{' '}
          {decision.deletionRequestedAt ? formatDate(decision.deletionRequestedAt) : ''}. Content
          and links remain stored, but mutations are frozen until review or cancellation.
        </div>
      )}
      {showEdit ? (
        <DecisionForm
          initial={{
            title: decision.title,
            description: decision.description,
            rationale: decision.rationale,
            projectKey: decision.projectKey ?? '',
          }}
          submitLabel="Save changes"
          pending={pending}
          fieldErrors={fieldErrors}
          onSubmit={onUpdate}
          onCancel={() => {
            restoreEditFocus.current = true;
            onCancelEdit();
          }}
        />
      ) : (
        <>
          <dl className="metadata">
            <div>
              <dt>Owner</dt>
              <dd>{decision.ownerAccountId}</dd>
            </div>
            <div>
              <dt>Project</dt>
              <dd>{decision.projectKey ?? 'Site-wide'}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{decision.version}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDate(decision.updatedAt)}</dd>
            </div>
            {decision.supersededByDecisionId && (
              <div>
                <dt>Successor</dt>
                <dd>{decision.supersededByDecisionId}</dd>
              </div>
            )}
          </dl>
          <div className="prose-section">
            <h3>Description</h3>
            <p>{decision.description}</p>
          </div>
          <div className="prose-section">
            <h3>Rationale</h3>
            <p>{decision.rationale}</p>
          </div>
          <div className="button-row">
            {capabilities.canEditDecision && (
              <button
                className="button button--secondary"
                type="button"
                onClick={onStartEdit}
                ref={editButton}
              >
                Edit
              </button>
            )}
            {capabilities.allowedTransitions.includes('superseded') && (
              <div className="field">
                <label htmlFor="successor-decision">Approved successor decision ID</label>
                <input
                  id="successor-decision"
                  value={successorDecisionId}
                  placeholder="decision_…"
                  onChange={(event) => setSuccessorDecisionId(event.target.value.trim())}
                />
              </div>
            )}
            {capabilities.allowedTransitions.map((status) => (
              <button
                className={
                  status === 'archived' ? 'button button--subtle' : 'button button--primary'
                }
                type="button"
                disabled={pending || (status === 'superseded' && !successorDecisionId)}
                key={status}
                onClick={() =>
                  onTransition(status, status === 'superseded' ? successorDecisionId : undefined)
                }
              >
                Move to {STATUS_LABELS[status]}
              </button>
            ))}
          </div>
          <section className="prose-section" aria-labelledby="privacy-controls-heading">
            <h3 id="privacy-controls-heading">Data lifecycle</h3>
            {deletionPending ? (
              <>
                <p>
                  This is a review request, not immediate deletion. Audit and replay-protection
                  records remain intact until an authorized retention decision is available.
                </p>
                {capabilities.canCancelDeletionReview && (
                  <button
                    className="button button--secondary"
                    type="button"
                    disabled={pending}
                    onClick={() => onChangeDeletionRequest('cancel')}
                  >
                    {pending ? 'Cancelling…' : 'Cancel deletion request'}
                  </button>
                )}
              </>
            ) : capabilities.canRequestDeletionReview && confirmDeletionRequest ? (
              <div role="group" aria-label="Confirm decision deletion request">
                <p>
                  Request review of this decision for deletion? The record and links will be frozen,
                  but no data will be erased automatically.
                </p>
                <div className="button-row">
                  <button
                    className="button button--danger"
                    type="button"
                    disabled={pending}
                    onClick={() => onChangeDeletionRequest('request')}
                  >
                    {pending ? 'Requesting…' : 'Confirm deletion request'}
                  </button>
                  <button
                    className="button button--subtle"
                    type="button"
                    onClick={() => setConfirmDeletionRequest(false)}
                  >
                    Keep decision
                  </button>
                </div>
              </div>
            ) : capabilities.canRequestDeletionReview ? (
              <button
                className="button button--subtle"
                type="button"
                onClick={() => setConfirmDeletionRequest(true)}
              >
                Request deletion review
              </button>
            ) : (
              <p className="inline-state">No data-lifecycle changes are available to you.</p>
            )}
          </section>
          {capabilities.canExportDecision && (
            <DecisionExport key={decision.id} decisionId={decision.id} />
          )}
          <Commitments decision={decision} />
          <WorkLinks
            decisionId={decision.id}
            canCreate={capabilities.canCreateWorkLink}
            canRemove={capabilities.canRemoveWorkLink}
            mutationsFrozen={deletionPending}
          />
          <ImpactAssessmentPanel decisionId={decision.id} />
          <section className="audit-section" aria-labelledby="audit-heading">
            <h3 id="audit-heading">Audit history</h3>
            {detail.auditEvents.length === 0 ? (
              <p>No audit events available.</p>
            ) : (
              <ol>
                {detail.auditEvents.map((event) => (
                  <li key={event.id}>
                    <strong>{event.action.replace('decision.', '')}</strong>
                    <span>
                      {event.workLinkVersion
                        ? `Link version ${event.workLinkVersion} · Decision version ${event.decisionVersion}`
                        : `Version ${event.decisionVersion}`}{' '}
                      · {formatDate(event.occurredAt)}
                    </span>
                    <span>Actor {event.actorAccountId}</span>
                  </li>
                ))}
              </ol>
            )}
            {detail.auditNextCursor && (
              <button
                className="button button--secondary"
                type="button"
                disabled={pending}
                onClick={onLoadMoreAudit}
              >
                {pending ? 'Loading…' : 'Load older events'}
              </button>
            )}
          </section>
        </>
      )}
    </section>
  );
}
