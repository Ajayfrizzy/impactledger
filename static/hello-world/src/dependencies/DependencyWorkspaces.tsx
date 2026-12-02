import { useEffect, useRef, useState } from 'react';
import type { Decision } from '../decisions/types';
import { commitmentApi } from '../commitments/api';
import type { Commitment } from '../commitments/types';
import {
  call,
  DependencyApiError,
  workspace,
  observation,
  mutation,
  page,
  edge,
  event,
  type Workspace,
  type Observation,
  type Edge,
  type DependencyEvent,
} from './api';
export function DependencyWorkspaces(props: {
  decision: Decision;
  selectedWorkspaceId?: string;
  onOpenCommitment: (decisionId: string, commitmentId: string) => void;
  onChanged?: () => void;
  onSelected?: (workspaceId: string) => void;
  canManage?: boolean;
}) {
  return <Selected key={`${props.decision.id}:${props.decision.version}`} {...props} />;
}
function Selected({
  decision,
  selectedWorkspaceId,
  onOpenCommitment,
  onChanged,
  onSelected,
  canManage = false,
}: {
  decision: Decision;
  selectedWorkspaceId?: string;
  onOpenCommitment: (decisionId: string, commitmentId: string) => void;
  onChanged?: () => void;
  onSelected?: (workspaceId: string) => void;
  canManage?: boolean;
}) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>(),
    [nextPage, setNextPage] = useState<string>(),
    [data, setData] = useState<Observation>(),
    [children, setChildren] = useState<Commitment[]>(),
    [childNext, setChildNext] = useState<string>(),
    [child, setChild] = useState(''),
    [edges, setEdges] = useState<Edge[]>(),
    [edgeNext, setEdgeNext] = useState<string>(),
    [events, setEvents] = useState<DependencyEvent[]>(),
    [eventNext, setEventNext] = useState<string>();
  const [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [prerequisite, setPrerequisite] = useState(''),
    [dependent, setDependent] = useState(''),
    [rationale, setRationale] = useState(''),
    [reason, setReason] = useState(''),
    [mode, setMode] = useState<'visual' | 'list'>('visual'),
    [selected, setSelected] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const epoch = useRef(0),
    lock = useRef(false),
    intentRef = useRef<{ intent: string; id: string } | undefined>(undefined);
  useEffect(() => {
    const lifetime = epoch;
    return () => {
      lifetime.current++;
    };
  }, []);
  async function perform(fn: (n: number) => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const n = ++epoch.current;
    try {
      await fn(n);
    } catch (e) {
      if (n === epoch.current)
        setError(
          e instanceof DependencyApiError
            ? e.message
            : 'Dependency operation failed or context changed. Refresh workspace and retry explicitly. Cycles,stale approvals and unverified prerequisites are rejected.',
        );
    } finally {
      if (n === epoch.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function open(id: string, n: number) {
    const result = observation(await call('getDependencyWorkspace', { workspaceId: id }));
    if (n === epoch.current) {
      setData(result);
      onSelected?.(result.workspace.id);
      setEdges(undefined);
      setEvents(undefined);
      setSelected(undefined);
    }
  }
  async function discover(cursor?: string) {
    await perform(async (n) => {
      const result = page(
        await call('listDependencyWorkspaces', { ...(cursor ? { cursor } : {}) }),
        workspace,
      );
      if (n === epoch.current) {
        setWorkspaces(result.values);
        setNextPage(result.nextCursor);
      }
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
      if (intentRef.current?.intent !== intent)
        intentRef.current = { intent, id: crypto.randomUUID() };
      const result = mutation(
        await call(method, { ...payload, clientRequestId: intentRef.current!.id }),
      );
      if (n !== epoch.current) return;
      intentRef.current = undefined;
      setNotice(
        result.historical
          ? 'Historical completed result recovered;current workspace is reloaded.'
          : 'Dependency command confirmed by the server.',
      );
      onChanged?.();
      setData(undefined);
      await open(result.workspace.id, n);
    });
  }
  const w = data?.workspace;
  const base = () => ({ workspaceId: w!.id, expectedVersion: w!.version });
  const parentVersions = () =>
    Object.fromEntries(
      data?.nodes
        .filter((n) => n.availability === 'available')
        .map((n) => [n.decisionId, n.parentVersion]) ?? [],
    );
  function edgeAction(e: Edge, action: string) {
    const parents = parentVersions();
    return command('mutateDependencyEdge', {
      ...base(),
      action,
      edgeId: e.id,
      expectedEdgeVersion: e.version,
      parentVersions: {
        [e.prerequisiteDecisionId]: parents[e.prerequisiteDecisionId],
        [e.dependentDecisionId]: parents[e.dependentDecisionId],
      },
      ...(['reject', 'withdraw', 'propose-removal'].includes(action) ? { reason } : {}),
    });
  }
  async function loadChildren(cursor?: string) {
    await perform(async (n) => {
      const result = await commitmentApi.list(decision.id, cursor);
      if (n === epoch.current) {
        setChildren(result.values);
        setChildNext(result.nextCursor);
      }
    });
  }
  async function history(kind: 'edges' | 'audit', cursor?: string) {
    if (!w) return;
    await perform(async (n) => {
      const raw = await call('listDependencyHistory', {
        workspaceId: w.id,
        kind,
        ...(cursor ? { cursor } : {}),
      });
      if (kind === 'edges') {
        const result = page(raw, (v) => edge(v, w.id));
        if (n === epoch.current) {
          setEdges(result.values);
          setEdgeNext(result.nextCursor);
        }
      } else {
        const result = page(raw, event);
        if (n === epoch.current) {
          setEvents(result.values);
          setEventNext(result.nextCursor);
        }
      }
    });
  }
  const nodes = data?.nodes ?? [],
    positions = new Map(
      nodes.map((n, i) => [
        n.commitmentId,
        { x: 40 + (i % 4) * 250, y: 50 + Math.floor(i / 4) * 120 },
      ]),
    ),
    selectedEdge = data?.edges.find((e) => e.id === selected);
  return (
    <section className="dependency-workspaces" aria-labelledby="dependency-workspaces-heading">
      <h3 id="dependency-workspaces-heading">Dependency workspaces</h3>
      {selectedWorkspaceId && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void perform((n) => open(selectedWorkspaceId, n))}
        >
          Open selected consequence workspace
        </button>
      )}
      <p>
        Separate bounded authored dependency observation for the unified impact map. No Jira or
        Teamwork Graph refresh is performed here. Direction is prerequisite → dependent.
        Existing20-read impact assessment omits this independently requested context.
      </p>
      <p>
        Up to32commitments,64active edges,6decision parents and4prerequisites per dependent.
        Membership is permanent;no silent transfer or recycling. Existing exports exclude dependency
        records and private metadata.
      </p>
      <form
        aria-label="Create dependency workspace"
        onSubmit={(e) => {
          e.preventDefault();
          void command('createDependencyWorkspace', { title, description });
        }}
      >
        <label>
          Workspace title
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Workspace description
          <textarea
            required
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <button disabled={busy || !canManage} type="submit">
          Create dependency workspace
        </button>
      </form>
      <button disabled={busy} type="button" onClick={() => void discover()}>
        Discover dependency workspaces
      </button>
      {workspaces && (
        <>
          <ul>
            {workspaces.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void perform((n) => open(v.id, n))}
                >
                  {v.title} · v{v.version}
                </button>
              </li>
            ))}
          </ul>
          {!workspaces.length && <p>No workspaces observed on this page.</p>}
          {nextPage && (
            <button disabled={busy} type="button" onClick={() => void discover(nextPage)}>
              Next workspace page
            </button>
          )}
        </>
      )}
      {busy && <p role="status">Processing dependency operation…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {data && w && (
        <article aria-label="Dependency workspace detail">
          <h4>{w.title}</h4>
          <p>
            {w.description} · workspace v{w.version} ·{' '}
            {data.complete
              ? 'complete bounded workspace record'
              : 'partial or unavailable observation'}
          </p>
          <button disabled={busy} type="button" onClick={() => void perform((n) => open(w.id, n))}>
            Refresh workspace observation
          </button>
          <h5>Enroll existing commitments</h5>
          <p>
            Creator and current commitment manager must authorize enrollment. Public child version
            is preserved;private CAS prevents races. Select another decision to enroll its
            commitments into this same workspace.
          </p>
          <button disabled={busy} type="button" onClick={() => void loadChildren()}>
            Choose commitment from selected decision
          </button>
          {children && (
            <>
              <label>
                Commitment to enroll
                <select value={child} onChange={(e) => setChild(e.target.value)}>
                  <option value="">Select commitment</option>
                  {children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} · v{c.version}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={busy || !canManage || !child}
                type="button"
                onClick={() =>
                  void command('enrollDependencyCommitment', {
                    ...base(),
                    commitmentId: child,
                    expectedCommitmentVersion: children.find((c) => c.id === child)?.version,
                  })
                }
              >
                Enroll selected commitment
              </button>
              {childNext && (
                <button disabled={busy} type="button" onClick={() => void loadChildren(childNext)}>
                  Next enrollment candidate page
                </button>
              )}
            </>
          )}
          <h5>Directed dependency map</h5>
          <button
            type="button"
            onClick={() => setMode((v) => (v === 'visual' ? 'list' : 'visual'))}
          >
            {mode === 'visual' ? 'Use dependency list' : 'Use dependency visual map'}
          </button>
          {mode === 'visual' ? (
            <svg
              role="group"
              aria-label="Prerequisite to dependent commitment map"
              viewBox={`0 0 1100 ${Math.max(300, Math.ceil(nodes.length / 4) * 120 + 100)}`}
            >
              <defs>
                <marker
                  id="dependency-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M0 0 L10 5 L0 10z" />
                </marker>
              </defs>
              {data.edges.map((e) => {
                const a = positions.get(e.prerequisiteId)!,
                  b = positions.get(e.dependentId)!;
                return (
                  <g
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect prerequisite dependency ${e.rationale}`}
                    aria-pressed={selected === e.id}
                    onClick={() => setSelected(e.id)}
                    onKeyDown={(event) => {
                      if (['Enter', ' '].includes(event.key)) {
                        event.preventDefault();
                        setSelected(e.id);
                      }
                    }}
                  >
                    <path
                      d={`M${a.x + 100} ${a.y + 35} L${b.x + 100} ${b.y + 35}`}
                      stroke={selected === e.id ? '#0c66e4' : '#44546f'}
                      strokeWidth={selected === e.id ? 5 : 3}
                      markerEnd="url(#dependency-arrow)"
                    />
                    <title>{e.rationale}</title>
                  </g>
                );
              })}
              {nodes.map((n) => {
                const p = positions.get(n.commitmentId)!;
                return (
                  <g
                    key={n.commitmentId}
                    data-node-id={`app:${data.binding}:${n.commitmentId}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect commitment ${n.title ?? 'unavailable'}`}
                    onClick={() => setSelected(n.commitmentId)}
                    onKeyDown={(e) => {
                      if (['Enter', ' '].includes(e.key)) {
                        e.preventDefault();
                        setSelected(n.commitmentId);
                      }
                    }}
                  >
                    <rect
                      x={p.x}
                      y={p.y}
                      width={210}
                      height={70}
                      rx={8}
                      fill="#f1f2f4"
                      stroke="#44546f"
                    />
                    <text x={p.x + 8} y={p.y + 25}>
                      {(n.title ?? 'Unavailable').slice(0, 26)}
                    </text>
                    <text x={p.x + 8} y={p.y + 50}>
                      {data.health.find((h) => h.commitmentId === n.commitmentId)?.state}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <div aria-label="Accessible dependency list">
              <ul>
                {nodes.map((n) => (
                  <li key={n.commitmentId}>
                    <button type="button" onClick={() => setSelected(n.commitmentId)}>
                      {n.title ?? 'Unavailable commitment'} ·{' '}
                      {data.health.find((h) => h.commitmentId === n.commitmentId)?.state}
                    </button>
                  </li>
                ))}
              </ul>
              <ul>
                {data.edges.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => setSelected(e.id)}>
                      Inspect prerequisite dependency {e.rationale}
                    </button>
                    <span>
                      {nodes.find((n) => n.commitmentId === e.prerequisiteId)?.title} →{' '}
                      {nodes.find((n) => n.commitmentId === e.dependentId)?.title}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {selected && (
            <section aria-label="Dependency inspector">
              {selectedEdge ? (
                <>
                  <p>
                    {nodes.find((n) => n.commitmentId === selectedEdge.prerequisiteId)?.title} →{' '}
                    {nodes.find((n) => n.commitmentId === selectedEdge.dependentId)?.title}
                  </p>
                  <p>
                    {selectedEdge.rationale} · active relationship v{selectedEdge.version}
                  </p>
                  <ul>
                    {selectedEdge.approvals.map((a) => (
                      <li key={a.actor}>
                        {a.actor} approved {a.roles.join(' and ')} at {a.at}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  {nodes
                    .filter((n) => n.commitmentId === selected)
                    .map((n) => (
                      <div key={n.commitmentId}>
                        <p>
                          {n.title ?? 'Unavailable'} · {n.status ?? 'unavailable'}
                        </p>
                        <p>
                          {data.health.find((h) => h.commitmentId === n.commitmentId)?.state}:{' '}
                          {data.health
                            .find((h) => h.commitmentId === n.commitmentId)
                            ?.reasons.join('; ')}
                        </p>
                        <p>
                          Dependency chain:{' '}
                          {data.chainHealth?.find((h) => h.commitmentId === n.commitmentId)
                            ?.state ?? 'unavailable (legacy observation)'}
                          . Historical fulfillment remains unchanged.
                        </p>
                        {n.availability === 'available' && (
                          <button
                            type="button"
                            onClick={() => onOpenCommitment(n.decisionId, n.commitmentId)}
                          >
                            Open authorized commitment
                          </button>
                        )}
                      </div>
                    ))}
                </>
              )}
            </section>
          )}
          <form
            aria-label="Propose dependency"
            onSubmit={(e) => {
              e.preventDefault();
              const a = nodes.find((n) => n.commitmentId === prerequisite),
                b = nodes.find((n) => n.commitmentId === dependent);
              if (a && b)
                void command('mutateDependencyEdge', {
                  ...base(),
                  action: 'propose',
                  prerequisiteId: prerequisite,
                  dependentId: dependent,
                  rationale,
                  parentVersions: {
                    [a.decisionId]: a.parentVersion,
                    [b.decisionId]: b.parentVersion,
                  },
                });
            }}
          >
            <h5>Propose prerequisite → dependent</h5>
            {[
              ['Prerequisite commitment', prerequisite, setPrerequisite],
              ['Dependent commitment', dependent, setDependent],
            ].map(([label, value, update]) => (
              <label key={String(label)}>
                {String(label)}
                <select
                  required
                  value={String(value)}
                  onChange={(e) => (update as (v: string) => void)(e.target.value)}
                >
                  <option value="">Select commitment</option>
                  {nodes
                    .filter((n) => n.availability === 'available')
                    .map((n) => (
                      <option key={n.commitmentId} value={n.commitmentId}>
                        {n.title} · v{n.version}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <label>
              Dependency rationale
              <textarea
                required
                maxLength={1000}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
              />
            </label>
            <button
              disabled={
                busy || !canManage || !prerequisite || !dependent || prerequisite === dependent
              }
              type="submit"
            >
              Submit dependency proposal
            </button>
          </form>
          <button disabled={busy} type="button" onClick={() => void history('edges')}>
            Load dependency proposals and relationships
          </button>
          <label>
            Dependency decision reason
            <input maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {edges && (
            <>
              <ul>
                {edges.map((e) => (
                  <li key={e.id}>
                    <strong>
                      {e.state} · {e.rationale}
                    </strong>
                    <p>
                      Prerequisite{' '}
                      {nodes.find((n) => n.commitmentId === e.prerequisiteId)?.title ??
                        e.prerequisiteId}{' '}
                      → dependent{' '}
                      {nodes.find((n) => n.commitmentId === e.dependentId)?.title ?? e.dependentId}
                    </p>
                    <p>
                      Approvals:{' '}
                      {e.approvals.map((a) => `${a.actor}: ${a.roles.join(', ')}`).join('; ') ||
                        'none'}
                    </p>
                    {e.state === 'proposed' && (
                      <>
                        {[
                          ['approve', 'Approve my endpoint authority'],
                          ['activate', 'Activate approved dependency'],
                          ['reject', 'Reject dependency proposal'],
                          ['withdraw', 'Withdraw my dependency proposal'],
                        ].map(([action, label]) => (
                          <button
                            key={action}
                            disabled={
                              busy ||
                              !canManage ||
                              (['reject', 'withdraw'].includes(action) && !reason.trim())
                            }
                            type="button"
                            onClick={() => void edgeAction(e, action)}
                          >
                            {label}
                          </button>
                        ))}
                      </>
                    )}
                    {e.state === 'active' && !e.removal && (
                      <button
                        disabled={busy || !canManage || !reason.trim()}
                        type="button"
                        onClick={() => void edgeAction(e, 'propose-removal')}
                      >
                        Propose authorized dependency removal
                      </button>
                    )}
                    {e.state === 'active' && e.removal && (
                      <>
                        <p>
                          Removal reason: {e.removal.reason}. Approvals:{' '}
                          {e.removal.approvals.map((a) => a.actor).join(', ') || 'none'}
                        </p>
                        <button
                          type="button"
                          onClick={() => void edgeAction(e, 'approve-removal')}
                          disabled={busy || !canManage}
                        >
                          Approve removal for my endpoint
                        </button>
                        <button
                          type="button"
                          onClick={() => void edgeAction(e, 'remove')}
                          disabled={busy || !canManage}
                        >
                          Remove approved dependency
                        </button>
                      </>
                    )}
                    {e.reason && <p>{e.reason}</p>}
                  </li>
                ))}
              </ul>
              {edgeNext && (
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => void history('edges', edgeNext)}
                >
                  Next dependency relationship page
                </button>
              )}
            </>
          )}
          <button disabled={busy} type="button" onClick={() => void history('audit')}>
            Load attributable dependency history
          </button>
          {events && (
            <>
              <ol>
                {events.map((e) => (
                  <li key={e.id}>
                    {e.action} · workspace v{e.aggregateVersion} · {e.actorAccountId} ·{' '}
                    {e.occurredAt} {e.changes.reason ?? ''}
                  </li>
                ))}
              </ol>
              {eventNext && (
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => void history('audit', eventNext)}
                >
                  Next dependency history page
                </button>
              )}
            </>
          )}
        </article>
      )}
    </section>
  );
}
