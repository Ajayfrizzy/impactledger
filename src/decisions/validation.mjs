import { DecisionError } from './errors.mjs';

export const DECISION_STATUSES = Object.freeze([
  'draft',
  'proposed',
  'approved',
  'superseded',
  'archived',
]);

export const ALLOWED_TRANSITIONS = Object.freeze({
  draft: Object.freeze(['proposed', 'archived']),
  proposed: Object.freeze(['approved', 'archived']),
  approved: Object.freeze(['superseded', 'archived']),
  superseded: Object.freeze(['archived']),
  archived: Object.freeze([]),
});

const ID_PATTERN = /^decision_[a-f0-9]{32}$/;
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,19}$/;

function fail(fieldErrors) {
  throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', { fieldErrors });
}

export function expectObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail({ request: 'Expected an object.' });
  }

  return value;
}

export function rejectUnknownFields(value, allowedFields) {
  const unknown = Object.keys(value).filter((field) => !allowedFields.includes(field));
  if (unknown.length > 0) {
    fail({ request: `Unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}.` });
  }
}

export function boundedText(value, field, { min = 1, max }) {
  if (typeof value !== 'string') {
    fail({ [field]: 'Must be text.' });
  }

  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    fail({ [field]: `Must contain between ${min} and ${max} characters.` });
  }

  return normalized;
}

export function optionalProjectKey(value) {
  if (value === undefined || value === '') {
    return undefined;
  }

  if (typeof value !== 'string' || !PROJECT_KEY_PATTERN.test(value.trim().toUpperCase())) {
    fail({
      projectKey: 'Use a Jira project key containing 2–20 letters, numbers, or underscores.',
    });
  }

  return value.trim().toUpperCase();
}

export function requestId(value) {
  if (typeof value !== 'string' || !REQUEST_ID_PATTERN.test(value)) {
    fail({ clientRequestId: 'A valid request identifier is required.' });
  }

  return value.toLowerCase();
}

export function decisionId(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    fail({ decisionId: 'A valid decision identifier is required.' });
  }

  return value;
}

export function expectedVersion(value) {
  if (!Number.isInteger(value) || value < 1) {
    fail({ expectedVersion: 'A positive record version is required.' });
  }

  return value;
}

export function decisionStatus(value, field = 'status') {
  if (typeof value !== 'string' || !DECISION_STATUSES.includes(value)) {
    fail({ [field]: 'Choose a supported decision state.' });
  }

  return value;
}

export function pageLimit(value) {
  if (value === undefined) {
    return 20;
  }

  if (!Number.isInteger(value) || value < 1 || value > 50) {
    fail({ limit: 'Page size must be between 1 and 50.' });
  }

  return value;
}

export function cursor(value) {
  if (value === undefined) {
    return undefined;
  }

  // Forge cursors are opaque tokens. Validate only their transport shape and
  // size; interpreting or reconstructing them would make pagination brittle.
  if (
    typeof value !== 'string' ||
    value.length < 1 ||
    value.length > 2048 ||
    [...value].some((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint < 32 || codePoint === 127;
    })
  ) {
    fail({ cursor: 'The pagination cursor is invalid.' });
  }

  return value;
}
