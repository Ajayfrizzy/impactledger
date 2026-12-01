import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  authorize,
  projectRecord,
  requireStable,
  envelopeBytes,
  LIMITS,
  SCHEMA_VERSION,
} from '../src/follow-through-export/contract.mjs';

test('owner/creator only; deletion review does not deny authored export', () => {
  const parent = {
    ownerAccountId: 'owner',
    createdByAccountId: 'creator',
    deletionState: 'requested',
  };
  authorize(parent, 'owner');
  authorize(parent, 'creator');
  assert.throws(() => authorize(parent, 'reader'), { code: 'FORBIDDEN' });
  assert.throws(() => authorize(null, 'owner'), { code: 'NOT_FOUND' });
});
test('invalid, reserved and cross-parent/child candidates never project', () => {
  for (const kind of ['commitment', 'participant', 'audit']) {
    for (const value of [
      null,
      {},
      { decisionId: 'p', creationState: 'reserved' },
      { decisionId: 'other', commitmentId: 'c' },
      { decisionId: 'p', commitmentId: 'other' },
    ])
      assert.equal(projectRecord(kind, value, 'p', 'c'), undefined);
  }
});
test('direct observation drift fails closed', () => {
  requireStable({ version: 1 }, { version: 1 });
  for (const after of [null, { version: 2 }, { version: 1, consentCycle: 2 }])
    assert.throws(() => requireStable({ version: 1 }, after), { code: 'EXPORT_CHANGED' });
});
test('UTF-8 budget includes success envelope and metadata', () => {
  const data = { schemaVersion: SCHEMA_VERSION, complete: false, text: '😀' };
  assert.equal(envelopeBytes(data), Buffer.byteLength(JSON.stringify({ ok: true, data })));
  assert.ok(envelopeBytes({ text: '😀'.repeat(LIMITS.bytes) }) > LIMITS.bytes);
  assert.equal(2 + 1 + 3 + 6 + 3 + 3, LIMITS.operations);
  assert.equal(50 + 3 * 50 + 3, LIMITS.rawRows);
});
