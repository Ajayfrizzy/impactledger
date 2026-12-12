import { format as formatFixture } from 'prettier';
import { instrumentCaseSdk } from './helpers/case-sdk-ledger.mjs';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caseHarness, ok } from './helpers/case-harness.mjs';
import { CASE, AUDIT, RECEIPT } from '../src/cases/schema.mjs';
import { createCaseService } from '../src/cases/service.mjs';
import { id } from '../src/cases/records.mjs';
test('Jira current-authority case creation persists only explicitly authored assessment', async () => {
  const h = await caseHarness(),
    c = await h.create();
  assert.equal(c.state, 'identified');
  assert.ok(!JSON.stringify(c).includes('creationToken'));
  assert.ok(!JSON.stringify(c).includes('evidenceRef'));
  assert.equal(h.storage.entities.get(CASE).size, 1);
  assert.equal(h.storage.entities.get(AUDIT).size, 1);
  assert.equal(h.storage.entities.get(RECEIPT).size, 1);
  assert.ok(
    !JSON.stringify([...h.storage.entities.get(CASE).values()]).includes(
      'Authorized current issue',
    ),
  );
  assert.equal(h.transactionLedgers[0].operations, 6);
});
for (const kind of ['explicit-link', 'issue-goal', 'space-team', 'team-space'])
  test(`${kind} targeted current-provider creation`, async () => {
    const h = await caseHarness();
    const c = await h.create({ candidate: h.candidate(kind) });
    assert.equal(c.state, 'identified');
    if (kind === 'team-space')
      assert.deepEqual(
        h.providerCalls.filter((v) => v[0] !== 'jira').map((v) => v[0]),
        ['teams', 'spaces'],
      );
  });
test('deterministic duplicate case converges without repeated writes and changed semantics stay distinct', async () => {
  const h = await caseHarness(),
    first = await h.create(),
    before = h.transactionLedgers.length;
  const duplicate = ok(await h.service.createImpactCase(h.createRequest()));
  assert.equal(duplicate.case.id, first.id);
  assert.equal(duplicate.duplicate, true);
  assert.equal(h.transactionLedgers.length, before);
  const hint = h.candidate();
  hint.evidenceRef.relationshipType = '10001';
  hint.evidenceRef.relationshipId = '101';
  const second = await h.create({ candidate: hint });
  assert.notEqual(first.id, second.id);
});
test('completed equivalent receipt replays immutable history with zero provider calls', async () => {
  const h = await caseHarness(),
    request = h.createRequest(),
    first = ok(await h.service.createImpactCase(request));
  const before = h.providerCalls.length;
  const again = ok(await h.service.createImpactCase(request));
  assert.deepEqual(again.case, first.case);
  assert.equal(again.historical, true);
  assert.equal(h.providerCalls.length, before);
  request.payload.title = 'different';
  assert.equal((await h.service.createImpactCase(request)).error.code, 'IDEMPOTENCY_CONFLICT');
});
test('forged/stale/foreign relationship and manager identity deny without cases', async () => {
  for (const mutation of [
    (p) => (p.candidate.evidenceRef.relationshipType = '999'),
    (p) => (p.candidate.evidenceRef.direction = 'inward'),
    (p) => (p.candidate.decisionVersion = 2),
    (p) => (p.candidate.changeId = 'decisionchange_' + 'f'.repeat(32)),
  ]) {
    const h = await caseHarness(),
      r = h.createRequest();
    mutation(r.payload);
    assert.equal((await h.service.createImpactCase(r)).ok, false);
    assert.equal(h.storage.entities.get(CASE).size, 0);
  }
  const h = await caseHarness(),
    r = h.createRequest();
  r.context.accountId = 'reader';
  assert.equal((await h.service.createImpactCase(r)).error.code, 'FORBIDDEN');
});
test('lost final acknowledgement recovers one atomic case/audit/completed receipt', async () => {
  const h = await caseHarness();
  h.storage.faults.add('transaction.after', new Error('lost ack'));
  const r = h.createRequest(),
    result = ok(await h.service.createImpactCase(r));
  assert.equal(result.historical, true);
  assert.equal(h.storage.entities.get(CASE).size, 1);
  assert.equal(h.storage.entities.get(AUDIT).size, 1);
  assert.equal(ok(await h.service.createImpactCase(r)).case.id, result.case.id);
});
test('interrupted actual-key claim recovers only equivalent owned reservation', async () => {
  const h = await caseHarness(),
    r = h.createRequest();
  h.storage.faults.add('reservation.after', new Error('ack lost'), (v) => v.entity === CASE);
  assert.equal((await h.service.createImpactCase(r)).ok, false);
  assert.equal([...h.storage.entities.get(CASE).values()][0].creationState, 'reserved');
  const c = ok(await h.service.createImpactCase(r)).case;
  assert.equal(c.state, 'identified');
  assert.equal(h.storage.entities.get(AUDIT).size, 1);
});
test('foreign malformed receipt collision is never overwritten', async () => {
  const h = await caseHarness(),
    r = h.createRequest(),
    key = id('m3mutation', ['installation-a', 'manager', r.payload.clientRequestId]);
  h.storage.entities.get(RECEIPT).set(key, { private: 'foreign' });
  assert.equal((await h.service.createImpactCase(r)).ok, false);
  assert.deepEqual(h.storage.entities.get(RECEIPT).get(key), { private: 'foreign' });
  assert.equal(h.storage.entities.get(CASE).size, 0);
});
test('basic self consent binds terms; managers cannot impersonate; lifecycle not arbitrary patches', async () => {
  const h = await caseHarness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  assert.equal((await h.act(c.id, 'agree')).ok, false);
  ok(
    await h.act(c.id, 'join', { expectedParticipantVersion: 0, consentGeneration: 1 }, 'affected'),
  );
  const forged = h.actRequest(c.id, 'accept-responsibility', {
    expectedParticipantVersion: 1,
    consentGeneration: 1,
  });
  forged.payload.accountId = 'affected';
  assert.equal((await h.service.actImpactCase(forged)).ok, false);
  await h.consent(c.id, 'affected');
  ok(await h.act(c.id, 'agree'));
  assert.equal(h.current(c.id).state, 'agreed');
  ok(
    await h.act(
      c.id,
      'withdraw',
      {
        expectedParticipantVersion: 2,
        consentGeneration: h.current(c.id).consentGeneration,
        reason: 'Withdraw responsibility',
      },
      'affected',
    ),
  );
  assert.equal(h.current(c.id).state, 'assessing');
  assert.equal(h.current(c.id).consentGeneration, 3);
});
test('commitment direct-key membership prevents second-case association', async () => {
  const h = await caseHarness(),
    a = await h.create(),
    hint = h.candidate();
  hint.evidenceRef.relationshipType = '10001';
  hint.evidenceRef.relationshipId = '101';
  const b = await h.create({ candidate: hint }),
    child = await h.newChild();
  for (const c of [a, b]) ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(a.id, child.id)));
  assert.equal((await h.service.linkImpactCaseCommitment(h.linkRequest(b.id, child.id))).ok, false);
  assert.equal(h.current(b.id).commitmentRefs.length, 0);
});
test('unfulfilled and empty closure reject; parent freeze races final transaction', async () => {
  const h = await caseHarness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  assert.equal((await h.act(c.id, 'start-execution')).ok, false);
  const child = await h.newChild();
  assert.equal((await h.act(c.id, 'reopen', { reason: 'Not terminal' })).ok, false);
  assert.equal(h.current(c.id).state, 'agreed');
  const other = await h.create({ candidate: h.candidate('explicit-link') });
  ok(await h.act(other.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(other.id, child.id)));
  await h.consent(other.id);
  ok(await h.act(other.id, 'agree'));
  ok(await h.act(other.id, 'start-execution'));
  assert.equal(
    (
      await h.act(other.id, 'resolve', {
        expectedCommitmentVersions: { [child.id]: child.version },
      })
    ).ok,
    false,
  );
  h.storage.beforeTransactionExecute = () => {
    h.storage.entities.get('impactledger-decision').get(h.parent.id).deletionState = 'requested';
  };
  assert.equal((await h.act(other.id, 'cancel', { reason: 'Cancel execution' })).ok, false);
  assert.equal(h.current(other.id).state, 'executing');
});
test('default-deny blocks all service methods before storage or provider access', async () => {
  let calls = 0;
  const forbidden = new Proxy(
      {},
      {
        get: () => () => {
          calls++;
          throw new Error('access');
        },
      },
    ),
    s = createCaseService({
      repository: forbidden,
      decisions: forbidden,
      changes: forbidden,
      provider: forbidden,
    });
  for (const method of [
    'createImpactCase',
    'listImpactCases',
    'getImpactCase',
    'actImpactCase',
    'linkImpactCaseCommitment',
    'listImpactCaseAudit',
  ])
    assert.equal((await s[method]({ payload: {} })).ok, false);
  assert.equal(calls, 0);
});

test('genuine independent review closes atomically; child reopen changes health without rewriting history', async () => {
  const h = await caseHarness(),
    c = await h.create(),
    child = await h.newChild();
  ok(await h.act(c.id, 'assess'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  await h.fulfill(child.id);
  const closed = ok(
    await h.act(c.id, 'resolve', {
      expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
    }),
  ).case;
  assert.equal(closed.state, 'resolved');
  assert.equal(closed.reviewStatus, 'verified');
  assert.equal(closed.closureHistory[0].commitments[0].reviewActor, 'reviewer');
  assert.equal(h.transactionLedgers.at(-1).operations, 9);
  const detail = () =>
    h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id }));
  assert.equal(ok(await detail()).resolutionHealth, 'healthy');
  ok(
    await h.childAct(child.id, 'reopen', 'manager', {
      reason: 'Further migration correction required',
    }),
  );
  assert.equal(ok(await detail()).resolutionHealth, 'reassessment-needed');
  assert.deepEqual(h.current(c.id).closureHistory, closed.closureHistory);
});

test('source/target permission loss and relationship drift prevent creation and hide evidence on detail', async () => {
  for (const denied of ['1', '2']) {
    const h = await caseHarness(),
      original = h.provider.jiraSource;
    h.provider.jiraSource = async (...args) => {
      if (args[0] === denied) throw new Error('private provider body');
      return original(...args);
    };
    assert.equal((await h.service.createImpactCase(h.createRequest())).ok, false);
    assert.equal(h.storage.entities.get(CASE).size, 0);
  }
  const h = await caseHarness(),
    c = await h.create();
  h.provider.jiraSource = async () => {
    throw new Error('private body');
  };
  const d = ok(await h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id })));
  assert.deepEqual(d.evidence, { availability: 'unavailable' });
  assert.ok(!JSON.stringify(d).includes('targetId'));
  assert.equal(d.case.description, c.description);
});
test('foreign/malformed actual case and audit keys survive collision without takeover', async () => {
  for (const entity of [CASE, AUDIT]) {
    const h = await caseHarness(),
      r = h.createRequest();
    h.storage.faults.add(
      'reservation.before',
      (context) => {
        h.storage.entities.get(entity).set(context.key, { foreign: 'untouched' });
      },
      (v) => v.entity === entity,
    );
    assert.equal((await h.service.createImpactCase(r)).ok, false);
    const raw = [...h.storage.entities.get(entity).values()].find((v) => v.foreign);
    assert.deepEqual(raw, { foreign: 'untouched' });
    assert.equal((await h.service.createImpactCase(r)).ok, false);
    assert.deepEqual(raw, { foreign: 'untouched' });
  }
});
test('concurrent canonical case claims publish exactly one case and domain event', async () => {
  const h = await caseHarness(),
    a = h.createRequest(),
    b = h.createRequest();
  const results = await Promise.all([h.service.createImpactCase(a), h.service.createImpactCase(b)]);
  assert.ok(results.some((r) => r.ok));
  assert.equal(
    [...h.storage.entities.get(CASE).values()].filter((v) => v.creationState === 'committed')
      .length,
    1,
  );
  assert.equal(
    [...h.storage.entities.get(AUDIT).values()].filter((v) => v.creationState === 'committed')
      .length,
    1,
  );
});
test('material amendments supersede prior acceptance; stale self-consent is denied', async () => {
  const h = await caseHarness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  await h.consent(c.id, 'affected');
  const old = h.current(c.id);
  ok(
    await h.act(c.id, 'edit', {
      title: 'New authored terms',
      description: 'Changed impact scope',
      proposedResolution: 'Changed agreed execution',
    }),
  );
  assert.equal((await h.act(c.id, 'agree')).ok, false);
  assert.equal(
    (
      await h.act(
        c.id,
        'accept-responsibility',
        {
          expectedParticipantVersion: old.participants[0].version,
          consentGeneration: old.consentGeneration,
        },
        'affected',
      )
    ).ok,
    false,
  );
  await h.consent(c.id, 'affected');
  ok(await h.act(c.id, 'agree'));
});
test('malformed public closure or receipt snapshots never leak through projections', async () => {
  const h = await caseHarness(),
    c = await h.create();
  h.storage.entities.get(CASE).get(c.id).closureHistory = [{ privateToken: 'secret' }];
  assert.equal(
    (await h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: c.id }))).ok,
    false,
  );
  const h2 = await caseHarness(),
    r = h2.createRequest();
  ok(await h2.service.createImpactCase(r));
  const receipt = [...h2.storage.entities.get(RECEIPT).values()][0];
  receipt.result.privateToken = 'secret';
  const result = await h2.service.createImpactCase(r);
  assert.equal(result.ok, false);
  assert.ok(!JSON.stringify(result).includes('secret'));
});
test('cross-installation parent lookup denies before provider or writer', async () => {
  const h = await caseHarness();
  const original = h.decisions.getDecision.bind(h.decisions);
  h.decisions.getDecision = async (tenant, key) =>
    tenant === 'installation-a' ? original(tenant, key) : undefined;
  const r = h.createRequest();
  r.context.installationId = 'foreign';
  assert.equal((await h.service.createImpactCase(r)).error.code, 'NOT_FOUND');
  assert.equal(h.providerCalls.length, 0);
  assert.equal(h.storage.entities.get(CASE).size, 0);
});

test('three independently reviewed children use a bounded distinct SDK transaction ledger', async () => {
  const h = await caseHarness(),
    c = await h.create(),
    children = [];
  ok(await h.act(c.id, 'assess'));
  for (let i = 0; i < 3; i++) {
    const child = await h.newChild();
    children.push(child);
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
    await h.fulfill(child.id);
  }
  await h.consent(c.id);
  ok(await h.act(c.id, 'agree'));
  ok(await h.act(c.id, 'start-execution'));
  const sdkReads = instrumentCaseSdk(h.storage);
  const original = h.storage.transact.bind(h.storage);
  let sdk;
  h.storage.transact = () => {
    const builder = original(),
      operations = [];
    const wrapper = {
      set: (key, value, entity, ...options) => {
        assert.equal(options.length, 0, 'No unsupported transactional key-policy option');
        operations.push({
          key,
          value,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.set(key, value, entity);
        return wrapper;
      },
      check: (key, entity) => {
        operations.push({
          key,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.check(key, entity);
        return wrapper;
      },
      execute: async () => {
        sdk = {
          operations: operations.length,
          distinctKeys: new Set(operations.map((o) => o.entityName + ':' + o.key)).size,
          bytes: Buffer.byteLength(
            JSON.stringify({
              set: operations.filter((o) => Object.hasOwn(o, 'value')),
              check: operations.filter((o) => !Object.hasOwn(o, 'value')),
            }),
          ),
          entries: operations.map((o) => ({
            entity: o.entityName,
            key: o.key,
            operation: Object.hasOwn(o, 'value') ? 'set' : 'check',
            conditions: Object.values(o.conditions)
              .flat()
              .map((v) => v.property),
          })),
        };
        return builder.execute();
      },
    };
    return wrapper;
  };
  const result = ok(
    await h.act(c.id, 'resolve', {
      expectedCommitmentVersions: Object.fromEntries(
        children.map((c) => [c.id, h.child(c.id).version]),
      ),
    }),
  );
  assert.equal(result.case.reviewStatus, 'verified');
  assert.equal(sdk.operations, 19);
  assert.equal(sdk.distinctKeys, 19);
  assert.ok(sdk.entries[0].conditions.includes('deletionState'));
  assert.ok(
    sdk.entries
      .filter((o) => o.operation === 'set')
      .every((o) => o.conditions.includes('creationToken')),
  );
  assert.ok(sdk.bytes <= 524288);
  assert.equal(sdk.bytes, h.transactionLedgers.at(-1).bytes);
  assert.equal(sdkReads.gets + sdkReads.pages, h.resourceLedgers.at(-1).storageReads);
  assert.equal(sdkReads.claimAttempts, 2);
  const measurement = {
    fictionalLocalFixture: true,
    storage: h.resourceLedgers.at(-1),
    sdkReads,
    sdkTransaction: sdk,
  };
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/three-child-closure-ledger.json',
      JSON.stringify(measurement, null, 2) + '\n',
    ),
  );
  console.log('Three-child closure SDK allocation', JSON.stringify(measurement));
});
test('concurrent child version and participant-cycle races abort closure without partial events', async () => {
  for (const target of ['child', 'consent']) {
    const h = await caseHarness(),
      c = await h.create(),
      child = await h.newChild();
    ok(await h.act(c.id, 'assess'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
    await h.consent(c.id);
    ok(await h.act(c.id, 'agree'));
    ok(await h.act(c.id, 'start-execution'));
    await h.fulfill(child.id);
    const { participantId } = await import('../src/commitments/service.mjs');
    h.storage.beforeTransactionExecute = () => {
      if (target === 'child') h.child(child.id).version++;
      else
        h.storage.entities
          .get('impactledger-commitment-participant')
          .get(participantId(child.id, 'reviewer', 'reviewer')).consentCycle++;
    };
    assert.equal(
      (
        await h.act(c.id, 'resolve', {
          expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
        })
      ).ok,
      false,
    );
    assert.equal(h.current(c.id).state, 'executing');
    assert.equal(h.current(c.id).closureHistory.length, 0);
  }
});
test('concurrent membership claims and duplicate/cross-parent links cannot both succeed', async () => {
  const h = await caseHarness(),
    a = await h.create(),
    b = await h.create({ candidate: h.candidate('explicit-link') }),
    child = await h.newChild();
  for (const c of [a, b]) ok(await h.act(c.id, 'assess'));
  const results = await Promise.all([
    h.service.linkImpactCaseCommitment(h.linkRequest(a.id, child.id)),
    h.service.linkImpactCaseCommitment(h.linkRequest(b.id, child.id)),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const winner = [a, b].find((c) => h.current(c.id).commitmentRefs.length);
  assert.equal(
    (await h.service.linkImpactCaseCommitment(h.linkRequest(winner.id, child.id))).ok,
    false,
  );
  const next = await h.newChild();
  h.child(next.id).decisionId = 'decision_' + 'f'.repeat(32);
  assert.equal(
    (await h.service.linkImpactCaseCommitment(h.linkRequest(winner.id, next.id))).ok,
    false,
  );
});

test('fresh creation actual SDK reads/writes match the service ledger', async () => {
  const h = await caseHarness(),
    sdk = instrumentCaseSdk(h.storage);
  await h.create();
  const service = h.resourceLedgers.at(-1);
  assert.equal(sdk.gets + sdk.pages, service.storageReads);
  assert.equal(sdk.claimAttempts, 3);
  assert.equal(sdk.transactionSets, 3);
  assert.equal(sdk.transactionChecks, 3);
  assert.equal(sdk.transactions, 1);
  const value = {
    fictionalLocalFixture: true,
    sdk,
    service,
    transaction: h.transactionLedgers.at(-1),
  };
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/creation-resource-ledger.json',
      JSON.stringify(value, null, 2) + '\n',
    ),
  );
  console.log('Case creation SDK allocation', JSON.stringify(value));
});
test('map projects actual authorized cases with private refs omitted and direct freshness checks', async () => {
  const h = await caseHarness(),
    c = await h.create();
  const { createGraphContextService } = await import('../src/teamwork-graph/service.mjs');
  const map = createGraphContextService({
    admission: h.admission,
    repository: h.decisions,
    caseRepository: h.repository,
    provider: h.provider,
    now: h.now,
  });
  const result = ok(
    await map.getDecisionGraphContext(
      h.request({ decisionId: h.parent.id, expectedDecisionVersion: 1 }),
    ),
  );
  assert.ok(result.graph.nodes.some((n) => n.type === 'case' && n.recordId === c.id));
  assert.ok(result.graph.edges.some((e) => e.kind === 'case-origin'));
  const node = result.graph.nodes.find((n) => n.type === 'case');
  assert.ok(!Object.hasOwn(node, 'evidenceRef'));
  assert.ok(!Object.hasOwn(node, 'creationToken'));
});

test('abandoned audit reservation cannot block a different valid mutation to existing case', async () => {
  const h = await caseHarness(),
    c = await h.create(),
    first = h.actRequest(c.id, 'assess');
  h.storage.faults.add('reservation.after', new Error('lost'), (v) => v.entity === AUDIT);
  assert.equal((await h.service.actImpactCase(first)).ok, false);
  const second = h.actRequest(c.id, 'assess');
  ok(await h.service.actImpactCase(second));
  assert.equal(h.current(c.id).state, 'assessing');
  assert.equal((await h.service.actImpactCase(first)).error.code, 'CONFLICT');
});
test('cancelled children and invalid review provenance or consent cycles never verify closure', async () => {
  for (const corrupt of ['cancelled', 'self-review', 'review-audit', 'review-consent']) {
    const h = await caseHarness(),
      c = await h.create(),
      child = await h.newChild();
    ok(await h.act(c.id, 'assess'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
    await h.consent(c.id);
    ok(await h.act(c.id, 'agree'));
    ok(await h.act(c.id, 'start-execution'));
    await h.fulfill(child.id);
    const { participantId } = await import('../src/commitments/service.mjs');
    const { stableId } = await import('../src/decisions/service.mjs');
    if (corrupt === 'cancelled') h.child(child.id).status = 'cancelled';
    if (corrupt === 'self-review') h.child(child.id).reviewedByAccountId = 'manager';
    if (corrupt === 'review-audit')
      h.storage.entities
        .get('impactledger-commitment-audit')
        .delete(
          stableId(
            'commitmentaudit',
            child.id,
            String(h.child(child.id).version),
            'commitment.completion-accepted',
          ),
        );
    if (corrupt === 'review-consent')
      h.storage.entities
        .get('impactledger-commitment-participant')
        .get(participantId(child.id, 'reviewer', 'reviewer')).state = 'withdrawn';
    assert.equal(
      (
        await h.act(c.id, 'resolve', {
          expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
        })
      ).ok,
      false,
    );
    assert.equal(h.current(c.id).closureHistory.length, 0);
  }
});
test('one-page lists hide reservations, preserve cursors, and redact private references', async () => {
  const h = await caseHarness(),
    c = await h.create();
  const row = h.storage.entities.get(CASE).get(c.id);
  for (let n = 0; n < 22; n++)
    h.storage.entities
      .get(CASE)
      .set(`impactcase_${n.toString(16).padStart(32, '0')}`, structuredClone(row));
  const request = (cursor) => h.request({ decisionId: h.parent.id, ...(cursor ? { cursor } : {}) });
  const first = ok(await h.service.listImpactCases(request()));
  assert.equal(first.values.length, 20);
  assert.ok(first.nextCursor);
  assert.ok(!JSON.stringify(first).includes('evidenceRef'));
  const next = ok(await h.service.listImpactCases(request(first.nextCursor)));
  assert.equal(next.values.length, 3);
});
test('new internal inventory categories expose only bounded candidate pages and never imply deletion safety', async () => {
  const h = await caseHarness(),
    c = await h.create();
  const { ForgeCommitmentInventory } =
    await import('../src/lifecycle/forge-commitment-inventory.mjs');
  const inventory = new ForgeCommitmentInventory({ storage: h.storage });
  assert.equal(
    (await inventory.listDecisionCaseCandidates('installation-a', h.parent.id, { limit: 1 })).values
      .length,
    1,
  );
  assert.equal(
    (await inventory.listDecisionCaseAuditCandidates('installation-a', h.parent.id, { limit: 1 }))
      .values.length,
    1,
  );
  assert.equal(
    (
      await inventory.listDecisionCaseReceiptCandidates(
        'installation-a',
        h.parent.id,
        'completed',
        { limit: 1 },
      )
    ).values.length,
    1,
  );
  assert.equal(
    (
      await inventory.listDecisionCaseMembershipCandidates('installation-a', h.parent.id, {
        limit: 1,
      })
    ).values.length,
    0,
  );
  assert.ok(c.id);
});
test('map with three actual cases,five commitments,successor and change uses exactly22 underlying reads including the consistency boundary', async () => {
  const h = await caseHarness();
  await h.create();
  const other = h.candidate();
  other.evidenceRef.relationshipType = '10001';
  other.evidenceRef.relationshipId = '101';
  await h.create({ candidate: other });
  await h.create({ candidate: h.candidate('explicit-link') });
  for (let n = 0; n < 5; n++) await h.newChild();
  const successor = ok(
    await h.decisionService.createDecision(
      h.request({
        clientRequestId: h.uuid(),
        title: 'Fictional successor',
        description: 'Successor assessment',
        rationale: 'Safer migration',
      }),
    ),
  ).decision;
  for (const decision of [h.parent, successor]) {
    ok(
      await h.decisionService.transitionDecision(
        h.request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: h.uuid(),
          status: 'proposed',
        }),
      ),
    );
    ok(
      await h.decisionService.transitionDecision(
        h.request({
          decisionId: decision.id,
          expectedVersion: 2,
          clientRequestId: h.uuid(),
          status: 'approved',
        }),
      ),
    );
  }
  ok(
    await h.decisionService.transitionDecision(
      h.request({
        decisionId: h.parent.id,
        expectedVersion: 3,
        clientRequestId: h.uuid(),
        status: 'superseded',
        successorDecisionId: successor.id,
      }),
    ),
  );
  const link = h.storage.entities.get('impactledger-work-link').values().next().value;
  h.storage.entities
    .get('impactledger-work-link')
    .set('worklink_' + 'b'.repeat(32), { ...link, jiraIssueId: '2' });
  const original = h.provider.jiraSource;
  h.provider.jiraSource = async (...args) => {
    const value = await original(...args);
    if (args[0] === '2') value.relationships = [];
    return value;
  };
  const sdk = instrumentCaseSdk(h.storage);
  let ledger;
  const { createGraphContextService } = await import('../src/teamwork-graph/service.mjs');
  const { ForgeCommitmentRepository } = await import('../src/commitments/forge-repository.mjs');
  const context = createGraphContextService({
    admission: h.admission,
    repository: h.decisions,
    caseRepository: h.repository,
    commitmentsRepository: new ForgeCommitmentRepository({ storage: h.storage }),
    changesRepository: h.changes,
    provider: h.provider,
    now: h.now,
    onLedger: (v) => {
      ledger = v;
    },
  });
  const result = ok(
    await context.getDecisionGraphContext(
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 4,
        changeId: h.candidate().changeId,
      }),
    ),
  );
  assert.equal(ledger.storageReads, 22);
  assert.equal(sdk.gets + sdk.pages, 22);
  assert.equal(sdk.claimAttempts, 0);
  assert.equal(sdk.transactions, 0);
  assert.equal(result.graph.nodes.filter((n) => n.type === 'case').length, 3);
  const measurement = {
    fictionalLocalFixture: true,
    service: ledger,
    sdk,
    nodes: result.graph.nodes.length,
    edges: result.graph.edges.length,
  };
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/maximum-map-resource-ledger.json',
      JSON.stringify(measurement, null, 2) + '\n',
    ),
  );
  await import('node:fs/promises').then(async (fs) =>
    fs.writeFile(
      'static/hello-world/src/cases/case-map.fixture.json',
      await formatFixture(JSON.stringify({ ok: true, data: result }), {
        parser: 'json',
        printWidth: 100,
        tabWidth: 2,
      }),
    ),
  );
  console.log('Maximum case map SDK allocation', JSON.stringify(measurement));
});
test('new executable schema attributes match the manifest exactly', async () => {
  const { readFile } = await import('node:fs/promises');
  const { CASE_ENTITIES } = await import('../src/cases/schema.mjs');
  const manifest = await readFile('manifest.yml', 'utf8');
  const sections = manifest.split(/^ {6}- name: /m);
  for (const entity of CASE_ENTITIES) {
    const section = sections.find((s) => s.startsWith(entity.name + '\n'));
    assert.ok(section);
    const [attributes, indexes] = section.split('        indexes:');
    const actual = Object.fromEntries(
      [...attributes.matchAll(/^ {10}([A-Za-z]+):\n {12}type: (\w+)$/gm)].map((m) => [
        m[1],
        { type: m[2] },
      ]),
    );
    assert.deepEqual(actual, entity.attributes);
    assert.deepEqual(
      [...indexes.matchAll(/- name: (by-[a-z-]+)/g)].map((m) => m[1]),
      entity.indexes.map((i) => i.name),
    );
  }
});
test('canonical intent normalizes authored whitespace and UUID case for exact equivalent replay', async () => {
  const h = await caseHarness(),
    r = h.createRequest();
  r.payload.clientRequestId = 'ABCDEFAA-1111-4111-8111-111111111111';
  r.payload.title = '  My authored assessment  ';
  const first = ok(await h.service.createImpactCase(r));
  r.payload.clientRequestId = r.payload.clientRequestId.toLowerCase();
  r.payload.title = 'My authored assessment';
  const next = ok(await h.service.createImpactCase(r));
  assert.equal(next.historical, true);
  assert.deepEqual(first.case, next.case);
  assert.equal(h.storage.entities.get(RECEIPT).size, 1);
});
