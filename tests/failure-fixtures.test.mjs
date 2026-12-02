import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferred, faultPlan, repositoryFaults } from './helpers/fault-plan.mjs';
import { FakeStorage } from './helpers/fake-storage.mjs';
import {
  jiraSequence,
  jiraResponse,
  jiraHttpFailure,
  jiraJsonFailure,
  jiraRequestFailure,
  invalidJiraShapes,
  invalidRelationshipCollections,
  malformedRelationships,
} from './helpers/jira-faults.mjs';
import {
  persistentSnapshot,
  assertPersistentState,
  stateSummary,
  assertProtectedMarkersAbsent,
  assertProviderCalls,
  assertDiagnostic,
  recoveryReceipt,
} from './helpers/state-assertions.mjs';
import {
  DECISION_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  WORK_LINK_ENTITY,
} from '../src/decisions/forge-repository.mjs';

test('fault plans match once and deferred Jira operations finish in explicit order', async () => {
  const faults = faultPlan();
  faults.add('read', new Error('fixture read'), ({ key }) => key === 'selected');
  await faults.hit('read', { key: 'other' });
  await assert.rejects(faults.hit('read', { key: 'selected' }), /fixture read/);
  await faults.hit('read', { key: 'selected' });
  assert.equal(faults.pending, 0);
  const first = deferred();
  const second = deferred();
  const fixture = jiraSequence([() => first.promise, () => second.promise]);
  const api = fixture.apiClient.asUser();
  const a = api.requestJira('one');
  const b = api.requestJira('two');
  await fixture.waitForCalls(2);
  second.resolve(jiraResponse({ id: 'two' }));
  assert.deepEqual(await (await b).json(), { id: 'two' });
  assert.equal(fixture.active, 1);
  first.resolve(jiraResponse({ id: 'one' }));
  await a;
  assertProviderCalls(fixture, { count: 2, maximum: 2 });
  assert.equal(fixture.asUserCalls, 1);
  await assert.rejects(api.requestJira('unexpected'), /fixture exhausted/);
});

test('Jira fixture catalog supplies HTTP, transport, parser and malformed local values', async () => {
  for (const status of [403, 404, 429, 500, 503]) {
    const response = jiraHttpFailure(status);
    assert.equal(response.ok, false);
    assert.equal(response.status, status);
  }
  await assert.rejects(jiraRequestFailure()(), /PROTECTED_TRANSPORT/);
  await assert.rejects(jiraJsonFailure().json(), /PROTECTED_JSON/);
  assert.equal(invalidJiraShapes().length, 4);
  assert.equal(invalidRelationshipCollections().length, 4);
  const malformed = malformedRelationships();
  malformed[1].changed = true;
  assert.equal(malformedRelationships()[1].changed, undefined);
  const response = jiraResponse();
  (await response.json()).fields.summary = 'changed';
  assert.equal((await response.json()).fields.summary, 'Fictional visible work');
});

test('storage faults preserve atomic write semantics and expose all persistent maps', async () => {
  const storage = new FakeStorage();
  const baseline = persistentSnapshot(storage);
  storage.faults.add('reservation.before', new Error('reserve failed'));
  await assert.rejects(
    storage.entity(MUTATION_ENTITY).set('r', { state: 'reserved' }),
    /reserve failed/,
  );
  assertPersistentState(storage, baseline);
  storage.faults.add('reservation.after', new Error('interrupted acknowledgement'));
  await assert.rejects(
    storage.entity(MUTATION_ENTITY).set('r', { state: 'reserved' }),
    /acknowledgement/,
  );
  assert.equal(stateSummary(persistentSnapshot(storage)).reservedReceipts.length, 1);
  storage.faults.add('read', new Error('read failed'), ({ entity }) => entity === DECISION_ENTITY);
  await assert.rejects(storage.entity(DECISION_ENTITY).get('d'), /read failed/);
  storage.faults.add('page', new Error('page failed'), ({ cursor }) => cursor === 'cursor_1');
  await assert.rejects(
    storage.entity(AUDIT_ENTITY).query().index('by-decision-time').cursor('cursor_1').getMany(),
    /page failed/,
  );
  const before = persistentSnapshot(storage);
  const transaction = () =>
    storage
      .transact()
      .set('d', { version: 1 }, { entityName: DECISION_ENTITY })
      .set('a', { decisionVersion: 1 }, { entityName: AUDIT_ENTITY });
  for (const stage of ['transaction.before', 'condition', 'transaction.commit']) {
    storage.faults.add(stage, new Error(stage));
    await assert.rejects(transaction().execute(), { message: stage });
    assertPersistentState(storage, before);
  }
  storage.faults.add('transaction.after', new Error('lost acknowledgement'));
  await assert.rejects(transaction().execute(), /lost acknowledgement/);
  const after = stateSummary(persistentSnapshot(storage));
  assert.equal(after.decisions[0].version, 1);
  assert.equal(after.audit[0].decisionVersion, 1);
  assert.equal(after.links.length, 0);
  storage.entities.get(WORK_LINK_ENTITY).set('l', { status: 'reserved', version: 1 });
  const snapshot = persistentSnapshot(storage);
  snapshot[WORK_LINK_ENTITY][0][1].version = 99;
  assert.equal(storage.entities.get(WORK_LINK_ENTITY).get('l').version, 1);
});

test('repository wrappers delegate with private state and allow explicit page overrides', async () => {
  class Repository {
    #value = 7;
    async getDecision() {
      return this.#value;
    }
  }
  const fixture = repositoryFaults(new Repository());
  assert.equal(await fixture.repository.getDecision(), 7);
  fixture.respondNext('getDecision', null);
  assert.equal(await fixture.repository.getDecision(), null);
  assert.equal(await fixture.repository.getDecision(), 7);
  fixture.faults.add('getDecision', new Error('one read'));
  await assert.rejects(fixture.repository.getDecision(), /one read/);
  assert.equal(await fixture.repository.getDecision(), 7);
});

test('state privacy and diagnostic helpers reject leaks, extra diagnostic fields and identity drift', () => {
  assertProtectedMarkersAbsent({ safe: true }, ['PROTECTED']);
  assert.throws(() => assertProtectedMarkersAbsent({ value: 'PROTECTED' }, ['PROTECTED']));
  const expected = {
    operation: 'decision.create',
    stage: 'storage.receipt.read',
    category: 'storage_read',
    platformCode: 'UNCLASSIFIED',
  };
  assertDiagnostic({ event: 'impactledger.unexpected_error', ...expected }, expected);
  assert.throws(() =>
    assertDiagnostic(
      { event: 'impactledger.unexpected_error', ...expected, stack: 'secret' },
      expected,
    ),
  );
  const receipt = {
    id: 'first',
    actorAccountId: 'owner',
    operation: 'decision.update',
    decisionId: 'd',
    fingerprint: 'fp',
    state: 'reserved',
  };
  const equivalent = recoveryReceipt(receipt, { id: 'second' });
  assert.deepEqual({ ...equivalent, id: 'first' }, receipt);
  for (const field of ['actorAccountId', 'operation', 'decisionId', 'fingerprint']) {
    assert.notDeepEqual(recoveryReceipt(receipt, { [field]: 'different' }), receipt);
  }
});
