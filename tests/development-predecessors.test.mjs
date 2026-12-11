import test from 'node:test';
import assert from 'node:assert/strict';
import record from '../src/admission/development-predecessors.json' with { type: 'json' };
import { bindingFor, hash } from '../src/admission/hosted-records.mjs';
import { createHostedController } from '../src/admission/hosted-controller.mjs';
import { judgingHarness } from './helpers/judging-admission.mjs';

function profile() {
  const c = structuredClone(judgingHarness().configuration);
  for (const k of ['appId', 'environmentId', 'installationId', 'environmentType'])
    c.identity[k] = record[k];
  c.identity.appVersion = '3.1.0';
  const binding = bindingFor(c.identity);
  c.financial.binding = binding;
  c.judging.approved = false;
  c.drain = {
    kind: 'existing-no-writer-capability',
    binding,
    release: c.release,
    expiresAt: c.validUntil,
    digest: hash(record),
    inventoryDigest: hash(record.inventory),
    sourceEvidenceDigest: hash(record.sourceEvidence),
  };
  Object.assign(c.judging.initialization, {
    kind: c.drain.kind,
    binding,
    appVersion: c.identity.appVersion,
    digest: c.drain.digest,
    writerInventoryDigest: c.drain.inventoryDigest,
  });
  return c;
}
const enabled = (c) =>
  createHostedController({ configuration: c, releaseIdentity: c.release }).enabled;
test('the public placeholder cannot enable the retired private predecessor classification', () => {
  assert.equal(record.classificationEnabled, false);
  assert.equal(enabled(profile()), false);
  for (const mutate of [
    (c) => (c.drain.inventoryDigest = hash([...record.inventory, { writer: true }])),
    (c) => (c.drain.sourceEvidenceDigest = hash('unknown')),
    (c) => (c.drain.digest = hash('other')),
    (c) => (c.identity.installationId = '11111111-1111-4111-8111-111111111111'),
    (c) => (c.identity.appVersion = '3.0.0'),
    (c) => (c.judging.approved = true),
    (c) => (c.judging.initialization.kind = 'existing-drained'),
    (c) => (c.judging.initialization.writerInventoryDigest = hash('other')),
    (c) => (c.drain.allVersionsTerminated = true),
    (c) => (c.drain.expiresAt = 'invalid'),
    (c) => (c.drain.release = hash('other')),
  ]) {
    const c = profile();
    mutate(c);
    assert.equal(enabled(c), false);
  }
});
test('legacy proof still requires definitive termination', () => {
  const c = structuredClone(judgingHarness().configuration);
  assert.equal(enabled(c), true);
  c.drain.allVersionsTerminated = false;
  assert.equal(enabled(c), false);
});

test('disabled predecessor cannot inspect or initialize hosted state', async () => {
  const { hostedHarness } = await import('./helpers/hosted-admission.mjs');
  const h = hostedHarness({ configuration: profile() });
  h.setRuntime({
    ...h.runtime,
    environmentAri: { environmentId: record.environmentId },
    installationAri: { installationId: record.installationId },
    appVersion: '3.1.0',
  });
  assert.equal((await h.inspect()).ok, false);
  assert.equal((await h.open('MAINTENANCE')).ok, false);
});
