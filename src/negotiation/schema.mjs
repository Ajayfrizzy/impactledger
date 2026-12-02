export const PROPOSAL = 'impactledger-m3-proposal';
export const PROPOSAL_SCHEMA = {
  name: PROPOSAL,
  attributes: Object.fromEntries([
    ...[
      'creationState',
      'creationToken',
      'creationReceiptId',
      'creationFingerprint',
      'decisionId',
      'caseId',
      'kind',
      'state',
      'createdByAccountId',
      'createdAt',
      'updatedAt',
      'targetId',
      'termsDigest',
      'predecessorId',
      'reason',
    ].map((k) => [k, { type: 'string' }]),
    ...['version', 'caseGeneration', 'caseVersion', 'targetVersion'].map((k) => [
      k,
      { type: 'integer' },
    ]),
    ...['terms', 'before', 'parties', 'acceptances', 'application'].map((k) => [
      k,
      { type: 'any' },
    ]),
  ]),
  indexes: [
    { name: 'by-case-created', partition: ['caseId'], range: ['createdAt'] },
    { name: 'by-decision-created', partition: ['decisionId'], range: ['createdAt'] },
  ],
};
