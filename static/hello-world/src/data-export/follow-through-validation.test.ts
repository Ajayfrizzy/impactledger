import { expect, it } from 'vitest';
import { validateFollowThrough } from './follow-through-validation';
import { validResponse } from './follow-through-fixture';
const id = 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
it('accepts valid bounded response and rejects malformed/private/wrong-decision/oversized data', () => {
  expect(validateFollowThrough(validResponse(), id).decision.id).toBe(id);
  for (const response of [null, { ok: 'true' }, { ...validResponse(), extra: 'private' }])
    expect(() => validateFollowThrough(response, id)).toThrow();
  expect(() => validateFollowThrough(validResponse(), 'other')).toThrow();
  const privateData = validResponse();
  Object.assign(privateData.data.decision, { creationToken: 'secret' });
  expect(() => validateFollowThrough(privateData, id)).toThrow();
  const huge = validResponse();
  huge.data.decision.title = '😀'.repeat(150000);
  expect(() => validateFollowThrough(huge, id)).toThrow();
});

it('accepts actual backend creation, consent, submission, cancellation and reopening history', async () => {
  const { default: fixture } = await import('./lifecycle-export.fixture.json');
  expect(
    validateFollowThrough(fixture, fixture.data.decision.id).auditHistory.length,
  ).toBeGreaterThan(1);
  const cycles = fixture.data.auditHistory
    .flatMap((v) => [v.changes.assigneeConsentCycle, v.changes.reviewerConsentCycle])
    .filter(Boolean);
  expect(cycles.some((v) => v?.from === 'unset' && typeof v.to === 'number')).toBe(true);
  expect(cycles.some((v) => typeof v?.from === 'number' && v.to === 'unset')).toBe(true);
});
it('rejects invalid enums, category contradictions and numeric audit strings', async () => {
  const wrong = validResponse();
  wrong.data.decision.status = 'unknown';
  expect(() => validateFollowThrough(wrong, id)).toThrow();
  const category = validResponse();
  category.data.completeness.categories.historicalOutcomes.reason = 'direct-revalidated';
  expect(() => validateFollowThrough(category, id)).toThrow();
  const { default: original } = await import('./lifecycle-export.fixture.json');
  const bad = structuredClone(original);
  const event = bad.data.auditHistory.find((v) => v.changes.assigneeConsentCycle);
  if (!event?.changes.assigneeConsentCycle) throw new Error('Missing cycle fixture');
  Object.assign(event.changes.assigneeConsentCycle, { to: 'arbitrary' });
  expect(() => validateFollowThrough(bad, id)).toThrow();
});
