import { PROPOSAL_SCHEMA } from '../negotiation/schema.mjs';
export const CASE = 'impactledger-m3-case';
export const AUDIT = 'impactledger-m3-audit';
export const RECEIPT = 'impactledger-m3-mutation';
export const MEMBERSHIP = 'impactledger-m3-case-membership';
export const MARKERS = [
  'creationState',
  'creationToken',
  'creationReceiptId',
  'creationFingerprint',
];
const attrs = (strings, integers = [], any = []) =>
  Object.fromEntries([
    ...strings.map((k) => [k, { type: 'string' }]),
    ...integers.map((k) => [k, { type: 'integer' }]),
    ...any.map((k) => [k, { type: 'any' }]),
  ]);
const index = (name, partition, range) => ({ name, partition, range: [range] });
export const CASE_ENTITIES = [
  PROPOSAL_SCHEMA,
  {
    name: CASE,
    attributes: attrs(
      [
        ...MARKERS,
        'decisionId',
        'changeId',
        'findingSignature',
        'provenance',
        'title',
        'description',
        'proposedResolution',
        'ownerAccountId',
        'state',
        'reviewStatus',
        'createdAt',
        'updatedAt',
        'createdByAccountId',
        'lastReason',
      ],
      ['version', 'changeVersion', 'consentGeneration'],
      ['evidenceRef', 'participants', 'commitmentRefs', 'closureHistory', 'outstandingProposals'],
    ),
    indexes: [
      index('by-decision-updated', ['decisionId'], 'updatedAt'),
      { name: 'by-updated', range: ['updatedAt'] },
    ],
  },
  {
    name: AUDIT,
    attributes: attrs(
      [...MARKERS, 'decisionId', 'aggregateId', 'actorAccountId', 'action', 'occurredAt'],
      ['aggregateVersion'],
      ['changes'],
    ),
    indexes: [
      index('by-aggregate-time', ['aggregateId'], 'occurredAt'),
      index('by-decision-time', ['decisionId'], 'occurredAt'),
    ],
  },
  {
    name: RECEIPT,
    attributes: attrs(
      [
        'decisionId',
        'aggregateId',
        'actorAccountId',
        'operation',
        'fingerprint',
        'state',
        'createdAt',
        'creationToken',
        'completedAt',
      ],
      ['expectedVersion', 'parentDecisionVersion'],
      ['result', 'proposalResult'],
    ),
    indexes: [index('by-decision-state-created', ['decisionId', 'state'], 'createdAt')],
  },
  {
    name: MEMBERSHIP,
    attributes: attrs(
      [...MARKERS, 'decisionId', 'caseId', 'commitmentId', 'createdAt'],
      ['linkedVersion'],
    ),
    indexes: [index('by-decision-created', ['decisionId'], 'createdAt')],
  },
];
