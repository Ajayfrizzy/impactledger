import { validRecord } from '../cases/records.mjs';
import { CASE } from '../cases/schema.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { cursor } from '../decisions/validation.mjs';
const reject = () => {
  throw new Error('Current authored evidence is unavailable.');
};
export function observedPage(page, maximum) {
  if (!page || !Array.isArray(page.values) || page.values.length > maximum) reject();
  cursor(page.nextCursor);
  const keys = new Set();
  for (const value of page.values) {
    if (!value || typeof value.id !== 'string' || keys.has(value.id)) reject();
    keys.add(value.id);
  }
  return page.values;
}
export function authoredRecord(entity, record, key, decisionId, caseId) {
  if (!record || record.id !== key) reject();
  const raw = { ...record };
  delete raw.id;
  if (
    !validRecord(entity, raw, key) ||
    record.decisionId !== decisionId ||
    (entity === PROPOSAL && record.caseId !== caseId) ||
    ![CASE, PROPOSAL].includes(entity)
  )
    reject();
  return record;
}
export function activeAssociations(page, decisionId) {
  const values = observedPage(page, 20);
  for (const link of values)
    if (
      !/^worklink_[a-f0-9]{32}$/.test(link.id) ||
      link.decisionId !== decisionId ||
      link.status !== 'active' ||
      !Number.isInteger(link.version) ||
      link.version < 1 ||
      link.version > 2147483647 ||
      typeof link.jiraIssueId !== 'string' ||
      !/^\d+$/.test(link.jiraIssueId)
    )
      reject();
  return page;
}
