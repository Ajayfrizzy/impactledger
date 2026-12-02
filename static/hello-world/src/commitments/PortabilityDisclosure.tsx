export const PORTABILITY_DISCLOSURE =
  'Decision export v2 contains decision data and its existing history and work links. It does not include commitments, assignments, participant confirmations, completion reviews or commitment audit history. Commitment data cannot currently be downloaded as a supported backup or portability export. Do not rely on decision export v2 to preserve follow-through records.';
export function PortabilityDisclosure() {
  return <p className="export-warning">{PORTABILITY_DISCLOSURE}</p>;
}
