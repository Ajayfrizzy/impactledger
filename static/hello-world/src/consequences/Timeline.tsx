import { useEffect, useRef, useState } from 'react';
import {
  categories,
  sources,
  consequenceCall,
  parseTimeline,
  parseOverview,
  type Source,
  type Timeline as Observation,
  type Target,
  type Item,
} from './api';
import { EventDetails, ClosureEvidence } from './EventEvidence';
type Props = {
  decisionId: string;
  revision: number;
  onNavigate: (target: Target) => void;
  selectedCaseId?: string;
  selectedWorkspaceId?: string;
};
export function ConsequenceTimeline(props: Props) {
  return (
    <Timeline
      key={`${props.decisionId}:${props.revision}:${props.selectedCaseId ?? ''}:${props.selectedWorkspaceId ?? ''}`}
      {...props}
    />
  );
}
function Timeline({ decisionId, onNavigate, selectedCaseId, selectedWorkspaceId }: Props) {
  const [source, setSource] = useState<Source>('decision'),
    [category, setCategory] = useState(''),
    [caseId, setCaseId] = useState(selectedCaseId ?? ''),
    [workspaceId, setWorkspaceId] = useState(selectedWorkspaceId ?? '');
  const [pages, setPages] = useState<Record<string, Observation>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [pageSize, setPageSize] = useState(20),
    [scopes, setScopes] = useState<Item[]>([]),
    [scopeNext, setScopeNext] = useState<string>();
  const sequence = useRef(0),
    pendingCursors = useRef<Record<string, string | undefined>>({});
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  const key = JSON.stringify([source, category, caseId, workspaceId]),
    data = pages[key];
  function invalidate() {
    sequence.current++;
    setBusy(false);
    setError(false);
  }
  async function load(cursor: string | undefined = pendingCursors.current[key]) {
    pendingCursors.current[key] = cursor;
    const n = ++sequence.current;
    setBusy(true);
    setError(false);
    try {
      const result = parseTimeline(
        await consequenceCall('listConsequenceTimeline', {
          decisionId,
          source,
          pageSize,
          ...(category ? { category } : {}),
          ...(source === 'case' && caseId ? { caseId } : {}),
          ...(source === 'dependency' ? { workspaceId } : {}),
          ...(cursor ? { cursor } : {}),
        }),
        decisionId,
        source,
      );
      if (n === sequence.current) setPages((v) => ({ ...v, [key]: result }));
    } catch {
      if (n === sequence.current) {
        setPages((v) => {
          const next = { ...v };
          delete next[key];
          return next;
        });
        setError(true);
      }
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }
  async function loadScopes(cursor?: string) {
    const n = ++sequence.current;
    setBusy(true);
    setError(false);
    try {
      const panel = source === 'case' ? 'case-directory' : 'dependency-risk';
      const result = parseOverview(
        await consequenceCall('getConsequenceOverview', {
          panel,
          decisionId,
          ...(cursor ? { cursor } : {}),
        }),
        panel,
      );
      if (n === sequence.current) {
        setScopes(result.values);
        setScopeNext(result.nextCursor);
      }
    } catch {
      if (n === sequence.current) setError(true);
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }
  return (
    <section className="consequence-timeline" aria-labelledby="consequence-timeline-heading">
      <h3 id="consequence-timeline-heading">Consequence timeline</h3>
      <p>
        One bounded source stream at a time. Independent continuation and page-local chronology,not
        complete global history. No provider traversal.
      </p>
      <div className="consequence-filters">
        <label>
          Timeline source
          <select
            value={source}
            onChange={(e) => {
              invalidate();
              setScopes([]);
              setScopeNext(undefined);
              setSource(e.target.value as Source);
            }}
          >
            {sources.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Consequence category
          <select
            value={category}
            onChange={(e) => {
              invalidate();
              setCategory(e.target.value);
            }}
          >
            <option value="">All categories</option>
            {categories.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {(source === 'case' || source === 'dependency') && (
          <>
            <button type="button" disabled={busy} onClick={() => void loadScopes()}>
              Load authorized {source === 'case' ? 'case' : 'workspace'} scopes
            </button>
            <label>
              {source === 'case' ? 'Case scope' : 'Workspace scope'}
              <select
                value={source === 'case' ? caseId : workspaceId}
                onChange={(e) => {
                  invalidate();
                  if (source === 'case') setCaseId(e.target.value);
                  else setWorkspaceId(e.target.value);
                }}
              >
                <option value="">
                  {source === 'case'
                    ? 'All observed decision cases'
                    : 'Select an observed workspace'}
                </option>
                {(source === 'case' ? caseId : workspaceId) &&
                  !scopes.some((r) => r.id === (source === 'case' ? caseId : workspaceId)) && (
                    <option value={source === 'case' ? caseId : workspaceId}>
                      Selected source record
                    </option>
                  )}
                {scopes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · v{r.version}
                  </option>
                ))}
              </select>
            </label>
            {scopeNext && (
              <button type="button" disabled={busy} onClick={() => void loadScopes(scopeNext)}>
                Continue authorized scopes
              </button>
            )}
          </>
        )}
        <label>
          Events per source page
          <select
            value={pageSize}
            onChange={(e) => {
              invalidate();
              setPageSize(Number(e.target.value));
            }}
          >
            {[1, 2, 5, 10, 20].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={busy} onClick={() => void load()}>
          {busy
            ? 'Loading consequence history…'
            : error
              ? 'Retry consequence history'
              : 'Load consequence history'}
        </button>
      </div>
      {error && (
        <p role="alert">
          Consequence history is unavailable or context changed. For a large page,select one event
          and retry the same undisplayed page.
        </p>
      )}
      {data && (
        <>
          <p role="status">
            {data.events.length} observed events · {data.source} source · {data.historicalCoverage}{' '}
            · observed {data.observedAt}
          </p>
          {!data.events.length && (
            <p>
              No validated matching events on this page. Historical gaps or further pages may exist.
            </p>
          )}
          <ol className="consequence-events">
            {data.events.map((e) => (
              <li key={e.id}>
                <p className="eyebrow">
                  {e.category} · {e.source} · v{e.version}
                </p>
                <h4>{e.description}</h4>
                <p>
                  <time dateTime={e.occurredAt}>{e.occurredAt}</time> · authored by{' '}
                  {e.actorAccountId} · parent {e.decisionId}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      kind:
                        e.aggregateKind === 'case'
                          ? 'case'
                          : e.aggregateKind === 'workspace'
                            ? 'workspace'
                            : e.aggregateKind === 'commitment'
                              ? 'commitment'
                              : 'decision',
                      id: e.aggregateKind === 'work-association' ? e.decisionId : e.aggregateId,
                      decisionId: e.decisionId,
                    })
                  }
                >
                  Open source record
                </button>
                {typeof e.details.proposalId === 'string' && (
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        kind: 'proposal',
                        id: String(e.details.proposalId),
                        caseId: e.aggregateId,
                        decisionId: e.decisionId,
                      })
                    }
                  >
                    Inspect source proposal
                  </button>
                )}
                {Object.keys(e.details).length > 0 && (
                  <details>
                    <summary>Authored event details</summary>
                    <EventDetails details={e.details} />
                  </details>
                )}
                {e.closure && (
                  <details>
                    <summary>Immutable verified closure evidence</summary>
                    <ClosureEvidence closure={e.closure} />
                  </details>
                )}
              </li>
            ))}
          </ol>
          {data.nextCursor && (
            <button type="button" disabled={busy} onClick={() => void load(data.nextCursor)}>
              Continue {source} source
            </button>
          )}
          <p>{data.limitations.join(' · ')}</p>
        </>
      )}
    </section>
  );
}
