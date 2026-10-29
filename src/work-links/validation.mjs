import { DecisionError } from '../decisions/errors.mjs';

export const RELATIONSHIP_INTENTS = Object.freeze(['implements', 'depends-on', 'affected-by']);

const LINK_ID_PATTERN = /^worklink_[a-f0-9]{32}$/;
const ISSUE_REFERENCE_PATTERN = /^(?:[A-Z][A-Z0-9_]{1,19}-[1-9][0-9]*|[1-9][0-9]{0,18})$/;

function fail(fieldErrors) {
  throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', { fieldErrors });
}

export function jiraIssueReference(value) {
  if (typeof value !== 'string') {
    fail({ jiraIssue: 'Enter a Jira work-item key or numeric ID.' });
  }
  const normalized = value.trim().toUpperCase();
  if (!ISSUE_REFERENCE_PATTERN.test(normalized)) {
    fail({ jiraIssue: 'Enter a Jira work-item key such as IMP-123 or a numeric issue ID.' });
  }
  return normalized;
}

export function relationshipIntent(value) {
  if (typeof value !== 'string' || !RELATIONSHIP_INTENTS.includes(value)) {
    fail({ relationshipIntent: 'Choose implements, depends on, or affected by.' });
  }
  return value;
}

export function workLinkId(value) {
  if (typeof value !== 'string' || !LINK_ID_PATTERN.test(value)) {
    fail({ workLinkId: 'A valid decision work-link identifier is required.' });
  }
  return value;
}
