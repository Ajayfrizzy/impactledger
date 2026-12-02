import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  panels,
  consequenceCall,
  parseOverview,
  type Item,
  type Panel,
  type Overview as Observation,
  type Target,
} from './api';
import { call, observation, type Observation as WorkspaceObservation } from '../dependencies/api';
const labels: Record<Panel, string> = {
  'decision-review': 'Decisions requiring impact review',
  'awaiting-response': 'Awaiting affected-party responses',
  challenges: 'Challenges and declines',
  negotiations: 'Outstanding negotiations',
  'dependency-risk': 'Direct blockers and upstream risks',
  overdue: 'Overdue commitments',
  historical: 'Historically verified resolutions',
  reassessment: 'Resolutions requiring reassessment',
  'case-directory': 'Authorized case directory',
};
export function Overview({ onNavigate }: { onNavigate: (target: Target) => void }) {
  const [panel, setPanel] = useState<Panel>('decision-review');
  const [decisionId, setDecisionId] = useState(''),
    [state, setState] = useState(''),
    [projectKey, setProjectKey] = useState(''),
    [owned, setOwned] = useState(false);
  const [requiresMyResponse, setRequiresMyResponse] = useState(false);
  const [selection, setSelection] = useState(0);
  const casePanel = !['decision-review', 'dependency-risk', 'overdue'].includes(panel);
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  function selectPanel(value: Panel) {
    setPanel(value);
    setDecisionId('');
    setState('');
    setProjectKey('');
    setOwned(false);
    setRequiresMyResponse(false);
    setFilters({});
    setSelection((v) => v + 1);
  }
  function apply(e: FormEvent) {
    e.preventDefault();
    setFilters({
      ...((casePanel || panel === 'overdue') && decisionId ? { decisionId } : {}),
      ...(state ? { state } : {}),
      ...(panel === 'decision-review' && projectKey ? { projectKey } : {}),
      ...(owned && panel !== 'dependency-risk' ? { ownedByMe: true } : {}),
      ...(casePanel && requiresMyResponse ? { requiresMyResponse: true } : {}),
    });
    setSelection((v) => v + 1);
  }
  return (
    <section className="consequence-overview" aria-labelledby="consequence-overview-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Organizational command center</p>
          <h2 id="consequence-overview-heading">Overview</h2>
        </div>
        <a href="#my-work-heading">My responsibility and review queues</a>
      </div>
      <p>
        Counts describe this observed page only. Empty results do not prove there is no outstanding
        work. Historical verified outcomes and present health are separate.
      </p>
      <label>
        Overview panel
        <select value={panel} onChange={(e) => selectPanel(e.target.value as Panel)}>
          {panels.map((v) => (
            <option key={v} value={v}>
              {labels[v]}
            </option>
          ))}
        </select>
      </label>
      <form className="consequence-filters" onSubmit={apply} aria-label="Overview filters">
        {(casePanel || panel === 'overdue') && (
          <label>
            Decision identity
            <input
              value={decisionId}
              onChange={(e) => setDecisionId(e.target.value)}
              placeholder="Optional decision ID"
            />
          </label>
        )}
        {panel === 'decision-review' && (
          <label>
            Project key
            <input
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
            />
          </label>
        )}
        {panel !== 'dependency-risk' && (
          <>
            <label>
              Source state
              <select value={state} onChange={(e) => setState(e.target.value)}>
                <option value="">Any observed state</option>
                {(panel === 'decision-review'
                  ? ['draft', 'proposed', 'approved', 'superseded', 'archived']
                  : panel === 'overdue'
                    ? ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled']
                    : ['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled']
                ).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} />{' '}
              {panel === 'overdue' ? 'Assigned to me' : 'Owned by me'}
            </label>
          </>
        )}
        {casePanel && (
          <label>
            <input
              type="checkbox"
              checked={requiresMyResponse}
              onChange={(e) => setRequiresMyResponse(e.target.checked)}
            />
            Requires my affected-party response
          </label>
        )}
        <button type="submit">Apply overview filters</button>
      </form>
      <PanelResults
        key={`${panel}:${selection}`}
        panel={panel}
        filters={filters}
        onNavigate={onNavigate}
      />
    </section>
  );
}
function PanelResults({
  panel,
  filters,
  onNavigate,
}: {
  panel: Panel;
  filters: Record<string, unknown>;
  onNavigate: (target: Target) => void;
}) {
  const [data, setData] = useState<Observation>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceObservation>();
  const epoch = useRef(0);
  useEffect(
    () => () => {
      epoch.current++;
    },
    [],
  );
  async function load(cursor?: string) {
    const n = ++epoch.current;
    setBusy(true);
    setError(false);
    setWorkspace(undefined);
    setData(undefined);
    try {
      const result = parseOverview(
        await consequenceCall('getConsequenceOverview', {
          panel,
          ...filters,
          ...(cursor ? { cursor } : {}),
        }),
        panel,
      );
      if (n === epoch.current) setData(result);
    } catch {
      if (n === epoch.current) setError(true);
    } finally {
      if (n === epoch.current) setBusy(false);
    }
  }
  async function assess(item: Item) {
    const n = ++epoch.current;
    setBusy(true);
    setError(false);
    setWorkspace(undefined);
    try {
      const result = observation(await call('getDependencyWorkspace', { workspaceId: item.id }));
      if (result.workspace.id !== item.id)
        throw new Error('Workspace observation changed context.');
      if (n === epoch.current) setWorkspace(result);
    } catch {
      if (n === epoch.current) setError(true);
    } finally {
      if (n === epoch.current) setBusy(false);
    }
  }
  return (
    <div className="consequence-results">
      <button type="button" disabled={busy} onClick={() => void load()}>
        {busy
          ? 'Loading observed queue…'
          : error
            ? 'Retry overview'
            : 'Load selected overview panel'}
      </button>
      {error && (
        <p role="alert">
          This bounded observation is unavailable. Retry explicitly; no result establishes absence.
        </p>
      )}
      {data && (
        <>
          <p role="status">
            <strong>{data.observedMetrics.records} observed records</strong> · {data.observedAt} ·
            individual record observations, not an installation snapshot.
          </p>
          {data.values.length === 0 && (
            <p>
              No matching records on this observed page. Other pages or unindexed changes may
              contain outstanding work.
            </p>
          )}
          <div className="consequence-queue">
            {data.values.map((item) => (
              <article key={item.id}>
                <h3>{item.title}</h3>
                <p>
                  {item.status} · v{item.version}
                  {item.dueDate ? ` · due ${item.dueDate} (UTC date)` : ''}
                </p>
                <p>{item.explanation}</p>
                <p>
                  Historical verified closure:{' '}
                  {item.historicalVerified ? 'recorded' : 'not recorded'}. Present health:{' '}
                  {item.health.replaceAll('-', ' ')}.
                </p>
                {item.kind === 'workspace' ? (
                  <button type="button" disabled={busy} onClick={() => void assess(item)}>
                    Observe workspace blockers
                  </button>
                ) : (
                  <button type="button" onClick={() => onNavigate(item)}>
                    Open {item.kind}
                  </button>
                )}
                {item.kind === 'workspace' && item.related[0]?.decisionId && (
                  <button
                    type="button"
                    onClick={() => onNavigate({ ...item, decisionId: item.related[0].decisionId })}
                  >
                    Open dependency workspace
                  </button>
                )}
                {item.related
                  .filter((r) => r.kind === 'proposal')
                  .map((r) => (
                    <p key={r.id}>
                      <button type="button" onClick={() => onNavigate({ ...r, caseId: item.id })}>
                        Inspect proposal
                      </button>{' '}
                      · {r.state?.replaceAll('-', ' ')}
                    </p>
                  ))}
              </article>
            ))}
          </div>
          {data.nextCursor && (
            <button type="button" disabled={busy} onClick={() => void load(data.nextCursor)}>
              Continue selected overview panel
            </button>
          )}
          <p>{data.limitations.join(' · ')}</p>
        </>
      )}
      {workspace && (
        <section aria-label="Observed dependency risks">
          <h3>{workspace.workspace.title}: dependency observation</h3>
          <p>
            Current explicit observation.{' '}
            {workspace.complete
              ? 'Bounded authoritative workspace coverage'
              : 'Partial or unavailable coverage'}
            . Historical fulfillment is unchanged.
          </p>
          <ul>
            {workspace.chainHealth?.map((h) => (
              <li key={h.commitmentId}>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      kind: 'commitment',
                      id: h.commitmentId,
                      decisionId: workspace.nodes.find((n) => n.commitmentId === h.commitmentId)
                        ?.decisionId,
                    })
                  }
                >
                  {workspace.nodes.find((n) => n.commitmentId === h.commitmentId)?.title ??
                    'Unavailable commitment'}
                </button>{' '}
                · direct {h.directState} · chain {h.state} · historical fulfillment{' '}
                {h.historicalFulfillment ? 'retained' : 'not recorded'}
              </li>
            ))}
          </ul>
          <p>{workspace.limitations.join(' · ')}</p>
        </section>
      )}
    </div>
  );
}
