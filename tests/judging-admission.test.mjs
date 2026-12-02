import { setTimeout } from 'node:timers';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { caseHarness, ok } from './helpers/case-harness.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { CONTROL, controlKey, canonical } from '../src/admission/hosted-records.mjs';

test('R-G03C synthetic JUDGING creates/reads/lists future decision without compiled storage keys', async () => {
  const h = await caseHarness({ installationId: INSTALLATION }),
    judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  const payload = {
    clientRequestId: h.uuid(),
    title: 'New judging decision',
    description: 'Ordinary authored data',
    rationale: 'Dynamic exact intent',
  };
  const created = await judge.invoke('createDecision', payload, (r) =>
    h.decisionService.createDecision(r),
  );
  assert.equal(created.ok, true, canonical({ created, ledger: judge.ledger.at(-1) }));
  const id = created.data.decision.id;
  assert.equal(
    (await judge.invoke('getDecision', { decisionId: id }, h.decisionService.getDecision)).ok,
    true,
  );
  const listed = await judge.invoke(
    'listDecisions',
    { limit: 20 },
    h.decisionService.listDecisions,
  );
  assert.equal(listed.ok, true, canonical(listed));
  assert.ok(
    listed.data.values?.some((v) => v.id === id) || listed.data.decisions?.some((v) => v.id === id),
  );
});
test('R-G03C wrong/expired judging authority and unrecognized installation cannot open', async () => {
  const h = judgingHarness();
  assert.equal((await h.openJudging()).ok, false);
  const before = canonical([...h.storage.entities]);
  h.setRuntime({
    ...h.runtime,
    installationAri: { installationId: '99999999-9999-4999-8999-999999999999' },
  });
  assert.equal((await h.inspect()).ok, false);
  assert.equal(canonical([...h.storage.entities]), before);
});
test('R-G03C private probes do not authorize unrelated child data', async () => {
  const h = await caseHarness({ installationId: INSTALLATION }),
    judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  const other = ok(
    await h.decisionService.createDecision(
      h.request({
        clientRequestId: h.uuid(),
        title: 'Unrelated parent',
        description: 'x',
        rationale: 'x',
      }),
    ),
  ).decision;
  const result = await judge.invoke('getDecision', { decisionId: h.parent.id }, async () =>
    scopeStorage(h.storage).entity('impactledger-decision').get(other.id),
  );
  assert.equal(result.ok, false);
});
test('R-G03C closure preserves resource allocation and unknown slots', async () => {
  const h = judgingHarness();
  await h.bootstrapJudging();
  const before = h.storage.entities.get(CONTROL).get(controlKey(h.binding));
  await h.close();
  const after = h.storage.entities.get(CONTROL).get(controlKey(h.binding));
  for (const [k, v] of Object.entries(JSON.parse(after.data).resourceRemaining))
    assert.ok(v <= JSON.parse(before.data).resourceRemaining[k]);
});

for (const scenario of ['actor', 'installation', 'release', 'expired', 'revoked']) {
  test(`R-G03C exact judging authority rejects ${scenario} before protected callback`, async () => {
    const h = judgingHarness();
    await h.bootstrapJudging();
    if (scenario === 'installation')
      h.setRuntime({
        ...h.runtime,
        installationAri: { installationId: '99999999-9999-4999-8999-999999999999' },
      });
    if (scenario === 'release') h.setRuntime({ ...h.runtime, appVersion: 'unreviewed' });
    if (scenario === 'expired') h.tick(3600000);
    if (scenario === 'revoked') await h.close();
    let calls = 0;
    const result = await h.invoke(
      'listDecisions',
      { limit: 20 },
      async () => {
        calls++;
        return { ok: true, data: {} };
      },
      scenario === 'actor' ? 'stranger' : 'manager',
    );
    assert.equal(result.ok, false);
    assert.equal(calls, 0);
  });
}
test('R-G03C production needs exact separately reviewed synthetic grant and defaults closed', async () => {
  const { createHostedController } = await import('../src/admission/hosted-controller.mjs');
  const { identity } = await import('./helpers/hosted-admission.mjs');
  const denied = createHostedController({
    storage: judgingHarness().storage,
    getRuntime: () => ({}),
  });
  let calls = 0;
  assert.equal(
    (
      await denied.invoke('listDecisions', {}, () => {
        calls++;
      })
    ).ok,
    false,
  );
  const h = judgingHarness({ patch: { identity: { ...identity, environmentType: 'PRODUCTION' } } });
  await h.bootstrapJudging();
  assert.equal(
    (
      await h.invoke('listDecisions', {}, () => {
        calls++;
        return { ok: true, data: {} };
      })
    ).ok,
    true,
  );
  assert.equal(calls, 1);
  const unapproved = judgingHarness({
    patch: {
      identity: { ...identity, environmentType: 'PRODUCTION' },
      judging: { approved: false },
    },
  });
  assert.equal((await unapproved.open('MAINTENANCE')).ok, false);
});
test('R-G03C two leases reserve atomically, third is denied and closure invalidates both', async () => {
  const h = judgingHarness();
  await h.bootstrapJudging();
  h.tick(120000);
  const resolvers = [];
  const entered = [];
  const work = () =>
    new Promise((resolve) => {
      entered.push(true);
      resolvers.push(resolve);
    });
  const a = h.invoke('listDecisions', {}, work);
  const b = h.invoke('listDecisions', {}, work);
  for (let n = 0; n < 100 && entered.length < 2; n++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(entered.length, 2);
  assert.equal((await h.invoke('listDecisions', {}, () => assert.fail('third lease'))).ok, false);
  assert.equal((await h.close()).ok, true);
  for (const resolve of resolvers) resolve({});
  assert.equal((await a).ok, false);
  assert.equal((await b).ok, false);
});
test('R-G03C exhausted financial allocations never reset and emergency close still works', async () => {
  const h = judgingHarness();
  await h.bootstrapJudging();
  const record = h.storage.entities.get(CONTROL).get(controlKey(h.binding));
  const data = JSON.parse(record.data);
  for (const key of Object.keys(data.resourceRemaining)) data.resourceRemaining[key] = 0;
  record.data = canonical(data);
  let calls = 0;
  const result = await h.invoke('listDecisions', {}, () => {
    calls++;
  });
  assert.equal(result.ok, false);
  assert.equal(calls, 0);
  assert.equal(result.error.code, 'ALLOCATION_EXHAUSTED');
  // Inspection itself cannot consume an exhausted grant; explicit owner closure uses known generation.
  assert.equal(
    (
      await h.op({
        action: 'close',
        expectedGeneration: record.generation,
        reason: 'Emergency exhausted allocation',
      })
    ).ok,
    true,
  );
  const after = JSON.parse(h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data);
  assert.ok(Object.values(after.resourceRemaining).every((v) => v === 0));
  assert.ok(after.resourceDebt.sdkRequests > 0);
});
test('R-G03C rate reservations span adjacent minute buckets without refund', async () => {
  const { reserveResources, emptyResources } = await import('../src/admission/resource-window.mjs');
  const limits = { ...emptyResources(), sdkRequests: 1000, readUnits: 1536 };
  const data = {
    resourceRemaining: Object.fromEntries(Object.keys(emptyResources()).map((k) => [k, 10000000])),
    rate: {
      epoch: 0,
      current: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
      previous: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
    },
  };
  reserveResources(data, limits, 0);
  reserveResources(data, limits, 0);
  assert.throws(() => reserveResources(data, limits, 60000), { code: 'RATE_LIMITED' });
  const before = data.resourceRemaining.readUnits;
  reserveResources(data, limits, 120000);
  assert.equal(data.resourceRemaining.readUnits, before - 1536);
});

test('R-G03C personal queries bind actor and public lists suppress private/malformed rows', async () => {
  const h = await caseHarness({ installationId: INSTALLATION }),
    judge = judgingHarness({ storage: h.storage });
  await h.newChild();
  await judge.bootstrapJudging();
  judge.tick(120000);
  const own = await judge.invoke('listMyCommitments', {}, h.commitments.listMyCommitments);
  assert.equal(own.ok, true, canonical(own));
  assert.equal(own.data.values.length, 1);
  const other = await judge.invoke(
    'listMyCommitments',
    {},
    h.commitments.listMyCommitments,
    'reviewer',
  );
  assert.equal(other.ok, true);
  assert.equal(other.data.values.length, 0);
  const denied = await judge.invoke('listMyCommitments', {}, () =>
    scopeStorage(h.storage)
      .entity('impactledger-commitment')
      .query()
      .index('by-assignee-updated', { partition: ['reviewer'] })
      .limit(20)
      .getMany(),
  );
  assert.equal(denied.ok, false);
  const original = h.storage.entities.get('impactledger-decision').get(h.parent.id);
  h.storage.entities.get('impactledger-decision').set('decision_' + 'f'.repeat(32), {
    ...original,
    id: 'decision_' + 'f'.repeat(32),
    unrestrictedPayload: 'MUST NOT PROJECT',
  });
  const result = await judge.invoke(
    'listDecisions',
    { limit: 20 },
    h.decisionService.listDecisions,
  );
  assert.equal(result.ok, true);
  assert.ok(!canonical(result).includes('MUST NOT PROJECT'));
});
test('R-G03C compatible handoff preserves authority,counters,consistency and immutable data', async () => {
  const { hash, LEASE } = await import('../src/admission/hosted-records.mjs');
  const first = judgingHarness();
  await first.bootstrapJudging();
  await first.close();
  const c = structuredClone(first.storage.entities.get(CONTROL).get(controlKey(first.binding)));
  const budget = JSON.parse(c.data).resourceRemaining;
  const next = judgingHarness({
    storage: first.storage,
    patch: {
      release: hash('next synthetic compatible release'),
      judging: {
        predecessor: {
          release: c.release,
          configurationDigest: c.configurationDigest,
          authorityDigest: hash(c.authority),
          drainDigest: hash('synthetic supported completed drain'),
          expiresAt: first.configuration.validUntil,
        },
      },
    },
  });
  const beforeBusiness = canonical(
    [...first.storage.entities].filter(([n]) => ![CONTROL, LEASE].includes(n)),
  );
  const inspect = await next.inspect();
  assert.equal(inspect.ok, true, canonical(inspect));
  assert.equal(inspect.data.handoffRequired, true);
  const result = await next.op({
    action: 'handoff',
    expectedGeneration: c.generation,
    approvalDigest: next.configuration.approvalDigest,
    drainEvidenceDigest: next.configuration.judging.predecessor.drainDigest,
  });
  assert.equal(result.ok, true, canonical(result));
  const actual = first.storage.entities.get(CONTROL).get(controlKey(first.binding));
  assert.equal(actual.authority, c.authority);
  assert.equal(actual.generation, c.generation + 1);
  assert.equal(actual.state, 'CLOSED');
  for (const [key, value] of Object.entries(JSON.parse(actual.data).resourceRemaining))
    assert.ok(value <= budget[key]);
  assert.equal(
    canonical([...first.storage.entities].filter(([n]) => ![CONTROL, LEASE].includes(n))),
    beforeBusiness,
  );
});

test('R-G03C query continuations cannot cross actor,query input or admission generation', async () => {
  const h = await caseHarness({ installationId: INSTALLATION });
  for (let n = 0; n < 3; n++)
    ok(
      await h.decisionService.createDecision(
        h.request({
          clientRequestId: h.uuid(),
          title: `Bounded ${n}`,
          description: 'x',
          rationale: 'x',
        }),
      ),
    );
  const j = judgingHarness({ storage: h.storage });
  await j.bootstrapJudging();
  j.tick(120000);
  const first = await j.invoke('listDecisions', { limit: 1 }, h.decisionService.listDecisions);
  assert.equal(first.ok, true, canonical(first));
  assert.equal(first.data.values.length, 1);
  assert.ok(first.data.nextCursor);
  for (const [actor, limit] of [
    ['reviewer', 1],
    ['manager', 2],
  ]) {
    const result = await j.invoke(
      'listDecisions',
      { limit, cursor: first.data.nextCursor },
      h.decisionService.listDecisions,
      actor,
    );
    assert.equal(result.ok, false);
  }
  assert.equal(
    (
      await j.invoke(
        'listDecisions',
        { limit: 1, cursor: first.data.nextCursor },
        h.decisionService.listDecisions,
      )
    ).ok,
    true,
  );
  await j.close();
  await j.openJudging();
  assert.equal(
    (
      await j.invoke(
        'listDecisions',
        { limit: 1, cursor: first.data.nextCursor },
        h.decisionService.listDecisions,
      )
    ).ok,
    false,
  );
});
test('R-G03C aggregate profiles cannot multiply the app-wide financial allocation', async () => {
  const { createHostedController } = await import('../src/admission/hosted-controller.mjs');
  const one = judgingHarness(),
    two = judgingHarness({
      patch: {
        identity: {
          ...one.configuration.identity,
          installationId: '99999999-9999-4999-8999-999999999999',
        },
      },
    });
  const controller = createHostedController({
    storage: one.storage,
    configuration: { enabled: true, profiles: [one.configuration, two.configuration] },
    releaseIdentity: one.configuration.release,
    getRuntime: () => one.runtime,
  });
  assert.equal(controller.enabled, false);
});
