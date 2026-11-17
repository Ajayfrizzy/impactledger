import { invoke } from '@forge/bridge';
import { DecisionApiError } from '../decisions/api';
import type {
  ActInput,
  Commitment,
  CommitmentAudit,
  CommitmentMutation,
  CreateInput,
  JiraEvidence,
  MutationBase,
  Page,
  Participant,
  ParticipationInput,
  ParticipationMutation,
  Progress,
  ScopePatch,
} from './types';

type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4000;
const integer = (v: unknown): v is number =>
  Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 2147483647;
const timestamp = (v: unknown) =>
  text(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const keys = (v: unknown, allowed: string[], required = allowed): v is Obj =>
  object(v) &&
  Object.keys(v).every((k) => allowed.includes(k)) &&
  required.every((k) => Object.hasOwn(v, k));
const oneOf = (v: unknown, values: readonly unknown[]) => values.includes(v);
export const statuses = ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'] as const;
const participantStates = ['offered', 'confirmed', 'accepted', 'withdrawn', 'revoked'];
const roles = ['assignee', 'reviewer'];
const commitmentKeys = [
  'id',
  'decisionId',
  'title',
  'description',
  'dueDate',
  'assigneeAccountId',
  'createdByAccountId',
  'reviewerAccountId',
  'assigneeConsentCycle',
  'reviewerConsentCycle',
  'status',
  'version',
  'createdAt',
  'updatedAt',
  'completionNote',
  'submittedByAccountId',
  'submittedAt',
  'reviewedByAccountId',
  'reviewedAt',
  'lastReason',
  'cancellationDisposition',
];
function commitment(v: unknown): v is Commitment {
  return (
    keys(v, commitmentKeys, [
      'id',
      'decisionId',
      'title',
      'assigneeAccountId',
      'createdByAccountId',
      'status',
      'version',
      'createdAt',
      'updatedAt',
    ]) &&
    /^commitment_[a-f0-9]{32}$/.test(String(v.id)) &&
    /^decision_[a-f0-9]{32}$/.test(String(v.decisionId)) &&
    Object.entries(v).every(([k, value]) =>
      ['version', 'assigneeConsentCycle', 'reviewerConsentCycle'].includes(k)
        ? integer(value)
        : text(value),
    ) &&
    oneOf(v.status, statuses) &&
    timestamp(v.createdAt) &&
    timestamp(v.updatedAt) &&
    (v.status === 'cancelled'
      ? oneOf(v.cancellationDisposition, ['ordinary', 'unverified-closure'])
      : v.cancellationDisposition === undefined)
  );
}
const participantKeys = [
  'id',
  'decisionId',
  'commitmentId',
  'accountId',
  'role',
  'state',
  'version',
  'consentCycle',
  'confirmedByAccountId',
  'createdAt',
  'updatedAt',
];
function participant(v: unknown): v is Participant {
  return (
    keys(
      v,
      participantKeys,
      participantKeys.filter((k) => k !== 'confirmedByAccountId'),
    ) &&
    Object.entries(v).every(([k, value]) =>
      ['version', 'consentCycle'].includes(k) ? integer(value) : text(value),
    ) &&
    oneOf(v.role, roles) &&
    oneOf(v.state, participantStates) &&
    timestamp(v.createdAt) &&
    timestamp(v.updatedAt) &&
    (!['confirmed', 'accepted'].includes(String(v.state)) || text(v.confirmedByAccountId))
  );
}
const effectKeys = [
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
function effects(v: unknown) {
  return (
    Array.isArray(v) &&
    v.length <= 2 &&
    v.every(
      (e) =>
        keys(e, effectKeys) &&
        text(e.participantAccountId) &&
        oneOf(e.role, roles) &&
        oneOf(e.fromState, ['unset', ...participantStates]) &&
        oneOf(e.toState, participantStates) &&
        ['fromVersion', 'toVersion', 'fromConsentCycle', 'toConsentCycle'].every(
          (k) => (e[k] === 0 && k.startsWith('from')) || integer(e[k]),
        ) &&
        oneOf(e.cause, [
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
        ]),
    )
  );
}
const actions = [
  'created',
  'updated',
  'reassigned',
  'submitted',
  'completion-accepted',
  'completion-rejected',
  'cancelled',
  'reopened',
  'participation.offered',
  'participation.confirmed',
  'participation.accepted',
  'participation.declined',
  'participation.withdrawn',
  'participation.revoked',
  'participation.reviewer-replaced',
].map((a) => `commitment.${a}`);
function audit(v: unknown): v is CommitmentAudit {
  return (
    keys(v, [
      'id',
      'decisionId',
      'commitmentId',
      'action',
      'actorAccountId',
      'occurredAt',
      'commitmentVersion',
      'parentDecisionVersion',
      'changes',
    ]) &&
    text(v.id) &&
    text(v.decisionId) &&
    text(v.commitmentId) &&
    oneOf(v.action, actions) &&
    text(v.actorAccountId) &&
    timestamp(v.occurredAt) &&
    integer(v.commitmentVersion) &&
    integer(v.parentDecisionVersion) &&
    object(v.changes) &&
    Object.entries(v.changes).every(([k, c]) =>
      k === 'participantEffects'
        ? effects(c)
        : k === 'evidenceChanged'
          ? c === true
          : commitmentKeys.includes(k) &&
            keys(c, ['from', 'to']) &&
            [c.from, c.to].every((x) => typeof x === 'string' || typeof x === 'number'),
    )
  );
}
function page<T>(guard: (v: unknown) => v is T) {
  return (v: unknown): v is Page<T> =>
    keys(v, ['values', 'nextCursor'], ['values']) &&
    Array.isArray(v.values) &&
    v.values.length <= 50 &&
    v.values.every(guard) &&
    (v.nextCursor === undefined || (text(v.nextCursor) && v.nextCursor.length <= 2048));
}
function mutation(v: unknown): v is CommitmentMutation {
  return (
    keys(v, ['commitment', 'duplicate', 'historical']) &&
    commitment(v.commitment) &&
    typeof v.duplicate === 'boolean' &&
    typeof v.historical === 'boolean' &&
    v.duplicate === v.historical
  );
}
function participationMutation(v: unknown): v is ParticipationMutation {
  return (
    keys(v, ['commitment', 'duplicate', 'historical', 'participation', 'participantEffects']) &&
    mutation({ commitment: v.commitment, duplicate: v.duplicate, historical: v.historical }) &&
    participant(v.participation) &&
    effects(v.participantEffects)
  );
}
function progress(v: unknown): v is Progress {
  const count = (n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 150;
  if (
    !keys(v, [
      'observedCount',
      'counts',
      'cancellations',
      'observedRatio',
      'pagesRead',
      'observedAt',
      'truncated',
      'cursorLoop',
      'coverage',
      'parentDrift',
    ]) ||
    !count(v.observedCount) ||
    !keys(v.counts, [...statuses]) ||
    !Object.values(v.counts).every(count) ||
    !keys(v.cancellations, ['ordinary', 'unverifiedClosure']) ||
    !Object.values(v.cancellations).every(count)
  )
    return false;
  const total = Object.values(v.counts).reduce<number>((sum, n) => sum + Number(n), 0);
  const denominator = total - Number(v.counts.cancelled);
  return (
    total === v.observedCount &&
    Number(v.cancellations.ordinary) + Number(v.cancellations.unverifiedClosure) ===
      v.counts.cancelled &&
    v.observedRatio ===
      (denominator ? Math.round((100 * Number(v.counts.fulfilled)) / denominator) : null) &&
    integer(v.pagesRead) &&
    Number(v.pagesRead) <= 3 &&
    timestamp(v.observedAt) &&
    v.coverage === 'bounded-observation' &&
    ['truncated', 'cursorLoop', 'parentDrift'].every((k) => typeof v[k] === 'boolean')
  );
}
function evidence(v: unknown): v is JiraEvidence {
  return (
    keys(v, ['availability', 'observedAt', 'workItem'], ['availability', 'observedAt']) &&
    timestamp(v.observedAt) &&
    (v.availability === 'available'
      ? keys(v.workItem, ['id', 'key', 'summary', 'statusName', 'projectKey']) &&
        Object.values(v.workItem).every(text)
      : oneOf(v.availability, ['unavailable', 'provider-unavailable', 'stale']) &&
        !Object.hasOwn(v, 'workItem'))
  );
}
const invalid = () =>
  new DecisionApiError({
    code: 'INVALID_RESPONSE',
    message: 'ImpactLedger received an invalid follow-through response. Reload before continuing.',
  });
async function call<T>(
  name: string,
  input: object,
  allowed: string[],
  guard: (v: unknown) => v is T,
): Promise<T> {
  if (!keys(input, allowed, []))
    throw new DecisionApiError({
      code: 'VALIDATION_ERROR',
      message: 'Unsupported follow-through request fields.',
    });
  const result: unknown = await invoke(name, input);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > 262144) throw invalid();
  if (keys(result, ['ok', 'data']) && result.ok === true && guard(result.data)) return result.data;
  if (
    keys(result, ['ok', 'error']) &&
    result.ok === false &&
    keys(result.error, ['code', 'message', 'fieldErrors'], ['code', 'message']) &&
    text(result.error.code) &&
    text(result.error.message) &&
    (result.error.fieldErrors === undefined ||
      (object(result.error.fieldErrors) && Object.values(result.error.fieldErrors).every(text)))
  )
    throw new DecisionApiError(
      result.error as { code: string; message: string; fieldErrors?: Record<string, string> },
    );
  throw invalid();
}
const base = [
  'decisionId',
  'commitmentId',
  'expectedDecisionVersion',
  'expectedVersion',
  'clientRequestId',
];
const paged = ['cursor', 'limit'];
export const commitmentApi = {
  create: (input: CreateInput) =>
    call(
      'createDecisionCommitment',
      input,
      [
        'decisionId',
        'expectedDecisionVersion',
        'clientRequestId',
        'title',
        'description',
        'assigneeAccountId',
        'dueDate',
        'evidenceWorkLinkId',
      ],
      mutation,
    ),
  list: (decisionId: string, cursor?: string) =>
    call(
      'listDecisionCommitments',
      { decisionId, limit: 20, ...(cursor ? { cursor } : {}) },
      ['decisionId', 'status', ...paged],
      page(commitment),
    ),
  mine: (cursor?: string) =>
    call(
      'listMyCommitments',
      { limit: 20, ...(cursor ? { cursor } : {}) },
      paged,
      page(commitment),
    ),
  get: (decisionId: string, commitmentId: string) =>
    call(
      'getDecisionCommitment',
      { decisionId, commitmentId },
      ['decisionId', 'commitmentId'],
      (v): v is { commitment: Commitment; capabilities: Record<string, never> } =>
        keys(v, ['commitment', 'capabilities']) &&
        commitment(v.commitment) &&
        keys(v.capabilities, [], []),
    ),
  participants: (decisionId: string, commitmentId: string, cursor?: string) =>
    call(
      'listCommitmentParticipants',
      { decisionId, commitmentId, limit: 50, ...(cursor ? { cursor } : {}) },
      ['decisionId', 'commitmentId', ...paged],
      page(participant),
    ),
  audit: (decisionId: string, commitmentId: string, cursor?: string) =>
    call(
      'listCommitmentAudit',
      { decisionId, commitmentId, limit: 20, ...(cursor ? { cursor } : {}) },
      ['decisionId', 'commitmentId', ...paged],
      page(audit),
    ),
  update: (input: MutationBase & { patch: ScopePatch }) => {
    if (!keys(input.patch, ['title', 'description', 'dueDate', 'evidenceWorkLinkId'], []))
      return Promise.reject(
        new DecisionApiError({ code: 'VALIDATION_ERROR', message: 'Unsupported scope fields.' }),
      );
    return call('updateDecisionCommitment', input, [...base, 'patch'], mutation);
  },
  act: (input: ActInput) =>
    call(
      'actOnDecisionCommitment',
      input,
      [
        ...base,
        'action',
        ...{
          accept: ['expectedParticipationVersion', 'expectedConsentCycle'],
          decline: ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
          submit: [
            'expectedParticipationVersion',
            'expectedConsentCycle',
            'completionNote',
            'evidenceWorkLinkId',
          ],
          reassign: [
            'expectedParticipationVersion',
            'expectedConsentCycle',
            'reason',
            'assigneeAccountId',
          ],
          'accept-completion': ['expectedParticipationVersion', 'expectedConsentCycle'],
          'reject-completion': ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
          cancel: ['reason', 'cancellationDisposition'],
          reopen: ['reason'],
        }[input.action],
      ],
      mutation,
    ),
  participate: (input: ParticipationInput) =>
    call(
      'manageCommitmentParticipation',
      input,
      [
        ...base,
        'action',
        'role',
        'expectedParticipationVersion',
        'expectedConsentCycle',
        ...{
          offer: [],
          'accept-review': [],
          withdraw: ['reason'],
          confirm: ['participantAccountId', 'reason'],
          revoke: ['participantAccountId', 'reason'],
        }[input.action],
      ],
      participationMutation,
    ),
  progress: (decisionId: string) =>
    call('getDecisionCommitmentProgress', { decisionId }, ['decisionId'], progress),
  evidence: (decisionId: string, commitmentId: string) =>
    call(
      'getCommitmentJiraEvidence',
      { decisionId, commitmentId },
      ['decisionId', 'commitmentId'],
      evidence,
    ),
};
