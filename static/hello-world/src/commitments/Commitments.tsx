import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { view } from '../bridge';
import { decisionApi, DecisionApiError } from '../decisions/api';
import type { Decision } from '../decisions/types';
import { commitmentApi } from './api';
import { PortabilityDisclosure } from './PortabilityDisclosure';
import { messageFrom, overdue, statusLabel } from './presentation';
import type {
  ActInput,
  Commitment,
  CommitmentAudit,
  CommitmentMutation,
  JiraEvidence,
  Page,
  Participant,
  ParticipationInput,
  Progress,
  Role,
} from './types';

type ActCommand<T = ActInput> = T extends ActInput
  ? Omit<T, keyof import('./types').MutationBase>
  : never;

function useAlive() {
  const current = useRef(0);
  useEffect(() => {
    return () => {
      current.current += 1;
    };
  }, []);
  return current;
}
function useIdentity() {
  const [actor, setActor] = useState<string>();
  useEffect(() => {
    let active = true;
    void view
      .getContext()
      .then((context) => {
        if (active) setActor(context.accountId ?? '');
      })
      .catch(() => {
        if (active) setActor('');
      });
    return () => {
      active = false;
    };
  }, []);
  return actor;
}
function useMutation(onComplete: (value: CommitmentMutation) => Promise<void>) {
  const generationRef = useAlive();
  const busy = useRef(false);
  const retry = useRef<(() => Promise<CommitmentMutation>) | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState<string>();
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);
  async function execute(operation: () => Promise<CommitmentMutation>, explicitRetry = false) {
    if (busy.current || (retry.current && !explicitRetry)) return;
    const request = generationRef.current;
    busy.current = true;
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const result = await operation();
      if (request !== generationRef.current) return;
      retry.current = undefined;
      setNotice(
        result.historical
          ? 'Historical replay: this request was already completed. Refreshing current server state; the historical result does not grant current authority.'
          : 'Change recorded. Refreshing current server state.',
      );
      await onComplete(result);
    } catch (error) {
      if (request !== generationRef.current) return;
      const rejected = error instanceof DecisionApiError && error.code === 'VALIDATION_ERROR';
      retry.current = rejected ? undefined : operation;
      setUncertain(!rejected);
      setError(messageFrom(error));
    } finally {
      if (request === generationRef.current) {
        busy.current = false;
        setPending(false);
      }
    }
  }
  const feedback = (
    <>
      {error && (
        <div className="banner banner--error" role="alert" tabIndex={-1} ref={alertRef}>
          <p>{error}</p>
          {uncertain ? (
            <>
              <p>
                The result may be uncertain or versions may be stale. Your input is retained. No
                mutation is retried automatically. Retry uses the identical request and original
                request ID.
              </p>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (retry.current) void execute(retry.current, true);
                }}
              >
                Retry same request
              </button>
            </>
          ) : (
            <p>
              The request was rejected by validation. Your input is retained; correct it and submit
              explicitly. No automatic retry occurred.
            </p>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </>
  );
  return { run: execute, pending, blocked: pending || (!!error && uncertain), feedback };
}
function LabelledText({
  label,
  value,
  setValue,
  max = 1000,
  required = false,
  multiline = false,
}: {
  label: string;
  value: string;
  setValue: (v: string) => void;
  max?: number;
  required?: boolean;
  multiline?: boolean;
}) {
  return (
    <label className="field">
      {label}
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={max}
          required={required}
          rows={3}
        />
      ) : (
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={max}
          required={required}
        />
      )}
    </label>
  );
}
function Status({ value }: { value: Commitment }) {
  return (
    <>
      <span className={`lozenge lozenge--${value.status}`}>{statusLabel(value)}</span>
      {overdue(value) && <strong> Overdue (UTC day)</strong>}
    </>
  );
}

export function Commitments({
  decision,
  onContextChanged,
  selectedCommitmentId,
}: {
  decision: Decision;
  onContextChanged?: () => void;
  selectedCommitmentId?: string;
}) {
  const [open, setOpen] = useState(Boolean(selectedCommitmentId));
  return (
    <section className="follow-through">
      <h3>Decision follow-through</h3>
      <button
        className="button button--secondary"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close follow-through' : 'Open follow-through'}
      </button>
      {open && (
        <DecisionCommitments
          key={`${decision.id}:${decision.version}:${decision.status}:${decision.deletionState ?? ''}`}
          decision={decision}
          onContextChanged={onContextChanged}
          selectedCommitmentId={selectedCommitmentId}
        />
      )}
    </section>
  );
}
function DecisionCommitments({
  decision,
  onContextChanged,
  selectedCommitmentId,
}: {
  decision: Decision;
  onContextChanged?: () => void;
  selectedCommitmentId?: string;
}) {
  const actor = useIdentity();
  const generationRef = useAlive();
  const [page, setPage] = useState<Page<Commitment>>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | undefined>(selectedCommitmentId);
  const selectionRef = useRef<HTMLButtonElement>(null);
  const [refresh, setRefresh] = useState(0);
  const [directObservation, setDirectObservation] = useState<Commitment>();
  const recordObservation = useCallback((value: Commitment) => {
    setDirectObservation(value);
  }, []);
  const [progress, setProgress] = useState<Progress>();
  const [progressError, setProgressError] = useState<string>();
  const [progressLoading, setProgressLoading] = useState(false);
  const progressGenerationRef = useAlive();
  useEffect(() => {
    const request = ++generationRef.current;
    void commitmentApi
      .list(decision.id)
      .then((value) => {
        if (request === generationRef.current) {
          setPage(value);
          setLoading(false);
        }
      })
      .catch((error) => {
        if (request === generationRef.current) {
          setError(messageFrom(error));
          setLoading(false);
        }
      });
    return () => {
      generationRef.current += 1;
    };
  }, [decision.id, generationRef, refresh]);
  async function load(cursor?: string) {
    const request = ++generationRef.current;
    setLoading(true);
    setError(undefined);
    try {
      const value = await commitmentApi.list(decision.id, cursor);
      if (request === generationRef.current) setPage(value);
    } catch (error) {
      if (request === generationRef.current) setError(messageFrom(error));
    } finally {
      if (request === generationRef.current) setLoading(false);
    }
  }
  async function observe() {
    const request = ++progressGenerationRef.current;
    setProgressLoading(true);
    setProgress(undefined);
    setProgressError(undefined);
    try {
      const value = await commitmentApi.progress(decision.id);
      if (request === progressGenerationRef.current) setProgress(value);
    } catch (error) {
      if (request === progressGenerationRef.current) setProgressError(messageFrom(error));
    } finally {
      if (request === progressGenerationRef.current) setProgressLoading(false);
    }
  }
  const manager = actor === decision.ownerAccountId || actor === decision.createdByAccountId;
  return (
    <>
      <p>
        Authored commitments and history are readable by signed-in installation readers. Project
        association does not make this content private. Server authorization is authoritative.
      </p>
      {!actor && (
        <p role="status">
          {actor === ''
            ? 'Signed-in identity unavailable. Reload to verify your account; mutation controls are unavailable.'
            : 'Verifying signed-in identity; mutation controls are unavailable.'}
        </p>
      )}
      {decision.deletionState && (
        <p role="status">
          Deletion review: commitment mutations are frozen. Authored records remain readable.
        </p>
      )}
      {manager &&
        !decision.deletionState &&
        ['draft', 'proposed', 'approved'].includes(decision.status) && (
          <CreateCommitment
            decision={decision}
            actor={actor!}
            onCreated={async (value) => {
              onContextChanged?.();
              setSelected(value.commitment.id);
              setRefresh((n) => n + 1);
            }}
          />
        )}
      {loading && <p role="status">Loading decision commitments…</p>}
      {error && <p role="alert">{error} Reload to refresh stale or conflicting state.</p>}
      <button type="button" disabled={loading} onClick={() => void load()}>
        Reload commitments
      </button>
      {!loading && page && (
        <>
          <p>One observed index page; index lag may omit recent work.</p>
          {!page.values.length && <p>No commitments observed on this page.</p>}
          <ul>
            {page.values.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={(event) => {
                    selectionRef.current = event.currentTarget;
                    setSelected(c.id);
                  }}
                >
                  {c.title}
                </button>{' '}
                <Status
                  value={
                    directObservation?.id === c.id && directObservation.version > c.version
                      ? directObservation
                      : c
                  }
                />
                {directObservation?.id === c.id && directObservation.version > c.version && (
                  <span> · newer direct observation (index v{c.version})</span>
                )}
              </li>
            ))}
          </ul>
          {page.nextCursor && (
            <button type="button" onClick={() => void load(page.nextCursor)}>
              Next commitment page
            </button>
          )}
        </>
      )}
      <p>
        Enrolled commitments enforce current prerequisites at independent fulfillment. See{' '}
        <a href="#dependency-workspaces-heading">Dependency workspaces</a> for readiness and
        unverified blockers;historical fulfillment is not automatically reopened.
      </p>
      <section aria-label="Observed commitment progress">
        <h4>Observed progress</h4>
        <button type="button" disabled={progressLoading} onClick={() => void observe()}>
          Refresh observed progress
        </button>
        {progressLoading && <p role="status">Observing at most 150 records…</p>}
        {progressError && <p role="alert">{progressError}</p>}
        {progress && (
          <div role="status">
            <p>
              Observed figure:{' '}
              {progress.observedRatio === null
                ? 'No applicable ratio'
                : `${progress.observedRatio}%`}
              . Not a certified completion rate or an exact decision-wide total.
            </p>
            <p>
              {progress.observedCount} observed commitments; {progress.counts.fulfilled} fulfilled;{' '}
              {progress.cancellations.ordinary} ordinary cancellations;{' '}
              {progress.cancellations.unverifiedClosure} closed without independent verification.
            </p>
            <p>
              {progress.pagesRead} pages; observed {progress.observedAt}. Coverage: bounded
              observation. Even an exhausted cursor cannot rule out index lag.
            </p>
            {(progress.truncated || progress.cursorLoop || progress.parentDrift) && (
              <p>
                Incomplete or drifting observation:{' '}
                {progress.truncated ? 'page bound/continuation present. ' : ''}
                {progress.cursorLoop ? 'Repeated cursor; scanning stopped. ' : ''}
                {progress.parentDrift ? 'Parent changed during observation.' : ''} Refresh
                explicitly.
              </p>
            )}
          </div>
        )}
      </section>
      {selected && (
        <CommitmentDetail
          key={selected}
          decisionId={decision.id}
          commitmentId={selected}
          actor={actor}
          onObserved={recordObservation}
          onClose={() => {
            setSelected(undefined);
            selectionRef.current?.focus();
          }}
          onChanged={() => {
            onContextChanged?.();
            void load();
            setProgress(undefined);
            setProgressLoading(false);
            progressGenerationRef.current += 1;
          }}
        />
      )}
    </>
  );
}
function CreateCommitment({
  decision,
  actor,
  onCreated,
}: {
  decision: Decision;
  actor: string;
  onCreated: (v: CommitmentMutation) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [creationEvidence, setCreationEvidence] = useState('');
  const mutation = useMutation(onCreated);
  function submit(e: FormEvent) {
    e.preventDefault();
    const input = {
      decisionId: decision.id,
      expectedDecisionVersion: decision.version,
      clientRequestId: crypto.randomUUID(),
      title,
      assigneeAccountId: actor,
      ...(description.trim() ? { description } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(creationEvidence ? { evidenceWorkLinkId: creationEvidence } : {}),
    };
    void mutation.run(() => commitmentApi.create(input));
  }
  return (
    <section aria-label="Create commitment">
      <h4>Create commitment</h4>
      <PortabilityDisclosure />
      <p>
        Initial assignment proposes yourself; it is not acceptance. Cross-account assignment
        requires a self-offer, manager confirmation and fresh assignee acceptance.
      </p>
      {mutation.feedback}
      <form onSubmit={submit}>
        <fieldset disabled={mutation.blocked}>
          <legend>New commitment scope</legend>
          <LabelledText
            label="Commitment title"
            value={title}
            setValue={setTitle}
            max={200}
            required
          />
          <LabelledText
            label="Commitment description (optional)"
            value={description}
            setValue={setDescription}
            max={4000}
            multiline
          />
          <label className="field">
            Due date (UTC day, optional)
            <input
              type="date"
              min="2000-01-01"
              max="9999-12-31"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </label>
          <LabelledText
            label="Initial evidence work-link ID (optional)"
            value={creationEvidence}
            setValue={setCreationEvidence}
            max={80}
          />
          <p>
            Use an active evidence work-link ID shown in this decision’s Jira links. Selection is a
            reference, never proof of completion.
          </p>
          <button className="button button--primary" type="submit">
            {mutation.pending ? 'Creating…' : 'Create commitment'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}

export function MyCommitments({
  onOpenSource,
}: { onOpenSource?: (decisionId: string, commitmentId: string) => void } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel">
      <h2 id="my-work-heading">My work</h2>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close my work' : 'View my assignments'}
      </button>
      {open && <MyWorkPage onOpenSource={onOpenSource} />}
    </section>
  );
}
function MyWorkPage({
  onOpenSource,
}: {
  onOpenSource?: (decisionId: string, commitmentId: string) => void;
}) {
  const generationRef = useAlive();
  const [page, setPage] = useState<Page<Commitment>>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Commitment>();
  const selectionRef = useRef<HTMLButtonElement>(null);
  const actor = useIdentity();
  useEffect(() => {
    const request = ++generationRef.current;
    void commitmentApi
      .mine()
      .then((value) => {
        if (request === generationRef.current) {
          setPage(value);
          setLoading(false);
        }
      })
      .catch((error) => {
        if (request === generationRef.current) {
          setError(messageFrom(error));
          setLoading(false);
        }
      });
    return () => {
      generationRef.current += 1;
    };
  }, [generationRef]);
  async function load(cursor?: string) {
    const request = ++generationRef.current;
    setLoading(true);
    setError(undefined);
    try {
      const value = await commitmentApi.mine(cursor);
      if (request === generationRef.current) setPage(value);
    } catch (error) {
      if (request === generationRef.current) setError(messageFrom(error));
    } finally {
      if (request === generationRef.current) setLoading(false);
    }
  }
  return (
    <>
      {loading && <p role="status">Loading my assignments…</p>}
      {error && <p role="alert">{error} Your assignments could not be loaded.</p>}
      <button type="button" disabled={loading} onClick={() => void load()}>
        Reload my assignments
      </button>
      {!loading && page && (
        <>
          {!page.values.length && <p>No assignments observed on this page.</p>}
          <p>
            Current-user assignments only; bounded index observation, not an exact global inventory.
          </p>
          <ul>
            {page.values.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={(event) => {
                    selectionRef.current = event.currentTarget;
                    setSelected(c);
                  }}
                >
                  {c.title}
                </button>{' '}
                {onOpenSource && (
                  <button type="button" onClick={() => onOpenSource(c.decisionId, c.id)}>
                    Open decision source
                  </button>
                )}
                <Status value={c} />
              </li>
            ))}
          </ul>
          {page.nextCursor && (
            <button type="button" onClick={() => void load(page.nextCursor)}>
              Next assignment page
            </button>
          )}
        </>
      )}
      {selected && (
        <CommitmentDetail
          key={selected.id}
          decisionId={selected.decisionId}
          commitmentId={selected.id}
          actor={actor}
          onClose={() => {
            setSelected(undefined);
            selectionRef.current?.focus();
          }}
          onChanged={() => void load()}
        />
      )}
    </>
  );
}

function CommitmentDetail({
  decisionId,
  commitmentId,
  actor,
  onClose,
  onChanged,
  onObserved,
}: {
  decisionId: string;
  commitmentId: string;
  actor?: string;
  onClose: () => void;
  onChanged: () => void;
  onObserved?: (value: Commitment) => void;
}) {
  const generationRef = useAlive();
  const [loaded, setLoaded] = useState<{ decision: Decision; commitment: Commitment }>();
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const request = ++generationRef.current;
    void Promise.all([decisionApi.get(decisionId), commitmentApi.get(decisionId, commitmentId)])
      .then(([parent, child]) => {
        if (request === generationRef.current) {
          setLoaded({ decision: parent.decision, commitment: child.commitment });
          onObserved?.(child.commitment);
          setError(undefined);
        }
      })
      .catch((error) => {
        if (request === generationRef.current) setError(messageFrom(error));
      });
    return () => {
      generationRef.current += 1;
    };
  }, [decisionId, commitmentId, generationRef, refresh, onObserved]);
  useLayoutEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);
  return (
    <section
      className="panel"
      aria-label="Commitment details"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <button type="button" onClick={onClose}>
        Close commitment details
      </button>
      {!loaded && !error && <p role="status">Loading commitment details…</p>}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        onClick={() => {
          setLoaded(undefined);
          setRefresh((n) => n + 1);
        }}
      >
        Refresh commitment details
      </button>
      {notice && <p role="status">{notice}</p>}
      {loaded && (
        <>
          <h4 ref={heading} tabIndex={-1}>
            {loaded.commitment.title}
          </h4>
          <CommitmentControls
            key={`${loaded.decision.version}:${loaded.decision.status}:${loaded.decision.deletionState ?? ''}:${loaded.commitment.version}:${actor ?? ''}`}
            decision={loaded.decision}
            commitment={loaded.commitment}
            actor={actor}
            onComplete={async (value) => {
              setNotice(
                value.historical
                  ? 'Historical replay — already completed; refreshing current server state.'
                  : 'Change recorded; refreshing current server state.',
              );
              setRefresh((n) => n + 1);
              onChanged();
            }}
          />
        </>
      )}
    </section>
  );
}

function CommitmentControls({
  decision,
  commitment: c,
  actor,
  onComplete,
}: {
  decision: Decision;
  commitment: Commitment;
  actor?: string;
  onComplete: (value: CommitmentMutation) => Promise<void>;
}) {
  const manager = !!actor && [decision.ownerAccountId, decision.createdByAccountId].includes(actor);
  const active = ['draft', 'proposed', 'approved'].includes(decision.status);
  const frozen = Object.hasOwn(decision, 'deletionState');
  const terminal = ['fulfilled', 'cancelled'].includes(c.status);
  const [participants, setParticipants] = useState<Page<Participant>>();
  const [audit, setAudit] = useState<Page<CommitmentAudit>>();
  const [pageError, setPageError] = useState<string>();
  const [pagePending, setPagePending] = useState(false);
  const generationRef = useAlive();
  const evidenceGenerationRef = useAlive();
  const [evidence, setEvidence] = useState<JiraEvidence>();
  const [evidenceError, setEvidenceError] = useState<string>();
  const [evidencePending, setEvidencePending] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [evidenceId, setEvidenceId] = useState('');
  const [scopeEvidence, setScopeEvidence] = useState('');
  const [removeEvidence, setRemoveEvidence] = useState(false);
  const [title, setTitle] = useState(c.title);
  const [description, setDescription] = useState(c.description ?? '');
  const [dueDate, setDueDate] = useState(c.dueDate ?? '');
  const [role, setRole] = useState<Role>('assignee');
  const [target, setTarget] = useState('');
  function invalidateEvidence() {
    evidenceGenerationRef.current += 1;
    setEvidence(undefined);
    setEvidenceError(undefined);
    setEvidencePending(false);
  }
  const mutation = useMutation(async (value) => {
    invalidateEvidence();
    await onComplete(value);
  });
  useEffect(() => {
    const request = ++generationRef.current;
    void Promise.all([
      commitmentApi.participants(decision.id, c.id),
      commitmentApi.audit(decision.id, c.id),
    ])
      .then(([ps, events]) => {
        if (request === generationRef.current) {
          setParticipants(ps);
          setAudit(events);
        }
      })
      .catch((error) => {
        if (request === generationRef.current) setPageError(messageFrom(error));
      });
    return () => {
      generationRef.current += 1;
      evidenceGenerationRef.current += 1;
    };
  }, [c.id, decision.id, generationRef, evidenceGenerationRef]);
  const base = () => ({
    decisionId: decision.id,
    commitmentId: c.id,
    expectedDecisionVersion: decision.version,
    expectedVersion: c.version,
    clientRequestId: crypto.randomUUID(),
  });
  const find = (account: string | undefined, r: Role) =>
    participants?.values.find((p) => p.accountId === account && p.role === r);
  const own = find(actor, role);
  const assignee = find(actor, 'assignee');
  const reviewer = find(actor, 'reviewer');
  const selected = participants?.values.find((p) => p.id === target);
  const consent = (p: Participant) => ({
    expectedParticipationVersion: p.version,
    expectedConsentCycle: p.consentCycle,
  });
  const boundAssignee =
    actor === c.assigneeAccountId && assignee?.consentCycle === c.assigneeConsentCycle;
  const boundReviewer =
    actor === c.reviewerAccountId &&
    reviewer?.state === 'accepted' &&
    reviewer.consentCycle === c.reviewerConsentCycle;
  const independentReviewerKnown =
    [decision.ownerAccountId, decision.createdByAccountId].some(
      (account) => account !== c.submittedByAccountId,
    ) ||
    !!participants?.values.some(
      (p) =>
        p.role === 'reviewer' &&
        p.accountId === c.reviewerAccountId &&
        p.accountId !== c.submittedByAccountId &&
        p.state === 'accepted' &&
        p.consentCycle === c.reviewerConsentCycle,
    );
  const canReview =
    c.status === 'submitted' && actor !== c.submittedByAccountId && (manager || boundReviewer);
  function act(input: ActCommand) {
    invalidateEvidence();
    const payload = { ...base(), ...input } as ActInput;
    void mutation.run(() => commitmentApi.act(payload));
  }
  function participate(action: ParticipationInput['action'], p?: Participant) {
    invalidateEvidence();
    const participant = p ?? own;
    const common = {
      ...base(),
      role: p?.role ?? role,
      ...(participant
        ? consent(participant)
        : { expectedParticipationVersion: 0, expectedConsentCycle: 0 }),
    };
    const input = {
      ...common,
      action,
      ...(['confirm', 'revoke'].includes(action)
        ? { participantAccountId: participant?.accountId }
        : {}),
      ...(['withdraw', 'revoke'].includes(action) ||
      (action === 'confirm' && participant?.role === 'reviewer' && !!c.reviewerAccountId)
        ? { reason }
        : {}),
    } as ParticipationInput;
    void mutation.run(() => commitmentApi.participate(input));
  }
  async function loadPage(kind: 'participants' | 'audit') {
    const request = ++generationRef.current;
    setPagePending(true);
    setPageError(undefined);
    try {
      if (kind === 'participants') {
        const value = await commitmentApi.participants(decision.id, c.id, participants?.nextCursor);
        if (request === generationRef.current)
          setParticipants((previous) => ({
            values: [
              ...(previous?.values ?? []),
              ...value.values.filter((p) => !previous?.values.some((old) => old.id === p.id)),
            ],
            nextCursor: value.nextCursor,
          }));
      } else {
        const value = await commitmentApi.audit(decision.id, c.id, audit?.nextCursor);
        if (request === generationRef.current) setAudit(value);
      }
    } catch (error) {
      if (request === generationRef.current) setPageError(messageFrom(error));
    } finally {
      if (request === generationRef.current) setPagePending(false);
    }
  }
  async function refreshEvidence() {
    const request = ++evidenceGenerationRef.current;
    setEvidencePending(true);
    setEvidence(undefined);
    setEvidenceError(undefined);
    try {
      const value = await commitmentApi.evidence(decision.id, c.id);
      if (request === evidenceGenerationRef.current) setEvidence(value);
    } catch (error) {
      if (request === evidenceGenerationRef.current) setEvidenceError(messageFrom(error));
    } finally {
      if (request === evidenceGenerationRef.current) setEvidencePending(false);
    }
  }
  return (
    <>
      <Status value={c} />
      <p>{c.description}</p>
      <dl className="metadata">
        <div>
          <dt>Assignee</dt>
          <dd>{c.assigneeAccountId}</dd>
        </div>
        <div>
          <dt>Reviewer nominee</dt>
          <dd>{c.reviewerAccountId ?? 'No independent reviewer nominated'}</dd>
        </div>
        <div>
          <dt>Revision</dt>
          <dd>{c.version}</dd>
        </div>
        <div>
          <dt>Due date (UTC)</dt>
          <dd>{c.dueDate ?? 'None'}</dd>
        </div>
      </dl>
      <p>
        Current authority:{' '}
        {manager
          ? 'decision manager'
          : actor === c.assigneeAccountId
            ? 'current assignee'
            : boundReviewer
              ? 'consenting independent reviewer'
              : 'installation reader'}
        . Consent bindings: assignee {c.assigneeConsentCycle ?? 'renewal required'}, reviewer{' '}
        {c.reviewerConsentCycle ?? 'renewal required'}.
      </p>
      <p>
        Account IDs identify authenticated accounts, not verified employees or Jira project members.
        Manager confirmation is a human assertion. If every manager is unavailable, work remains
        readable; administrative takeover is not supported.
      </p>
      {frozen && (
        <p role="status">
          Deletion review: all new commitment mutations are frozen. Historical content remains
          readable.
        </p>
      )}
      {!active && (
        <p role="status">
          Archived or superseded parent: existing work may be resolved, but no new work, scope
          changes, reassignment or reopening.
        </p>
      )}
      {c.status === 'submitted' && (
        <p role="status">
          {independentReviewerKnown
            ? 'Submitted — independent review pending; not fulfilled.'
            : 'Submitted — independent review unavailable; not fulfilled.'}{' '}
          Nominate a separate consenting reviewer or explicitly close without independent
          verification. Self-review is never available.
        </p>
      )}
      {c.completionNote && <p>Authored completion note: {c.completionNote}</p>}
      {c.lastReason && <p>Authored reason: {c.lastReason}</p>}
      {mutation.feedback}
      <fieldset disabled={mutation.blocked || frozen || !actor}>
        <legend>Commitment actions</legend>
        <LabelledText
          label="Reason (required for decline, reassignment, rejection, cancellation, reopening, withdrawal, revocation and reviewer replacement)"
          value={reason}
          setValue={setReason}
        />
        {boundAssignee && assignee?.state === 'confirmed' && c.status === 'assigned' && (
          <>
            <button type="button" onClick={() => act({ action: 'accept', ...consent(assignee) })}>
              Accept assignment
            </button>
            <button
              type="button"
              disabled={!reason.trim()}
              onClick={() => act({ action: 'decline', reason, ...consent(assignee) })}
            >
              Decline assignment
            </button>
          </>
        )}
        {boundAssignee && assignee?.state === 'accepted' && c.status === 'open' && (
          <>
            <LabelledText
              label="Authored completion note"
              value={note}
              setValue={setNote}
              max={2000}
              multiline
            />
            <LabelledText
              label="Active decision evidence work-link ID (optional; explicit selection)"
              value={evidenceId}
              setValue={setEvidenceId}
              max={80}
            />
            <button
              type="button"
              disabled={!note.trim()}
              onClick={() =>
                act({
                  action: 'submit',
                  completionNote: note,
                  ...consent(assignee),
                  ...(evidenceId ? { evidenceWorkLinkId: evidenceId } : {}),
                })
              }
            >
              Submit for independent review
            </button>
          </>
        )}
        {canReview && (
          <>
            <button
              type="button"
              onClick={() =>
                act({
                  action: 'accept-completion',
                  ...(!manager && reviewer ? consent(reviewer) : {}),
                })
              }
            >
              Accept completion independently
            </button>
            <button
              type="button"
              disabled={!reason.trim()}
              onClick={() =>
                act({
                  action: 'reject-completion',
                  reason,
                  ...(!manager && reviewer ? consent(reviewer) : {}),
                })
              }
            >
              Reject completion with reason
            </button>
          </>
        )}
        {manager && !terminal && (
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={() =>
              act({
                action: 'cancel',
                reason,
                cancellationDisposition:
                  c.status === 'submitted' ? 'unverified-closure' : 'ordinary',
              })
            }
          >
            {c.status === 'submitted'
              ? 'Close without independent verification — not fulfilled'
              : 'Cancel commitment — not fulfilled'}
          </button>
        )}
        {manager && terminal && active && (
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={() => act({ action: 'reopen', reason })}
          >
            Reopen with fresh consent
          </button>
        )}
        {manager && active && ['assigned', 'open'].includes(c.status) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const patch = {
                ...(title !== c.title ? { title } : {}),
                ...(description !== (c.description ?? '')
                  ? { description: description || null }
                  : {}),
                ...(dueDate !== (c.dueDate ?? '') ? { dueDate: dueDate || null } : {}),
                ...(removeEvidence
                  ? { evidenceWorkLinkId: null }
                  : scopeEvidence
                    ? { evidenceWorkLinkId: scopeEvidence }
                    : {}),
              };
              invalidateEvidence();
              const input = { ...base(), patch };
              void mutation.run(() => commitmentApi.update(input));
            }}
          >
            <h5>Edit scope</h5>
            <LabelledText
              label="Scope title"
              value={title}
              setValue={setTitle}
              max={200}
              required
            />
            <LabelledText
              label="Scope description"
              value={description}
              setValue={setDescription}
              max={4000}
              multiline
            />
            <label className="field">
              Scope due date (UTC)
              <input
                type="date"
                min="2000-01-01"
                max="9999-12-31"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
            <LabelledText
              label="Scope evidence work-link ID (leave blank to retain)"
              value={scopeEvidence}
              setValue={setScopeEvidence}
              max={80}
            />
            <label>
              <input
                type="checkbox"
                checked={removeEvidence}
                onChange={(e) => setRemoveEvidence(e.target.checked)}
              />
              Remove current evidence association
            </label>
            <button
              type="submit"
              disabled={
                !scopeEvidence &&
                !removeEvidence &&
                title === c.title &&
                description === (c.description ?? '') &&
                dueDate === (c.dueDate ?? '')
              }
            >
              Save commitment scope
            </button>
          </form>
        )}
      </fieldset>
      <h4>Participation and reviewer consent</h4>
      {pageError && <p role="alert">{pageError} Refresh commitment details to reload.</p>}
      {!participants && !pageError && <p role="status">Loading participants and history…</p>}
      <p>
        Self-offer → manager confirmation → explicit acceptance. Reassignment, replacement and
        reopening require fresh consent; old acceptance grants no authority.
      </p>
      <fieldset disabled={mutation.blocked || frozen || terminal || !actor || !participants}>
        <legend>Participation controls</legend>
        <label>
          Participation role
          <select
            value={role}
            onChange={(e) => {
              invalidateEvidence();
              setRole(e.target.value as Role);
            }}
          >
            <option value="assignee">Assignee</option>
            <option value="reviewer">Independent reviewer</option>
          </select>
        </label>
        <p>
          Your {role} participation:{' '}
          {own
            ? `${own.state}; version ${own.version}; consent cycle ${own.consentCycle}`
            : 'not observed on this page'}
          . Offered means pending manager confirmation; confirmed means acceptance pending.
        </p>
        {(role === 'reviewer' || (active && ['assigned', 'open'].includes(c.status))) &&
          (!own ||
            ['withdrawn', 'revoked'].includes(own.state) ||
            (role === 'assignee' &&
              (own.accountId !== c.assigneeAccountId ||
                own.consentCycle !== c.assigneeConsentCycle)) ||
            (role === 'reviewer' &&
              (own.accountId !== c.reviewerAccountId ||
                own.consentCycle !== c.reviewerConsentCycle))) && (
            <button
              type="button"
              disabled={!own && !!participants?.nextCursor}
              onClick={() => participate('offer')}
            >
              Offer my participation
            </button>
          )}
        {own && ['offered', 'confirmed', 'accepted'].includes(own.state) && (
          <button type="button" disabled={!reason.trim()} onClick={() => participate('withdraw')}>
            Withdraw my consent
          </button>
        )}
        {role === 'reviewer' &&
          own?.state === 'confirmed' &&
          own.accountId === c.reviewerAccountId &&
          own.consentCycle === c.reviewerConsentCycle &&
          actor !== c.submittedByAccountId && (
            <button type="button" onClick={() => participate('accept-review')}>
              Accept independent reviewer nomination
            </button>
          )}
        {manager && (
          <>
            <label>
              Existing participant offer
              <select
                value={target}
                onChange={(e) => {
                  invalidateEvidence();
                  setTarget(e.target.value);
                }}
              >
                <option value="">Select an observed participant</option>
                {participants?.values.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.accountId} — {p.role} — {p.state} — cycle {p.consentCycle}
                  </option>
                ))}
              </select>
            </label>
            {selected && ['offered', 'confirmed', 'accepted'].includes(selected.state) && (
              <button
                type="button"
                disabled={!reason.trim()}
                onClick={() => participate('revoke', selected)}
              >
                Revoke selected participation
              </button>
            )}
            {selected &&
              ((selected.role === 'reviewer' &&
                ['offered', 'confirmed', 'accepted'].includes(selected.state) &&
                selected.accountId !== c.submittedByAccountId) ||
                (selected.role === 'assignee' &&
                  selected.state === 'offered' &&
                  active &&
                  ['assigned', 'open'].includes(c.status))) && (
                <button
                  type="button"
                  disabled={selected.role === 'reviewer' && !!c.reviewerAccountId && !reason.trim()}
                  onClick={() => participate('confirm', selected)}
                >
                  {selected.role === 'reviewer'
                    ? 'Nominate / replace independent reviewer'
                    : 'Confirm assignee offer'}
                </button>
              )}
            {selected?.role === 'assignee' &&
              ['confirmed', 'accepted'].includes(selected.state) &&
              active &&
              ['assigned', 'open'].includes(c.status) && (
                <button
                  type="button"
                  disabled={!reason.trim()}
                  onClick={() =>
                    act({
                      action: 'reassign',
                      reason,
                      assigneeAccountId: selected.accountId,
                      ...consent(selected),
                    })
                  }
                >
                  Propose reassignment with fresh acceptance
                </button>
              )}
          </>
        )}
      </fieldset>
      {participants && (
        <>
          <ul>
            {participants.values.map((p) => (
              <li key={p.id}>
                {p.accountId}: {p.role}, {p.state}, version {p.version}, consent cycle{' '}
                {p.consentCycle}
              </li>
            ))}
          </ul>
          {participants.nextCursor && (
            <button
              type="button"
              disabled={pagePending}
              onClick={() => void loadPage('participants')}
            >
              Load next participant page
            </button>
          )}
        </>
      )}
      <section aria-label="Current-viewer Jira evidence">
        <h4>Current-viewer Jira evidence</h4>
        <p>
          Evidence is a permission-checked observation, not continuing authorization. Done never
          submits or fulfills work.
        </p>
        <button
          type="button"
          disabled={evidencePending || mutation.pending}
          onClick={() => void refreshEvidence()}
        >
          Refresh Jira evidence
        </button>
        {evidencePending && <p role="status">Verifying Jira evidence…</p>}
        {evidenceError && <p role="alert">{evidenceError}</p>}
        {evidence && (
          <div role="status">
            {evidence.availability === 'available' ? (
              <>
                <p>
                  {evidence.workItem.key}: {evidence.workItem.summary} —{' '}
                  {evidence.workItem.statusName}
                </p>
                <p>Observed {evidence.observedAt}; current viewer only.</p>
              </>
            ) : (
              <p>
                {evidence.availability === 'provider-unavailable'
                  ? 'Jira provider unavailable; permission could not be verified.'
                  : evidence.availability === 'stale'
                    ? 'Evidence changed during verification; discarded. Refresh explicitly.'
                    : 'Jira evidence unavailable or not visible to you.'}
              </p>
            )}
          </div>
        )}
      </section>
      <section aria-label="Commitment history">
        <h4>Commitment history</h4>
        <PortabilityDisclosure />
        {audit && (
          <>
            {!audit.values.length && <p>No commitment history observed on this page.</p>}
            <ol>
              {audit.values.map((event) => (
                <li key={event.id}>
                  <strong>{event.action.replace(/^commitment\./, '').replace(/-/g, ' ')}</strong>
                  {' · '}commitment revision {event.commitmentVersion}
                  <p>
                    {event.actorAccountId === actor ? 'You' : 'Recorded actor'} · {event.occurredAt}
                  </p>
                  <details>
                    <summary>View exact audit details</summary>
                    <p>
                      Event: {event.action} · Actor: {event.actorAccountId}
                    </p>
                    <pre className="audit-changes">{JSON.stringify(event.changes, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ol>
            {audit.nextCursor && (
              <button type="button" disabled={pagePending} onClick={() => void loadPage('audit')}>
                Next commitment history page
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}
