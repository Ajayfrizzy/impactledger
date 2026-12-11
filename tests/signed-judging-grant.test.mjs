import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { canonical } from '../src/admission/hosted-records.mjs';
import { verifySignedJudgingGrant } from '../src/admission/signed-judging-grant.mjs';
import { emptyResources } from '../src/admission/resource-window.mjs';

const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' });
const identity = {
  appId: 'app',
  environmentId: 'env',
  environmentType: 'PRODUCTION',
  installationId: 'installation',
  appVersion: '1.2.3',
};
const grant = {
  schemaVersion: 1,
  grantId: '1'.repeat(64),
  identity,
  release: '2'.repeat(64),
  mode: 'JUDGING',
  operators: ['operator'],
  actors: ['judge'],
  operations: ['listDecisions'],
  resources: { ...emptyResources(), readBytes: 1000 },
  issuedAt: '2026-12-01T00:00:00.000Z',
  notBefore: '2026-12-02T00:00:00.000Z',
  expiresAt: '2026-12-10T00:00:00.000Z',
  approvalDigest: '3'.repeat(64),
  allocationDigest: '4'.repeat(64),
};
const expected = {
  identity,
  release: grant.release,
  actor: 'judge',
  operation: 'listDecisions',
  approvalDigest: grant.approvalDigest,
  allocationDigest: grant.allocationDigest,
};
const signature = sign(null, Buffer.from(canonical(grant)), keys.privateKey).toString('base64url');
const run = (changes = {}) =>
  verifySignedJudgingGrant({
    grant,
    signature,
    publicKey,
    expected,
    now: Date.parse('2026-12-04T00:00:00.000Z'),
    ...changes,
  });

test('verifies an exact, time-bounded test-only Ed25519 grant', () => {
  assert.equal(run().grantId, grant.grantId);
});

test('rejects tampering, wrong signer, unsupported version and malformed signature', () => {
  for (const changes of [
    { grant: { ...grant, resources: { ...grant.resources, readBytes: 1001 } } },
    { grant: { ...grant, schemaVersion: 2 } },
    { signature: signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A') },
    { publicKey: generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }) },
  ])
    assert.throws(() => run(changes));
});

test('rejects wrong runtime, actor, operation, release, approval and time', () => {
  for (const changes of [
    { expected: { ...expected, identity: { ...identity, installationId: 'other' } } },
    { expected: { ...expected, actor: 'intruder' } },
    { expected: { ...expected, operation: 'createDecision' } },
    { expected: { ...expected, release: 'a'.repeat(64) } },
    { expected: { ...expected, allocationDigest: 'a'.repeat(64) } },
    { now: Date.parse(grant.expiresAt) },
    { now: Date.parse(grant.notBefore) - 1 },
  ])
    assert.throws(() => run(changes));
});
