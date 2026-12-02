import { invoke } from '../bridge';
import { useEffect, useRef, useState } from 'react';
import { parseMonitoringPage, type MonitoringObservation, type MonitoringPage } from './api';
function SelectedMonitoring({
  decisionId,
  version,
  changeId,
  onOpenCase,
  onOpenCommitment,
  onSelectChange,
}: {
  decisionId: string;
  version: number;
  revision: number;
  changeId?: string;
  onOpenCase: (id: string) => void;
  onOpenCommitment: (id: string) => void;
  onSelectChange: (id: string) => void;
}) {
  const [data, setData] = useState<MonitoringObservation>();
  const [progress, setProgress] = useState<Extract<MonitoringPage, { status: 'partial' }>>();
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(false);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  async function load(continuation?: string) {
    const n = ++sequence.current;
    setLoading(true);
    setError(false);
    setData(undefined);
    if (!continuation) setProgress(undefined);
    try {
      const result = parseMonitoringPage(
        await invoke('getDecisionMonitoring', {
          decisionId,
          expectedDecisionVersion: version,
          ...(continuation ? { continuation } : {}),
          ...(changeId ? { changeId } : {}),
        }),
        decisionId,
        version,
      );
      if (n === sequence.current) {
        if (result.status === 'partial') setProgress(result);
        else {
          setProgress(undefined);
          setData(result.data);
        }
      }
    } catch {
      if (n === sequence.current) setError(true);
    } finally {
      if (n === sequence.current) setLoading(false);
    }
  }
  return (
    <section aria-labelledby="change-monitoring-heading">
      <h3 id="change-monitoring-heading">Change monitoring and reassessment</h3>
      <p>
        Read-only authored indicators. Provider reassessment shares the{' '}
        <a href="#organizational-context-heading">current-user observation and impact map</a>. No
        automatic provider refresh.
      </p>
      <button type="button" disabled={loading} onClick={() => void load()}>
        {loading ? 'Loading monitoring…' : error ? 'Retry monitoring' : 'Review authored changes'}
      </button>
      {error && <p role="alert">Monitoring is unavailable or stale. Reassess explicitly.</p>}
      {progress && (
        <div>
          <p role="status">
            Observation incomplete. {progress.observedKeys} records checked across {progress.pages}{' '}
            pages. No current health result is published yet.
          </p>
          <button type="button" disabled={loading} onClick={() => void load(progress.continuation)}>
            Continue observation
          </button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            Restart observation
          </button>
        </div>
      )}
      {data && (
        <>
          <p role="status">
            Observed {data.observedAt}. {data.historicalCoverage}. Bounded coverage; no exact global
            metrics.
          </p>
          {!data.indicators.length && (
            <p>No change indicators in this bounded page. Earlier history may be unavailable.</p>
          )}
          <ul>
            {data.indicators.map((i) => (
              <li key={i.id}>
                {i.classification === 'administrative'
                  ? 'Administrative change; no material impact inferred'
                  : i.classification}{' '}
                ·{' '}
                {i.kind === 'decision-change' ? (
                  <button type="button" onClick={() => onSelectChange(i.id)}>
                    Inspect change v{i.version}
                  </button>
                ) : (
                  i.action
                )}
              </li>
            ))}
          </ul>
          <ul>
            {data.cases.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpenCase(c.id)}>
                  Inspect resolution case
                </button>{' '}
                · {c.health.state}
                <p>
                  Historical verified closure:{' '}
                  {c.health.historicalVerified ? 'retained' : 'not recorded'}. Present health is a
                  separate observation.
                </p>
                <ul>
                  {c.health.reasons.map((r) => (
                    <li key={r}>{r.replaceAll('-', ' ')}</li>
                  ))}
                </ul>
                {c.proposals.map((p) => (
                  <p key={p.id}>
                    Negotiation {p.state}
                    {p.outstanding
                      ? ' · authoritative outstanding response/application'
                      : ' · historical or not currently outstanding'}
                    {p.stale ? ' · stale terms or bindings' : ''}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <ul>
            {data.commitments.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpenCommitment(c.id)}>
                  Inspect commitment v{c.version}
                </button>{' '}
                · {c.status}
                {c.overdue ? ' · overdue' : ''}
              </li>
            ))}
          </ul>
          <p>
            Direct blockers and indirect upstream risks:{' '}
            <a href="#dependency-workspaces-heading">inspect dependency workspaces</a>. No automatic
            reopening or reassignment.
          </p>
        </>
      )}
    </section>
  );
}

export function Monitoring(props: Parameters<typeof SelectedMonitoring>[0]) {
  return (
    <SelectedMonitoring
      key={`${props.decisionId}:${props.version}:${props.revision}:${props.changeId ?? ''}`}
      {...props}
    />
  );
}
