import sdkTransaction from '../node_modules/@forge/kvs/out/transaction-api.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { localAdmission } from './helpers/local-admission.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { ForgeDecisionRepository } from '../src/decisions/forge-repository.mjs';
import { createChangeService, ForgeChangeRepository } from '../src/changes/service.mjs';
import { CHANGE_ENTITY } from '../src/changes/records.mjs';
const req = (payload) => ({ context: { accountId: 'owner', installationId: 'local' }, payload });
async function setup(text = 'Initial') {
  const storage = new FakeStorage();
  const originalTransact = storage.transact.bind(storage);
  storage.transact = () => {
    const fake = originalTransact();
    const sdk = new sdkTransaction.TransactionBuilderImpl({
      transact: async (wire) => {
        const n = Buffer.byteLength(JSON.stringify(wire));
        if (n > 512 * 1024) throw new Error('Wire limit');
        console.log(
          'actual SDK wire bytes',
          n,
          'operations',
          (wire.set?.length ?? 0) + (wire.check?.length ?? 0),
        );
        await fake.execute();
      },
    });
    return {
      set(...args) {
        fake.set(...args);
        sdk.set(...args);
        return this;
      },
      check(...args) {
        fake.check(...args);
        sdk.check(...args);
        return this;
      },
      execute() {
        return sdk.execute();
      },
    };
  };
  const repository = new ForgeDecisionRepository({ storage });
  const service = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const created = await service.createDecision(
    req({
      title: 'T'.repeat(120),
      projectKey: 'P'.repeat(20),
      description: text,
      rationale: text,
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    }),
  );
  assert.equal(created.ok, true, JSON.stringify(created));
  return { storage, repository, service, decision: created.data.decision };
}
test('baseline and compact revision commit atomically and compare exact audit values', async () => {
  const h = await setup();
  const result = await h.service.updateDecision(
    req({
      decisionId: h.decision.id,
      expectedVersion: 1,
      patch: { description: 'Revised' },
      clientRequestId: '22222222-2222-4222-8222-222222222222',
    }),
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  const changes = [...h.storage.entities.get(CHANGE_ENTITY).values()];
  assert.equal(changes.length, 2);
  assert.ok(changes.every((v) => v.state === 'committed'));
  assert.equal(changes[1].baseline, undefined);
  const service = createChangeService({
    admission: localAdmission(),
    repository: new ForgeChangeRepository({ storage: h.storage }),
    decisions: h.repository,
  });
  const comparison = await service.compareDecisionChange(
    req({ decisionId: h.decision.id, fromVersion: 1, toVersion: 2 }),
  );
  assert.equal(comparison.ok, true, JSON.stringify(comparison));
  assert.deepEqual(comparison.data.comparison.changes.description, {
    from: 'Initial',
    to: 'Revised',
  });
});
test('maximum escaped and multibyte legacy inputs retain field limits', async () => {
  for (const character of ['\u0001', '界', '😀']) {
    const text = character.repeat(Math.floor(5000 / character.length));
    const h = await setup(text);
    const result = await h.service.updateDecision(
      req({
        decisionId: h.decision.id,
        expectedVersion: 1,
        patch: {
          description: '\u0002'.repeat(5000),
          rationale: '\u0003'.repeat(5000),
          title: 't'.repeat(120),
        },
        clientRequestId: '33333333-3333-4333-8333-333333333333',
      }),
    );
    assert.equal(result.ok, true, JSON.stringify(result));
    console.log(
      'change record bytes',
      Buffer.byteLength(JSON.stringify([...h.storage.entities.get(CHANGE_ENTITY).values()][0])),
    );
  }
});
test('transaction failure leaves only reservations and equivalent request resumes', async () => {
  const h = await setup();
  h.storage.failTransaction = true;
  const request = req({
    decisionId: h.decision.id,
    expectedVersion: 1,
    patch: { title: 'Retry' },
    clientRequestId: '44444444-4444-4444-8444-444444444444',
  });
  assert.equal((await h.service.updateDecision(request)).ok, false);
  assert.equal(h.storage.entities.get('impactledger-decision').get(h.decision.id).version, 1);
  assert.equal((await h.service.updateDecision(request)).ok, true);
});

test('foreign authoritative reservation is never overwritten; distinct abandoned request does not occupy version', async () => {
  const h = await setup();
  const request = req({
    decisionId: h.decision.id,
    expectedVersion: 1,
    patch: { title: 'Reserved' },
    clientRequestId: '55555555-5555-4555-8555-555555555555',
  });
  h.storage.failTransaction = true;
  assert.equal((await h.service.updateDecision(request)).ok, false);
  const [key, claim] = [...h.storage.entities.get(CHANGE_ENTITY)].find(
    ([, v]) => v.state === 'reserved',
  );
  claim.actorAccountId = 'foreign';
  h.storage.entities.get(CHANGE_ENTITY).set(key, claim);
  assert.equal((await h.service.updateDecision(request)).error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(
    (
      await h.service.updateDecision({
        ...request,
        payload: { ...request.payload, clientRequestId: '66666666-6666-4666-8666-666666666666' },
      })
    ).ok,
    true,
  );
});
test('lost acknowledgement recovers committed evidence without another success', async () => {
  const h = await setup();
  const original = h.storage.transact.bind(h.storage);
  h.storage.transact = () => {
    const tx = original();
    const execute = tx.execute;
    tx.execute = async () => {
      await execute();
      throw new Error('lost acknowledgement');
    };
    return tx;
  };
  const request = req({
    decisionId: h.decision.id,
    expectedVersion: 1,
    patch: { title: 'Once' },
    clientRequestId: '77777777-7777-4777-8777-777777777777',
  });
  const result = await h.service.updateDecision(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.duplicate, true);
  assert.equal(h.storage.entities.get(CHANGE_ENTITY).size, 2);
});
test('future evidence read remains default denied before dependencies', async () => {
  const service = createChangeService({
    repository: {
      page() {
        throw new Error('accessed');
      },
    },
    decisions: {
      getDecision() {
        throw new Error('accessed');
      },
    },
  });
  assert.equal(
    (await service.listDecisionChanges(req({ decisionId: 'decision_' + 'a'.repeat(32) }))).ok,
    false,
  );
});

test('supersession binds distinct approved successor and rejects a raced successor', async () => {
  for (const race of [false, true]) {
    const h = await setup('\u0001'.repeat(5000));
    let sequence = 10;
    async function transition(id, version, status, successorDecisionId) {
      return h.service.transitionDecision(
        req({
          decisionId: id,
          expectedVersion: version,
          status,
          ...(successorDecisionId ? { successorDecisionId } : {}),
          clientRequestId: `${String(++sequence).padStart(8, '0')}-1111-4111-8111-111111111111`,
        }),
      );
    }
    const next = await h.service.createDecision(
      req({
        title: 'S'.repeat(120),
        projectKey: 'S'.repeat(20),
        description: '\u0002'.repeat(5000),
        rationale: '\u0003'.repeat(5000),
        clientRequestId: '88888888-8888-4888-8888-888888888888',
      }),
    );
    assert.equal(next.ok, true);
    for (const d of [h.decision, next.data.decision]) {
      assert.equal((await transition(d.id, 1, 'proposed')).ok, true);
      assert.equal((await transition(d.id, 2, 'approved')).ok, true);
    }
    if (race)
      h.storage.beforeTransactionExecute = async () => {
        h.storage.entities.get('impactledger-decision').get(next.data.decision.id).version++;
      };
    const result = await transition(h.decision.id, 3, 'superseded', next.data.decision.id);
    assert.equal(result.ok, !race, JSON.stringify(result));
    if (!race) {
      const change = [...h.storage.entities.get(CHANGE_ENTITY).values()].find(
        (v) => v.kind === 'successor',
      );
      assert.equal(change.successorId, next.data.decision.id);
      assert.equal(change.successorVersion, 3);
      assert.notEqual(change.predecessor.id, change.successor.id);
      const reader = createChangeService({
        admission: localAdmission(),
        repository: new ForgeChangeRepository({ storage: h.storage }),
        decisions: h.repository,
      });
      const compared = await reader.compareDecisionChange(
        req({ decisionId: h.decision.id, fromVersion: 3, toVersion: 4 }),
      );
      assert.equal(compared.ok, true, JSON.stringify(compared));
      const size = Buffer.byteLength(JSON.stringify(compared));
      assert.ok(size <= 256 * 1024);
      console.log('max supersession comparison envelope bytes', size);
      console.log('max supersession record bytes', Buffer.byteLength(JSON.stringify(change)));
    }
  }
});

test('concurrent same-version requests commit exactly one complete aggregate', async () => {
  const h = await setup();
  h.storage.transactionBarrierSize = 2;
  const requests = [
    '99999999-9999-4999-8999-999999999999',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ].map((clientRequestId, i) =>
    req({
      decisionId: h.decision.id,
      expectedVersion: 1,
      patch: { title: `Concurrent ${i}` },
      clientRequestId,
    }),
  );
  const results = await Promise.all(requests.map((r) => h.service.updateDecision(r)));
  assert.equal(results.filter((r) => r.ok).length, 1);
  const changes = [...h.storage.entities.get(CHANGE_ENTITY).values()];
  assert.equal(changes.filter((v) => v.state === 'committed').length, 2);
  assert.equal(changes.filter((v) => v.state === 'reserved').length, 1);
});
test('deletion freeze racing final revision prevents all four final writes', async () => {
  const h = await setup();
  h.storage.beforeTransactionExecute = async () => {
    h.storage.entities.get('impactledger-decision').get(h.decision.id).deletionState = 'requested';
  };
  const result = await h.service.updateDecision(
    req({
      decisionId: h.decision.id,
      expectedVersion: 1,
      patch: { title: 'No bypass' },
      clientRequestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    }),
  );
  assert.equal(result.ok, false);
  assert.equal(h.storage.entities.get('impactledger-decision').get(h.decision.id).version, 1);
  assert.equal(
    [...h.storage.entities.get(CHANGE_ENTITY).values()].filter((v) => v.state === 'committed')
      .length,
    1,
  );
});
test('unavailable historical interval is explicitly observational', async () => {
  const h = await setup();
  const service = createChangeService({
    admission: localAdmission(),
    repository: new ForgeChangeRepository({ storage: h.storage }),
    decisions: h.repository,
  });
  const result = await service.compareDecisionChange(
    req({ decisionId: h.decision.id, fromVersion: 1, toVersion: 99 }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.historyAvailable, false);
  assert.equal(result.data.comparison, null);
});

test('local history adapter isolates installations with identical public decision IDs', async () => {
  const { InMemoryDecisionRepository } = await import('../src/decisions/in-memory-repository.mjs');
  const { LocalChangeRepository } = await import('../src/changes/service.mjs');
  const repository = new InMemoryDecisionRepository();
  const decisions = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const ids = [];
  for (const tenant of ['one', 'two']) {
    const result = await decisions.createDecision({
      context: { accountId: 'owner', installationId: tenant },
      payload: {
        title: tenant,
        description: 'Scope',
        rationale: 'Reason',
        clientRequestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      },
    });
    assert.equal(result.ok, true);
    ids.push(result.data.decision.id);
  }
  assert.equal(ids[0], ids[1]);
  const service = createChangeService({
    admission: localAdmission(),
    repository: new LocalChangeRepository(repository),
    decisions: repository,
  });
  for (const tenant of ['one', 'two']) {
    const result = await service.compareDecisionChange({
      context: { accountId: 'owner', installationId: tenant },
      payload: { decisionId: ids[0], fromVersion: 0, toVersion: 1 },
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.data.comparison.changes.title.to, tenant);
  }
});

test('M3 receipt marker prevents missing evidence replay; historical legacy receipt remains compatible', async () => {
  const h = await setup();
  const request = req({
    title: 'T'.repeat(120),
    projectKey: 'P'.repeat(20),
    description: 'Initial',
    rationale: 'Initial',
    clientRequestId: '11111111-1111-4111-8111-111111111111',
  });
  h.storage.entities.get(CHANGE_ENTITY).clear();
  assert.equal((await h.service.createDecision(request)).ok, false);
  const receipt = [...h.storage.entities.get('impactledger-mutation').values()][0];
  delete receipt.changeEvidenceVersion;
  assert.equal((await h.service.createDecision(request)).ok, true);
});

test('same-request concurrent finalization returns one success and equivalent replay', async () => {
  const h = await setup();
  h.storage.transactionBarrierSize = 2;
  const r = req({
    decisionId: h.decision.id,
    expectedVersion: 1,
    patch: { title: 'Equivalent concurrent' },
    clientRequestId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  });
  const results = await Promise.all([h.service.updateDecision(r), h.service.updateDecision(r)]);
  assert.ok(
    results.every((v) => v.ok),
    JSON.stringify(results),
  );
  assert.equal(h.storage.entities.get('impactledger-decision').get(h.decision.id).version, 2);
  assert.equal(
    [...h.storage.entities.get(CHANGE_ENTITY).values()].filter((v) => v.state === 'committed')
      .length,
    2,
  );
});
test('explicit pages navigate bounded local history and selected ID compares outside latest page', async () => {
  const { InMemoryDecisionRepository } = await import('../src/decisions/in-memory-repository.mjs');
  const { LocalChangeRepository } = await import('../src/changes/service.mjs');
  const repository = new InMemoryDecisionRepository();
  const decisions = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const created = await decisions.createDecision(
    req({
      title: 'Baseline',
      description: 'Scope',
      rationale: 'Reason',
      clientRequestId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    }),
  );
  const id = created.data.decision.id;
  for (let version = 1; version <= 22; version++) {
    const result = await decisions.updateDecision(
      req({
        decisionId: id,
        expectedVersion: version,
        patch: { title: `Revision ${version}` },
        clientRequestId: `${String(version).padStart(8, '0')}-3333-4333-8333-333333333333`,
      }),
    );
    assert.equal(result.ok, true);
  }
  const service = createChangeService({
    admission: localAdmission(),
    repository: new LocalChangeRepository(repository),
    decisions: repository,
  });
  const first = await service.listDecisionChanges(req({ decisionId: id }));
  assert.equal(first.data.values.length, 20);
  assert.ok(first.data.nextCursor);
  const second = await service.listDecisionChanges(
    req({ decisionId: id, cursor: first.data.nextCursor }),
  );
  assert.equal(second.data.values.length, 3);
  const baseline = second.data.values.find((v) => v.fromVersion === 0);
  const comparison = await service.compareDecisionChange(
    req({ decisionId: id, changeId: baseline.id, fromVersion: 0, toVersion: 1 }),
  );
  assert.equal(comparison.ok, true, JSON.stringify(comparison));
  assert.equal(comparison.data.comparison.changes.title.to, 'Baseline');
});
test('malformed snapshot or mismatched mutation key is not publicly projected', async () => {
  const h = await setup();
  const map = h.storage.entities.get(CHANGE_ENTITY);
  const [key, raw] = [...map][0];
  raw.baseline.version = 99;
  map.set(key, raw);
  const service = createChangeService({
    admission: localAdmission(),
    repository: new ForgeChangeRepository({ storage: h.storage }),
    decisions: h.repository,
  });
  assert.equal((await service.listDecisionChanges(req({ decisionId: h.decision.id }))).ok, false);
});
