import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNativeProduction } from '../src/admission/native-production.mjs';
import { validateJudging } from '../src/admission/judging-configuration.mjs';
import { fixture } from './helpers/native-installation.mjs';
import { judgingHarness } from './helpers/judging-admission.mjs';

const day = 86400000;
const until = (start, duration) => new Date(Date.parse(start) + duration).toISOString();

test('native production policy admits exactly sixty days and rejects one millisecond more', () => {
  const { policy, options } = fixture();
  for (const [duration, enabled] of [
    [60 * day, true],
    [60 * day + 1, false],
  ]) {
    const candidate = { ...policy, validUntil: until(policy.validFrom, duration) };
    assert.equal(createNativeProduction({ ...options, policy: candidate }).enabled, enabled);
  }
});

test('non-native judging keeps its thirty-one day boundary', () => {
  const c = structuredClone(judgingHarness().configuration);
  c.validUntil = until(c.validFrom, 60 * day);
  c.judging.validUntil = until(c.judging.validFrom, 31 * day);
  assert.doesNotThrow(() => validateJudging(c));
  c.judging.validUntil = until(c.judging.validFrom, 31 * day + 1);
  assert.throws(() => validateJudging(c));
});
