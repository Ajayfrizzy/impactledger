export const EVIDENCE_VISIBILITY_COVERAGE = 'current-viewer';
export const EVIDENCE_GLOBAL_COVERAGE = 'not-verifiable';

/**
 * Processing state describes whether ImpactLedger processed everything Jira returned within its
 * bounds. The other dimensions describe the authorization boundary: an asUser response is limited
 * to the current Jira viewer and cannot prove that Jira returned inaccessible relationships.
 */
export function evidenceCoverage(partial) {
  return {
    processingState: partial ? 'partial' : 'complete',
    visibilityCoverage: EVIDENCE_VISIBILITY_COVERAGE,
    globalCoverage: EVIDENCE_GLOBAL_COVERAGE,
  };
}
