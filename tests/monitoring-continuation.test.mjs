import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { caseHarness } from './helpers/case-harness.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { stableId } from '../src/decisions/service.mjs';
import { protectService } from '../src/admission/boundary.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { toResolverResult } from '../src/decisions/errors.mjs';
import { CONSISTENCY, consistencyIdentity } from '../src/dependencies/consistency.mjs';
async function fixture() {
  const h = await caseHarness({ installationId: INSTALLATION }),
    judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  judge.tick(120000);
  const keys = Array.from({ length: 200 }, (_, n) =>
    stableId('audit', h.parent.id, String(n + 1), 'decision.updated'),
  );
  for (const [key, n] of keys.map((k, n) => [k, n]))
    h.storage.entities.get('impactledger-audit-event').set(key, {
      decisionId: h.parent.id,
      actorAccountId: 'manager',
      action: 'decision.updated',
      occurredAt: h.now(),
      decisionVersion: n + 1,
      changes: { title: { from: 'a', to: 'b' } },
    });
  const storage = scopeStorage(h.storage);
  let calls = 0;
  const service = protectService('monitoring', {
    getDecisionMonitoring: () =>
      toResolverResult(async () => {
        calls++;
        await storage.entity('impactledger-decision').get(h.parent.id);
        await storage.entity(CONSISTENCY).get(consistencyIdentity(INSTALLATION).key);
        for (const key of keys) await storage.entity('impactledger-audit-event').get(key);
        return { decisionId: h.parent.id, coverage: 'bounded-observation', complete: false };
      }),
  });
  const request = { decisionId: h.parent.id, expectedDecisionVersion: 1 };
  const page = (continuation, actor = 'manager', patch = {}) =>
    judge.invoke(
      'getDecisionMonitoring',
      { ...request, ...patch, ...(continuation ? { continuation } : {}) },
      service.getDecisionMonitoring,
      actor,
    );
  return { h, judge, keys, page, calls: () => calls };
}
test('R-G03C monitoring pauses without results and completes a fresh server journal', async () => {
  const f = await fixture(),
    first = await f.page();
  assert.equal(first.ok, true);
  assert.equal(first.data.observation.status, 'partial');
  assert.equal(first.data.indicators, undefined);
  f.judge.tick(60000);
  const second = await f.page(first.data.observation.continuation);
  assert.equal(second.ok, true);
  assert.equal(second.data.observation.status, 'complete');
  f.judge.tick(120000);
  assert.equal((await f.page(first.data.observation.continuation)).ok, false);
  for (const [key, row] of f.h.storage.entities.get('impactledger-admission-lease'))
    if (key.startsWith('admissionobservation_')) {
      assert.equal(row.data.includes('"title"'), false);
      assert.equal(row.data.includes('"changes"'), false);
    }
});
for (const misuse of [
  'actor',
  'selected-record',
  'tamper',
  'expiry',
  'generation',
  'source-change',
  'permission-loss',
])
  test(`R-G03C continuation rejects ${misuse}`, async () => {
    const f = await fixture(),
      first = await f.page();
    assert.equal(first.ok, true);
    const cursor = first.data.observation.continuation;
    f.judge.tick(120000);
    let response;
    if (misuse === 'actor') response = await f.page(cursor, 'reviewer');
    if (misuse === 'selected-record')
      response = await f.page(cursor, 'manager', { decisionId: 'decision_' + 'b'.repeat(32) });
    if (misuse === 'tamper') response = await f.page(cursor.slice(0, -4) + 'AAAA');
    if (misuse === 'expiry') {
      f.judge.tick(900001);
      response = await f.page(cursor);
    }
    if (misuse === 'generation') {
      await f.judge.close();
      await f.judge.openJudging();
      response = await f.page(cursor);
    }
    if (misuse === 'source-change') {
      const map = f.h.storage.entities.get('impactledger-audit-event'),
        row = map.get(f.keys[0]);
      map.set(f.keys[0], { ...row, changes: { title: { from: 'a', to: 'changed' } } });
      response = await f.page(cursor);
    }
    if (misuse === 'permission-loss') {
      f.judge.setRuntime({
        ...f.judge.runtime,
        installationAri: { installationId: '99999999-9999-4999-8999-999999999999' },
      });
      response = await f.page(cursor);
    }
    assert.equal(response.ok, false);
    assert.equal(response.data, undefined);
    assert.equal(f.calls(), 1);
  });
test('R-G03C interrupted read-only page can explicitly retry the same signed checkpoint', async () => {
  const f = await fixture(),
    first = await f.page();
  f.judge.tick(120000);
  const batch = f.h.storage.batchGet.bind(f.h.storage);
  let failed = false;
  f.h.storage.batchGet = async (items) => {
    if (!failed && items.some((v) => v.entityName === 'impactledger-audit-event')) {
      failed = true;
      throw Error('Synthetic transient read failure');
    }
    return batch(items);
  };
  assert.equal((await f.page(first.data.observation.continuation)).ok, false);
  f.judge.tick(120000);
  assert.equal(
    (await f.page(first.data.observation.continuation)).data.observation.status,
    'complete',
  );
});
