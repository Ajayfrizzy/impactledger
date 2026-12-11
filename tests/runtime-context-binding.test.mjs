import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hostedHarness, INSTALLATION, ROOT } from './helpers/hosted-admission.mjs';

const otherCloud = '99999999-9999-4999-8999-999999999999';
test('backend installation metadata binds the cloud passed to admitted services', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const result = await h.invoke('getDecision', { decisionId: ROOT }, async (request) => ({
    ok: true,
    data: { cloudId: request.context.cloudId },
  }));
  assert.equal(result.ok, true);
  assert.equal(result.data.cloudId, INSTALLATION);
});
test('contradictory cloud and installation metadata deny before business dispatch', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const request = h.request({ decisionId: ROOT }, 'manager');
  request.context.cloudId = otherCloud;
  let calls = 0;
  assert.equal(
    (
      await h.controller.invoke('getDecision', request, async () => {
        calls++;
      })
    ).ok,
    false,
  );
  const valid = h.runtime;
  h.setRuntime({
    ...valid,
    installation: { ari: { installationId: otherCloud }, contexts: [{ cloudId: INSTALLATION }] },
  });
  assert.equal(
    (
      await h.invoke('getDecision', { decisionId: ROOT }, async () => {
        calls++;
      })
    ).ok,
    false,
  );
  h.setRuntime({
    ...valid,
    installation: {
      ...valid.installation,
      contexts: [{ cloudId: INSTALLATION }, { cloudId: otherCloud }],
    },
  });
  assert.equal(
    (
      await h.invoke('getDecision', { decisionId: ROOT }, async () => {
        calls++;
      })
    ).ok,
    false,
  );
  assert.equal(calls, 0);
});
test('without backend installation context a frontend cloud claim is not forwarded', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const runtime = { ...h.runtime };
  delete runtime.installation;
  h.setRuntime(runtime);
  const result = await h.invoke('getDecision', { decisionId: ROOT }, async (request) => ({
    ok: true,
    data: { cloud: request.context.cloudId ?? null },
  }));
  assert.equal(result.ok, true);
  assert.equal(result.data.cloud, null);
});
