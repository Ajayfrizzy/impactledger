import {
  boundedText,
  decisionId,
  expectObject,
  rejectUnknownFields,
  requestId,
} from '../decisions/validation.mjs';
import { workLinkId } from '../work-links/validation.mjs';
import { accountId, commitmentId, dueDate, invalid, positiveVersion } from './validation.mjs';

const common = [
  'decisionId',
  'commitmentId',
  'expectedDecisionVersion',
  'expectedVersion',
  'clientRequestId',
];
export function lifecycleInput(value, kind) {
  const input = expectObject(value);
  const allowed =
    kind === 'update'
      ? ['patch']
      : kind === 'participation'
        ? [
            'action',
            'role',
            'participantAccountId',
            'expectedParticipationVersion',
            'expectedConsentCycle',
            'reason',
          ]
        : [
            'action',
            'reason',
            'assigneeAccountId',
            'completionNote',
            'evidenceWorkLinkId',
            'cancellationDisposition',
            'expectedParticipationVersion',
            'expectedConsentCycle',
          ];
  rejectUnknownFields(input, [...common, ...allowed]);
  const result = {
    decisionId: decisionId(input.decisionId),
    commitmentId: commitmentId(input.commitmentId),
    expectedDecisionVersion: positiveVersion(
      input.expectedDecisionVersion,
      'expectedDecisionVersion',
    ),
    expectedVersion: positiveVersion(input.expectedVersion),
    clientRequestId: requestId(input.clientRequestId),
  };
  if (kind === 'update') {
    const patch = expectObject(input.patch);
    rejectUnknownFields(patch, ['title', 'description', 'dueDate', 'evidenceWorkLinkId']);
    result.patch = {};
    for (const key of ['title', 'description', 'dueDate', 'evidenceWorkLinkId']) {
      if (!Object.hasOwn(patch, key)) continue;
      if (patch[key] === null && key !== 'title') result.patch[key] = null;
      else
        result.patch[key] =
          key === 'title' || key === 'description'
            ? boundedText(patch[key], key, { max: key === 'title' ? 200 : 4000 })
            : key === 'dueDate'
              ? dueDate(patch[key])
              : workLinkId(patch[key]);
    }
    if (!Object.keys(result.patch).length) invalid('patch');
    return result;
  }
  const actions =
    kind === 'participation'
      ? ['offer', 'confirm', 'accept-review', 'withdraw', 'revoke']
      : [
          'accept',
          'decline',
          'reassign',
          'submit',
          'accept-completion',
          'reject-completion',
          'cancel',
          'reopen',
        ];
  if (!actions.includes(input.action)) invalid('action');
  result.action = input.action;
  if (kind === 'participation') {
    if (!['assignee', 'reviewer'].includes(input.role)) invalid('role');
    result.role = input.role;
    for (const key of ['expectedParticipationVersion', 'expectedConsentCycle']) {
      const n = input[key];
      if (input.action === 'offer' && n === 0) result[key] = 0;
      else result[key] = positiveVersion(n, key);
    }
    if (['confirm', 'revoke'].includes(input.action))
      result.participantAccountId = accountId(input.participantAccountId);
    else if (Object.hasOwn(input, 'participantAccountId')) invalid('participantAccountId');
  } else {
    const fields = {
      accept: ['expectedParticipationVersion', 'expectedConsentCycle'],
      decline: ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
      reassign: [
        'assigneeAccountId',
        'expectedParticipationVersion',
        'expectedConsentCycle',
        'reason',
      ],
      submit: [
        'expectedParticipationVersion',
        'expectedConsentCycle',
        'completionNote',
        'evidenceWorkLinkId',
      ],
      'accept-completion': ['expectedParticipationVersion', 'expectedConsentCycle'],
      'reject-completion': ['expectedParticipationVersion', 'expectedConsentCycle', 'reason'],
      cancel: ['reason', 'cancellationDisposition'],
      reopen: ['reason'],
    }[input.action];
    rejectUnknownFields(input, [...common, 'action', ...fields]);
    for (const key of ['expectedParticipationVersion', 'expectedConsentCycle'])
      if (Object.hasOwn(input, key)) result[key] = positiveVersion(input[key], key);
    if (
      ['accept', 'decline', 'reassign', 'submit'].includes(input.action) &&
      (!Object.hasOwn(result, 'expectedParticipationVersion') ||
        !Object.hasOwn(result, 'expectedConsentCycle'))
    )
      invalid('expectedParticipationVersion');
    if (input.action === 'reassign') result.assigneeAccountId = accountId(input.assigneeAccountId);
    if (input.action === 'submit') {
      result.completionNote = boundedText(input.completionNote, 'completionNote', { max: 2000 });
      if (Object.hasOwn(input, 'evidenceWorkLinkId'))
        result.evidenceWorkLinkId = workLinkId(input.evidenceWorkLinkId);
    }
    if (input.action === 'cancel') {
      if (!['ordinary', 'unverified-closure'].includes(input.cancellationDisposition))
        invalid('cancellationDisposition');
      result.cancellationDisposition = input.cancellationDisposition;
    }
  }
  if (
    ['decline', 'reassign', 'reject-completion', 'cancel', 'reopen', 'withdraw', 'revoke'].includes(
      input.action,
    )
  )
    result.reason = boundedText(input.reason, 'reason', { max: 1000 });
  else if (Object.hasOwn(input, 'reason')) {
    if (kind !== 'participation' || input.action !== 'confirm') invalid('reason');
    result.reason = boundedText(input.reason, 'reason', { max: 1000 });
  }
  return result;
}
