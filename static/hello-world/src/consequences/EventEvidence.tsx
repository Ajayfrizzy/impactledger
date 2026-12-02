import type { Closure } from '../cases/api';
const label = (key: string) => key.replace(/([A-Z])/g, ' $1').replaceAll('-', ' ');
export function EventDetails({ details }: { details: Record<string, unknown> }) {
  const deltas = Object.entries(details).filter(
    ([, v]) => v && typeof v === 'object' && !Array.isArray(v) && 'from' in v && 'to' in v,
  );
  const response = details.response as Record<string, unknown> | undefined;
  return (
    <>
      {deltas.length > 0 && (
        <table>
          <caption>Authored before and after</caption>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {deltas.map(([key, v]) => (
              <tr key={key}>
                <th scope="row">{label(key)}</th>
                <td>{String((v as Record<string, unknown>).from)}</td>
                <td>{String((v as Record<string, unknown>).to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {response && (
        <dl>
          {Object.entries(response).map(([key, v]) => (
            <div key={key}>
              <dt>{label(key)}</dt>
              <dd>{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      <dl>
        {Object.entries(details)
          .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
          .map(([key, v]) => (
            <div key={key}>
              <dt>{label(key)}</dt>
              <dd>{String(v)}</dd>
            </div>
          ))}
      </dl>
    </>
  );
}
export function ClosureEvidence({ closure: h }: { closure: Closure }) {
  return (
    <>
      <p>
        Verified by {h.closedBy} at {h.closedAt};case version {h.caseVersion},accepted terms
        generation {h.consentGeneration}. Current health is assessed separately.
      </p>
      <table>
        <caption>Independent commitment verification</caption>
        <thead>
          <tr>
            <th>Commitment and version</th>
            <th>Independent reviewer</th>
            <th>Review time</th>
            <th>Attributable review record</th>
          </tr>
        </thead>
        <tbody>
          {h.commitments.map((c) => (
            <tr key={c.commitmentId}>
              <th scope="row">
                {c.commitmentId} · v{c.version}
              </th>
              <td>{c.reviewActor}</td>
              <td>{c.reviewedAt}</td>
              <td>{c.auditId}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul>
        {h.caseParticipants.map((p) => (
          <li key={p.accountId}>
            {p.accountId}: {p.state} · response v{p.version} · generation {p.generation}
          </li>
        ))}
      </ul>
      {h.dependencyProof && (
        <>
          <h5>Historical dependency verification</h5>
          <p>
            Proof digest: {h.dependencyProof.digest}. This identifies historical verification;it is
            not current authorization.
          </p>
          <table>
            <caption>Version-bound historical references</caption>
            <thead>
              <tr>
                <th>Record type</th>
                <th>Reference</th>
                <th>Version</th>
              </tr>
            </thead>
            <tbody>
              {h.dependencyProof.references.map((r) => (
                <tr key={r.kind + r.id}>
                  <td>{r.kind}</td>
                  <td>{r.id}</td>
                  <td>{r.version ?? 'Immutable membership'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul>
            {h.dependencyProof.relationships.map((r) => (
              <li key={r.edgeId}>
                {r.prerequisiteId} v{r.prerequisiteVersion} → {r.dependentId};workspace{' '}
                {r.workspaceId} v{r.workspaceVersion},edge {r.edgeId}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
