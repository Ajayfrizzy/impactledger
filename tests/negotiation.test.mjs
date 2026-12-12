import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caseHarness, ok } from './helpers/case-harness.mjs';
import { PROPOSAL } from '../src/negotiation/schema.mjs';
async function fixture() {
  const h = await caseHarness(),
    c = await h.create();
  ok(await h.act(c.id, 'assess'));
  await h.consent(c.id);
  const base = (extra = {}, actor = 'manager') =>
    h.request(
      {
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        caseId: c.id,
        expectedVersion: h.current(c.id).version,
        clientRequestId: h.uuid(),
        ...extra,
      },
      actor,
    );
  const create = (
    terms = { proposedResolution: 'New explicitly proposed case resolution' },
    extra = {},
    actor = 'manager',
  ) => h.negotiation.createImpactProposal(base({ kind: 'case', terms, ...extra }, actor));
  const get = (id) => ({ ...h.storage.entities.get(PROPOSAL).get(id), id });
  const act = (id, action, actor = 'manager', extra = {}) =>
    h.negotiation.actImpactProposal(
      base(
        {
          proposalId: id,
          expectedProposalVersion: get(id).version,
          termsDigest: get(id).termsDigest,
          action,
          ...extra,
        },
        actor,
      ),
    );
  const apply = (id) =>
    h.negotiation.applyImpactProposal(
      base({
        proposalId: id,
        expectedProposalVersion: get(id).version,
        termsDigest: get(id).termsDigest,
      }),
    );
  return { ...h, c, base, createProposal: create, getProposal: get, proposalAct: act, apply };
}
test('case proposal requires explicit acceptance and applies atomically with renewed consent', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  assert.equal(p.state, 'proposed');
  assert.equal(h.current(h.c.id).outstandingProposals.length, 1);
  const accepted = ok(await h.proposalAct(p.id, 'accept')).proposal;
  assert.equal(accepted.state, 'accepted');
  assert.notEqual(h.current(h.c.id).proposedResolution, p.terms.proposedResolution);
  const applied = ok(await h.apply(p.id));
  assert.equal(applied.proposal.state, 'applied');
  assert.equal(applied.case.proposedResolution, p.terms.proposedResolution);
  assert.equal(applied.case.outstandingProposals.length, 0);
  assert.equal(applied.case.consentGeneration, 3);
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
});
test('unrelated request does not disrupt agreed terms or occupy required slots', async () => {
  const h = await fixture();
  ok(await h.act(h.c.id, 'agree'));
  const before = structuredClone(h.current(h.c.id));
  const p = ok(
    await h.negotiation.createImpactProposal(
      h.base({ kind: 'participation', terms: {} }, 'unrelated'),
    ),
  ).proposal;
  assert.deepEqual(h.current(h.c.id), before);
  assert.equal(
    (
      await h.negotiation.createImpactProposal(
        h.base({ kind: 'participation', terms: {} }, 'unrelated'),
      )
    ).ok,
    false,
  );
  assert.deepEqual(h.current(h.c.id), before);
  ok(
    await h.proposalAct(p.id, 'approve-participation', 'manager', {
      reason: 'This person is affected',
    }),
  );
  const participant = h.current(h.c.id).participants.find((p) => p.accountId === 'unrelated');
  assert.equal(participant.required, true);
  assert.equal(participant.state, 'joined');
  assert.equal(h.current(h.c.id).state, 'assessing');
});
test('exact commitment amendment uses existing policy and one combined transaction', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  const p = ok(
    await h.createProposal(
      { title: 'Agreed migration scope', description: null, dueDate: '2026-12-15' },
      { kind: 'commitment', targetId: child.id, expectedTargetVersion: h.child(child.id).version },
    ),
  ).proposal;
  ok(await h.proposalAct(p.id, 'accept'));
  const result = ok(await h.apply(p.id));
  assert.equal(result.proposal.state, 'applied');
  assert.equal(h.child(child.id).title, 'Agreed migration scope');
  assert.equal(h.child(child.id).dueDate, '2026-12-15');
  assert.equal(h.child(child.id).description, undefined);
  assert.equal(result.proposal.application.resultVersion, h.child(child.id).version);
  assert.equal(h.transactionLedgers.at(-1).operations, 10);
});
test('challenge decline and withdrawn required responses remain blocking until explicit manager decision', async () => {
  const h = await fixture();
  const p = h.current(h.c.id).participants[0];
  ok(
    await h.act(h.c.id, 'challenge', {
      expectedParticipantVersion: p.version,
      consentGeneration: h.current(h.c.id).consentGeneration,
      reason: 'Disagree with causal impact',
    }),
  );
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
  const current = h.current(h.c.id).participants[0];
  ok(
    await h.act(h.c.id, 'decline', {
      expectedParticipantVersion: current.version,
      consentGeneration: h.current(h.c.id).consentGeneration,
      reason: 'Cannot assume this responsibility',
    }),
  );
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
  assert.equal(h.current(h.c.id).participants[0].state, 'declined');
});
test('counterproposal preserves immutable earlier terms and authoritative outstanding replacement', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  const q = ok(
    await h.createProposal(
      { proposedResolution: 'A different immutable alternative' },
      { predecessorId: p.id, expectedPredecessorVersion: p.version },
    ),
  ).proposal;
  assert.equal(h.getProposal(p.id).state, 'superseded');
  assert.deepEqual(h.getProposal(p.id).terms, p.terms);
  assert.equal(q.predecessorId, p.id);
  assert.deepEqual(h.current(h.c.id).outstandingProposals, [
    { proposalId: q.id, targetId: h.c.id },
  ]);
  assert.equal((await h.proposalAct(p.id, 'accept')).ok, false);
});
test('required manager and affected assignee accept individually; unrelated or stale actors cannot accept', async () => {
  const h = await fixture();
  await h.consent(h.c.id, 'affected');
  await h.consent(h.c.id);
  const p = ok(await h.createProposal()).proposal;
  assert.equal(p.parties.length, 2);
  assert.equal((await h.proposalAct(p.id, 'accept', 'unrelated')).ok, false);
  ok(await h.proposalAct(p.id, 'accept'));
  assert.equal(h.getProposal(p.id).state, 'proposed');
  assert.equal((await h.apply(p.id)).ok, false);
  ok(await h.proposalAct(p.id, 'accept', 'affected'));
  assert.equal(h.getProposal(p.id).state, 'accepted');
  assert.equal(h.current(h.c.id).proposedResolution, h.c.proposedResolution);
});
test('outstanding accepted proposal blocks agreement and stale terms after material edit cannot apply', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  ok(await h.proposalAct(p.id, 'accept'));
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
  ok(
    await h.act(h.c.id, 'edit', {
      title: 'New assessment',
      description: 'Changed terms',
      proposedResolution: 'Changed response',
    }),
  );
  assert.equal((await h.apply(p.id)).ok, false);
  assert.equal(h.getProposal(p.id).state, 'accepted');
  ok(await h.proposalAct(p.id, 'reject', 'manager', { reason: 'Stale terms explicitly rejected' }));
  assert.equal(h.current(h.c.id).outstandingProposals.length, 0);
});
test('lost acknowledgement and interrupted proposal ownership recover exact equivalent result', async () => {
  for (const stage of ['claim', 'execute']) {
    const h = await fixture(),
      request = h.base({ kind: 'case', terms: { proposedResolution: 'Unique authored terms' } });
    if (stage === 'claim')
      h.storage.faults.add(
        'reservation.after',
        new Error('lost claim'),
        (v) => v.entity === PROPOSAL,
      );
    else h.storage.faults.add('transaction.after', new Error('lost execute'));
    const first = await h.negotiation.createImpactProposal(request);
    if (stage === 'claim') assert.equal(first.ok, false);
    else assert.equal(first.ok, true);
    const next = ok(await h.negotiation.createImpactProposal(request));
    assert.equal(h.storage.entities.get(PROPOSAL).size, 1);
    assert.equal(h.current(h.c.id).outstandingProposals.length, 1);
    assert.equal(next.proposal.state, 'proposed');
  }
});
test('foreign actual proposal reservation survives without overwrite', async () => {
  const h = await fixture();
  h.storage.faults.add(
    'reservation.before',
    (c) => h.storage.entities.get(PROPOSAL).set(c.key, { foreign: 'unchanged' }),
    (v) => v.entity === PROPOSAL,
  );
  assert.equal((await h.createProposal()).ok, false);
  assert.deepEqual([...h.storage.entities.get(PROPOSAL).values()][0], { foreign: 'unchanged' });
  assert.equal(h.current(h.c.id).outstandingProposals.length, 0);
});
test('proposal creation and concurrent case closure cannot both commit from one case version', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  ok(await h.act(h.c.id, 'agree'));
  ok(await h.act(h.c.id, 'start-execution'));
  await h.fulfill(child.id);
  const a = h.base({ kind: 'case', terms: { proposedResolution: 'Review a further alternative' } }),
    b = h.actRequest(h.c.id, 'resolve', {
      expectedCommitmentVersions: { [child.id]: h.child(child.id).version },
    });
  h.storage.transactionBarrierSize = 2;
  const results = await Promise.all([
    h.negotiation.createImpactProposal(a),
    h.service.actImpactCase(b),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const c = h.current(h.c.id);
  assert.ok(
    c.state === 'resolved'
      ? c.outstandingProposals.length === 0
      : c.outstandingProposals.length === 1 && c.closureHistory.length === 0,
  );
});
test('application is atomic under freeze/child races; unrelated later edits cannot fabricate application', async () => {
  for (const race of ['freeze', 'child']) {
    const h = await fixture(),
      child = await h.newChild();
    ok(await h.childAct(child.id, 'accept'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
    await h.consent(h.c.id);
    const p = ok(
      await h.createProposal(
        { title: 'Exact agreed title' },
        {
          kind: 'commitment',
          targetId: child.id,
          expectedTargetVersion: h.child(child.id).version,
        },
      ),
    ).proposal;
    ok(await h.proposalAct(p.id, 'accept'));
    const before = h.child(child.id).title;
    h.storage.beforeTransactionExecute = () => {
      if (race === 'freeze')
        h.storage.entities.get('impactledger-decision').get(h.parent.id).deletionState =
          'requested';
      else h.child(child.id).version++;
    };
    assert.equal((await h.apply(p.id)).ok, false);
    assert.equal(h.getProposal(p.id).state, 'accepted');
    assert.equal(h.child(child.id).title, before);
    assert.equal(h.current(h.c.id).outstandingProposals.length, 1);
  }
});
test('case terms audit retains exact before/after rather than reconstructed current terms', async () => {
  const h = await fixture();
  const before = h.current(h.c.id);
  ok(
    await h.act(h.c.id, 'edit', {
      title: 'Authored replacement',
      description: 'Replacement assessment',
      proposedResolution: 'Replacement response',
    }),
  );
  const page = ok(
    await h.service.listImpactCaseAudit(h.request({ decisionId: h.parent.id, caseId: h.c.id })),
  );
  const event = page.values.find((e) => e.action === 'edit');
  assert.deepEqual(event.changes.termsDelta.title, {
    from: before.title,
    to: 'Authored replacement',
  });
  assert.equal(event.actorAccountId, 'manager');
});
test('atomic commitment application measures exact installed SDK operation shape and historical recovery', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  const p = ok(
    await h.createProposal(
      { title: 'Exactly agreed title', dueDate: null },
      { kind: 'commitment', targetId: child.id, expectedTargetVersion: h.child(child.id).version },
    ),
  ).proposal;
  ok(await h.proposalAct(p.id, 'accept'));
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const sdk = instrumentCaseSdk(h.storage);
  const original = h.storage.transact.bind(h.storage);
  let wire;
  h.storage.transact = () => {
    const builder = original(),
      ops = [];
    const tx = {
      set: (key, value, entity, ...rest) => {
        assert.equal(rest.length, 0);
        ops.push({
          key,
          value,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.set(key, value, entity);
        return tx;
      },
      check: (key, entity) => {
        ops.push({
          key,
          entityName: entity.entityName,
          conditions: { [entity.conditions.operator()]: entity.conditions.filters() },
        });
        builder.check(key, entity);
        return tx;
      },
      execute: () => {
        wire = {
          set: ops.filter((o) => Object.hasOwn(o, 'value')),
          check: ops.filter((o) => !Object.hasOwn(o, 'value')),
        };
        return builder.execute();
      },
    };
    return tx;
  };
  const request = h.base({
    proposalId: p.id,
    expectedProposalVersion: h.getProposal(p.id).version,
    termsDigest: p.termsDigest,
  });
  h.storage.faults.add('transaction.after', new Error('lost ack'));
  const result = ok(await h.negotiation.applyImpactProposal(request));
  assert.equal(result.historical, true);
  assert.equal(sdk.transactions, 1);
  assert.equal(sdk.claimAttempts, 4);
  assert.equal(sdk.transactionSets, 7);
  assert.equal(sdk.transactionChecks, 3);
  const all = [...wire.set, ...wire.check];
  assert.equal(new Set(all.map((o) => o.entityName + ':' + o.key)).size, 10);
  const { Buffer } = await import('node:buffer');
  const size = Buffer.byteLength(JSON.stringify(wire));
  assert.equal(size, h.transactionLedgers.at(-1).bytes);
  assert.ok(size <= 524288);
  assert.ok(
    all
      .find((o) => o.entityName === 'impactledger-decision')
      .conditions.and.some((c) => c.property === 'deletionState'),
  );
  assert.ok(
    wire.set.every((o) =>
      Object.values(o.conditions)
        .flat()
        .some((c) => c.property === 'creationToken'),
    ),
  );
  const snapshot = structuredClone(h.storage.entities);
  const replay = ok(await h.negotiation.applyImpactProposal(request));
  assert.deepEqual(replay.proposal, result.proposal);
  assert.deepEqual(h.storage.entities, snapshot);
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/commitment-application-ledger.json',
      JSON.stringify(
        {
          fictionalLocalFixture: true,
          sdk,
          requestLedgers: h.negotiationLedgers.slice(-2),
          transaction: {
            items: all.length,
            bytes: size,
            entries: all.map((o) => ({
              entity: o.entityName,
              key: o.key,
              operation: Object.hasOwn(o, 'value') ? 'set' : 'check',
              conditions: Object.values(o.conditions)
                .flat()
                .map((c) => c.property),
            })),
          },
        },
        null,
        2,
      ) + '\n',
    ),
  );
});
test('stale target and consent cycles deny application and preserve independent-review restrictions', async () => {
  for (const change of ['version', 'cycle', 'submitted']) {
    const h = await fixture(),
      child = await h.newChild();
    ok(await h.childAct(child.id, 'accept'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
    await h.consent(h.c.id);
    const p = ok(
      await h.createProposal(
        { title: 'Agreed scope' },
        {
          kind: 'commitment',
          targetId: child.id,
          expectedTargetVersion: h.child(child.id).version,
        },
      ),
    ).proposal;
    ok(await h.proposalAct(p.id, 'accept'));
    if (change === 'version') h.child(child.id).version++;
    else if (change === 'cycle') {
      const { participantId } = await import('../src/commitments/service.mjs');
      h.storage.entities
        .get('impactledger-commitment-participant')
        .get(participantId(child.id, 'manager', 'assignee')).consentCycle++;
    } else
      ok(
        await h.childAct(child.id, 'submit', 'manager', {
          completionNote: 'Independent review required',
        }),
      );
    assert.equal((await h.apply(p.id)).ok, false);
    assert.equal(h.getProposal(p.id).state, 'accepted');
    assert.notEqual(h.child(child.id).title, 'Agreed scope');
  }
});
test('five negotiation endpoints default deny before all storage dependencies', async () => {
  const { createNegotiationService } = await import('../src/negotiation/service.mjs');
  let calls = 0;
  const dependency = new Proxy(
    {},
    {
      get: () => () => {
        calls++;
        throw new Error('private');
      },
    },
  );
  const s = createNegotiationService({
    repository: dependency,
    decisions: dependency,
    lifecycleRepository: dependency,
  });
  for (const method of [
    'createImpactProposal',
    'getImpactProposal',
    'listImpactProposals',
    'actImpactProposal',
    'applyImpactProposal',
  ])
    assert.equal((await s[method]({ payload: {} })).ok, false);
  assert.equal(calls, 0);
});
test('concurrent accepted applications and altered terms cannot both succeed', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  const altered = h.base({
    proposalId: p.id,
    expectedProposalVersion: p.version,
    termsDigest: 'f'.repeat(64),
    action: 'accept',
  });
  assert.equal((await h.negotiation.actImpactProposal(altered)).ok, false);
  ok(await h.proposalAct(p.id, 'accept'));
  const a = h.base({
      proposalId: p.id,
      expectedProposalVersion: h.getProposal(p.id).version,
      termsDigest: p.termsDigest,
    }),
    b = { ...a, payload: { ...a.payload, clientRequestId: h.uuid() } };
  h.storage.transactionBarrierSize = 2;
  const results = await Promise.all([
    h.negotiation.applyImpactProposal(a),
    h.negotiation.applyImpactProposal(b),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(h.current(h.c.id).outstandingProposals.length, 0);
});
test('manager nomination is never self consent; removed challenge remains attributable while nonvacuous approval required', async () => {
  const h = await fixture();
  ok(
    await h.act(h.c.id, 'nominate', {
      participantAccountId: 'affected',
      expectedParticipantVersion: 0,
      required: true,
      reason: 'Affects service ownership',
    }),
  );
  assert.equal(
    h.current(h.c.id).participants.find((p) => p.accountId === 'affected').state,
    'joined',
  );
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
  const p = h.current(h.c.id).participants.find((p) => p.accountId === 'affected');
  ok(
    await h.act(
      h.c.id,
      'decline',
      {
        expectedParticipantVersion: p.version,
        consentGeneration: h.current(h.c.id).consentGeneration,
        reason: 'Cannot own migration',
      },
      'affected',
    ),
  );
  ok(
    await h.act(h.c.id, 'nominate', {
      participantAccountId: 'affected',
      expectedParticipantVersion: p.version + 1,
      required: false,
      reason: 'Manager explicitly redirects required responsibility',
    }),
  );
  await h.consent(h.c.id);
  ok(await h.act(h.c.id, 'agree'));
  assert.equal(
    h.current(h.c.id).participants.find((p) => p.accountId === 'affected').state,
    'declined',
  );
});
test('legacy responses remain readable but cannot invent historical nomination for new agreement', async () => {
  const h = await fixture();
  const raw = h.storage.entities.get('impactledger-m3-case').get(h.c.id);
  for (const p of raw.participants) {
    delete p.required;
    delete p.approvedBy;
    delete p.approvedAt;
  }
  const read = ok(
    await h.service.getImpactCase(h.request({ decisionId: h.parent.id, caseId: h.c.id })),
  );
  assert.equal(read.case.participants[0].required, undefined);
  assert.equal((await h.act(h.c.id, 'agree')).ok, false);
  await h.consent(h.c.id);
  ok(await h.act(h.c.id, 'agree'));
});
test('maximum supported authored terms retain exact edit history without growing ordinary audit budgets', async () => {
  const h = await fixture();
  ok(
    await h.act(h.c.id, 'edit', {
      title: 'a'.repeat(200),
      description: 'd'.repeat(4000),
      proposedResolution: 'r'.repeat(4000),
    }),
  );
  ok(
    await h.act(h.c.id, 'edit', {
      title: 'b'.repeat(200),
      description: 'e'.repeat(4000),
      proposedResolution: 's'.repeat(4000),
    }),
  );
  const page = ok(
    await h.service.listImpactCaseAudit(h.request({ decisionId: h.parent.id, caseId: h.c.id })),
  );
  assert.ok(page.values.some((e) => e.changes.termsDelta?.description?.from === 'd'.repeat(4000)));
});
test('independent assignee and selected reviewer must both explicitly accept commitment amendments', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  const { createCommitmentLifecycleService } =
    await import('../src/commitments/lifecycle-service.mjs');
  const { ForgeCommitmentLifecycleRepository } =
    await import('../src/commitments/lifecycle-repository.mjs');
  const { participantId } = await import('../src/commitments/service.mjs');
  const s = createCommitmentLifecycleService({
    admission: h.admission,
    repository: new ForgeCommitmentLifecycleRepository({ storage: h.storage }),
    decisions: h.decisions,
    now: h.now,
  });
  for (const [action, actor] of [
    ['offer', 'reviewer'],
    ['confirm', 'manager'],
    ['accept-review', 'reviewer'],
  ]) {
    const p = h.storage.entities
      .get('impactledger-commitment-participant')
      .get(participantId(child.id, 'reviewer', 'reviewer'));
    ok(
      await s.manageCommitmentParticipation(
        h.request(
          {
            decisionId: h.parent.id,
            expectedDecisionVersion: 1,
            commitmentId: child.id,
            expectedVersion: h.child(child.id).version,
            clientRequestId: h.uuid(),
            role: 'reviewer',
            action,
            expectedParticipationVersion: p?.version ?? 0,
            expectedConsentCycle: p?.consentCycle ?? 0,
            ...(action === 'confirm' ? { participantAccountId: 'reviewer' } : {}),
          },
          actor,
        ),
      ),
    );
  }
  const p = ok(
    await h.createProposal(
      { description: 'Revised accountable scope' },
      { kind: 'commitment', targetId: child.id, expectedTargetVersion: h.child(child.id).version },
    ),
  ).proposal;
  assert.equal(p.parties.length, 2);
  ok(await h.proposalAct(p.id, 'accept'));
  assert.equal((await h.apply(p.id)).ok, false);
  ok(await h.proposalAct(p.id, 'accept', 'reviewer'));
  const before = h.child(child.id).assigneeConsentCycle;
  ok(await h.apply(p.id));
  assert.equal(h.child(child.id).assigneeConsentCycle, before);
  assert.equal(h.child(child.id).status, 'open');
  assert.equal(h.transactionLedgers.at(-1).operations, 11);
});
test('authoritative outstanding capacity is four and equivalent target conflict is explicit', async () => {
  const h = await fixture();
  for (let n = 0; n < 3; n++) {
    const child = await h.newChild();
    ok(await h.childAct(child.id, 'accept'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  }
  await h.consent(h.c.id);
  ok(await h.createProposal());
  for (const ref of h.current(h.c.id).commitmentRefs)
    ok(
      await h.createProposal(
        { title: 'Revised ' + ref.commitmentId },
        {
          kind: 'commitment',
          targetId: ref.commitmentId,
          expectedTargetVersion: h.child(ref.commitmentId).version,
        },
      ),
    );
  assert.equal(h.current(h.c.id).outstandingProposals.length, 4);
  assert.equal(
    (await h.createProposal({ proposedResolution: 'Contradictory unresolved terms' })).ok,
    false,
  );
  assert.equal(h.current(h.c.id).outstandingProposals.length, 4);
});
test('rejection and withdrawal preserve history and current pending-set correctness', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  assert.equal(
    (await h.proposalAct(p.id, 'reject', 'unrelated', { reason: 'No authority' })).ok,
    false,
  );
  ok(await h.proposalAct(p.id, 'withdraw', 'manager', { reason: 'Withdraw this draft' }));
  assert.equal(h.current(h.c.id).outstandingProposals.length, 0);
  assert.deepEqual(h.getProposal(p.id).terms, p.terms);
  assert.equal(h.getProposal(p.id).state, 'withdrawn');
});
test('cross-installation and unlinked child references deny before negotiation claims', async () => {
  const h = await fixture();
  const original = h.decisions.getDecision.bind(h.decisions);
  h.decisions.getDecision = (tenant, key) =>
    tenant === 'installation-a' ? original(tenant, key) : undefined;
  const r = h.base({ kind: 'case', terms: { proposedResolution: 'Authored terms' } });
  r.context.installationId = 'foreign';
  assert.equal((await h.negotiation.createImpactProposal(r)).error.code, 'NOT_FOUND');
  assert.equal(h.storage.entities.get(PROPOSAL).size, 0);
  const child = await h.newChild();
  assert.equal(
    (
      await h.createProposal(
        { title: 'Unlinked child' },
        {
          kind: 'commitment',
          targetId: child.id,
          expectedTargetVersion: h.child(child.id).version,
        },
      )
    ).ok,
    false,
  );
});
test('fresh case application measures actual SDK counts and independent inventory categories', async () => {
  const h = await fixture(),
    p = ok(await h.createProposal()).proposal;
  ok(await h.proposalAct(p.id, 'accept'));
  const { instrumentCaseSdk } = await import('./helpers/case-sdk-ledger.mjs');
  const sdk = instrumentCaseSdk(h.storage);
  ok(await h.apply(p.id));
  assert.equal(sdk.gets, 6);
  assert.equal(sdk.claimAttempts, 2);
  assert.equal(sdk.transactions, 1);
  assert.equal(sdk.transactionSets, 4);
  assert.equal(sdk.transactionChecks, 1);
  assert.equal(h.negotiationLedgers.at(-1).storageReads, 6);
  const measurement = {
    fictionalLocalFixture: true,
    sdk,
    service: h.negotiationLedgers.at(-1),
    transaction: h.transactionLedgers.at(-1),
  };
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      'docs/archive/reports/evidence/R-G03C/case-application-ledger.json',
      JSON.stringify(measurement, null, 2) + '\n',
    ),
  );
  const { ForgeCommitmentInventory } =
    await import('../src/lifecycle/forge-commitment-inventory.mjs');
  const inventory = new ForgeCommitmentInventory({ storage: h.storage });
  assert.equal(
    (await inventory.listDecisionProposalCandidates('installation-a', h.parent.id, { limit: 1 }))
      .values.length,
    1,
  );
});
test('completed application survives unrelated child edits but never derives application from them', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  const p = ok(
    await h.createProposal(
      { title: 'Accepted exact title' },
      { kind: 'commitment', targetId: child.id, expectedTargetVersion: h.child(child.id).version },
    ),
  ).proposal;
  ok(await h.proposalAct(p.id, 'accept'));
  const request = h.base({
    proposalId: p.id,
    expectedProposalVersion: h.getProposal(p.id).version,
    termsDigest: p.termsDigest,
  });
  const first = ok(await h.negotiation.applyImpactProposal(request));
  h.child(child.id).version++;
  h.child(child.id).title = 'Unrelated later title';
  const replay = ok(await h.negotiation.applyImpactProposal(request));
  assert.equal(replay.proposal.application.resultVersion, first.proposal.application.resultVersion);
  assert.equal(replay.proposal.application.values.title, 'Accepted exact title');
  assert.equal(h.child(child.id).title, 'Unrelated later title');
});
test('interrupted legacy application claims require equivalent recovery and never partially amend', async () => {
  for (const entity of ['impactledger-commitment-mutation', 'impactledger-commitment-audit']) {
    const h = await fixture(),
      child = await h.newChild();
    ok(await h.childAct(child.id, 'accept'));
    ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
    await h.consent(h.c.id);
    const p = ok(
      await h.createProposal(
        { title: 'Recovered exact scope' },
        {
          kind: 'commitment',
          targetId: child.id,
          expectedTargetVersion: h.child(child.id).version,
        },
      ),
    ).proposal;
    ok(await h.proposalAct(p.id, 'accept'));
    const request = h.base({
      proposalId: p.id,
      expectedProposalVersion: h.getProposal(p.id).version,
      termsDigest: p.termsDigest,
    });
    h.storage.faults.add('reservation.after', new Error('lost claim'), (v) => v.entity === entity);
    assert.equal((await h.negotiation.applyImpactProposal(request)).ok, false);
    assert.notEqual(h.child(child.id).title, 'Recovered exact scope');
    assert.equal(h.getProposal(p.id).state, 'accepted');
    const result = ok(await h.negotiation.applyImpactProposal(request));
    assert.equal(result.proposal.state, 'applied');
    assert.equal(h.child(child.id).title, 'Recovered exact scope');
  }
});
test('manager cannot accept amendment on behalf of actual separately assigned worker', async () => {
  const h = await fixture(),
    child = await h.newChild();
  ok(await h.childAct(child.id, 'accept'));
  const { createCommitmentLifecycleService } =
    await import('../src/commitments/lifecycle-service.mjs');
  const { ForgeCommitmentLifecycleRepository } =
    await import('../src/commitments/lifecycle-repository.mjs');
  const { participantId } = await import('../src/commitments/service.mjs');
  const s = createCommitmentLifecycleService({
    admission: h.admission,
    repository: new ForgeCommitmentLifecycleRepository({ storage: h.storage }),
    decisions: h.decisions,
    now: h.now,
  });
  const part = () =>
    h.storage.entities
      .get('impactledger-commitment-participant')
      .get(participantId(child.id, 'worker', 'assignee'));
  for (const [action, actor] of [
    ['offer', 'worker'],
    ['confirm', 'manager'],
  ])
    ok(
      await s.manageCommitmentParticipation(
        h.request(
          {
            decisionId: h.parent.id,
            expectedDecisionVersion: 1,
            commitmentId: child.id,
            expectedVersion: h.child(child.id).version,
            clientRequestId: h.uuid(),
            role: 'assignee',
            action,
            expectedParticipationVersion: part()?.version ?? 0,
            expectedConsentCycle: part()?.consentCycle ?? 0,
            ...(action === 'confirm' ? { participantAccountId: 'worker' } : {}),
          },
          actor,
        ),
      ),
    );
  ok(
    await s.actOnDecisionCommitment(
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        commitmentId: child.id,
        expectedVersion: h.child(child.id).version,
        clientRequestId: h.uuid(),
        action: 'reassign',
        assigneeAccountId: 'worker',
        expectedParticipationVersion: part().version,
        expectedConsentCycle: part().consentCycle,
        reason: 'Worker explicitly offered and confirmed',
      }),
    ),
  );
  ok(await h.childAct(child.id, 'accept', 'worker'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(h.c.id, child.id)));
  await h.consent(h.c.id);
  const p = ok(
    await h.createProposal(
      { dueDate: '2026-12-20' },
      { kind: 'commitment', targetId: child.id, expectedTargetVersion: h.child(child.id).version },
    ),
  ).proposal;
  assert.ok(
    p.parties.some((p) => p.actor === 'worker' && p.bindings.some((b) => b.role === 'assignee')),
  );
  ok(await h.proposalAct(p.id, 'accept'));
  assert.equal((await h.apply(p.id)).ok, false);
  ok(await h.proposalAct(p.id, 'accept', 'worker'));
  ok(await h.apply(p.id));
  assert.equal(h.child(child.id).assigneeAccountId, 'worker');
  assert.equal(h.child(child.id).status, 'open');
});
