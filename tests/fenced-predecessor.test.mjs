import test from 'node:test';
import assert from 'node:assert/strict';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { createHostedController } from '../src/admission/hosted-controller.mjs';
import { hash } from '../src/admission/hosted-records.mjs';

test('development successor validates fenced predecessor without asserting no prior writers', () => {
  const base = judgingHarness().config,
    c = structuredClone(base);
  c.identity.appVersion = '3.2.0';
  c.judging.approved = false;
  const p = {
    release: hash('old release'),
    configurationDigest: hash('old authorization'),
    authorityDigest: hash('old authority'),
    drainDigest: '',
    expiresAt: c.validUntil,
  };
  const d = {
    kind: 'existing-fenced-predecessor',
    binding: c.drain.binding,
    release: c.release,
    expiresAt: c.validUntil,
    inventoryDigest: hash('inventory'),
    sourceEvidenceDigest: hash('source evidence'),
    controlDigest: hash('control'),
  };
  d.digest = hash({
    kind: d.kind,
    binding: d.binding,
    expiresAt: d.expiresAt,
    inventoryDigest: d.inventoryDigest,
    sourceEvidenceDigest: d.sourceEvidenceDigest,
    controlDigest: d.controlDigest,
    predecessorRelease: p.release,
    predecessorConfigurationDigest: p.configurationDigest,
    predecessorAuthorityDigest: p.authorityDigest,
  });
  p.drainDigest = d.digest;
  c.drain = d;
  c.judging.predecessor = p;
  c.judging.initialization = {
    kind: d.kind,
    binding: d.binding,
    release: c.release,
    appVersion: '3.2.0',
    digest: d.digest,
    writerInventoryDigest: d.inventoryDigest,
    expiresAt: d.expiresAt,
    fenceEvidenceDigest: d.sourceEvidenceDigest,
  };
  const build = (config) =>
    createHostedController({ configuration: config, releaseIdentity: config.release });
  assert.equal(build(c).enabled, true);
  assert.equal(Object.hasOwn(c.judging.initialization, 'noPriorOrPendingWriters'), false);
  for (const [field, value] of [
    ['controlDigest', hash('wrong')],
    ['sourceEvidenceDigest', hash('wrong')],
  ]) {
    const altered = structuredClone(c);
    altered.drain[field] = value;
    assert.equal(build(altered).enabled, false);
  }
  const prod = structuredClone(c);
  prod.identity.environmentType = 'PRODUCTION';
  assert.equal(build(prod).enabled, false);
  const judge = structuredClone(c);
  judge.judging.approved = true;
  assert.equal(build(judge).enabled, false);
});
