import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgingHarness, ordinaryResources } from './helpers/judging-admission.mjs';
import { caseHarness } from './helpers/case-harness.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { CONTROL, controlKey } from '../src/admission/hosted-records.mjs';
import { CONTROL_RESOURCES } from '../src/admission/resource-window.mjs';

test('separately reserved closure releases lease after local resource exhaustion', async () => {
  const h = await caseHarness({ installationId: INSTALLATION });
  const judge = judgingHarness({
    storage: h.storage,
    resources: { getDecision: { ...ordinaryResources(), sdkRequests: 16 } },
  });
  await judge.bootstrapJudging();
  judge.tick(120000);
  const remaining = () =>
    JSON.parse(h.storage.entities.get(CONTROL).get(controlKey(judge.binding)).data)
      .resourceRemaining;
  const before = remaining();
  const result = await judge.invoke('getDecision', { decisionId: h.parent.id }, async () => {
    const storage = scopeStorage(h.storage);
    for (let n = 0; n < 50; n++) await storage.entity('impactledger-decision').get(h.parent.id);
    return { ok: true, data: {} };
  });
  const after = remaining();
  assert.equal(before.readBytes - after.readBytes, 128000 + CONTROL_RESOURCES.readBytes);
  assert.equal(before.sdkRequests - after.sdkRequests, 16 + CONTROL_RESOURCES.sdkRequests);
  const inspection = await judge.inspect();
  console.log(
    'LOCAL_EXHAUSTION',
    JSON.stringify({
      result,
      inspection: inspection.data,
      ledger: judge.ledger.findLast((x) => x.event === 'admitted-invocation'),
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(inspection.data.activeLeases, 0);
  assert.equal(inspection.data.idleLeases, 2);
});
