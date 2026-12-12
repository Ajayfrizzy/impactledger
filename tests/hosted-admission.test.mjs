import ResolverModule from '@forge/resolver';
import { CONSISTENCY, consistencyIdentity } from '../src/dependencies/consistency.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { hostedHarness, ROOT, requestId } from './helpers/hosted-admission.mjs';
import { scopeStorage } from '../src/admission/scoped-storage.mjs';
import { protectService, protectDependencies } from '../src/admission/boundary.mjs';
import { currentScope } from '../src/admission/request-scope.mjs';
import {
  CONTROL,
  LEASE,
  controlKey,
  leaseKey,
  canonical,
  hash,
} from '../src/admission/hosted-records.mjs';
import { createHostedController } from '../src/admission/hosted-controller.mjs';
import { RESOLVER_CLASSES } from '../src/admission/registry.mjs';
const wait = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
function reader(
  h,
  fn = async () => ({
    ok: true,
    data: await scopeStorage(h.storage).entity('impactledger-decision').get(ROOT),
  }),
) {
  return protectService('decision', { getDecision: fn }).getDecision;
}
test('R-G03B default disabled artifact denies every protected registration with zero storage/business callbacks', async () => {
  let reads = 0,
    calls = 0;
  const controller = createHostedController({
    storage: {
      entity() {
        reads++;
        throw Error();
      },
    },
    getRuntime() {
      throw Error();
    },
  });
  for (const name of Object.keys(RESOLVER_CLASSES).filter((n) => n !== 'getText')) {
    const r =
      name === 'admissionOperator'
        ? await controller.operator({})
        : await controller.invoke(name, {}, () => calls++);
    assert.equal(r.ok, false);
  }
  assert.equal(reads, 0);
  assert.equal(calls, 0);
});
test('R-G03B maintenance verifies actual21/22-key primitives and initializes exact bound consistency before TEST', async () => {
  const h = hostedHarness();
  assert.equal((await h.open('TEST')).ok, false);
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  const proof = await h.maintenance('verify-supported-primitives');
  assert.equal(proof.ok, true);
  assert.deepEqual(
    proof.data.shapes.map((x) => x.distinctKeys),
    [21, 22, 22],
  );
  assert.equal(proof.data.shapes[2].rejected, true);
  assert.equal((await h.maintenance('initialize-consistency')).ok, true);
  assert.equal((await h.close()).ok, true);
  assert.equal((await h.open('TEST')).ok, true);
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/maintenance-primitives-ledger.json',
    JSON.stringify(
      {
        scope: 'LOCAL synthetic fixtures only;not hosted proof',
        proof: proof.data,
        ledger: h.ledger,
      },
      null,
      2,
    ) + '\n',
  );
});
for (const patch of [
  { operators: [] },
  { release: 'wrong' },
  { financial: { digest: 'unapproved' } },
  { identity: { environmentType: 'PRODUCTION' } },
])
  test(`R-G03B malformed/production configuration denies before storage ${JSON.stringify(patch)}`, async () => {
    const h = hostedHarness({ patch });
    let calls = 0;
    const before = canonical([...h.storage.entities]);
    assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, () => calls++)).ok, false);
    assert.equal(calls, 0);
    assert.equal(canonical([...h.storage.entities]), before);
  });
for (const actor of ['intruder', '', undefined])
  test(`R-G03B missing/wrong actor ${actor} denies operator`, async () => {
    const h = hostedHarness();
    const r = await h.controller.operator({
      context: { accountId: actor },
      payload: { action: 'inspect', requestId: requestId(1) },
    });
    assert.equal(r.ok, false);
    assert.equal(h.storage.entities.get(CONTROL).size, 0);
  });
test('R-G03B forged,missing and contradictory runtime identities deny before initialization', async () => {
  const h = hostedHarness();
  for (const runtime of [
    {},
    { ...h.runtime, installationAri: {} },
    { ...h.runtime, environmentType: 'PRODUCTION' },
    { ...h.runtime, appVersion: 'wrong' },
  ]) {
    h.setRuntime(runtime);
    assert.equal(
      (await h.op({ action: 'close', expectedGeneration: 0, reason: 'fixture' })).ok,
      false,
    );
  }
  assert.equal(h.storage.entities.get(CONTROL).size, 0);
});
for (const field of ['approvalDigest', 'financeDigest', 'drainEvidenceDigest', 'testPlanDigest'])
  test(`R-G03B unapproved ${field} cannot open`, async () => {
    const h = hostedHarness();
    const r = await h.op({
      action: 'admit-test',
      expectedGeneration: 0,
      approvalDigest: h.config.approvalDigest,
      financeDigest: h.config.financial.digest,
      drainEvidenceDigest: h.config.drain.digest,
      testPlanDigest: h.config.planDigest,
      expiresAt: '2026-12-01T12:05:00.000Z',
      [field]: hash('not approved'),
    });
    assert.equal(r.ok, false);
    assert.equal(h.storage.entities.get(CONTROL).size, 0);
  });
test('R-G03B transition replay is exact;reordered intent and stale generation cannot overwrite', async () => {
  const h = hostedHarness();
  const p = {
    action: 'close',
    requestId: requestId(500),
    expectedGeneration: 0,
    reason: 'fixture',
  };
  const a = await h.op(p),
    b = await h.op(p);
  assert.deepEqual(b, a);
  assert.equal((await h.op({ ...p, reason: 'changed' })).ok, false);
  assert.equal((await h.op({ action: 'close', expectedGeneration: 1, reason: 'stale' })).ok, false);
});
test('R-G03B concurrent initialization/opening has one positively conditioned winner', async () => {
  const h = hostedHarness();
  const results = await Promise.all([h.open('MAINTENANCE'), h.open('MAINTENANCE')]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal((await h.inspect()).data.state, 'MAINTENANCE');
});
for (const kind of ['control', 'lease'])
  test(`R-G03B foreign/malformed ${kind} is never overwritten`, async () => {
    const h = hostedHarness();
    const entity = kind === 'control' ? CONTROL : LEASE,
      key = kind === 'control' ? controlKey(h.binding) : leaseKey(h.binding, 0);
    h.storage.entities.get(entity).set(key, { foreign: 'preserve' });
    assert.equal((await h.open('MAINTENANCE')).ok, false);
    assert.deepEqual(h.storage.entities.get(entity).get(key), { foreign: 'preserve' });
  });
test('R-G03B two concurrent request leases isolate capabilities and deny a third', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const a = wait(),
    b = wait(),
    started = wait(),
    firstEntered = wait();
  let n = 0;
  const caps = [];
  const fn = reader(h, async () => {
    caps.push(currentScope().capability);
    if (++n === 1) firstEntered.resolve();
    if (n === 2) started.resolve();
    await (n === 1 ? a.promise : b.promise);
    return { ok: true, data: { actor: currentScope().capability.identity.actor } };
  });
  const one = h.invoke('getDecision', { decisionId: ROOT }, fn);
  await firstEntered.promise;
  const two = h.invoke('getDecision', { decisionId: ROOT }, fn, 'reviewer');
  await started.promise;
  assert.notEqual(caps[0], caps[1]);
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, fn)).ok, false);
  a.resolve();
  b.resolve();
  assert.equal((await one).ok, true);
  assert.equal((await two).ok, true);
  assert.equal((await h.inspect()).data.activeLeases, 0);
});
test('R-G03B no cross-request capability survives asynchronous completion', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let stale;
  const fn = reader(h, async () => {
    stale = () => scopeStorage(h.storage).entity('impactledger-decision').get(ROOT);
    return { ok: true, data: 'done' };
  });
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, fn)).ok, true);
  assert.equal(currentScope(), undefined);
  const denied = protectService('decision', { getDecision: async () => ({ ok: true }) });
  assert.equal((await denied.getDecision({})).ok, false);
  assert.equal(typeof stale, 'function');
});
test('R-G03B permitted read never grants mutation or another service method', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let calls = 0;
  const wrong = protectService('decision', {
    updateDecision: () => {
      calls++;
      return { ok: true };
    },
  });
  assert.equal(
    (await h.invoke('getDecision', { decisionId: ROOT }, () => wrong.updateDecision({}))).ok,
    false,
  );
  assert.equal(calls, 0);
});
test('R-G03B dependency access requires the exact entered service,not a representative operation', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let calls = 0;
  const [foreign] = protectDependencies('cases', undefined, [
    {
      read() {
        calls++;
      },
    },
  ]);
  assert.equal(
    (
      await h.invoke(
        'getDecision',
        { decisionId: ROOT },
        reader(h, () => foreign.read()),
      )
    ).ok,
    false,
  );
  assert.equal(calls, 0);
});
for (const name of [
  'listDecisions',
  'listMyCommitments',
  'listDependencyWorkspaces',
  'getConsequenceOverview',
])
  test(`R-G03B unsafe installation-wide ${name} remains explicitly denied`, async () => {
    const h = hostedHarness();
    await h.bootstrap();
    let calls = 0;
    assert.equal((await h.invoke(name, {}, () => calls++)).ok, false);
    assert.equal(calls, 0);
  });
test('R-G03B unapproved root/key denies before business SDK access', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let calls = 0;
  assert.equal(
    (await h.invoke('getDecision', { decisionId: 'decision_' + 'b'.repeat(32) }, () => calls++)).ok,
    false,
  );
  assert.equal(calls, 0);
  assert.equal(
    (
      await h.invoke(
        'getDecision',
        { decisionId: ROOT },
        reader(h, () => scopeStorage(h.storage).entity('impactledger-decision').get('unapproved')),
      )
    ).ok,
    false,
  );
});
test('R-G03B expiry stops further dependency work and emergency close remains available', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const result = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      h.tick(300001);
      return scopeStorage(h.storage).entity('impactledger-decision').get(ROOT);
    }),
  );
  assert.equal(result.ok, false);
  assert.equal((await h.close()).ok, true);
});
test('R-G03B reserved budget is never refunded after a failed request', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const before = JSON.parse(
    h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data,
  ).remaining;
  await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      throw Error('fail');
    }),
  );
  const after = JSON.parse(
    h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data,
  ).remaining;
  assert.equal(after.requests, before.requests - 1);
  assert.equal(after.operations, before.operations - h.config.operations.getDecision.operations);
});
test('R-G03B close wins before final SDK write and leaves unknown lease occupied', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  let release;
  const mutation = protectService('decision', {
    updateDecision: async () => {
      const tx = scopeStorage(h.storage)
        .transact()
        .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' });
      h.storage.beforeTransactionExecute = async () => {
        release = await h.close();
      };
      await tx.execute();
      return { ok: true };
    },
  });
  const result = await h.invoke('updateDecision', { decisionId: ROOT }, mutation.updateDecision);
  assert.equal(result.ok, false);
  assert.equal(release.ok, true);
  assert.equal(h.storage.entities.get('impactledger-decision').get(ROOT).version, 1);
  assert.equal((await h.inspect()).data.activeLeases, 1);
  assert.equal((await h.open('MAINTENANCE')).ok, false);
});

test('R-G03B exact runtime installation and forged context cannot contradict SDK authority', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const request = h.request({ decisionId: ROOT }, 'manager');
  request.context.installationId = 'forged';
  let calls = 0;
  assert.equal((await h.controller.invoke('getDecision', request, () => calls++)).ok, false);
  assert.equal(calls, 0);
});
test('R-G03B direct storage writes are not granted by an admitted read', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, () =>
      scopeStorage(h.storage)
        .transact()
        .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' })
        .execute(),
    ),
  );
  assert.equal(r.ok, false);
  assert.equal(h.storage.entities.get('impactledger-decision').get(ROOT).version, 1);
});
test('R-G03B actual query builder chain enforces approved partitions and projects only planned keys', async () => {
  const safe = 'audit_' + 'a'.repeat(32),
    foreign = 'audit_' + 'b'.repeat(32),
    entity = 'impactledger-audit-event';
  const h = hostedHarness({
    scope: {
      roots: [ROOT],
      keys: { 'impactledger-decision': [ROOT], [entity]: [safe] },
      queries: [canonical([entity, 'by-decision-version', [ROOT]])],
    },
  });
  await h.bootstrap();
  for (const key of [safe, foreign])
    h.storage.entities
      .get(entity)
      .set(key, { decisionId: ROOT, occurredAt: '2026-12-01T12:00:00.000Z', decisionVersion: 1 });
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => ({
      ok: true,
      data: await scopeStorage(h.storage)
        .entity(entity)
        .query()
        .index('by-decision-version', { partition: [ROOT] })
        .limit(10)
        .getMany(),
    })),
  );
  assert.equal(r.ok, false);
  h.storage.entities.get(entity).delete(foreign);
  const approved = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => ({
      ok: true,
      data: await scopeStorage(h.storage)
        .entity(entity)
        .query()
        .index('by-decision-version', { partition: [ROOT] })
        .limit(10)
        .getMany(),
    })),
  );
  assert.equal(approved.ok, true);
  assert.deepEqual(
    approved.data.results.map((v) => v.key),
    [safe],
  );
  const denied = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, () =>
      scopeStorage(h.storage)
        .entity(entity)
        .query()
        .index('by-decision-version', { partition: ['unapproved-root'] })
        .limit(10)
        .getMany(),
    ),
  );
  assert.equal(denied.ok, false);
});
test('R-G03B a continuation scheduled in an old request cannot reuse its finished capability', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const gate = wait();
  let late;
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      late = gate.promise.then(() =>
        scopeStorage(h.storage).entity('impactledger-decision').get(ROOT),
      );
      return { ok: true };
    }),
  );
  assert.equal(r.ok, true);
  gate.resolve();
  await assert.rejects(late);
});
test('R-G03B budget exhaustion denies despite two idle lease slots and never refunds failures', async () => {
  const h = hostedHarness({
    patch: { budget: { requests: 4, operations: 42048, bytes: 167772160 } },
  });
  await h.bootstrap();
  for (let n = 0; n < 2; n++)
    assert.equal(
      (
        await h.invoke(
          'getDecision',
          { decisionId: ROOT },
          reader(h, async () => ({ ok: true })),
        )
      ).ok,
      true,
    );
  assert.equal((await h.inspect()).data.activeLeases, 0);
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, reader(h))).ok, false);
  assert.ok(h.ledger.at(-1).denied);
  assert.equal(h.ledger.at(-1).detail.controlReads, 4);
});
test('R-G03B concurrent reservations cannot overspend the control CAS;loser retries explicitly', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const before = JSON.parse(
    h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data,
  ).remaining;
  const fn = reader(h, async () => ({ ok: true }));
  const results = await Promise.all([
    h.invoke('getDecision', { decisionId: ROOT }, fn),
    h.invoke('getDecision', { decisionId: ROOT }, fn),
  ]);
  const successes = results.filter((v) => v.ok).length;
  assert.ok(successes >= 1);
  const after = JSON.parse(
    h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data,
  ).remaining;
  assert.equal(before.requests - after.requests, successes);
  assert.equal(before.operations - after.operations, successes * 20000);
});
test('R-G03B maintenance command lease excludes a concurrent command', async () => {
  const h = hostedHarness();
  await h.open('MAINTENANCE');
  const blocked = wait(),
    resume = wait();
  h.storage.faults.add(
    'read',
    async () => {
      blocked.resolve();
      await resume.promise;
    },
    (v) => v.key.startsWith('admissionprobe_'),
  );
  const first = h.maintenance('verify-supported-primitives');
  await blocked.promise;
  const second = await h.maintenance('verify-supported-primitives');
  assert.equal(second.ok, false);
  resume.resolve();
  assert.equal((await first).ok, true);
});
test('R-G03B an opening cannot exceed the ten-minute window including skew allowance', async () => {
  const h = hostedHarness();
  const r = await h.op({
    action: 'enter-maintenance',
    expectedGeneration: 0,
    approvalDigest: h.config.approvalDigest,
    financeDigest: h.config.financial.digest,
    drainEvidenceDigest: h.config.drain.digest,
    expiresAt: '2026-12-01T12:10:00.000Z',
  });
  assert.equal(r.ok, false);
  assert.equal(h.storage.entities.get(CONTROL).size, 0);
});
test('R-G03B backwards server time stops a previously admitted continuation', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      h.tick(-1);
      return scopeStorage(h.storage).entity('impactledger-decision').get(ROOT);
    }),
  );
  assert.equal(r.ok, false);
});
test('R-G03B exact lost transition acknowledgement recovers only the positively observed winning state', async () => {
  const h = hostedHarness();
  h.storage.faults.add('transaction.after', Error('lost transition ack'));
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  assert.equal((await h.inspect()).data.state, 'MAINTENANCE');
});
test('R-G03B unknown uncommitted business execution retains its lease;no automatic takeover', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  h.storage.faults.add('transaction.before', Error('unknown business outcome'), (v) =>
    v.operations.some((o) => o.entity.entityName === 'impactledger-decision'),
  );
  const fn = protectService('decision', {
    updateDecision: async () => {
      await scopeStorage(h.storage)
        .transact()
        .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' })
        .execute();
      return { ok: true };
    },
  }).updateDecision;
  assert.equal((await h.invoke('updateDecision', { decisionId: ROOT }, fn)).ok, false);
  assert.equal((await h.inspect()).data.activeLeases, 1);
  h.tick(600001);
  await h.close();
  assert.equal((await h.open('MAINTENANCE')).ok, false);
});
test('R-G03B lost committed business acknowledgement has exact positive set proof and releases safely', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  h.storage.faults.add('transaction.after', Error('lost committed ack'), (v) =>
    v.operations.some((o) => o.entity.entityName === 'impactledger-decision'),
  );
  const fn = protectService('decision', {
    updateDecision: async () => {
      try {
        await scopeStorage(h.storage)
          .transact()
          .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' })
          .execute();
      } catch {
        assert.equal(
          (await scopeStorage(h.storage).entity('impactledger-decision').get(ROOT)).version,
          2,
        );
      }
      return { ok: true };
    },
  }).updateDecision;
  assert.equal((await h.invoke('updateDecision', { decisionId: ROOT }, fn)).ok, true);
  assert.equal((await h.inspect()).data.activeLeases, 0);
});
test('R-G03B an old invocation cannot release a lease owned by another invocation', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      const c = currentScope().capability,
        slot = h.storage.entities.get(LEASE).get(leaseKey(h.binding, c.lease.slot));
      h.storage.entities.get(LEASE).set(leaseKey(h.binding, c.lease.slot), {
        ...slot,
        invocation: 'different-invocation',
        token: hash('different-token'),
      });
      return { ok: true };
    }),
  );
  assert.equal(r.ok, false);
  assert.equal((await h.inspect()).data.activeLeases, 1);
});
test('R-G03B provider references outside the compiled fictional plan never reach the provider', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  let called = 0;
  const [provider] = protectDependencies('decision', undefined, [
    { requireBrowsePermission: async () => called++ },
  ]);
  assert.equal(
    (
      await h.invoke(
        'getDecision',
        { decisionId: ROOT },
        reader(h, () => provider.requireBrowsePermission('UNAPPROVED')),
      )
    ).ok,
    false,
  );
  assert.equal(called, 0);
});
test('R-G03B expired financial evidence prevents opening but cannot prevent emergency close', async () => {
  const h = hostedHarness();
  await h.open('MAINTENANCE');
  h.tick(3600001);
  assert.equal((await h.close()).ok, true);
  assert.equal((await h.open('MAINTENANCE')).ok, false);
});
test('R-G03B a different authorization artifact cannot inherit another configuration active control', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const other = hostedHarness({ storage: h.storage, patch: { actors: ['reviewer'] } });
  assert.equal((await other.inspect()).ok, false);
  assert.equal(
    (await other.invoke('getDecision', { decisionId: ROOT }, reader(other), 'reviewer')).ok,
    false,
  );
});

test('R-G03B expiry cannot revoke a transaction already submitted;ordered close is the commit fence', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  const fn = protectService('decision', {
    updateDecision: async () => {
      const tx = scopeStorage(h.storage)
        .transact()
        .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' });
      h.storage.beforeTransactionExecute = async () => h.tick(300001);
      await tx.execute();
      return { ok: true };
    },
  }).updateDecision;
  assert.equal((await h.invoke('updateDecision', { decisionId: ROOT }, fn)).ok, false);
  assert.equal(h.storage.entities.get('impactledger-decision').get(ROOT).version, 2);
  assert.equal((await h.inspect()).data.activeLeases, 0);
});
for (const limit of ['keys', 'bytes'])
  test(`R-G03B native transaction ${limit} bound includes the admission guard`, async () => {
    const keys = Array.from(
      { length: 25 },
      (_, n) => 'decision_' + n.toString(16).padStart(32, '0'),
    );
    const h = hostedHarness({
      scope: { roots: [ROOT], keys: { 'impactledger-decision': [ROOT, ...keys] }, queries: [] },
    });
    await h.bootstrap();
    const fn = protectService('decision', {
      updateDecision: async () => {
        const tx = scopeStorage(h.storage).transact();
        for (const key of limit === 'keys' ? keys : [ROOT])
          tx.set(
            key,
            { authored: limit === 'bytes' ? '漢'.repeat(180000) : 'bounded' },
            { entityName: 'impactledger-decision' },
          );
        await tx.execute();
        return { ok: true };
      },
    }).updateDecision;
    assert.equal((await h.invoke('updateDecision', { decisionId: ROOT }, fn)).ok, false);
    assert.equal(h.storage.entities.get('impactledger-decision').size, 0);
  });

test('R-G03B missing consistency authority cannot fall back to a legacy admitted writer', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities
    .get(CONSISTENCY)
    .delete(consistencyIdentity(h.runtime.installationAri.installationId).key);
  let calls = 0;
  assert.equal((await h.invoke('updateDecision', { decisionId: ROOT }, () => calls++)).ok, false);
  assert.equal(calls, 0);
  assert.equal((await h.inspect()).data.activeLeases, 0);
});
test('R-G03B changing authority identity during an invocation denies further dependency work', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      const values = h.storage.entities.get(CONSISTENCY),
        key = consistencyIdentity(h.runtime.installationAri.installationId).key;
      values.set(key, { ...values.get(key), creationIdentity: hash('unapproved replacement') });
      return scopeStorage(h.storage).entity('impactledger-decision').get(ROOT);
    }),
  );
  assert.equal(r.ok, false);
});
test('R-G03B fixed installation namespace does not multiply slots across release artifacts', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const snapshot = canonical([...h.storage.entities.get(LEASE)]);
  const other = hostedHarness({
    storage: h.storage,
    patch: { release: hash('different-reviewed-artifact') },
  });
  assert.equal(other.binding, h.binding);
  assert.equal((await other.open('MAINTENANCE')).ok, false);
  assert.equal(canonical([...h.storage.entities.get(LEASE)]), snapshot);
});

test('R-G03B an unawaited issued SDK read prevents lease release and late continuation reuse', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const entered = wait(),
    resume = wait();
  let late;
  h.storage.faults.add(
    'read',
    async () => {
      entered.resolve();
      await resume.promise;
    },
    (v) => v.entity === 'impactledger-decision' && v.key === ROOT,
  );
  const result = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      late = scopeStorage(h.storage).entity('impactledger-decision').get(ROOT);
      await entered.promise;
      return { ok: true };
    }),
  );
  assert.equal(result.ok, false);
  assert.equal((await h.inspect()).data.activeLeases, 1);
  resume.resolve();
  await assert.rejects(late);
  assert.equal((await h.inspect()).data.activeLeases, 1);
});

test('R-G03B definitive expiry immediately after acquisition releases only its exact unused lease', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.faults.add(
    'transaction.after',
    () => h.tick(300001),
    (v) => v.operations.some((o) => o.entity.entityName === LEASE && o.value?.state === 'OCCUPIED'),
  );
  let calls = 0;
  assert.equal((await h.invoke('getDecision', { decisionId: ROOT }, () => calls++)).ok, false);
  assert.equal(calls, 0);
  assert.equal((await h.inspect()).data.activeLeases, 0);
});

test('R-G03B resolver and compiled data scope bindings cannot be rewritten by a business continuation', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const r = await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => {
      const c = currentScope().capability;
      assert.throws(() => {
        c.resolver = 'updateDecision';
      });
      assert.throws(() => c.scope.roots.push('unapproved'));
      assert.throws(() => {
        c.identity.actor = 'reviewer';
      });
      return { ok: true };
    }),
  );
  assert.equal(r.ok, true);
});

test('R-G03B closing and reopening cannot reset or refund the compiled artifact allocation', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  await h.invoke(
    'getDecision',
    { decisionId: ROOT },
    reader(h, async () => ({ ok: true })),
  );
  const read = () =>
    JSON.parse(h.storage.entities.get(CONTROL).get(controlKey(h.binding)).data).remaining;
  const before = read();
  assert.equal((await h.close()).ok, true);
  assert.deepEqual(read(), before);
  assert.equal((await h.open('TEST')).ok, true);
  assert.deepEqual(read(), before);
});

test('R-G03B malformed persisted replay outcomes cannot expose arbitrary private fields', async () => {
  const h = hostedHarness();
  await h.open('MAINTENANCE');
  const key = controlKey(h.binding),
    raw = h.storage.entities.get(CONTROL).get(key),
    data = JSON.parse(raw.data);
  data.last.result = { token: 'must-not-be-returned' };
  h.storage.entities.get(CONTROL).set(key, { ...raw, data: canonical(data) });
  const result = await h.inspect();
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(result).includes('must-not-be-returned'), false);
});

test('R-G03B installed Resolver SDK overwrites claimed actor with backend principal before admission', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  const resolver = new ResolverModule.default();
  let calls = 0;
  resolver.define('getDecision', (request) =>
    h.controller.invoke(
      'getDecision',
      request,
      reader(h, async () => {
        calls++;
        return { ok: true };
      }),
    ),
  );
  resolver.define('admissionOperator', (request) => h.controller.operator(request));
  const handler = resolver.getDefinitions();
  const input = {
    call: { functionKey: 'getDecision', payload: { decisionId: ROOT } },
    context: { accountId: 'forged-browser-actor' },
  };
  assert.equal((await handler(input, { principal: { accountId: 'manager' } })).ok, true);
  assert.equal(calls, 1);
  assert.equal(
    (
      await handler(
        { ...input, context: { accountId: 'manager' } },
        { principal: { accountId: 'intruder' } },
      )
    ).ok,
    false,
  );
  assert.equal((await handler({ ...input, context: { accountId: 'manager' } }, {})).ok, false);
  assert.equal(calls, 1);
  assert.equal(
    (
      await handler(
        {
          call: {
            functionKey: 'admissionOperator',
            payload: { action: 'inspect', requestId: requestId(900) },
          },
          context: { accountId: 'manager' },
        },
        { principal: { accountId: 'operator' } },
      )
    ).ok,
    true,
  );
});

test('R-G03B a transaction handle cannot be borrowed across concurrent request capabilities', async () => {
  const h = hostedHarness();
  await h.bootstrap();
  h.storage.entities.get('impactledger-decision').set(ROOT, { version: 1 });
  const ready = wait(),
    resume = wait();
  let prepared;
  const writer = protectService('decision', {
    updateDecision: async () => {
      prepared = scopeStorage(h.storage)
        .transact()
        .set(ROOT, { version: 2 }, { entityName: 'impactledger-decision' });
      ready.resolve();
      await resume.promise;
      await prepared.execute();
      return { ok: true };
    },
  }).updateDecision;
  const first = h.invoke('updateDecision', { decisionId: ROOT }, writer);
  await ready.promise;
  assert.equal(
    (
      await h.invoke(
        'getDecision',
        { decisionId: ROOT },
        reader(h, () => prepared.execute()),
        'reviewer',
      )
    ).ok,
    false,
  );
  assert.equal(h.storage.entities.get('impactledger-decision').get(ROOT).version, 1);
  resume.resolve();
  assert.equal((await first).ok, true);
  assert.equal(h.storage.entities.get('impactledger-decision').get(ROOT).version, 2);
});
