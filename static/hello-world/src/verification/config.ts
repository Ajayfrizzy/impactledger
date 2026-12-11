// A reviewed source change and build are required to select the verification client.
// This flag is presentation only; the backend independently enforces every admission decision.
export const HOSTED_VERIFICATION_CLIENT_MODE: boolean = false;
export const NATIVE_PRODUCTION_CLIENT_MODE: boolean = false;

// Fictional fixture inputs. No installation identity or actor is supplied as resolver authority.
export const FIXTURE = Object.freeze({
  decisionId: 'decision_ca601c49075270143c6fd95b8cbbbb9b',
  expectedDecisionVersion: 1,
  jiraIssue: 'VERIFY-1',
  caseId: 'impactcase_2c598a78575a2226be16bb1b706bcd51',
  operatorAccountId: 'manager',
  participantAccountId: 'reviewer',
  approvalDigest: 'a'.repeat(64),
  financeDigest: 'b'.repeat(64),
  drainEvidenceDigest: 'c'.repeat(64),
  testPlanDigest: 'd'.repeat(64),
});
