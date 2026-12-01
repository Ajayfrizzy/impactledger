import type { ResolutionCandidate } from './map-contract';
import { ImpactMap } from './ImpactMap';
import { invoke } from '../bridge';
import { useEffect, useRef, useState } from 'react';
import { graphContext, type GraphContext } from './graph-context-contract';
export function OrganizationalContext({
  decisionId,
  version,
  sourceRevision = 0,
  changeId,
  onOpenDecision,
  onOpenCommitment,
  onCandidate,
  onOpenCase,
}: {
  decisionId: string;
  version: number;
  sourceRevision?: number;
  changeId?: string;
  onOpenDecision?: (id: string) => void;
  onOpenCommitment?: (id: string) => void;
  onCandidate?: (value: ResolutionCandidate) => void;
  onOpenCase?: (id: string) => void;
}) {
  return (
    <Selected
      key={`${decisionId}:${version}:${sourceRevision}:${changeId ?? ''}`}
      decisionId={decisionId}
      version={version}
      changeId={changeId}
      onOpenDecision={onOpenDecision}
      onOpenCommitment={onOpenCommitment}
      onCandidate={onCandidate}
      onOpenCase={onOpenCase}
    />
  );
}
function Selected({
  decisionId,
  version,
  changeId,
  onOpenDecision,
  onOpenCommitment,
  onCandidate,
  onOpenCase,
}: {
  decisionId: string;
  version: number;
  changeId?: string;
  onOpenDecision?: (id: string) => void;
  onOpenCommitment?: (id: string) => void;
  onCandidate?: (value: ResolutionCandidate) => void;
  onOpenCase?: (id: string) => void;
}) {
  const [data, setData] = useState<GraphContext>();
  const previous = useRef<{ ids: Set<string>; sources: string } | undefined>(undefined);
  const [comparison, setComparison] = useState<{
    added: number;
    retained: number;
    unconfirmed: number;
  }>();
  const [comparisonState, setComparisonState] = useState('No previous transient observation');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  async function load() {
    if (busy.current) return;
    busy.current = true;
    const n = ++sequence.current;
    setLoading(true);
    setComparison(undefined);
    setData(undefined);
    setError(false);
    try {
      const result = graphContext(
        await invoke('getDecisionGraphContext', {
          decisionId,
          expectedDecisionVersion: version,
          ...(changeId ? { changeId } : {}),
        }),
        decisionId,
        version,
      );
      if (n === sequence.current) {
        const safe = !result.branches.some((b) =>
          ['unavailable', 'permission-denied'].includes(b.coverage),
        );
        const sources = JSON.stringify(result.sourceBindings);
        const ids = new Set(result.findings.map((f) => f.id));
        if (!safe) {
          previous.current = undefined;
          setComparisonState(
            result.branches.some((b) => b.coverage === 'permission-denied')
              ? 'Permission loss: prior protected evidence and comparison removed'
              : 'Unavailable provider branch: prior comparison removed',
          );
        } else {
          if (previous.current && previous.current.sources === sources) {
            const before = previous.current.ids;
            setComparison({
              added: [...ids].filter((id) => !before.has(id)).length,
              retained: [...ids].filter((id) => before.has(id)).length,
              unconfirmed: [...before].filter((id) => !ids.has(id)).length,
            });
            setComparisonState('Compared with previous transient authorized observation');
          } else
            setComparisonState(
              previous.current
                ? 'Source associations changed; comparison reset'
                : 'First transient authorized observation',
            );
          previous.current = { ids, sources };
        }
        setData(result);
      }
    } catch {
      if (n === sequence.current) {
        previous.current = undefined;
        setComparison(undefined);
        setError(true);
      }
    } finally {
      if (n === sequence.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }
  return (
    <section aria-labelledby="organizational-context-heading">
      <p>
        Authored dependencies use a separately bounded{' '}
        <a href="#dependency-workspaces-heading">dependency workspace observation</a>;they are
        observed separately from this22-read provider assessment.
      </p>
      <h4 id="organizational-context-heading">Organizational context</h4>
      <p>
        Explicit current-user Teamwork Graph observations. Empty results may reflect withheld scopes
        or permissions, not organizational absence. Associations do not confirm impact or
        team-member responsibility.
      </p>
      <button type="button" disabled={loading} onClick={() => void load()}>
        {loading
          ? 'Loading organizational context…'
          : error
            ? 'Retry organizational context'
            : 'Discover organizational context'}
      </button>
      {!data && (
        <section>
          <h4>Impact map</h4>
          <p>
            Discover organizational context to assess the current bounded map. Refresh after source
            associations or permissions change.
          </p>
        </section>
      )}
      {error && (
        <p role="alert">
          Organizational context is unavailable. Existing Jira assessment remains available.
        </p>
      )}
      {data && (
        <>
          <p role="status">
            Last successful observation {data.observedAt}. Bounded, non-transactional coverage.
          </p>
          <p>{comparisonState}. This is not durable historical evidence.</p>
          {comparison && (
            <p>
              {comparison.added} newly observed; {comparison.retained} still observed;{' '}
              {comparison.unconfirmed} previously observed but currently unconfirmed. Missing
              results do not prove deletion.
            </p>
          )}
          <button type="button" disabled={loading} onClick={() => void load()}>
            Reassess current-user providers
          </button>
          <ImpactMap
            key={data.generation}
            observation={data}
            onOpenDecision={onOpenDecision}
            onOpenCommitment={onOpenCommitment}
            onCandidate={onCandidate}
            onOpenCase={onOpenCase}
          />
          {data.branches.map((b, i) => (
            <p key={i}>
              {b.kind}: {b.coverage}
            </p>
          ))}
          {['issue-goal', 'space-team', 'team-space', 'explicit-link', 'issue-relationship'].map(
            (kind) => (
              <section key={kind}>
                <h5>
                  {
                    {
                      'issue-goal': 'Connected goals',
                      'space-team': 'Associated teams',
                      'team-space': 'Connected Jira spaces',
                      'explicit-link': 'Jira explicit associations',
                      'issue-relationship': 'Jira relationship observations',
                    }[kind]
                  }
                </h5>
                <ul>
                  {data.findings
                    .filter((f) => f.kind === kind)
                    .map((f) => (
                      <li key={f.id}>
                        {f.target.label} — {f.provider} · {f.coverage}
                      </li>
                    ))}
                </ul>
              </section>
            ),
          )}
        </>
      )}
    </section>
  );
}
