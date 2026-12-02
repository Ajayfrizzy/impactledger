import { useEffect, useRef, useState } from 'react';
import type { ImpactCase } from './api';
import { proposalCall, type Proposal } from './negotiation-api';
export function Negotiation({
  record,
  selectedProposalId,
  decisionVersion,
  actor,
  canManage,
  disabled,
  onConfirmed,
}: {
  record: ImpactCase;
  selectedProposalId?: string;
  decisionVersion: number;
  actor: string;
  canManage: boolean;
  disabled: boolean;
  onConfirmed: () => void;
}) {
  const [values, setValues] = useState<Proposal[]>(),
    [cursor, setCursor] = useState<string>(),
    [selected, setSelected] = useState<Proposal>(),
    [applicable, setApplicable] = useState<boolean>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [kind, setKind] = useState('case'),
    [target, setTarget] = useState(''),
    [targetVersion, setTargetVersion] = useState(''),
    [resolution, setResolution] = useState(''),
    [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [due, setDue] = useState(''),
    [useTitle, setUseTitle] = useState(false),
    [useDescription, setUseDescription] = useState(false),
    [useDue, setUseDue] = useState(false),
    [reason, setReason] = useState(''),
    [counter, setCounter] = useState<Proposal>();
  const sequence = useRef(0),
    lock = useRef(false),
    attempt = useRef<{ intent: string; id: string } | undefined>(undefined);
  useEffect(() => {
    const lifetime = sequence;
    return () => {
      lifetime.current++;
    };
  }, []);
  async function run(method: string, fields: Record<string, unknown>, mutation = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const n = ++sequence.current;
    try {
      let payload: Record<string, unknown> = {
        decisionId: record.decisionId,
        caseId: record.id,
        ...fields,
      };
      if (mutation) {
        payload = {
          ...payload,
          expectedDecisionVersion: decisionVersion,
          expectedVersion: record.version,
        };
        const intent = JSON.stringify([method, payload]);
        if (attempt.current?.intent !== intent)
          attempt.current = { intent, id: crypto.randomUUID() };
        payload.clientRequestId = attempt.current.id;
      }
      const result = await proposalCall(method, payload, record.decisionId, record.id);
      if (n !== sequence.current) return;
      if (mutation) {
        attempt.current = undefined;
        setNotice('Negotiation command confirmed by the server. Acceptance does not apply terms.');
        onConfirmed();
        setValues(undefined);
        setCounter(undefined);
        setApplicable(undefined);
      }
      if (result.proposal) setSelected(result.proposal);
      if (result.values) {
        setValues(result.values);
        setCursor(result.nextCursor);
      }
      if (result.applicable !== undefined) setApplicable(result.applicable);
    } catch {
      if (n === sequence.current)
        setError(
          'Negotiation could not be verified. Reload current case and proposal before retrying explicitly.',
        );
    } finally {
      if (n === sequence.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const action = (name: string) =>
    selected &&
    run(
      'actImpactProposal',
      {
        proposalId: selected.id,
        expectedProposalVersion: selected.version,
        termsDigest: selected.termsDigest,
        action: name,
        ...(['reject', 'withdraw', 'approve-participation'].includes(name) ? { reason } : {}),
      },
      true,
    );
  const submit = () => {
    let terms: Record<string, string | null> = {};
    if (kind === 'case') terms = { proposedResolution: resolution };
    if (kind === 'commitment') {
      if (useTitle) terms.title = title;
      if (useDescription) terms.description = description.trim() ? description : null;
      if (useDue) terms.dueDate = due || null;
    }
    return run(
      'createImpactProposal',
      {
        kind,
        terms,
        ...(kind === 'commitment'
          ? { targetId: target, expectedTargetVersion: Number(targetVersion) }
          : {}),
        ...(counter
          ? { predecessorId: counter.id, expectedPredecessorVersion: counter.version }
          : {}),
      },
      true,
    );
  };
  const terminal = ['resolved', 'cancelled'].includes(record.state),
    blocked = disabled || busy;
  return (
    <section className="case-negotiation" aria-label="Acknowledgement and renegotiation">
      <h5>Negotiations and participation requests</h5>
      <p>
        {record.outstandingProposals?.length ?? 0} authoritative outstanding negotiations. Proposed
        and accepted-but-unapplied terms block agreement,execution and verified closure.
        Challenges,declines and missing required responsibility consent also block progression.
      </p>
      <p>
        Pre-M3.4 records may lack historical manager approval or exact authored terms. Unavailable
        history is never reconstructed from current values.
      </p>
      {!terminal && (
        <button
          disabled={blocked}
          type="button"
          onClick={() =>
            void run('createImpactProposal', { kind: 'participation', terms: {} }, true)
          }
        >
          Request my participation
        </button>
      )}
      <button disabled={blocked} type="button" onClick={() => void run('listImpactProposals', {})}>
        Load proposal and request history
      </button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Processing negotiation…</p>}
      {values && (
        <>
          <ul>
            {values.map((p) => (
              <li key={p.id}>
                <button
                  disabled={blocked}
                  type="button"
                  onClick={() => void run('getImpactProposal', { proposalId: p.id })}
                >
                  {p.kind} · {p.state} · {p.createdByAccountId} · v{p.version}
                </button>
              </li>
            ))}
          </ul>
          {!values.length && <p>No proposals observed on this page.</p>}
          {cursor && (
            <button
              disabled={blocked}
              type="button"
              onClick={() => void run('listImpactProposals', { cursor })}
            >
              Next proposal page
            </button>
          )}
        </>
      )}
      {selectedProposalId && selected?.id !== selectedProposalId && (
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => void run('getImpactProposal', { proposalId: selectedProposalId })}
        >
          Open selected consequence proposal
        </button>
      )}
      {selected && (
        <article aria-label="Selected negotiation">
          <h6>
            {selected.kind} proposal · {selected.state} · v{selected.version}
          </h6>
          <p>
            Proposed by {selected.createdByAccountId} at {selected.createdAt}. Bound case generation{' '}
            {selected.caseGeneration},target version {selected.targetVersion}.
          </p>
          <p>
            {selected.state === 'accepted'
              ? 'Accepted but not applied. An explicit guarded application is still required.'
              : selected.state === 'applied'
                ? 'Applied historical result; later edits do not change this event.'
                : applicable === false
                  ? 'No longer applicable or authority unavailable; not applied.'
                  : 'Current applicability must be verified again for every command.'}
          </p>
          <table>
            <caption>Exact proposed authored terms</caption>
            <thead>
              <tr>
                <th>Field</th>
                <th>Before</th>
                <th>Proposed</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(selected.terms).map(([key, value]) => (
                <tr key={key}>
                  <th>{key}</th>
                  <td>{selected.before[key] ?? '(absent)'}</td>
                  <td>{value ?? '(remove)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul>
            {selected.parties.map((p) => (
              <li key={p.actor}>
                {p.actor} ·{' '}
                {p.bindings.map((b) => `${b.role} v${b.version}/cycle${b.generation}`).join(', ')} ·{' '}
                {selected.acceptances.some((a) => a.actor === p.actor)
                  ? 'explicitly accepted'
                  : 'acceptance required'}
              </li>
            ))}
          </ul>
          {selected.predecessorId && (
            <button
              type="button"
              disabled={blocked}
              onClick={() => void run('getImpactProposal', { proposalId: selected.predecessorId })}
            >
              View preceding proposal
            </button>
          )}
          {selected.reason && <p>Decision reason: {selected.reason}</p>}
          {selected.application && (
            <p>
              Applied by {selected.application.appliedBy} at {selected.application.appliedAt} to{' '}
              {selected.application.targetId} version {selected.application.resultVersion}. Exact
              fields: {JSON.stringify(selected.application.values)}
            </p>
          )}
          {!terminal && ['proposed', 'accepted'].includes(selected.state) && (
            <div className="case-controls">
              {selected.kind !== 'participation' &&
                selected.state === 'proposed' &&
                selected.parties.some((p) => p.actor === actor) &&
                !selected.acceptances.some((a) => a.actor === actor) && (
                  <button disabled={blocked} type="button" onClick={() => void action('accept')}>
                    Accept these exact proposal terms myself
                  </button>
                )}
              <label>
                Negotiation decision reason
                <input
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {canManage && (
                <button
                  disabled={blocked || !reason.trim()}
                  type="button"
                  onClick={() => void action('reject')}
                >
                  Reject proposal with reason
                </button>
              )}
              {selected.createdByAccountId === actor && (
                <button
                  disabled={blocked || !reason.trim()}
                  type="button"
                  onClick={() => void action('withdraw')}
                >
                  Withdraw my proposal
                </button>
              )}
              {canManage && selected.kind === 'participation' && (
                <button
                  disabled={blocked || !reason.trim()}
                  type="button"
                  onClick={() => void action('approve-participation')}
                >
                  Approve as required participant
                </button>
              )}
              {canManage && selected.state === 'accepted' && selected.kind !== 'participation' && (
                <button
                  disabled={blocked}
                  type="button"
                  onClick={() =>
                    void run(
                      'applyImpactProposal',
                      {
                        proposalId: selected.id,
                        expectedProposalVersion: selected.version,
                        termsDigest: selected.termsDigest,
                      },
                      true,
                    )
                  }
                >
                  Apply exact accepted terms atomically
                </button>
              )}
              {selected.kind !== 'participation' && (
                <button
                  disabled={blocked}
                  type="button"
                  onClick={() => {
                    setCounter(selected);
                    setKind(selected.kind);
                    setTarget(selected.targetId);
                    setTargetVersion(String(selected.targetVersion));
                    setResolution(String(selected.terms.proposedResolution ?? ''));
                  }}
                >
                  Prepare counterproposal
                </button>
              )}
            </div>
          )}
        </article>
      )}
      {!terminal && (
        <form
          aria-label="Create renegotiation proposal"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h6>Propose alternative or revised resolution</h6>
          {counter && (
            <p>
              Counterproposal to {counter.id} v{counter.version};previous immutable terms are
              retained.
            </p>
          )}
          <label>
            Proposal target
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setCounter(undefined);
              }}
            >
              <option value="case">Case resolution</option>
              <option value="commitment">Linked commitment terms</option>
            </select>
          </label>
          {kind === 'case' ? (
            <label>
              Alternative case resolution
              <textarea
                required
                maxLength={4000}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              />
            </label>
          ) : (
            <>
              <label>
                Linked commitment
                <select required value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">Select linked commitment</option>
                  {record.commitmentRefs.map((c) => (
                    <option key={c.commitmentId} value={c.commitmentId}>
                      {c.commitmentId}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Expected current commitment version
                <input
                  required
                  type="number"
                  min={1}
                  value={targetVersion}
                  onChange={(e) => setTargetVersion(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={useTitle}
                  onChange={(e) => setUseTitle(e.target.checked)}
                />
                Amend title
              </label>
              {useTitle && (
                <label>
                  Proposed commitment title
                  <input
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={useDescription}
                  onChange={(e) => setUseDescription(e.target.checked)}
                />
                Amend description
              </label>
              {useDescription && (
                <label>
                  Proposed commitment description (empty removes)
                  <textarea
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={useDue}
                  onChange={(e) => setUseDue(e.target.checked)}
                />
                Amend due date
              </label>
              {useDue && (
                <label>
                  Proposed due date (empty removes)
                  <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
                </label>
              )}
            </>
          )}
          <button
            disabled={blocked || (kind === 'commitment' && !useTitle && !useDescription && !useDue)}
            type="submit"
          >
            Submit immutable proposal
          </button>
          {counter && (
            <button type="button" onClick={() => setCounter(undefined)}>
              Cancel counterproposal draft
            </button>
          )}
        </form>
      )}
    </section>
  );
}
