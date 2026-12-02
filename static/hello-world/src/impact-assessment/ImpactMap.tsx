import { router } from '../bridge';
import { useMemo, useState } from 'react';
import type { GraphContext } from './graph-context-contract';
import { candidate, type MapNode, type ResolutionCandidate } from './map-contract';
const types = ['decision', 'work-item', 'space', 'team', 'goal', 'commitment', 'case'] as const;
export function ImpactMap({
  observation,
  onOpenDecision,
  onOpenCommitment,
  onCandidate,
  onOpenCase,
}: {
  observation: GraphContext;
  onOpenDecision?: (id: string) => void;
  onOpenCommitment?: (id: string) => void;
  onCandidate?: (value: ResolutionCandidate) => void;
  onOpenCase?: (id: string) => void;
}) {
  const graph = observation.graph;
  const [mode, setMode] = useState<'visual' | 'list'>('visual');
  const [category, setCategory] = useState('all');
  const [provider, setProvider] = useState('all');
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<{ type: 'node' | 'edge'; id: string }>();
  const [pathIndex, setPathIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [chosen, setChosen] = useState<ResolutionCandidate>();
  const [message, setMessage] = useState('');
  const nodes = new Map(graph.nodes.map((v) => [v.id, v]));
  const visibleNodes = graph.nodes.filter(
    (n) =>
      (category === 'all' || n.type === category) &&
      n.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
      (provider === 'all' ||
        graph.edges.some(
          (e) => e.provider === provider && (e.source === n.id || e.target === n.id),
        )),
  );
  const visibleIds = new Set(visibleNodes.map((v) => v.id));
  const visibleEdges = graph.edges.filter(
    (e) =>
      visibleIds.has(e.source) &&
      visibleIds.has(e.target) &&
      (provider === 'all' || e.provider === provider),
  );
  const positions = useMemo(() => {
    const result = new Map<string, { x: number; y: number }>();
    for (const [column, type] of types.entries())
      graph.nodes
        .filter((n) => n.type === type)
        .sort((a, b) => a.id.localeCompare(b.id))
        .forEach((node, index) =>
          result.set(node.id, { x: column * 220 + 30, y: index * 95 + 50 }),
        );
    return result;
  }, [graph]);
  const width = types.length * 220 + 40,
    height = Math.max(400, ...[...positions.values()].map((v) => v.y + 110));
  const selectedNode =
    selection?.type === 'node' ? visibleNodes.find((v) => v.id === selection.id) : undefined;
  const selectedEdge =
    selection?.type === 'edge' ? visibleEdges.find((v) => v.id === selection.id) : undefined;
  const path = selectedEdge
    ? graph.paths.find(
        (v) => v.id === selectedEdge.pathIds[Math.min(pathIndex, selectedEdge.pathIds.length - 1)],
      )
    : undefined;
  const highlighted = new Set(path?.nodes ?? []);
  function select(type: 'node' | 'edge', id: string) {
    setSelection({ type, id });
    setPathIndex(0);
    setChosen(undefined);
    setMessage('');
  }
  function navigate(node: MapNode) {
    if (node.type === 'decision') {
      onOpenDecision?.(node.recordId);
      return;
    }
    if (node.type === 'case') {
      onOpenCase?.(node.recordId);
      return;
    }
    if (node.type === 'commitment') {
      onOpenCommitment?.(node.recordId);
      return;
    }
    if (node.type === 'work-item' && node.issueKey)
      void router
        .navigate({ target: 'issue', issueKey: node.issueKey })
        .catch(() => setMessage('Navigation is unavailable.'));
  }
  function choose() {
    if (!selectedEdge || !path) return;
    try {
      const value = candidate(graph, selectedEdge, path.id, observation);
      setChosen(value);
      onCandidate?.(value);
      setMessage(
        'Potential resolution candidate selected. No case was created and no responsibility assigned.',
      );
    } catch {
      setMessage('Select an authorized provider impact relationship.');
    }
  }
  return (
    <section className="unified-impact-map" aria-labelledby="impact-map-heading">
      <h4 id="impact-map-heading">Impact map</h4>
      <p>
        Observed {observation.observedAt}. Potential consequences, not confirmed causation.
        Transient map observations are not historical export snapshots.
      </p>
      <div className="map-controls">
        <label>
          Search observed nodes <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          Node category{' '}
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Evidence provider{' '}
          <select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="all">All providers</option>
            {['authored', 'jira-rest', 'teamwork-graph'].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setMode((v) => (v === 'visual' ? 'list' : 'visual'))}>
          {mode === 'visual' ? 'Use accessible list' : 'Use visual map'}
        </button>
        <button
          type="button"
          onClick={() => {
            setCategory('all');
            setProvider('all');
            setSearch('');
          }}
        >
          Clear map filters
        </button>
      </div>
      <p className="map-legend">
        Legend: authored records · Jira REST observations · Teamwork Graph context. Arrow labels
        describe associations. Source, relationship and team branches are sampled; unavailable
        evidence is omitted.
      </p>
      {observation.limitations.length > 0 && (
        <details>
          <summary>Coverage limitations</summary>
          <ul>
            {observation.limitations.map((v) => (
              <li key={v}>{v.replaceAll('-', ' ')}</li>
            ))}
          </ul>
        </details>
      )}
      {!visibleNodes.length && <p role="status">No observed nodes match these filters.</p>}
      {mode === 'visual' ? (
        <>
          <div className="map-controls" aria-label="Map viewport controls">
            <button type="button" onClick={() => setZoom((v) => Math.min(3, v * 1.25))}>
              Zoom in
            </button>
            <button type="button" onClick={() => setZoom((v) => Math.max(0.5, v / 1.25))}>
              Zoom out
            </button>
            {(['left', 'right', 'up', 'down'] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                onClick={() =>
                  setPan((p) => ({
                    x: Math.max(
                      -width,
                      Math.min(
                        width,
                        p.x + (direction === 'left' ? -120 : direction === 'right' ? 120 : 0),
                      ),
                    ),
                    y: Math.max(
                      -height,
                      Math.min(
                        height,
                        p.y + (direction === 'up' ? -120 : direction === 'down' ? 120 : 0),
                      ),
                    ),
                  }))
                }
              >
                Pan {direction}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              Fit to view
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setSelection(undefined);
                setChosen(undefined);
              }}
            >
              Reset map view
            </button>
          </div>
          <svg
            className="impact-map-svg"
            role="group"
            aria-label="Interactive authorized impact map"
            viewBox={`${pan.x} ${pan.y} ${width / zoom} ${height / zoom}`}
          >
            <title>Authorized decision consequences; an equivalent list is available</title>
            <defs>
              <marker
                id="map-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>
            {visibleEdges.map((e) => {
              const from = positions.get(e.source)!,
                to = positions.get(e.target)!;
              const active =
                e.id === selectedEdge?.id ||
                path?.evidenceRefs.some((v) => e.evidenceRefs.includes(v));
              const d = `M ${from.x + 180} ${from.y + 30} C ${(from.x + to.x + 180) / 2} ${from.y + 30}, ${(from.x + to.x + 180) / 2} ${to.y + 30}, ${to.x} ${to.y + 30}`;
              return (
                <g
                  key={e.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect relationship ${e.label}: ${nodes.get(e.source)?.label} to ${nodes.get(e.target)?.label}`}
                  aria-pressed={e.id === selectedEdge?.id}
                  className={active ? 'map-edge is-selected' : 'map-edge'}
                  onClick={() => select('edge', e.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      select('edge', e.id);
                    }
                  }}
                >
                  <title>
                    {e.label} · {e.provider}
                  </title>
                  <path d={d} fill="none" stroke="transparent" strokeWidth="16" />
                  <path className="map-edge-line" d={d} fill="none" markerEnd="url(#map-arrow)" />
                  <text
                    x={(from.x + 180 + to.x) / 2}
                    y={(from.y + to.y) / 2 + 18}
                    textAnchor="middle"
                  >
                    {e.label.slice(0, 28)}
                  </text>
                </g>
              );
            })}
            {visibleNodes.map((n) => {
              const p = positions.get(n.id)!;
              return (
                <g
                  key={n.id}
                  transform={`translate(${p.x},${p.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${n.type}: ${n.label}`}
                  aria-pressed={n.id === selectedNode?.id}
                  className={
                    highlighted.has(n.id) || n.id === selectedNode?.id
                      ? 'map-node is-selected'
                      : 'map-node'
                  }
                  onClick={() => select('node', n.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      select('node', n.id);
                    }
                  }}
                >
                  <title>{n.label}</title>
                  <rect width="180" height="62" rx="8" />
                  <text x="10" y="20">
                    {n.type}
                  </text>
                  <text x="10" y="43">
                    {n.label.length > 23 ? n.label.slice(0, 22) + '…' : n.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </>
      ) : (
        <div aria-label="Accessible impact map list">
          <h5>Observed records</h5>
          <ul>
            {visibleNodes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  aria-pressed={n.id === selectedNode?.id}
                  onClick={() => select('node', n.id)}
                >
                  Inspect {n.type}: {n.label}
                </button>
              </li>
            ))}
          </ul>
          <h5>Observed relationships</h5>
          <ul>
            {visibleEdges.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  aria-pressed={e.id === selectedEdge?.id}
                  onClick={() => select('edge', e.id)}
                >
                  Inspect relationship {e.label}: {nodes.get(e.source)?.label} →{' '}
                  {nodes.get(e.target)?.label}
                </button>
                <span> · {e.provider}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <section className="map-inspector" aria-labelledby="map-inspector-heading">
        <h5 id="map-inspector-heading">Evidence inspector</h5>
        {!selectedNode && !selectedEdge && (
          <p>
            Select an observed node or relationship.{' '}
            {selection ? 'The previous selection is outside current filters.' : ''}
          </p>
        )}
        {selectedNode && (
          <>
            <h6>{selectedNode.label}</h6>
            <p>
              {selectedNode.type} {selectedNode.status ?? ''}{' '}
              {selectedNode.version ? `· version ${selectedNode.version}` : ''}
            </p>
            {((selectedNode.type === 'decision' && onOpenDecision) ||
              (selectedNode.type === 'commitment' && onOpenCommitment) ||
              (selectedNode.type === 'case' && onOpenCase) ||
              (selectedNode.type === 'work-item' && selectedNode.issueKey)) && (
              <button type="button" onClick={() => navigate(selectedNode)}>
                Open authorized record
              </button>
            )}
            <ul>
              {visibleEdges
                .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
                .map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => select('edge', e.id)}>
                      Inspect {e.label}: {nodes.get(e.source)?.label} → {nodes.get(e.target)?.label}
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
        {selectedEdge && (
          <>
            <h6>{selectedEdge.label}</h6>
            <p>
              {nodes.get(selectedEdge.source)?.label} → {nodes.get(selectedEdge.target)?.label}
            </p>
            <p>
              {selectedEdge.provider} · {selectedEdge.coverage} · {selectedEdge.observedAt}
            </p>
            <p>Observed association, not a confirmed authored impact assessment.</p>
            <div className="map-controls">
              {selectedEdge.pathIds.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={path?.id === id}
                  onClick={() => setPathIndex(i)}
                >
                  Highlight evidence path {i + 1}
                </button>
              ))}
            </div>
            {path && (
              <ol aria-label="Selected authorized evidence path">
                {path.nodes.map((id, i) => (
                  <li key={`${id}:${i}`}>{nodes.get(id)?.label}</li>
                ))}
              </ol>
            )}
            <p>
              {selectedEdge.pathIds.length} retained path(s); additional paths may be omitted by
              limits.
            </p>
            {[
              'explicit-link',
              'issue-relationship',
              'issue-goal',
              'space-team',
              'team-space',
            ].includes(selectedEdge.kind) && (
              <button type="button" onClick={choose}>
                Select resolution candidate
              </button>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        {chosen && (
          <p>
            Candidate is bound to this decision version and observation. Case creation requires
            current server-side source and target revalidation.
          </p>
        )}
      </section>
    </section>
  );
}
