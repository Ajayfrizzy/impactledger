import { Negotiation } from './Negotiation';
import { useEffect, useRef, useState } from 'react';
import { view } from '../bridge';
import type { ResolutionCandidate } from '../impact-assessment/map-contract';
import type { Decision } from '../decisions/types';
import { commitmentApi } from '../commitments/api';
import type { Commitment } from '../commitments/types';
import {
  caseCall,
  mutation,
  detail,
  page,
  auditPage,
  type ImpactCase,
  type CaseDetail,
  type Page,
  type CaseAudit,
} from './api';
export function ResolutionCases(props: {
  decision: Decision;
  candidate?: ResolutionCandidate;
  onClearCandidate: () => void;
  onOpenCommitment: (id?: string) => void;
  selectedCaseId?: string;
  selectedProposalId?: string;
  onChanged?: () => void;
  onSelected?: (caseId: string) => void;
}) {
  return <Cases key={`${props.decision.id}:${props.decision.version}`} {...props} />;
}
function Cases({
  decision,
  candidate,
  onClearCandidate,
  onOpenCommitment,
  selectedCaseId,
  selectedProposalId,
  onChanged,
  onSelected,
}: {
  decision: Decision;
  candidate?: ResolutionCandidate;
  onClearCandidate: () => void;
  onOpenCommitment: (id?: string) => void;
  selectedCaseId?: string;
  selectedProposalId?: string;
  onChanged?: () => void;
  onSelected?: (caseId: string) => void;
}) {
  const [actor, setActor] = useState(''),
    [listing, setListing] = useState<Page<ImpactCase>>(),
    [selected, setSelected] = useState<CaseDetail>(),
    [history, setHistory] = useState<Page<CaseAudit>>(),
    [children, setChildren] = useState<Commitment[]>(),
    [childCursor, setChildCursor] = useState<string>(),
    [childId, setChildId] = useState('');
  const [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [resolution, setResolution] = useState(''),
    [reason, setReason] = useState(''),
    [nominee, setNominee] = useState(''),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const sequence = useRef(0),
    busyRef = useRef(false),
    attempt = useRef<{ intent: string; id: string } | undefined>(undefined);
  useEffect(() => {
    const lifetime = sequence;
    return () => {
      lifetime.current++;
    };
  }, []);
  const selectedId = selected?.case.id;
  useEffect(() => {
    if (!selectedId) return;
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
  }, [selectedId]);
  async function perform(work: (n: number) => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const n = ++sequence.current;
    try {
      await work(n);
    } catch (e) {
      if (n === sequence.current)
        setError(
          e instanceof Error &&
            (e.message.startsWith('This case changed') ||
              e.message.startsWith('Dependency case closure'))
            ? e.message
            : 'Resolution cases are unavailable. Reload and retry explicitly.',
        );
    } finally {
      if (n === sequence.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }
  async function open(id: string, n: number) {
    const result = detail(
      await caseCall('getImpactCase', { decisionId: decision.id, caseId: id }),
      decision.id,
    );
    if (n === sequence.current) {
      setSelected(result);
      onSelected?.(result.case.id);
      setHistory(undefined);
      setChildren(undefined);
      setChildId('');
    }
  }
  async function load(cursor?: string) {
    await perform(async (n) => {
      const result = page(
        await caseCall('listImpactCases', {
          decisionId: decision.id,
          ...(cursor ? { cursor } : {}),
        }),
        decision.id,
      );
      if (n === sequence.current) setListing(result);
    });
  }
  async function command(method: string, fields: Record<string, unknown>) {
    await perform(async (n) => {
      const payload = {
        decisionId: decision.id,
        expectedDecisionVersion: decision.version,
        ...fields,
      };
      const intent = JSON.stringify([method, payload]);
      if (attempt.current?.intent !== intent) attempt.current = { intent, id: crypto.randomUUID() };
      const result = mutation(
        await caseCall(method, { ...payload, clientRequestId: attempt.current!.id }),
        decision.id,
      );
      if (n !== sequence.current) return;
      attempt.current = undefined;
      onChanged?.();
      setNotice(
        result.duplicate
          ? 'Existing confirmed case result recovered.'
          : 'Case command confirmed by the server.',
      );
      setListing(undefined);
      setSelected(undefined);
      setHistory(undefined);
      if (method === 'createImpactCase') {
        onClearCandidate();
        setTitle('');
        setDescription('');
        setResolution('');
      }
      await open(result.case.id, n);
    });
  }
  const c = selected?.case,
    own = c?.participants.find((p) => p.accountId === actor),
    canManage = selected?.capabilities.canManage === true;
  const act = (action: string, extra: Record<string, unknown> = {}) =>
    c && command('actImpactCase', { caseId: c.id, expectedVersion: c.version, action, ...extra });
  async function loadChildren(cursor?: string) {
    await perform(async (n) => {
      const result = await commitmentApi.list(decision.id, cursor);
      if (n === sequence.current) {
        setChildren(result.values);
        setChildCursor(result.nextCursor);
      }
    });
  }
  async function loadHistory(cursor?: string) {
    if (!c) return;
    await perform(async (n) => {
      const result = auditPage(
        await caseCall('listImpactCaseAudit', {
          decisionId: decision.id,
          caseId: c.id,
          ...(cursor ? { cursor } : {}),
        }),
        c.id,
      );
      if (n === sequence.current) setHistory(result);
    });
  }
  return (
    <section className="resolution-cases" aria-labelledby="resolution-cases-heading">
      <h3 id="resolution-cases-heading">Resolution cases</h3>
      <p>
        Authored assessments and accountable responses. Present provider observations do not prove
        historical causation. Existing decision export v2 and follow-through v1 exclude M3 cases,
        case consent, audits and membership.
      </p>
      {candidate && (
        <form
          aria-label="Create resolution case"
          onSubmit={(e) => {
            e.preventDefault();
            if (candidate.changeId)
              void command('createImpactCase', {
                candidate,
                title,
                description,
                proposedResolution: resolution,
              });
          }}
        >
          <h4>Assess selected impact</h4>
          <p>
            Decision version {candidate.decisionVersion} · originating change{' '}
            {candidate.changeId ?? 'unavailable'}. Authorship is required; provider labels are not
            copied.
          </p>
          {!candidate.changeId && (
            <p role="alert">
              Select a genuine committed originating change in Changes and refresh the map before
              creating a case. Legacy history is not fabricated.
            </p>
          )}
          <label>
            Case title
            <input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Your impact assessment
            <textarea
              required
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            Your proposed resolution
            <textarea
              required
              maxLength={4000}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            />
          </label>
          <button disabled={busy || !candidate.changeId} type="submit">
            Create authored case
          </button>
          <button type="button" disabled={busy} onClick={onClearCandidate}>
            Dismiss candidate
          </button>
        </form>
      )}
      <button type="button" disabled={busy} onClick={() => void load()}>
        Load resolution cases
      </button>
      {selectedCaseId && !c && (
        <button
          disabled={busy}
          type="button"
          onClick={() => void perform((n) => open(selectedCaseId, n))}
        >
          Open selected map case
        </button>
      )}
      {busy && <p role="status">Loading resolution case operation…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {listing && (
        <>
          <p>One bounded observed page; not a complete inventory.</p>
          {!listing.values.length && <p>No cases observed on this page.</p>}
          <ul>
            {listing.values.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void perform((n) => open(v.id, n))}
                >
                  {v.title} · {v.state}
                </button>
              </li>
            ))}
          </ul>
          {listing.nextCursor && (
            <button disabled={busy} type="button" onClick={() => void load(listing.nextCursor)}>
              Next case page
            </button>
          )}
        </>
      )}
      {c && selected && (
        <article aria-label="Resolution case detail">
          <h4>{c.title}</h4>
          <p>
            {c.state} · version {c.version} · {c.reviewStatus} · owner {c.ownerAccountId}
          </p>
          <p>
            Originating change {c.changeId} · resulting decision version {c.changeVersion}
          </p>
          <p>{c.description}</p>
          <p>Proposed resolution: {c.proposedResolution}</p>
          <button disabled={busy} type="button" onClick={() => void perform((n) => open(c.id, n))}>
            Reload case detail
          </button>
          <h5>Evidence provenance</h5>
          {selected.evidence.availability === 'available' ? (
            <p>
              {selected.evidence.provider} · {selected.evidence.kind} · {selected.evidence.source} →{' '}
              {selected.evidence.target} · {selected.evidence.observedAt}. Present relationship
              observation; authored impact remains unconfirmed causation.
            </p>
          ) : (
            <p>Protected evidence is currently unavailable. Authored history remains available.</p>
          )}
          <h5>Responsibility consent</h5>
          <p>
            Current terms generation {c.consentGeneration}. Acceptance from older terms is
            superseded.
          </p>
          <ul>
            {c.participants.map((p) => (
              <li key={p.accountId}>
                {p.accountId} · {p.state} · generation {p.generation}
                {p.generation !== c.consentGeneration ? ' (superseded)' : ''} ·{' '}
                {p.required === true
                  ? 'manager-approved required'
                  : p.required === false
                    ? 'duty explicitly removed'
                    : 'legacy approval unavailable'}{' '}
                {p.reason ?? ''}
              </li>
            ))}
          </ul>
          {selected.capabilities.canParticipate && actor && own?.required === true && (
            <div className="case-controls">
              <label>
                Participant response reason
                <input
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {[
                'acknowledge',
                'accept-responsibility',
                'challenge',
                'decline',
                'request-revision',
                'withdraw',
              ].map((action) => (
                <button
                  key={action}
                  disabled={
                    busy ||
                    (own.generation === c.consentGeneration &&
                      ((action === 'acknowledge' &&
                        ['acknowledged', 'accepted'].includes(own.state)) ||
                        (action === 'accept-responsibility' && own.state === 'accepted'))) ||
                    (!['acknowledge', 'accept-responsibility'].includes(action) && !reason.trim())
                  }
                  type="button"
                  onClick={() =>
                    void act(action, {
                      expectedParticipantVersion: own.version,
                      consentGeneration: c.consentGeneration,
                      ...(!['acknowledge', 'accept-responsibility'].includes(action)
                        ? { reason }
                        : {}),
                    })
                  }
                >
                  {
                    {
                      acknowledge: 'Acknowledge impact myself',
                      'accept-responsibility': 'Accept my responsibility for current terms',
                      challenge: 'Challenge impact with reason',
                      decline: 'Decline responsibility with reason',
                      'request-revision': 'Request revised resolution',
                      withdraw: 'Withdraw my responsibility',
                    }[action]
                  }
                </button>
              ))}
            </div>
          )}
          {canManage && !['resolved', 'cancelled'].includes(c.state) && (
            <div>
              <label>
                Participant to nominate or address
                <input
                  maxLength={200}
                  value={nominee}
                  onChange={(e) => setNominee(e.target.value)}
                />
              </label>
              <label>
                Participant management reason
                <input
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {[true, false].map((required) => (
                <button
                  key={String(required)}
                  disabled={busy || !nominee.trim() || !reason.trim()}
                  type="button"
                  onClick={() =>
                    void act('nominate', {
                      participantAccountId: nominee.trim(),
                      expectedParticipantVersion:
                        c.participants.find((p) => p.accountId === nominee.trim())?.version ?? 0,
                      required,
                      reason,
                    })
                  }
                >
                  {required ? 'Nominate required participant' : 'Explicitly remove required duty'}
                </button>
              ))}
            </div>
          )}
          <Negotiation
            key={c.id}
            record={c}
            selectedProposalId={selectedProposalId}
            decisionVersion={decision.version}
            actor={actor}
            canManage={canManage}
            disabled={busy}
            onConfirmed={() => {
              onChanged?.();
              void perform((n) => open(c.id, n));
            }}
          />
          <h5>Execution commitments</h5>
          <p>
            Linking does not transfer responsibility or fulfill work. Membership is not silently
            recycled.
          </p>
          <ul>
            {c.commitmentRefs.map((ref) => (
              <li key={ref.commitmentId}>
                <button type="button" onClick={() => onOpenCommitment(ref.commitmentId)}>
                  Open commitment {ref.commitmentId}
                </button>{' '}
                · linked version {ref.linkedVersion}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => onOpenCommitment()}>
            Open existing commitment creation and list
          </button>
          {canManage && ['assessing', 'agreed'].includes(c.state) && (
            <>
              <button disabled={busy} type="button" onClick={() => void loadChildren()}>
                Choose existing commitment
              </button>
              {children && (
                <>
                  <label>
                    Same-parent commitment
                    <select value={childId} onChange={(e) => setChildId(e.target.value)}>
                      <option value="">Select commitment</option>
                      {children
                        .filter((v) => v.status !== 'cancelled')
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.title} · {v.status} · v{v.version}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    disabled={busy || !childId || c.commitmentRefs.length >= 3}
                    type="button"
                    onClick={() =>
                      void command('linkImpactCaseCommitment', {
                        caseId: c.id,
                        expectedVersion: c.version,
                        commitmentId: childId,
                        expectedCommitmentVersion: children.find((v) => v.id === childId)?.version,
                      })
                    }
                  >
                    Link selected commitment
                  </button>
                  {childCursor && (
                    <button
                      disabled={busy}
                      type="button"
                      onClick={() => void loadChildren(childCursor)}
                    >
                      Next commitment page
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {canManage && (
            <div className="case-controls">
              <h5>Manager lifecycle commands</h5>
              {c.state === 'identified' && (
                <button disabled={busy} type="button" onClick={() => void act('assess')}>
                  Begin assessment
                </button>
              )}
              {c.state === 'assessing' && (
                <button disabled={busy} type="button" onClick={() => void act('agree')}>
                  Agree current accepted terms
                </button>
              )}
              {c.state === 'agreed' && (
                <button disabled={busy} type="button" onClick={() => void act('start-execution')}>
                  Start execution
                </button>
              )}
              {['identified', 'assessing'].includes(c.state) && (
                <details>
                  <summary>Amend authored terms</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act('edit', { title, description, proposedResolution: resolution });
                    }}
                  >
                    <label>
                      Revised case title
                      <input
                        required
                        maxLength={200}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </label>
                    <label>
                      Revised assessment
                      <textarea
                        required
                        maxLength={4000}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </label>
                    <label>
                      Revised resolution
                      <textarea
                        required
                        maxLength={4000}
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value)}
                      />
                    </label>
                    <button disabled={busy} type="submit">
                      Submit revised terms and invalidate consent
                    </button>
                  </form>
                </details>
              )}
              <label>
                Lifecycle reason
                <input
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {['resolved', 'cancelled'].includes(c.state) ? (
                <button
                  disabled={busy || !reason.trim()}
                  type="button"
                  onClick={() => void act('reopen', { reason })}
                >
                  Reopen for assessment
                </button>
              ) : (
                <button
                  disabled={busy || !reason.trim()}
                  type="button"
                  onClick={() => void act('cancel', { reason })}
                >
                  Cancel with reason
                </button>
              )}
              {c.state === 'executing' && (
                <ClosureControls
                  decisionId={decision.id}
                  record={c}
                  busy={busy}
                  onResolve={(versions) => act('resolve', { expectedCommitmentVersions: versions })}
                />
              )}
            </div>
          )}
          <p>
            Dependency readiness can require reassessment independently of historical fulfillment.{' '}
            <a href="#dependency-workspaces-heading">Inspect current dependency workspace health</a>
            .
          </p>
          <h5>Historical closure and current health</h5>
          <a href="#consequence-timeline-heading">Inspect historical consequence timeline</a>
          <p>
            Current resolution health: {selected.resolutionHealth}.{' '}
            {selected.reassessmentReasons?.join('; ')} Historical verified closure is not rewritten
            by later child changes.
          </p>
          {c.closureHistory.map((h) => (
            <p key={h.caseVersion}>
              Verified closure at case v{h.caseVersion} by {h.closedBy} · {h.closedAt} · terms
              generation {h.consentGeneration}. Independently reviewed commitments:{' '}
              {h.commitments
                .map((v) => `${v.commitmentId} v${v.version}, reviewed by ${v.reviewActor}`)
                .join('; ')}
            </p>
          ))}
          <button disabled={busy} type="button" onClick={() => void loadHistory()}>
            Load attributable case history
          </button>
          {history && (
            <>
              <ol>
                {history.values.map((v) => (
                  <li key={v.id}>
                    {v.action} · case v{v.aggregateVersion} · {v.actorAccountId} · {v.occurredAt}
                  </li>
                ))}
              </ol>
              {history.nextCursor && (
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => void loadHistory(history.nextCursor)}
                >
                  Next case history page
                </button>
              )}
            </>
          )}
        </article>
      )}
    </section>
  );
}
function ClosureControls({
  decisionId,
  record,
  busy,
  onResolve,
}: {
  decisionId: string;
  record: ImpactCase;
  busy: boolean;
  onResolve: (versions: Record<string, number>) => unknown;
}) {
  const [versions, setVersions] = useState<Record<string, number>>(),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const epoch = useRef(0);
  useEffect(
    () => () => {
      epoch.current++;
    },
    [],
  );
  async function inspect() {
    const n = ++epoch.current;
    setLoading(true);
    setError('');
    setVersions(undefined);
    try {
      const values: Record<string, number> = {};
      if (!record.commitmentRefs.length) throw new Error();
      for (const ref of record.commitmentRefs) {
        const detail = await commitmentApi.get(decisionId, ref.commitmentId);
        if (detail.commitment.status !== 'fulfilled') throw new Error();
        values[ref.commitmentId] = detail.commitment.version;
      }
      if (n === epoch.current) setVersions(values);
    } catch {
      if (n === epoch.current)
        setError(
          'All linked commitments must be fulfilled. Server closure also verifies independent reviews and current consent.',
        );
    } finally {
      if (n === epoch.current) setLoading(false);
    }
  }
  return (
    <section aria-label="Verified closure">
      <p>
        Closure requires at least one fulfilled linked commitment, actual independent review and
        current responsibility consent. A public fulfilled label alone is insufficient.
      </p>
      <button disabled={busy || loading} type="button" onClick={() => void inspect()}>
        Check current execution versions
      </button>
      {error && <p role="alert">{error}</p>}
      {versions && (
        <button disabled={busy} type="button" onClick={() => onResolve(versions)}>
          Request independently verified closure
        </button>
      )}
    </section>
  );
}
