import { committedValue } from '../decisions/ownership.mjs';
import { Buffer } from 'node:buffer';
import { digest, bytes } from '../changes/records.mjs';
import { cursor as validateCursor, DECISION_STATUSES } from '../decisions/validation.mjs';
import { exact, domain, version, text } from '../cases/records.mjs';
export { exact, domain, version, text };
export const iso = (v) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export const fail = () => {
  throw new Error('Consequence observation is unavailable.');
};
export function decision(raw, key) {
  raw = committedValue(raw);
  exact(
    raw,
    [
      'title',
      'description',
      'rationale',
      'projectKey',
      'status',
      'ownerAccountId',
      'createdByAccountId',
      'version',
      'createdAt',
      'updatedAt',
      'supersededByDecisionId',
      'deletionState',
      'deletionRequestedAt',
      'deletionRequestedByAccountId',
    ],
    [
      'title',
      'description',
      'rationale',
      'status',
      'ownerAccountId',
      'createdByAccountId',
      'version',
      'createdAt',
      'updatedAt',
    ],
  );
  domain(key, 'decision');
  version(raw.version);
  text(raw.title, 120);
  text(raw.description, 5000);
  text(raw.rationale, 5000);
  text(raw.ownerAccountId, 200);
  text(raw.createdByAccountId, 200);
  if (!DECISION_STATUSES.includes(raw.status) || !iso(raw.createdAt) || !iso(raw.updatedAt)) fail();
  if (raw.projectKey !== undefined && !/^[A-Z][A-Z0-9_]{1,19}$/.test(raw.projectKey)) fail();
  if (raw.supersededByDecisionId !== undefined) domain(raw.supersededByDecisionId, 'decision');
  if (
    raw.deletionState !== undefined &&
    (raw.deletionState !== 'requested' ||
      !iso(raw.deletionRequestedAt) ||
      typeof raw.deletionRequestedByAccountId !== 'string')
  )
    fail();
  return { ...raw, id: key };
}
export function rawPage(page, ledger, maximum = 20) {
  if (!page || !Array.isArray(page.results) || page.results.length > maximum) fail();
  validateCursor(page.nextCursor);
  ledger.rawRows += page.results.length;
  const rows = [],
    seen = new Map();
  for (const r of page.results) {
    if (
      !r ||
      typeof r.key !== 'string' ||
      !r.value ||
      typeof r.value !== 'object' ||
      Array.isArray(r.value)
    )
      fail();
    if (seen.has(r.key)) {
      if (seen.get(r.key) !== digest(r.value)) fail();
      continue;
    }
    seen.set(r.key, digest(r.value));
    rows.push(r);
  }
  return rows;
}
export function decodeCursor(value, binding) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(value)) fail();
  const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  exact(parsed, ['v', 'binding', 'cursor']);
  if (parsed.v !== 1 || parsed.binding !== digest(binding)) fail();
  return validateCursor(parsed.cursor);
}
export function encodeCursor(value, binding) {
  if (!value) return undefined;
  validateCursor(value);
  return Buffer.from(JSON.stringify({ v: 1, binding: digest(binding), cursor: value })).toString(
    'base64url',
  );
}
export function envelope(data) {
  if (bytes({ ok: true, data }) > 262144) fail();
  return data;
}
