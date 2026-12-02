export const COMMITMENT_ENTITY = 'impactledger-commitment';
export const AUDIT_ENTITY = 'impactledger-commitment-audit';
export const MUTATION_ENTITY = 'impactledger-commitment-mutation';
export const PARTICIPANT_ENTITY = 'impactledger-commitment-participant';

const attributes = (strings, integers = [], any = []) =>
  Object.fromEntries([
    ...strings.map((name) => [name, { type: 'string' }]),
    ...integers.map((name) => [name, { type: 'integer' }]),
    ...any.map((name) => [name, { type: 'any' }]),
  ]);
const index = (name, partition, range) => ({ name, partition, range: [range] });

// Additive definitions mirror the immutable M2.4A contract; legacy entities are untouched.
export const COMMITMENT_ENTITIES = [
  {
    name: COMMITMENT_ENTITY,
    attributes: attributes(
      [
        'decisionId',
        'title',
        'description',
        'assigneeAccountId',
        'createdByAccountId',
        'reviewerAccountId',
        'status',
        'cancellationDisposition',
        'dueDate',
        'createdAt',
        'updatedAt',
        'completionNote',
        'evidenceWorkLinkId',
        'submittedByAccountId',
        'submittedAt',
        'reviewedByAccountId',
        'reviewedAt',
        'lastReason',
      ],
      ['version', 'assigneeConsentCycle', 'reviewerConsentCycle'],
    ),
    indexes: [
      index('by-decision-updated', ['decisionId'], 'updatedAt'),
      index('by-decision-status-updated', ['decisionId', 'status'], 'updatedAt'),
      index('by-assignee-updated', ['assigneeAccountId'], 'updatedAt'),
      { name: 'by-due-date', range: ['dueDate'] },
    ],
  },
  {
    name: AUDIT_ENTITY,
    attributes: attributes(
      ['decisionId', 'commitmentId', 'action', 'actorAccountId', 'occurredAt'],
      ['commitmentVersion', 'parentDecisionVersion'],
      ['changes'],
    ),
    indexes: [
      index('by-decision-time', ['decisionId'], 'occurredAt'),
      index('by-commitment-time', ['commitmentId'], 'occurredAt'),
    ],
  },
  {
    name: MUTATION_ENTITY,
    attributes: attributes(
      [
        'decisionId',
        'commitmentId',
        'actorAccountId',
        'operation',
        'fingerprint',
        'state',
        'createdAt',
        'completedAt',
      ],
      ['expectedVersion', 'parentDecisionVersion'],
      ['resultCommitment', 'resultParticipation'],
    ),
    indexes: [index('by-decision-state-created', ['decisionId', 'state'], 'createdAt')],
  },
  {
    name: PARTICIPANT_ENTITY,
    attributes: attributes(
      [
        'decisionId',
        'commitmentId',
        'accountId',
        'role',
        'state',
        'confirmedByAccountId',
        'createdAt',
        'updatedAt',
      ],
      ['version', 'consentCycle'],
    ),
    indexes: [index('by-commitment-updated', ['commitmentId'], 'updatedAt')],
  },
];

// B01 private storage identity is never part of the public domain projection.
export const CREATION_FIELDS = [
  'creationState',
  'creationToken',
  'creationReceiptId',
  'creationFingerprint',
];
for (const entity of COMMITMENT_ENTITIES) {
  for (const field of entity.name === MUTATION_ENTITY ? ['creationToken'] : CREATION_FIELDS) {
    entity.attributes[field] = { type: 'string' };
  }
}

COMMITMENT_ENTITIES[0].attributes.dependencyWorkspaceId = { type: 'string' };
COMMITMENT_ENTITIES[0].attributes.dependencyReviewProof = { type: 'any' };
