import { APP_ID } from './policy.mjs';
import { STAGING_FINANCIAL_BASIS } from './staging-policy.mjs';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { createHostedController } from './hosted-controller.mjs';
import { bindingFor, hash } from './hosted-records.mjs';
import { RESOLVER_CLASSES } from './registry.mjs';

// Review inputs are comparison values, never an attestation or a source of runtime authority.
export function validateStagingRelease({
  configuration,
  release,
  fixtureSource,
  bundleFiles,
  expected,
}) {
  const required = [
    'authorizationDigest',
    'bundleDigest',
    'fixtureConfigDigest',
    'installationBindingDigest',
    'release',
  ];
  if (!expected || Object.keys(expected).sort().join() !== required.sort().join())
    throw Error('Invalid staging review inputs');
  if (
    !configuration ||
    configuration.enabled !== true ||
    configuration.financial?.basis !== STAGING_FINANCIAL_BASIS ||
    configuration.identity?.appId !== APP_ID ||
    configuration.identity?.environmentType !== 'STAGING' ||
    configuration.staging?.approved !== true ||
    configuration.judging?.approved !== false ||
    configuration.release !== release ||
    !createHostedController({ configuration, releaseIdentity: release }).enabled
  )
    throw Error('Invalid staging authorization');
  const names = Object.keys(RESOLVER_CLASSES).filter(
    (n) => !['getText', 'admissionOperator'].includes(n),
  );
  if (names.some((name) => !Object.hasOwn(configuration.operations, name)))
    throw Error('Incomplete ordinary product operations');
  if (
    typeof fixtureSource !== 'string' ||
    !/HOSTED_VERIFICATION_CLIENT_MODE: boolean = false;/.test(fixtureSource)
  )
    throw Error('Finite verification presentation must be disabled');
  if (
    !Array.isArray(bundleFiles) ||
    !bundleFiles.length ||
    bundleFiles.some((f) => !f.path || !Buffer.isBuffer(f.content))
  )
    throw Error('Missing ordinary browser bundle');
  const contents = bundleFiles
    .map((f) => ({ path: f.path, sha256: createHash('sha256').update(f.content).digest('hex') }))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (new Set(contents.map((x) => x.path)).size !== contents.length)
    throw Error('Duplicate bundle path');
  const actual = {
    authorizationDigest: hash(configuration),
    bundleDigest: hash(contents),
    fixtureConfigDigest: hash(fixtureSource),
    installationBindingDigest: bindingFor(configuration.identity),
    release,
  };
  for (const key of required)
    if (actual[key] !== expected[key]) throw Error(`Staging review input mismatch: ${key}`);
  return actual;
}
