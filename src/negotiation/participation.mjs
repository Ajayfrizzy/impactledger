import { exact, fail, text, version } from '../cases/records.mjs';
export const RESPONSE_ACTIONS = [
  'acknowledge',
  'accept-responsibility',
  'challenge',
  'decline',
  'request-revision',
  'withdraw',
];
export const RESPONSE_STATES = [
  'joined',
  'acknowledged',
  'accepted',
  'challenged',
  'declined',
  'revision-requested',
  'withdrawn',
];
export function approved(p) {
  return (
    p.required === true && typeof p.approvedBy === 'string' && typeof p.approvedAt === 'string'
  );
}
export function requiredParticipants(c) {
  return c.participants.filter(approved);
}
export function agreement(c) {
  const required = requiredParticipants(c);
  return (
    required.length > 0 &&
    !(c.outstandingProposals ?? []).length &&
    required.every((p) => p.state === 'accepted' && p.generation === c.consentGeneration)
  );
}
export function nominate({ current, next, actor, input, at, invalidate }) {
  text(input.participantAccountId, 200);
  if (typeof input.required !== 'boolean') fail('VALIDATION_ERROR');
  text(input.reason, 1000);
  const old = current.participants.find((p) => p.accountId === input.participantAccountId);
  if ((old?.version ?? 0) !== input.expectedParticipantVersion) fail();
  if (!old && next.participants.length >= 16) fail();
  invalidate();
  const p = {
    ...(old ?? { accountId: input.participantAccountId, state: 'joined' }),
    version: (old?.version ?? 0) + 1,
    generation: old?.generation ?? next.consentGeneration,
    required: input.required,
    approvedBy: actor,
    approvedAt: at,
  };
  // A new approval never manufactures acceptance; existing response stays bound to old generation.
  if (!old) p.generation = next.consentGeneration;
  const index = next.participants.findIndex((v) => v.accountId === p.accountId);
  if (index < 0) next.participants.push(p);
  else next.participants[index] = p;
  return {
    accountId: p.accountId,
    action: input.required ? 'nominate' : 'remove-required',
    generation: next.consentGeneration,
    reason: input.reason,
    from: old?.state ?? 'unset',
    to: p.state,
    participantVersion: p.version,
  };
}
export function respond({ current, next, actor, input, at, invalidate }) {
  const p = next.participants.find((v) => v.accountId === actor);
  if (
    !p ||
    !approved(p) ||
    p.version !== input.expectedParticipantVersion ||
    current.consentGeneration !== input.consentGeneration
  )
    fail('FORBIDDEN');
  if (!RESPONSE_ACTIONS.includes(input.action)) fail('VALIDATION_ERROR');
  const states = {
    acknowledge: 'acknowledged',
    'accept-responsibility': 'accepted',
    challenge: 'challenged',
    decline: 'declined',
    'request-revision': 'revision-requested',
    withdraw: 'withdrawn',
  };
  const old = p.state;
  // Acknowledging impact is not an explicit withdrawal of accepted responsibility.
  // Keep current acceptance intact; challenge, decline and withdraw remain available.
  if (
    input.action === 'acknowledge' &&
    old === 'accepted' &&
    p.generation === current.consentGeneration
  )
    fail();
  if (input.action !== 'accept-responsibility')
    text(input.reason ?? (input.action === 'acknowledge' ? 'Acknowledged' : ''), 1000);
  if (p.state === states[input.action] && p.generation === current.consentGeneration) fail();
  p.version = version(p.version + 1);
  p.generation = current.consentGeneration;
  p.state = states[input.action];
  delete p.acceptedAt;
  if (p.state === 'accepted') p.acceptedAt = at;
  if (input.reason) p.reason = text(input.reason, 1000);
  else delete p.reason;
  if (['agreed', 'executing'].includes(current.state) && p.state !== 'accepted') invalidate();
  return {
    accountId: actor,
    action: input.action,
    generation: current.consentGeneration,
    resultingGeneration: next.consentGeneration,
    reason: input.reason ?? '',
    from: old,
    to: p.state,
    participantVersion: p.version,
  };
}
export function validateResponse(p) {
  exact(
    p,
    [
      'accountId',
      'state',
      'version',
      'generation',
      'acceptedAt',
      'required',
      'approvedBy',
      'approvedAt',
      'reason',
    ],
    ['accountId', 'state', 'version', 'generation'],
  );
  text(p.accountId, 200);
  version(p.version);
  version(p.generation);
  if (!RESPONSE_STATES.includes(p.state)) fail();
  const iso = (v) =>
    typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
  if (
    (p.state === 'accepted' && !iso(p.acceptedAt)) ||
    (p.acceptedAt !== undefined && !iso(p.acceptedAt))
  )
    fail();
  if (
    p.required !== undefined &&
    (typeof p.required !== 'boolean' || !iso(p.approvedAt) || !p.approvedBy)
  )
    fail();
  if (p.required === undefined && (p.approvedAt !== undefined || p.approvedBy !== undefined))
    fail();
  if (p.reason !== undefined) text(p.reason, 1000);
}
