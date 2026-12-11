import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { identity } from './helpers/hosted-admission.mjs';
import { CONTROL, canonical, controlKey, hash } from '../src/admission/hosted-records.mjs';
import { createHostedController } from '../src/admission/hosted-controller.mjs';

function stagingHarness(basis = 'owner-approved-staging-controlled-spend') {
  const grantDigest = hash('synthetic staging grant');
  const h = judgingHarness({
    patch: {
      financial: { basis },
      identity: { ...identity, environmentType: 'STAGING' },
      judging: { approved: false },
      staging: {
        approved: true,
        grantDigest,
        allocationDigest: hash('synthetic aggregate remaining evidence'),
        availableResources: {
          sdkRequests: 100000,
          readUnits: 100000,
          writeUnits: 100000,
          readBytes: 80000000,
          writeBytes: 80000000,
          computeGBMillis: 150000000,
          logBytes: 500000000,
          retainedBytes: 64000000,
        },
        validFrom: '2026-12-01T11:00:00.000Z',
        validUntil: '2026-12-01T13:00:00.000Z',
      },
    },
  });
  const openStaging = async (digest = grantDigest) =>
    h.op({
      action: 'admit-staging',
      expectedGeneration: await h.generation(),
      approvalDigest: h.config.approvalDigest,
      financeDigest: h.config.financial.digest,
      drainEvidenceDigest: h.config.drain.digest,
      stagingGrantDigest: digest,
      expiresAt: h.config.staging.validUntil,
    });
  return { ...h, openStaging };
}

test('staging grants ordinary selectors only after bounded maintenance and denies judging', async () => {
  const h = stagingHarness();
  assert.equal(h.controller.enabled, true);
  assert.equal((await h.openStaging()).ok, false);
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  assert.equal((await h.maintenance('verify-supported-primitives')).ok, true);
  assert.equal((await h.maintenance('initialize-consistency')).ok, true);
  assert.equal((await h.close()).ok, true);
  assert.equal((await h.openStaging(hash('wrong'))).ok, false);
  assert.equal((await h.openJudging()).ok, false);
  assert.equal((await h.openStaging()).ok, true);
  let calls = 0;
  const op = () => {
    calls++;
    return { ok: true, data: {} };
  };
  assert.equal((await h.invoke('listDecisions', { limit: 20 }, op)).ok, true);
  assert.equal((await h.invoke('listDecisions', { limit: 20 }, op, 'unknown')).ok, false);
  assert.equal(calls, 1);
  assert.equal((await h.close()).ok, true);
  assert.equal((await h.invoke('listDecisions', { limit: 20 }, op)).ok, false);
  assert.equal(calls, 1);
});

test('staging configuration fails closed for production, judging approval or malformed grant', () => {
  const h = stagingHarness();
  assert.equal(stagingHarness('owner-confirmed-zero-and-no-card').controller.enabled, true);
  for (const change of [
    (c) => {
      c.financial.basis = 'arbitrary';
    },
    (c) => {
      c.financial.allocationReviewed = false;
    },
    (c) => {
      c.identity.environmentType = 'PRODUCTION';
    },
    (c) => {
      c.identity.environmentType = 'DEVELOPMENT';
    },
    (c) => {
      c.judging.approved = true;
    },
    (c) => {
      c.staging.approved = false;
    },
    (c) => {
      c.staging.grantDigest = 'invalid';
    },
    (c) => {
      c.staging.availableResources.sdkRequests = 1;
    },
  ]) {
    const config = structuredClone(h.config);
    change(config);
    assert.equal(
      createHostedController({ configuration: config, releaseIdentity: config.release }).enabled,
      false,
    );
  }
});

test('staging release validation binds exact profile, ordinary presentation and all bundle bytes', async () => {
  const { createHash } = await import('node:crypto');
  const { validateStagingRelease } = await import('../src/admission/staging-release.mjs');
  const { bindingFor } = await import('../src/admission/hosted-records.mjs');
  const h = stagingHarness();
  const fixtureSource = 'export const HOSTED_VERIFICATION_CLIENT_MODE: boolean = false;';
  const bundleFiles = [{ path: 'index.html', content: Buffer.from('ordinary product') }];
  const expected = {
    authorizationDigest: hash(h.config),
    bundleDigest: hash([
      {
        path: 'index.html',
        sha256: createHash('sha256').update(bundleFiles[0].content).digest('hex'),
      },
    ]),
    fixtureConfigDigest: hash(fixtureSource),
    installationBindingDigest: bindingFor(h.config.identity),
    release: h.config.release,
  };
  const args = {
    configuration: h.config,
    release: h.config.release,
    fixtureSource,
    bundleFiles,
    expected,
  };
  assert.deepEqual(validateStagingRelease(args), expected);
  assert.throws(() =>
    validateStagingRelease({
      ...args,
      bundleFiles: [{ path: 'index.html', content: Buffer.from('different') }],
    }),
  );
  assert.throws(() =>
    validateStagingRelease({ ...args, fixtureSource: fixtureSource.replace('false', 'true') }),
  );
  assert.throws(() =>
    validateStagingRelease({
      ...args,
      expected: { ...expected, authorizationDigest: hash('other') },
    }),
  );
  const incomplete = structuredClone(h.config);
  delete incomplete.operations.listDecisions;
  assert.throws(() => validateStagingRelease({ ...args, configuration: incomplete }));
});

test('staging authorization cannot be multiplied by a multi-profile artifact', () => {
  const h = stagingHarness();
  const sibling = structuredClone(h.config);
  sibling.identity.installationId = '99999999-9999-4999-8999-999999999999';
  assert.equal(
    createHostedController({
      configuration: { enabled: true, profiles: [h.config, sibling] },
      releaseIdentity: h.config.release,
    }).enabled,
    false,
  );
});

test('revised staging grant permits emergency close after ordinary allocation is exhausted', async () => {
  const h = stagingHarness();
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  assert.equal((await h.maintenance('verify-supported-primitives')).ok, true);
  assert.equal((await h.maintenance('initialize-consistency')).ok, true);
  assert.equal((await h.close()).ok, true);
  assert.equal((await h.openStaging()).ok, true);
  const records = h.storage.entities.get(CONTROL);
  const key = controlKey(h.binding);
  const record = records.get(key);
  const data = JSON.parse(record.data);
  for (const dimension of Object.keys(data.resourceRemaining))
    data.resourceRemaining[dimension] = 0;
  record.data = canonical(data);
  const denied = await h.invoke('listDecisions', {}, () =>
    assert.fail('Exhausted grant reached product'),
  );
  assert.equal(denied.error.code, 'ALLOCATION_EXHAUSTED');
  assert.equal(
    (
      await h.op({
        action: 'close',
        expectedGeneration: record.generation,
        reason: 'Emergency closure',
      })
    ).ok,
    true,
  );
  assert.equal(records.get(key).state, 'CLOSED');
});

test('controlled staging ceilings cover the reviewed workload in individual and aggregate validation', () => {
  const config = stagingHarness().config;
  const enabled = (profile) =>
    [profile, { enabled: true, profiles: [profile] }].map(
      (configuration) =>
        createHostedController({ configuration, releaseIdentity: profile.release }).enabled,
    );
  for (const [readBytes, readUnits, expected] of [
    [206138000, 105872, true],
    [250000000, 125000, true],
    [250000001, 125000, false],
    [250000000, 125001, false],
  ]) {
    for (const budget of [config.judging.resourceBudget, config.staging.availableResources])
      Object.assign(budget, { readBytes, readUnits });
    assert.deepEqual(enabled(config), [expected, expected]);
  }
  for (const budget of [config.judging.resourceBudget, config.staging.availableResources])
    Object.assign(budget, { readBytes: 206138000, readUnits: 105872 });
  config.financial.basis = 'owner-confirmed-zero-and-no-card';
  assert.deepEqual(enabled(config), [false, false]);
});
test('targeted register denial returns a reference correlated with safe phase evidence', async () => {
  const h = stagingHarness();
  const r = await h.invoke(
    'listDecisions',
    { ownedByMe: true, projectKey: 'private-value' },
    () => {
      throw Error('secret');
    },
  );
  const entry = h.ledger.find((e) => e.event === 'operation-failure');
  assert.equal(entry.phase, 'admission');
  assert.equal(entry.code, 'INTERNAL_ERROR');
  assert.ok(r.error.message.includes(entry.reference));
  assert.deepEqual(Object.keys(entry).sort(), ['code', 'event', 'phase', 'reference', 'resolver']);
  assert.ok(!JSON.stringify(entry).includes('private-value'));
});
