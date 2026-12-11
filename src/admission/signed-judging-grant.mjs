import { createPublicKey, verify } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { RESOLVER_CLASSES } from './registry.mjs';
import { canonical, exact, fail, hex, text, utc } from './hosted-records.mjs';
import { validateResources } from './resource-window.mjs';

// This verifier is deliberately not an admission grant: the controller must additionally enforce
// issuance, replay, allocation, initialization, roles, revocation, leases and closure.
export function verifySignedJudgingGrant({ grant, signature, publicKey, expected, now }) {
  try {
    exact(grant, [
      'schemaVersion',
      'grantId',
      'identity',
      'release',
      'mode',
      'operators',
      'actors',
      'operations',
      'resources',
      'issuedAt',
      'notBefore',
      'expiresAt',
      'approvalDigest',
      'allocationDigest',
    ]);
    exact(grant.identity, [
      'appId',
      'environmentId',
      'environmentType',
      'installationId',
      'appVersion',
    ]);
    exact(expected, [
      'identity',
      'release',
      'actor',
      'operation',
      'approvalDigest',
      'allocationDigest',
    ]);
    exact(expected.identity, [
      'appId',
      'environmentId',
      'environmentType',
      'installationId',
      'appVersion',
    ]);
    if (
      grant.schemaVersion !== 1 ||
      !hex(grant.grantId) ||
      !hex(grant.release) ||
      !hex(grant.approvalDigest) ||
      !hex(grant.allocationDigest) ||
      grant.mode !== 'JUDGING' ||
      grant.identity.environmentType !== 'PRODUCTION' ||
      !Object.values(grant.identity).every(text) ||
      canonical(grant.identity) !== canonical(expected.identity) ||
      grant.release !== expected.release ||
      grant.approvalDigest !== expected.approvalDigest ||
      grant.allocationDigest !== expected.allocationDigest ||
      !Number.isSafeInteger(now) ||
      ![grant.issuedAt, grant.notBefore, grant.expiresAt].every(utc) ||
      grant.issuedAt > grant.notBefore ||
      grant.notBefore >= grant.expiresAt ||
      now < Date.parse(grant.notBefore) ||
      now >= Date.parse(grant.expiresAt) ||
      !text(expected.actor)
    )
      fail();
    for (const [values, max] of [
      [grant.operators, 2],
      [grant.actors, 8],
    ]) {
      if (
        !Array.isArray(values) ||
        !values.length ||
        values.length > max ||
        !values.every(text) ||
        new Set(values).size !== values.length
      )
        fail();
    }
    if (!grant.operators.includes(expected.actor) && !grant.actors.includes(expected.actor)) fail();
    if (
      !Array.isArray(grant.operations) ||
      !grant.operations.length ||
      new Set(grant.operations).size !== grant.operations.length ||
      !grant.operations.every((name) => Object.hasOwn(RESOLVER_CLASSES, name)) ||
      !grant.operations.includes(expected.operation)
    )
      fail();
    validateResources(grant.resources);
    const key = createPublicKey(publicKey);
    if (
      key.asymmetricKeyType !== 'ed25519' ||
      typeof signature !== 'string' ||
      !/^[A-Za-z0-9_-]{86}$/.test(signature)
    )
      fail();
    const bytes = Buffer.from(signature, 'base64url');
    if (
      bytes.length !== 64 ||
      bytes.toString('base64url') !== signature ||
      !verify(null, Buffer.from(canonical(grant)), key, bytes)
    )
      fail();
    return Object.freeze(JSON.parse(canonical(grant)));
  } catch {
    fail();
  }
}
