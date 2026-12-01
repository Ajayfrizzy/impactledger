import { invoke } from '../bridge';
import { useEffect, useRef, useState } from 'react';
import { validateConsequence, type ConsequenceDocument } from './consequence-validation';
export function ConsequenceExport(props: {
  decisionId: string;
  version?: number;
  capability: boolean;
}) {
  return (
    <Selected key={`${props.decisionId}:${props.version ?? ''}:${props.capability}`} {...props} />
  );
}
function Selected({
  decisionId,
  version,
  capability,
}: {
  decisionId: string;
  version?: number;
  capability: boolean;
}) {
  const [loading, setLoading] = useState(false),
    [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false),
    [prepared, setPrepared] = useState<ConsequenceDocument>();
  const sequence = useRef(0),
    busy = useRef(false),
    origin = useRef<Element | null>(null),
    status = useRef<HTMLParagraphElement>(null);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  useEffect(() => {
    if (
      message &&
      !loading &&
      (document.activeElement === origin.current || document.activeElement === document.body)
    )
      status.current?.focus();
  }, [message, loading]);
  function download(value: ConsequenceDocument) {
    try {
      const text = JSON.stringify(value);
      if (new TextEncoder().encode(text).length > 524288) throw new Error('Download budget');
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      let anchor: HTMLAnchorElement | undefined;
      try {
        anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `impactledger-consequences-${decisionId}.json`;
        document.body.append(anchor);
        anchor.click();
      } finally {
        anchor?.remove();
        URL.revokeObjectURL(url);
      }
      setPrepared(undefined);
      setFailed(false);
      setMessage('Browser download initiated. This bounded export is not a complete backup.');
    } catch {
      setPrepared(value);
      setFailed(true);
      setMessage('Export prepared, but browser download failed. Retry the local download.');
    }
  }
  async function prepare() {
    if (!capability || busy.current) return;
    busy.current = true;
    origin.current = document.activeElement;
    const n = ++sequence.current;
    setLoading(true);
    setPrepared(undefined);
    setFailed(false);
    setMessage('Preparing authored consequences…');
    try {
      const value = validateConsequence(
        await invoke('exportDecisionConsequences', { decisionId }),
        decisionId,
      );
      if (version !== undefined && value.decision.version !== version)
        throw new Error('Stale context');
      if (n !== sequence.current) return;
      download(value);
    } catch {
      if (n === sequence.current) {
        setFailed(true);
        setMessage(
          'Consequence export could not be prepared or validated. Refresh context and retry.',
        );
      }
    } finally {
      if (n === sequence.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }
  return (
    <section className="decision-export" aria-labelledby="consequence-export-heading">
      <h3 id="consequence-export-heading">Export decision consequences</h3>
      <p>
        Includes bounded authored changes,case responses,negotiated and applied terms,sanitized
        history and permitted same-decision dependency relationships. Historical verification is
        separate from current health.
      </p>
      <p>
        Excludes protected Jira/Teamwork Graph evidence,private references,receipts and
        cross-decision workspace content. External authored references are not included source
        records. Not a complete backup or unrestricted subject-access report. Copies leave Forge
        controls.
      </p>
      <button type="button" disabled={loading || !capability} onClick={() => void prepare()}>
        {loading
          ? 'Preparing consequences…'
          : failed && !prepared
            ? 'Retry consequence preparation'
            : 'Download consequences JSON'}
      </button>
      {!capability && <p>Owner or original-creator export authority is required.</p>}
      {message && (
        <p ref={status} tabIndex={-1} role={failed ? 'alert' : 'status'}>
          {message}
        </p>
      )}
      {prepared && (
        <button
          type="button"
          onClick={() => {
            origin.current = document.activeElement;
            download(prepared);
          }}
        >
          Retry consequence download
        </button>
      )}
    </section>
  );
}
