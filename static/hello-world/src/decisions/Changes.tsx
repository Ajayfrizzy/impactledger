import { invoke } from '../bridge';
import { useEffect, useState } from 'react';
import { history, comparison, type Change } from './change-contract';
export function Changes({
  decisionId,
  decisionVersion,
  onSelectChange,
}: {
  decisionId: string;
  decisionVersion?: number;
  onSelectChange?: (id: string | undefined) => void;
}) {
  return (
    <Selected
      key={`${decisionId}:${decisionVersion ?? ''}`}
      decisionId={decisionId}
      onSelectChange={onSelectChange}
    />
  );
}
function Selected({
  decisionId,
  onSelectChange,
}: {
  decisionId: string;
  onSelectChange?: (id: string | undefined) => void;
}) {
  const [rows, setRows] = useState<Change[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string>();
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Change>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    delta: Record<string, { from: string; to: string }>;
  }>();
  useEffect(() => {
    let active = true;
    void invoke('listDecisionChanges', { decisionId, ...(cursor ? { cursor } : {}) })
      .then((raw) => {
        const data = history(raw, decisionId);
        if (active) {
          setRows(data.values);
          setNext(data.nextCursor);
        }
      })
      .catch(() => {
        if (active) setError('Change history is unavailable. Try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [decisionId, cursor, reload]);
  useEffect(() => {
    let active = true;
    if (selected)
      void invoke('compareDecisionChange', {
        decisionId,
        changeId: selected.id,
        fromVersion: selected.fromVersion,
        toVersion: selected.toVersion,
      })
        .then((raw) => {
          const delta = comparison(raw, decisionId, selected);
          if (active) setResult({ id: selected.id, delta });
        })
        .catch(() => {
          if (active) setError('Comparison is unavailable. Retry the selected comparison.');
        });
    return () => {
      active = false;
    };
  }, [decisionId, selected, attempt]);
  function reset() {
    onSelectChange?.(undefined);
    setResult(undefined);
    setSelected(undefined);
    setError('');
    setLoading(true);
  }
  return (
    <section aria-labelledby="decision-changes-heading">
      <h3 id="decision-changes-heading">Changes</h3>
      <p>
        Bounded observed history may have gaps. Reassessment needed is not confirmed impact.
        Decision export v2 and follow-through v1 exclude this category.
      </p>
      {loading && <p role="status">Loading changes…</p>}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        disabled={loading}
        onClick={() => {
          reset();
          setCursor(undefined);
          setReload((v) => v + 1);
        }}
      >
        Refresh change history
      </button>
      {!loading && !rows.length && <p>No committed changes were observed.</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => {
                setResult(undefined);
                setError('');
                setSelected(row);
                setAttempt((v) => v + 1);
              }}
            >
              Version {row.fromVersion} → {row.toVersion}: {row.kind}
            </button>
            <p>
              {row.changedFields.join(', ')} · {row.occurredAt} · Recorded by {row.actorAccountId}
            </p>
            {row.reassessmentNeeded && <p>Reassessment needed</p>}
          </li>
        ))}
      </ul>
      {next && (
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            reset();
            setCursor(next);
          }}
        >
          Older changes
        </button>
      )}
      {selected && (
        <button
          type="button"
          onClick={() => {
            setResult(undefined);
            setError('');
            setAttempt((v) => v + 1);
          }}
        >
          Retry selected comparison
        </button>
      )}
      {selected && !result && !error && <p role="status">Loading comparison…</p>}
      {selected && result?.id === selected.id && onSelectChange && (
        <button type="button" onClick={() => onSelectChange(selected.id)}>
          Assess impact of this change
        </button>
      )}
      {selected && result?.id === selected.id && (
        <table>
          <caption>Authored before and after values</caption>
          <thead>
            <tr>
              <th>Field</th>
              <th>Previous</th>
              <th>Revised</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(result.delta).map(([field, value]) => (
              <tr key={field}>
                <th scope="row">{field}</th>
                <td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value.from}</td>
                <td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value.to}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
