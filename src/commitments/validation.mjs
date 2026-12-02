import { Buffer } from 'node:buffer';
import { DecisionError } from '../decisions/errors.mjs';
import {
  boundedText,
  decisionId,
  expectObject,
  rejectUnknownFields,
  requestId,
} from '../decisions/validation.mjs';
import { workLinkId } from '../work-links/validation.mjs';

export const STATUSES = Object.freeze(['assigned', 'open', 'submitted', 'fulfilled', 'cancelled']);
export const PARTICIPANT_STATES = Object.freeze([
  'offered',
  'confirmed',
  'accepted',
  'revoked',
  'withdrawn',
]);
export const PARTICIPANT_ROLES = Object.freeze(['assignee', 'reviewer']);
export const CANCELLATION_DISPOSITIONS = Object.freeze(['ordinary', 'unverified-closure']);
export const PARTICIPATION_ACTIONS = Object.freeze(
  ['offered', 'confirmed', 'accepted', 'declined', 'withdrawn', 'revoked', 'reviewer-replaced'].map(
    (action) => `commitment.participation.${action}`,
  ),
);
export const BUDGETS = Object.freeze({
  reservation: 1024,
  commitment: 32768,
  participant: 8192,
  receipt: 49152,
  audit: 49152,
  transaction: 262144,
  response: 262144,
});
export function invalid(field) {
  throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
    fieldErrors: { [field]: 'Use a supported value.' },
  });
}
export function positiveVersion(value, field = 'expectedVersion') {
  if (!Number.isInteger(value) || value < 1 || value > 2147483647) invalid(field);
  return value;
}
export function commitmentId(value) {
  if (typeof value !== 'string' || !/^commitment_[a-f0-9]{32}$/.test(value))
    invalid('commitmentId');
  return value;
}
export function accountId(value) {
  if (
    typeof value !== 'string' ||
    value.length < 1 ||
    value.length > 128 ||
    [...value].some((char) => char.codePointAt(0) < 32 || char.codePointAt(0) === 127) ||
    !value.trim()
  )
    invalid('assigneeAccountId');
  return value;
}
export function status(value) {
  if (!STATUSES.includes(value)) invalid('status');
  return value;
}
export function dueDate(value) {
  if (typeof value !== 'string' || !/^(?:[2-9]\d{3})-\d{2}-\d{2}$/.test(value)) invalid('dueDate');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    invalid('dueDate');
  return value;
}
export function enforceBudget(value, kind) {
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > BUDGETS[kind]) invalid(kind);
  return value;
}
export function createInput(value) {
  const input = expectObject(value);
  rejectUnknownFields(input, [
    'decisionId',
    'expectedDecisionVersion',
    'clientRequestId',
    'title',
    'description',
    'assigneeAccountId',
    'dueDate',
    'evidenceWorkLinkId',
  ]);
  const normalized = {
    decisionId: decisionId(input.decisionId),
    expectedDecisionVersion: positiveVersion(
      input.expectedDecisionVersion,
      'expectedDecisionVersion',
    ),
    clientRequestId: requestId(input.clientRequestId),
    title: boundedText(input.title, 'title', { max: 200 }),
    assigneeAccountId: accountId(input.assigneeAccountId),
  };
  if (input.description !== undefined) {
    if (typeof input.description !== 'string') invalid('description');
    if (input.description.trim())
      normalized.description = boundedText(input.description, 'description', { max: 4000 });
  }
  if (input.dueDate !== undefined) normalized.dueDate = dueDate(input.dueDate);
  if (input.evidenceWorkLinkId !== undefined)
    normalized.evidenceWorkLinkId = workLinkId(input.evidenceWorkLinkId);
  return normalized;
}
