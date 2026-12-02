// Keep the D read-only surface separate from the unchanged B/C command registrations.
export function registerCommitmentObservationResolvers(resolver, service) {
  resolver.define('getDecisionCommitmentProgress', (request) =>
    service.getDecisionCommitmentProgress(request),
  );
  resolver.define('getCommitmentJiraEvidence', (request) =>
    service.getCommitmentJiraEvidence(request),
  );
}
