import { invoke } from '../bridge';
import { useEffect, useRef, useState } from 'react';
import { requestFollowThrough, type FollowThroughDocument } from './follow-through-validation';
export function FollowThroughExport({ decisionId }: { decisionId: string }) {
  return <Selected key={decisionId} decisionId={decisionId} />;
}
function Selected({ decisionId }: { decisionId: string }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [prepared, setPrepared] = useState<FollowThroughDocument>();
  const sequence = useRef(0);
  const busy = useRef(false);
  const origin = useRef<Element | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  function download(value: FollowThroughDocument) {
    try {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
      );
      let anchor: HTMLAnchorElement | undefined;
      try {
        anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `impactledger-follow-through-${decisionId.replace(/[^a-zA-Z0-9_-]/g, '-')}.json`;
        document.body.append(anchor);
        anchor.click();
      } finally {
        anchor?.remove();
        URL.revokeObjectURL(url);
      }
      setFailed(false);
      setPrepared(undefined);
      setMessage('Browser download initiated. Coverage remains bounded and incomplete.');
    } catch {
      setPrepared(value);
      setFailed(true);
      setMessage('Export prepared, but browser download failed. Retry download.');
    }
  }
  async function prepare() {
    if (busy.current) return;
    origin.current = document.activeElement;
    busy.current = true;
    const request = ++sequence.current;
    setLoading(true);
    setPrepared(undefined);
    setMessage('Preparing follow-through export…');
    setFailed(false);
    try {
      const value = await requestFollowThrough(decisionId, invoke);
      if (request !== sequence.current) return;
      download(value);
    } catch (error) {
      if (request === sequence.current) {
        setFailed(true);
        setMessage(error instanceof Error ? error.message : 'Preparation failed.');
      }
    } finally {
      if (request === sequence.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    if (
      message &&
      !loading &&
      (document.activeElement === origin.current || document.activeElement === document.body)
    )
      status.current?.focus();
  }, [message, loading]);
  return (
    <section aria-labelledby="follow-through-heading" className="decision-export">
      <h3 id="follow-through-heading">Export follow-through data</h3>
      <p>
        Separate from decision export v2. Includes at most three observed commitments and one
        sampled participant per commitment, with bounded sanitized history. Not a complete backup,
        role inventory, historical consent record or subject-access response.
      </p>
      <p>
        No receipt secrets, evidence references or live Jira content. Downloaded copies leave Forge
        access and deletion controls. Separate reads are not a transactional snapshot.
      </p>
      <button type="button" disabled={loading} onClick={() => void prepare()}>
        {loading
          ? 'Preparing follow-through…'
          : failed && !prepared
            ? 'Retry follow-through preparation'
            : 'Download follow-through JSON'}
      </button>
      {message && (
        <p ref={status} tabIndex={-1} role={failed ? 'alert' : 'status'}>
          {message}
        </p>
      )}
      {prepared && (
        <button type="button" onClick={() => download(prepared)}>
          Retry follow-through download
        </button>
      )}
    </section>
  );
}
