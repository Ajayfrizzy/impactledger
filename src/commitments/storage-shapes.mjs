import { validProof } from '../dependencies/metadata.mjs';
import { COMMITMENT_ENTITIES, CREATION_FIELDS } from './schema.mjs';
import {
  BUDGETS,
  PARTICIPANT_ROLES,
  PARTICIPANT_STATES,
  STATUSES,
  PARTICIPATION_ACTIONS,
  accountId,
  commitmentId,
  dueDate,
  positiveVersion,
} from './validation.mjs';
import { Buffer } from 'node:buffer';
import { decisionId } from '../decisions/validation.mjs';

const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const receiptId = (value) =>
  typeof value === 'string' && /^commitmentmutation_[a-f0-9]{32}$/.test(value);
const timestamp = (value) =>
  typeof value === 'string' &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const valid = (operation) => {
  try {
    operation();
    return true;
  } catch {
    return false;
  }
};
export function creationMarkers(receipt, state = 'reserved') {
  return {
    creationState: state,
    creationToken: receipt.creationToken,
    creationReceiptId: receipt.id,
    creationFingerprint: receipt.fingerprint,
  };
}
export function ownedReservation(value, receipt) {
  if (!object(value) || Object.keys(value).length !== CREATION_FIELDS.length) return false;
  const expected = creationMarkers(receipt);
  return CREATION_FIELDS.every((field) => value[field] === expected[field]);
}
export function validReceipt(value) {
  if (!object(value)) return false;
  const fields = [
    'id',
    'decisionId',
    'commitmentId',
    'actorAccountId',
    'operation',
    'fingerprint',
    'state',
    'createdAt',
    'parentDecisionVersion',
    'creationToken',
  ];
  const lifecycle = ['commitment.update', 'commitment.act', 'commitment.participation'].includes(
    value.operation,
  );
  if (lifecycle) fields.push('expectedVersion', 'resultParticipation');
  if (value.state === 'completed') {
    fields.push('completedAt', 'resultCommitment');
    if (!lifecycle) fields.push('resultParticipation');
  }
  if (
    !['reserved', 'completed'].includes(value.state) ||
    Object.keys(value).length !== fields.length ||
    !fields.every((field) => Object.hasOwn(value, field))
  )
    return false;
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > BUDGETS.receipt) return false;
  if (lifecycle) {
    const snapshot = value.resultParticipation;
    if (!object(snapshot)) return false;
    const previous = snapshot.expectedPreviousParticipant;
    if (
      previous !== undefined &&
      (!object(previous) ||
        Object.keys(previous).length !== 3 ||
        !/^commitmentparticipant_[a-f0-9]{32}$/.test(previous.id) ||
        !valid(() => {
          positiveVersion(previous.version);
          positiveVersion(previous.consentCycle);
        }))
    )
      return false;
    const expectedKeys =
      value.state === 'completed' && value.operation === 'commitment.participation'
        ? ['participation', 'participantEffects']
        : [];
    if (previous !== undefined) expectedKeys.push('expectedPreviousParticipant');
    if (
      Object.keys(snapshot).length !== expectedKeys.length ||
      !expectedKeys.every((key) => Object.hasOwn(snapshot, key))
    )
      return false;
  }
  if (value.state === 'completed') {
    const result = value.resultCommitment;
    if (
      !object(result) ||
      Object.keys(result).some(
        (key) => key.startsWith('creation') || key.startsWith('dependency'),
      ) ||
      !committed({ ...result, ...creationMarkers(value, 'committed') }, 'commitment') ||
      result.id !== value.commitmentId ||
      result.decisionId !== value.decisionId
    )
      return false;
    if (!lifecycle || value.operation === 'commitment.participation') {
      const snapshot = value.resultParticipation;
      const participant = lifecycle ? snapshot?.participation : snapshot;
      if (
        !object(participant) ||
        Object.keys(participant).some(
          (key) => key.startsWith('creation') || key.startsWith('dependency'),
        ) ||
        !committed({ ...participant, ...creationMarkers(value, 'committed') }, 'participant') ||
        participant.commitmentId !== value.commitmentId ||
        participant.decisionId !== value.decisionId
      )
        return false;
      if (
        lifecycle &&
        (!object(snapshot) ||
          Object.keys(snapshot).length !== (snapshot.expectedPreviousParticipant ? 3 : 2) ||
          !Object.hasOwn(snapshot, 'participantEffects') ||
          !validChanges({ participantEffects: snapshot.participantEffects }))
      )
        return false;
    }
  }
  return (
    receiptId(value.id) &&
    hex(value.creationToken) &&
    hex(value.fingerprint) &&
    (value.operation === 'commitment.create' || lifecycle) &&
    timestamp(value.createdAt) &&
    (value.state !== 'completed' || timestamp(value.completedAt)) &&
    valid(() => {
      decisionId(value.decisionId);
      commitmentId(value.commitmentId);
      accountId(value.actorAccountId);
      positiveVersion(value.parentDecisionVersion);
      if (lifecycle) positiveVersion(value.expectedVersion);
    })
  );
}
// Validate actual stored final shapes before any public projection. Unknown fields fail closed.
export function committed(value, kind) {
  if (
    !object(value) ||
    value.creationState !== 'committed' ||
    !hex(value.creationToken) ||
    !hex(value.creationFingerprint) ||
    !receiptId(value.creationReceiptId)
  )
    return false;
  const entity = COMMITMENT_ENTITIES[{ commitment: 0, audit: 1, participant: 3 }[kind]];
  if (
    !entity ||
    Object.keys(value).some((field) => field !== 'id' && !Object.hasOwn(entity.attributes, field))
  )
    return false;
  const required =
    kind === 'commitment'
      ? [
          'id',
          'decisionId',
          'title',
          'assigneeAccountId',
          'createdByAccountId',
          'status',
          'version',
          'createdAt',
          'updatedAt',
        ]
      : kind === 'participant'
        ? [
            'id',
            'decisionId',
            'commitmentId',
            'accountId',
            'role',
            'state',
            'version',
            'consentCycle',
            'createdAt',
            'updatedAt',
          ]
        : [
            'id',
            'decisionId',
            'commitmentId',
            'action',
            'actorAccountId',
            'occurredAt',
            'commitmentVersion',
            'parentDecisionVersion',
            'changes',
          ];
  if (!required.every((field) => Object.hasOwn(value, field))) return false;
  if (
    !valid(() => {
      if (Buffer.byteLength(JSON.stringify(value), 'utf8') > BUDGETS[kind]) throw new Error();
      decisionId(value.decisionId);
      for (const [field, entry] of Object.entries(value)) {
        if (field === 'id') continue;
        const type = entity.attributes[field].type;
        if (type === 'string' && (typeof entry !== 'string' || !entry.trim())) throw new Error();
        if (type === 'integer') positiveVersion(entry);
      }
      if (kind === 'commitment') {
        if (
          value.dependencyWorkspaceId !== undefined &&
          !/^dependencyworkspace_[a-f0-9]{32}$/.test(value.dependencyWorkspaceId)
        )
          throw new Error();
        if (value.dependencyReviewProof !== undefined && !validProof(value)) throw new Error();
        commitmentId(value.id);
        accountId(value.assigneeAccountId);
        accountId(value.createdByAccountId);
        if (
          !STATUSES.includes(value.status) ||
          value.title.length > 200 ||
          value.title !== value.title.trim()
        )
          throw new Error();
        if (
          value.description !== undefined &&
          (value.description.length > 4000 || !value.description.trim())
        )
          throw new Error();
        if (value.dueDate !== undefined) dueDate(value.dueDate);
        if (
          value.status === 'cancelled'
            ? !['ordinary', 'unverified-closure'].includes(value.cancellationDisposition)
            : value.cancellationDisposition !== undefined
        )
          throw new Error();
      } else {
        commitmentId(value.commitmentId);
        if (kind === 'participant') {
          if (
            !/^commitmentparticipant_[a-f0-9]{32}$/.test(value.id) ||
            !PARTICIPANT_ROLES.includes(value.role) ||
            !PARTICIPANT_STATES.includes(value.state)
          )
            throw new Error();
          accountId(value.accountId);
          if (['confirmed', 'accepted'].includes(value.state))
            accountId(value.confirmedByAccountId);
        } else {
          if (!/^commitmentaudit_[a-f0-9]{32}$/.test(value.id) || !validChanges(value.changes))
            throw new Error();
          if (
            ![
              ...PARTICIPATION_ACTIONS,
              'commitment.created',
              'commitment.updated',
              'commitment.reassigned',
              'commitment.submitted',
              'commitment.completion-accepted',
              'commitment.completion-rejected',
              'commitment.cancelled',
              'commitment.reopened',
            ].includes(value.action)
          )
            throw new Error();
          accountId(value.actorAccountId);
        }
      }
      for (const field of kind === 'audit' ? ['occurredAt'] : ['createdAt', 'updatedAt'])
        if (!timestamp(value[field])) throw new Error();
    })
  )
    return false;
  return true;
}

const effectFields = [
  'participantAccountId',
  'role',
  'fromState',
  'toState',
  'fromVersion',
  'toVersion',
  'fromConsentCycle',
  'toConsentCycle',
  'cause',
];
const causes = [
  'offer',
  'confirm',
  'accept',
  'decline',
  'withdraw',
  'revoke',
  'reviewer-replacement',
  'reassign',
  'reopen',
  'initial-self-offer',
];
const auditChangeFields = Object.keys(COMMITMENT_ENTITIES[0].attributes).filter(
  (key) => !(key.startsWith('creation') || key.startsWith('dependency')),
);
function validChanges(changes) {
  if (!object(changes)) return false;
  return Object.entries(changes).every(([key, value]) => {
    if (key === 'evidenceChanged') return value === true;
    if (key === 'participantEffects')
      return (
        Array.isArray(value) &&
        value.length <= 2 &&
        value.every(
          (effect) =>
            object(effect) &&
            Object.keys(effect).length === effectFields.length &&
            effectFields.every((field) => Object.hasOwn(effect, field)) &&
            valid(() => accountId(effect.participantAccountId)) &&
            PARTICIPANT_ROLES.includes(effect.role) &&
            ['unset', ...PARTICIPANT_STATES].includes(effect.fromState) &&
            PARTICIPANT_STATES.includes(effect.toState) &&
            causes.includes(effect.cause) &&
            ['fromVersion', 'toVersion', 'fromConsentCycle', 'toConsentCycle'].every(
              (field) =>
                Number.isInteger(effect[field]) &&
                effect[field] >= (field.startsWith('from') ? 0 : 1) &&
                effect[field] <= 2147483647,
            ),
        )
      );
    return (
      auditChangeFields.includes(key) &&
      object(value) &&
      Object.keys(value).length === 2 &&
      ['from', 'to'].every(
        (field) =>
          Object.hasOwn(value, field) && ['string', 'number'].includes(typeof value[field]),
      )
    );
  });
}
