import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { hostedHarness } from './helpers/hosted-admission.mjs';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { CONTROL, LEASE, canonical, hash, leaseKey } from '../src/admission/hosted-records.mjs';
import { emptyResources } from '../src/admission/resource-window.mjs';
import {
  createPartialBootstrapRecovery,
  DIAGNOSTIC_RESERVATION,
  INCIDENT_RESERVATION,
  RECOVERY_RESERVATION,
} from '../tools/private-recovery/partial-bootstrap-recovery.mjs';

async function fixture({ successorController = false } = {}) {
  const storage = new FakeStorage({ enforceStringAttributes: true });
  const h = successorController
    ? judgingHarness({ storage, patch: { judging: { approved: false } } })
    : hostedHarness({ storage });
  assert.equal((await h.open('MAINTENANCE')).ok, true);
  assert.equal((await h.close()).ok, true);
  const [key, old] = [...storage.entities.get(CONTROL)][0];
  const budget = successorController
    ? h.config.judging.resourceBudget
    : Object.fromEntries(Object.keys(emptyResources()).map((k) => [k, 100000000]));
  const d = JSON.parse(old.data);
  Object.assign(d, {
    last: null,
    primitive: '',
    initialized: false,
    budgetGranted: false,
    remaining: { requests: 0, operations: 0, bytes: 0 },
    resourceRemaining: emptyResources(),
    resourceBudgetDigest: hash(budget),
    rate: {
      epoch: 0,
      current: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
      previous: { sdkRequests: 0, readUnits: 0, writeUnits: 0 },
    },
  });
  const control = {
    ...old,
    ...(successorController
      ? {
          release: hash('synthetic predecessor release'),
          configurationDigest: hash('synthetic predecessor config'),
        }
      : {}),
    generation: 1,
    revision: 1,
    openedAt: old.expiresAt,
    data: canonical(d),
  };
  storage.entities.get(CONTROL).set(key, control);
  storage.entities.get(LEASE).clear();
  const p = {
    identity: h.config.identity,
    operators: ['operator'],
    predecessorRelease: control.release,
    predecessorConfigurationDigest: control.configurationDigest,
    predecessorAuthorityDigest: hash(control.authority),
    predecessorControlDigest: hash(control),
    successorRelease: successorController ? h.config.release : hash('synthetic successor'),
    successorConfigurationDigest: successorController
      ? hash(h.config)
      : hash('synthetic successor config'),
    reviewedEvidenceDigest: hash('synthetic reviewed source and runtime proof'),
    noPriorOrPendingWriters: true,
    successorJudgingApproved: false,
    maxAttempts: 3,
    resourceBudget: budget,
  };
  let wall = Date.parse('2026-12-01T12:00:00.000Z');
  const run = createPartialBootstrapRecovery({
    storage,
    getRuntime: () => h.runtime,
    policy: p,
    now: () => wall,
  });
  return {
    h,
    storage,
    p,
    run,
    control,
    key,
    tick: (ms) => {
      wall += ms;
      h.tick(ms);
    },
  };
}

test('recovery creates two proven leases, rebinds conditionally, and accounts once', async () => {
  const x = await fixture(),
    result = await x.run(x.h.request({}));
  assert.equal(result.state, 'CLOSED');
  assert.equal(result.generation, 1);
  assert.equal(result.revision, 3);
  assert.equal(
    result.resourceDebt.sdkRequests,
    DIAGNOSTIC_RESERVATION.sdkRequests +
      INCIDENT_RESERVATION.sdkRequests +
      3 * RECOVERY_RESERVATION.sdkRequests,
  );
  assert.equal(x.storage.entities.get(LEASE).size, 2);
  const c = x.storage.entities.get(CONTROL).get(x.key);
  assert.equal(c.authority, x.control.authority);
  assert.equal(c.release, x.p.successorRelease);
  await assert.rejects(x.run(x.h.request({})));
});

test('interrupted lease creation leaves a fence and permits proven continuation', async () => {
  const x = await fixture();
  let sets = 0;
  const original = x.storage.entity.bind(x.storage);
  x.storage.entity = (name) => {
    const e = original(name);
    if (name === LEASE) {
      const set = e.set;
      e.set = async (...args) => {
        if (++sets === 2) throw Error('not committed');
        return set(...args);
      };
    }
    return e;
  };
  await assert.rejects(x.run(x.h.request({})));
  assert.equal(x.storage.entities.get(LEASE).size, 1);
  assert.equal((await x.h.open('MAINTENANCE')).ok, false);
  x.storage.entity = original;
  const result = await x.run(x.h.request({}));
  assert.equal(result.revision, 4);
  assert.equal(x.storage.entities.get(LEASE).size, 2);
  assert.equal(
    result.resourceDebt.sdkRequests,
    DIAGNOSTIC_RESERVATION.sdkRequests +
      INCIDENT_RESERVATION.sdkRequests +
      3 * RECOVERY_RESERVATION.sdkRequests,
  );
});

test('foreign lease, unexpected predecessor, unauthorized actor and production fail closed', async () => {
  for (const kind of ['foreign', 'predecessor', 'actor', 'production']) {
    const x = await fixture();
    if (kind === 'foreign')
      x.storage.entities.get(LEASE).set(leaseKey(x.h.binding, 0), { foreign: true });
    if (kind === 'predecessor')
      x.storage.entities.get(CONTROL).set(x.key, { ...x.control, revision: 2 });
    if (kind === 'production') x.h.setRuntime({ ...x.h.runtime, environmentType: 'PRODUCTION' });
    await assert.rejects(x.run(x.h.request({}, kind === 'actor' ? 'intruder' : 'operator')));
    assert.equal(x.storage.entities.get(CONTROL).get(x.key).release, x.control.release);
  }
});

test('lost standalone acknowledgement is reconciled by exact readback', async () => {
  const x = await fixture();
  let once = true;
  const original = x.storage.entity.bind(x.storage);
  x.storage.entity = (name) => {
    const e = original(name);
    if (name === LEASE) {
      const set = e.set;
      e.set = async (...a) => {
        await set(...a);
        if (once) {
          once = false;
          throw Error('lost');
        }
      };
    }
    return e;
  };
  assert.equal((await x.run(x.h.request({}))).state, 'CLOSED');
});

test('competing invocations cannot overwrite leases or escape the fence', async () => {
  const x = await fixture();
  const outcomes = await Promise.allSettled([x.run(x.h.request({})), x.run(x.h.request({}))]);
  assert.ok(outcomes.some((o) => o.status === 'fulfilled'));
  assert.equal(x.storage.entities.get(LEASE).size, 2);
  assert.equal(x.storage.entities.get(CONTROL).get(x.key).release, x.p.successorRelease);
});

test('successor maintenance grants the allocation less recovery debt exactly once and closes', async () => {
  const x = await fixture({ successorController: true });
  const recovered = await x.run(x.h.request({}));
  const opened = await x.h.open('MAINTENANCE');
  assert.equal(opened.ok, true, JSON.stringify(opened));
  const during = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.equal(
    during.resourceRemaining.sdkRequests,
    x.p.resourceBudget.sdkRequests - recovered.resourceDebt.sdkRequests - 16,
  );
  assert.equal((await x.h.close()).ok, true);
  const closed = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.deepEqual(closed.resourceDebt, recovered.resourceDebt);
  assert.ok(closed.resourceRemaining.sdkRequests < during.resourceRemaining.sdkRequests);
});

test('lost fence acknowledgement leaves a fenced control and retry uses the prepaid bound', async () => {
  const x = await fixture();
  x.storage.faults.add('transaction.after', new Error('lost fence acknowledgement'));
  await assert.rejects(x.run(x.h.request({})));
  assert.equal(x.storage.entities.get(CONTROL).get(x.key).revision, 2);
  assert.equal((await x.h.open('MAINTENANCE')).ok, false);
  const r = await x.run(x.h.request({}));
  assert.equal(
    r.resourceDebt.sdkRequests,
    DIAGNOSTIC_RESERVATION.sdkRequests +
      INCIDENT_RESERVATION.sdkRequests +
      3 * RECOVERY_RESERVATION.sdkRequests,
  );
});

test('lost final acknowledgement is accepted only after exact final control readback', async () => {
  const x = await fixture();
  x.storage.faults.add(
    'transaction.after',
    new Error('lost final acknowledgement'),
    ({ operations }) => operations.some((o) => o.checkOnly),
  );
  assert.equal((await x.run(x.h.request({}))).state, 'CLOSED');
  assert.equal(x.storage.entities.get(CONTROL).get(x.key).release, x.p.successorRelease);
});

test('a foreign record injected after the fence is never overwritten or rebound', async () => {
  const x = await fixture();
  const other = { foreign: 'occupied-or-malformed' };
  let injected = false;
  const original = x.storage.entity.bind(x.storage);
  x.storage.entity = (name) => {
    const e = original(name);
    if (name === LEASE) {
      const set = e.set;
      e.set = async (key, value, options) => {
        if (!injected) {
          injected = true;
          x.storage.entities.get(LEASE).set(key, other);
        }
        return set(key, value, options);
      };
    }
    return e;
  };
  await assert.rejects(x.run(x.h.request({})));
  assert.ok([...x.storage.entities.get(LEASE).values()].some((v) => v.foreign));
  assert.notEqual(x.storage.entities.get(CONTROL).get(x.key).release, x.p.successorRelease);
});

test('a delayed recovery retry moves prepaid consumption to its current rate window', async () => {
  const x = await fixture({ successorController: true });
  let sets = 0;
  const original = x.storage.entity.bind(x.storage);
  x.storage.entity = (name) => {
    const e = original(name);
    if (name === LEASE) {
      const set = e.set;
      e.set = async (...a) => {
        if (++sets === 2) throw Error('interrupted');
        return set(...a);
      };
    }
    return e;
  };
  await assert.rejects(x.run(x.h.request({})));
  x.storage.entity = original;
  x.tick(300000);
  const result = await x.run(x.h.request({}));
  const data = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.equal(data.rate.epoch, Math.floor(Date.parse('2026-12-01T12:05:00.000Z') / 60000));
  assert.equal(data.rate.current.sdkRequests, result.resourceDebt.sdkRequests);
  assert.equal((await x.h.open('MAINTENANCE')).ok, true);
  const after = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.ok(after.rate.current.sdkRequests > result.resourceDebt.sdkRequests);
});

test('late final commit rebooks recovery debt in the first maintenance rate window', async () => {
  const x = await fixture({ successorController: true });
  x.storage.faults.add(
    'transaction.before',
    async () => {
      x.tick(180000);
    },
    ({ operations }) => operations.some((o) => o.checkOnly),
  );
  await x.run(x.h.request({}));
  const before = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.ok(before.rate.epoch < Math.floor(Date.parse('2026-12-01T12:03:00.000Z') / 60000) - 1);
  assert.equal((await x.h.open('MAINTENANCE')).ok, true);
  const after = JSON.parse(x.storage.entities.get(CONTROL).get(x.key).data);
  assert.equal(after.rate.previous.sdkRequests, 0);
  assert.ok(after.rate.current.sdkRequests > before.resourceDebt.sdkRequests);
});
