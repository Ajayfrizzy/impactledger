import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commitmentHarness, PARENT_ID } from './helpers/commitment-harness.mjs';
import { ForgeCommitmentLifecycleRepository } from '../src/commitments/lifecycle-repository.mjs';
import { createCommitmentLifecycleService } from '../src/commitments/lifecycle-service.mjs';
import {
  COMMITMENT_ENTITY,
  PARTICIPANT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
} from '../src/commitments/schema.mjs';
import { participantId } from '../src/commitments/service.mjs';
import { creationMarkers } from '../src/commitments/storage-shapes.mjs';
import { DECISION_ENTITY } from '../src/decisions/forge-repository.mjs';
const code = (result, expected) => {
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, expected);
};
const ok = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
};
const snapshot = (h) => structuredClone(h.storage.entities);
async function fixture() {
  const h = commitmentHarness();
  const initial = ok(await h.service.createDecisionCommitment(h.request()));
  const id = initial.commitment.id;
  const repo = new ForgeCommitmentLifecycleRepository({ storage: h.storage });
  const c = createCommitmentLifecycleService({
    admission: localAdmission(),
    repository: repo,
    decisions: h.decisions,
    now: () => '2026-11-16T14:00:00.000Z',
    diagnosticLogger: (v) => h.diagnostics.push(v),
  });
  let count = 0;
  const child = () => h.storage.entities.get(COMMITMENT_ENTITY).get(id);
  const part = (account, role = 'assignee') =>
    h.storage.entities.get(PARTICIPANT_ENTITY).get(participantId(id, account, role));
  const build = (kind, patch = {}, actor = 'manager') => {
    const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
    const payload = {
      decisionId: PARENT_ID,
      commitmentId: id,
      expectedDecisionVersion: parent.version,
      expectedVersion: child().version,
      clientRequestId: `${(++count).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`,
      ...patch,
    };
    if (kind === 'participation') {
      const p = part(patch.participantAccountId ?? actor, patch.role);
      payload.expectedParticipationVersion ??= p?.version ?? 0;
      payload.expectedConsentCycle ??= p?.consentCycle ?? 0;
    } else if (
      ['accept', 'decline', 'reassign', 'submit'].includes(patch.action) ||
      (['accept-completion', 'reject-completion'].includes(patch.action) &&
        !['manager', 'creator'].includes(actor))
    ) {
      const p = part(
        patch.action === 'reassign' ? patch.assigneeAccountId : actor,
        ['accept-completion', 'reject-completion'].includes(patch.action) ? 'reviewer' : 'assignee',
      );
      payload.expectedParticipationVersion ??= p?.version ?? 1;
      payload.expectedConsentCycle ??= p?.consentCycle ?? 1;
    }
    return { context: { accountId: actor, installationId: 'installation-a' }, payload };
  };
  const methods = {
    participation: 'manageCommitmentParticipation',
    act: 'actOnDecisionCommitment',
    update: 'updateDecisionCommitment',
  };
  const call = (kind, patch = {}, actor = 'manager') => c[methods[kind]](build(kind, patch, actor));
  function seed(account, role, state, { selected = false, cycle = 1 } = {}) {
    const record = {
      ...creationMarkers(
        {
          ...[...h.storage.entities.get(MUTATION_ENTITY).values()][0],
          id: [...h.storage.entities.get(MUTATION_ENTITY).keys()][0],
        },
        'committed',
      ),
      decisionId: PARENT_ID,
      commitmentId: id,
      accountId: account,
      role,
      state,
      version: 1,
      consentCycle: cycle,
      createdAt: '2026-11-16T12:00:00.000Z',
      updatedAt: '2026-11-16T12:00:00.000Z',
      ...(['confirmed', 'accepted'].includes(state) ? { confirmedByAccountId: 'manager' } : {}),
    };
    h.storage.entities.get(PARTICIPANT_ENTITY).set(participantId(id, account, role), record);
    if (selected) {
      child()[role === 'assignee' ? 'assigneeAccountId' : 'reviewerAccountId'] = account;
      child()[role === 'assignee' ? 'assigneeConsentCycle' : 'reviewerConsentCycle'] = cycle;
    }
    return record;
  }
  return { ...h, c, repo, id, child, part, build, call, seed, methods };
}
async function accept(h) {
  return ok(await h.call('act', { action: 'accept' }));
}
async function submit(h) {
  await accept(h);
  return ok(await h.call('act', { action: 'submit', completionNote: 'Delivered' }));
}
async function reviewer(h, account = 'reviewer') {
  ok(await h.call('participation', { action: 'offer', role: 'reviewer' }, account));
  ok(
    await h.call('participation', {
      action: 'confirm',
      role: 'reviewer',
      participantAccountId: account,
    }),
  );
  ok(await h.call('participation', { action: 'accept-review', role: 'reviewer' }, account));
}

test('M24-03/11/50: independent reviewer resolves owner=creator work with explicit consent and no self-review', async () => {
  const h = await fixture();
  h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).createdByAccountId = 'manager';
  await submit(h);
  const before = snapshot(h);
  code(await h.call('act', { action: 'accept-completion' }), 'FORBIDDEN');
  assert.deepEqual(snapshot(h), before);
  assert.equal(h.child().status, 'submitted');
  await reviewer(h);
  const result = ok(await h.call('act', { action: 'accept-completion' }, 'reviewer'));
  assert.equal(result.commitment.status, 'fulfilled');
  assert.equal(result.commitment.reviewedByAccountId, 'reviewer');
  code(
    await h.call('update', { patch: { title: 'No authority' } }, 'reviewer'),
    'VALIDATION_ERROR',
  );
});

test('M24-05/06/50: structured unverified closure preserves submission and reopening resets consent', async () => {
  const h = await fixture();
  await submit(h);
  code(
    await h.call('act', {
      action: 'cancel',
      reason: 'Not reviewed',
      cancellationDisposition: 'ordinary',
    }),
    'VALIDATION_ERROR',
  );
  const closed = ok(
    await h.call('act', {
      action: 'cancel',
      reason: 'No independent reviewer',
      cancellationDisposition: 'unverified-closure',
    }),
  );
  assert.equal(closed.commitment.status, 'cancelled');
  assert.equal(closed.commitment.completionNote, 'Delivered');
  assert.equal(closed.commitment.submittedByAccountId, 'manager');
  assert.equal(closed.commitment.reviewedByAccountId, undefined);
  const oldCycle = h.part('manager').consentCycle;
  const opened = ok(await h.call('act', { action: 'reopen', reason: 'Resume explicitly' }));
  assert.equal(opened.commitment.status, 'assigned');
  assert.equal(opened.commitment.cancellationDisposition, undefined);
  assert.equal(opened.commitment.completionNote, undefined);
  assert.equal(h.part('manager').consentCycle, oldCycle + 1);
  assert.equal(h.part('manager').state, 'confirmed');
  code(
    await h.call('act', { action: 'submit', completionNote: 'No implicit acceptance' }),
    'FORBIDDEN',
  );
  await accept(h);
  assert.equal(h.child().status, 'open');
});

test('M24-03/05: distinct original creator may reject then independently accept completion', async () => {
  const h = await fixture();
  await submit(h);
  ok(
    await h.call('act', { action: 'reject-completion', reason: 'More evidence needed' }, 'creator'),
  );
  assert.equal(h.child().status, 'open');
  assert.equal(h.child().submittedAt, undefined);
  ok(await h.call('act', { action: 'submit', completionNote: 'Additional evidence' }));
  ok(await h.call('act', { action: 'accept-completion' }, 'creator'));
  assert.equal(h.child().reviewedByAccountId, 'creator');
});

test('M24-07/19/49: cross-account reassignment requires self-enrollment, manager confirmation and fresh acceptance', async () => {
  const h = await fixture();
  await accept(h);
  ok(await h.call('participation', { action: 'offer', role: 'assignee' }, 'worker'));
  ok(
    await h.call('participation', {
      action: 'confirm',
      role: 'assignee',
      participantAccountId: 'worker',
    }),
  );
  const cycle = h.part('worker').consentCycle;
  ok(
    await h.call('act', {
      action: 'reassign',
      assigneeAccountId: 'worker',
      reason: 'New accountable owner',
    }),
  );
  assert.equal(h.child().status, 'assigned');
  assert.equal(h.part('worker').state, 'confirmed');
  assert.equal(h.part('worker').consentCycle, cycle + 1);
  code(
    await h.call('act', { action: 'submit', completionNote: 'Old assignee cannot act' }),
    'FORBIDDEN',
  );
  ok(await h.call('act', { action: 'accept' }, 'worker'));
  ok(await h.call('act', { action: 'submit', completionNote: 'Worker delivered' }, 'worker'));
  code(await h.call('act', { action: 'accept-completion' }, 'worker'), 'FORBIDDEN');
});

test('M24-49/50: reviewer replacement atomically revokes old cycle with at most two effects and fresh consent', async () => {
  const h = await fixture();
  await submit(h);
  await reviewer(h, 'old');
  ok(await h.call('participation', { action: 'offer', role: 'reviewer' }, 'new'));
  const result = ok(
    await h.call('participation', {
      action: 'confirm',
      role: 'reviewer',
      participantAccountId: 'new',
      reason: 'Old reviewer unavailable',
    }),
  );
  assert.equal(result.participantEffects.length, 2);
  assert.equal(h.part('old', 'reviewer').state, 'revoked');
  assert.equal(h.part('new', 'reviewer').state, 'confirmed');
  code(await h.call('act', { action: 'accept-completion' }, 'old'), 'FORBIDDEN');
  code(await h.call('act', { action: 'accept-completion' }, 'new'), 'FORBIDDEN');
  ok(await h.call('participation', { action: 'accept-review', role: 'reviewer' }, 'new'));
  ok(await h.call('act', { action: 'accept-completion' }, 'new'));
  const events = [...h.storage.entities.get(AUDIT_ENTITY).values()].filter(
    (e) => e.action === 'commitment.participation.reviewer-replaced',
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].changes.participantEffects.length, 2);
});

// Exhaust the closed role/state/command table for each actor class on a nonterminal active parent.
for (const role of ['assignee', 'reviewer'])
  for (const state of ['absent', 'offered', 'confirmed', 'accepted', 'withdrawn', 'revoked'])
    for (const action of ['offer', 'confirm', 'accept-review', 'withdraw', 'revoke'])
      for (const actorClass of ['participant', 'manager', 'reader']) {
        test(`M24-04/11/49 table ${role}/${state}/${action}/${actorClass}`, async () => {
          const h = await fixture();
          const account = 'participant';
          h.storage.entities
            .get(PARTICIPANT_ENTITY)
            .delete(participantId(h.id, 'manager', 'assignee'));
          if (state !== 'absent') h.seed(account, role, state, { selected: true });
          else {
            if (role === 'assignee') {
              h.child().assigneeAccountId = account;
              delete h.child().assigneeConsentCycle;
            }
          }
          const actor = actorClass === 'participant' ? account : actorClass;
          const target = ['confirm', 'revoke'].includes(action) ? account : actor;
          const p = target === account && state !== 'absent' ? h.part(account, role) : undefined;
          const patch = {
            action,
            role,
            ...(['confirm', 'revoke'].includes(action) ? { participantAccountId: account } : {}),
            ...(['withdraw', 'revoke'].includes(action)
              ? { reason: 'Explicit actor decision' }
              : {}),
            ...(action === 'confirm' &&
            role === 'reviewer' &&
            ['offered', 'confirmed', 'accepted'].includes(state)
              ? { reason: 'Fresh reconfirmation' }
              : {}),
          };
          // Other actors' self-enrollment is legal, but never acts for participant.
          const expected =
            action === 'offer'
              ? actorClass !== 'participant' || ['absent', 'withdrawn', 'revoked'].includes(state)
              : action === 'confirm'
                ? actorClass === 'manager' &&
                  (role === 'assignee'
                    ? state === 'offered'
                    : ['offered', 'confirmed', 'accepted'].includes(state))
                : action === 'accept-review'
                  ? role === 'reviewer' && actorClass === 'participant' && state === 'confirmed'
                  : action === 'withdraw'
                    ? actorClass === 'participant' &&
                      ['offered', 'confirmed', 'accepted'].includes(state)
                    : actorClass === 'manager' &&
                      ['offered', 'confirmed', 'accepted'].includes(state);
          const before = snapshot(h);
          const request = h.build('participation', patch, actor);
          if (p) {
            request.payload.expectedParticipationVersion = p.version;
            request.payload.expectedConsentCycle = p.consentCycle;
          }
          const result = await h.c.manageCommitmentParticipation(request);
          if (expected) {
            ok(result);
            assert.equal(h.child().version, 2);
          } else {
            assert.equal(result.ok, false, JSON.stringify(result));
            assert.deepEqual(snapshot(h), before);
          }
        });
      }

for (const state of ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'])
  for (const action of [
    'accept',
    'decline',
    'reassign',
    'submit',
    'accept-completion',
    'reject-completion',
    'cancel',
    'reopen',
  ]) {
    test(`M24-03/04/05 lifecycle ${state}/${action}`, async () => {
      const h = await fixture();
      h.child().status = state;
      if (state === 'cancelled') h.child().cancellationDisposition = 'ordinary';
      if (['submitted', 'fulfilled'].includes(state))
        Object.assign(h.child(), {
          submittedByAccountId: 'manager',
          submittedAt: '2026-11-16T12:00:00.000Z',
          completionNote: 'Original submission',
        });
      const actor = ['accept-completion', 'reject-completion'].includes(action)
        ? 'creator'
        : 'manager';
      if (action === 'submit') h.part('manager').state = 'accepted';
      if (action === 'reassign') h.seed('target', 'assignee', 'confirmed');
      const patch = {
        action,
        ...(['decline', 'reassign', 'reject-completion', 'cancel', 'reopen'].includes(action)
          ? { reason: 'Explicit lifecycle action' }
          : {}),
        ...(action === 'reassign' ? { assigneeAccountId: 'target' } : {}),
        ...(action === 'submit' ? { completionNote: 'Delivered' } : {}),
        ...(action === 'cancel'
          ? { cancellationDisposition: state === 'submitted' ? 'unverified-closure' : 'ordinary' }
          : {}),
      };
      const allowed = {
        accept: ['assigned'],
        decline: ['assigned'],
        reassign: ['assigned', 'open'],
        submit: ['open'],
        'accept-completion': ['submitted'],
        'reject-completion': ['submitted'],
        cancel: ['assigned', 'open', 'submitted'],
        reopen: ['fulfilled', 'cancelled'],
      }[action].includes(state);
      const before = snapshot(h);
      const result = await h.call('act', patch, actor);
      if (allowed) ok(result);
      else {
        assert.equal(result.ok, false, JSON.stringify(result));
        assert.deepEqual(snapshot(h), before);
      }
    });
  }

for (const role of ['assignee', 'reviewer'])
  for (const state of ['offered', 'confirmed', 'accepted']) {
    test(`M24-06/49 fresh ${role} offer after reset from ${state} cannot inherit consent`, async () => {
      const h = await fixture();
      h.seed('worker', role, state, { selected: true });
      delete h.child()[role === 'assignee' ? 'assigneeConsentCycle' : 'reviewerConsentCycle'];
      const result = ok(await h.call('participation', { action: 'offer', role }, 'worker'));
      assert.equal(result.participation.state, 'offered');
      assert.equal(result.participation.consentCycle, 2);
      assert.equal(result.participation.confirmedByAccountId, undefined);
      const before = snapshot(h);
      code(await h.call('participation', { action: 'accept-review', role }, 'worker'), 'FORBIDDEN');
      assert.deepEqual(snapshot(h), before);
    });
  }

for (const action of ['decline', 'reassign', 'reject-completion', 'cancel', 'reopen']) {
  test(`M24-05 reason/shape validation ${action}`, async () => {
    const h = await fixture();
    const before = snapshot(h);
    const req = h.build('act', {
      action,
      ...(action === 'cancel' ? { cancellationDisposition: 'ordinary' } : {}),
      ...(action === 'reassign' ? { assigneeAccountId: 'worker' } : {}),
    });
    code(await h.c.actOnDecisionCommitment(req), 'VALIDATION_ERROR');
    assert.deepEqual(snapshot(h), before);
  });
}

test('M24-05/11 forged identity, unknown fields and cross-parent participant references fail without writes', async () => {
  const h = await fixture();
  const before = snapshot(h);
  for (const patch of [{ actorAccountId: 'manager' }, { tenantId: 'other' }, { createdAt: 'fake' }])
    code(await h.call('act', { action: 'accept', ...patch }), 'VALIDATION_ERROR');
  const unauth = h.build('act', { action: 'accept' });
  delete unauth.context;
  code(await h.c.actOnDecisionCommitment(unauth), 'UNAUTHENTICATED');
  h.seed('worker', 'assignee', 'offered');
  h.part('worker').commitmentId = 'commitment_' + 'b'.repeat(32);
  code(
    await h.call('participation', {
      action: 'confirm',
      role: 'assignee',
      participantAccountId: 'worker',
    }),
    'FORBIDDEN',
  );
  h.storage.entities.get(PARTICIPANT_ENTITY).delete(participantId(h.id, 'worker', 'assignee'));
  assert.deepEqual(snapshot(h), before);
});

test('M24-03/11 update only by manager with exact patch fields, omitted optionals and no-op rejection', async () => {
  const h = await fixture();
  const before = snapshot(h);
  code(await h.call('update', { patch: { title: 'Other' } }, 'reader'), 'FORBIDDEN');
  assert.deepEqual(snapshot(h), before);
  ok(
    await h.call('update', {
      patch: { title: ' Revised ', description: 'Scope', dueDate: '2028-02-29' },
    }),
  );
  assert.equal(h.child().title, 'Revised');
  ok(await h.call('update', { patch: { description: null, dueDate: null } }));
  assert.equal(h.child().description, undefined);
  code(await h.call('update', { patch: { title: 'Revised' } }), 'VALIDATION_ERROR');
  code(await h.call('update', { patch: { assigneeAccountId: 'other' } }), 'VALIDATION_ERROR');
});

for (const status of ['archived', 'superseded']) {
  test(`M24-08/51 ${status} allows resolution and reviewer consent, forbids new work`, async () => {
    const h = await fixture();
    await accept(h);
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).status = status;
    ok(await h.call('act', { action: 'submit', completionNote: 'Resolve existing work' }));
    await reviewer(h);
    ok(await h.call('act', { action: 'accept-completion' }, 'reviewer'));
    code(
      await h.call('act', { action: 'reopen', reason: 'Cannot create new cycle' }),
      'VALIDATION_ERROR',
    );
    const k = await fixture();
    k.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).status = status;
    for (const action of ['offer', 'confirm'])
      code(
        await k.call(
          'participation',
          {
            action,
            role: 'assignee',
            ...(action === 'confirm' ? { participantAccountId: 'worker' } : {}),
          },
          action === 'confirm' ? 'manager' : 'worker',
        ),
        'VALIDATION_ERROR',
      );
    code(await k.call('update', { patch: { title: 'New scope' } }), 'VALIDATION_ERROR');
    ok(await k.call('act', { action: 'decline', reason: 'Existing offer declined' }));
    assert.equal(k.child().cancellationDisposition, 'ordinary');
  });
}

for (const stage of [
  'reservation.before',
  'reservation.after',
  'transaction.before',
  'condition',
  'transaction.commit',
  'transaction.after',
]) {
  test(`M24-15/17/52 ${stage} atomic failure or historical recovery`, async () => {
    const h = await fixture();
    const req = h.build('act', { action: 'accept' });
    const childBefore = structuredClone(h.child());
    const pBefore = structuredClone(h.part('manager'));
    h.storage.faults.add(stage, new Error('private failure payload'));
    const result = await h.c.actOnDecisionCommitment(req);
    if (stage === 'transaction.after') {
      ok(result);
      assert.equal(result.data.historical, true);
    } else {
      assert.equal(result.ok, false);
      assert.deepEqual(h.child(), childBefore);
      assert.deepEqual(h.part('manager'), pBefore);
    }
    const retry = ok(await h.c.actOnDecisionCommitment(req));
    assert.equal(retry.commitment.status, 'open');
    assert.equal(
      [...h.storage.entities.get(AUDIT_ENTITY).values()].filter(
        (e) => e.creationState === 'committed',
      ).length,
      2,
    );
    assert.ok(!JSON.stringify(h.diagnostics).includes('private failure payload'));
  });
}

test('M24-17/52 completed replay after reassignment, archive and freeze is read-only and sanitized', async () => {
  const h = await fixture();
  const req = h.build('act', { action: 'accept' });
  const original = ok(await h.c.actOnDecisionCommitment(req));
  h.child().assigneeAccountId = 'other';
  const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
  parent.status = 'archived';
  parent.deletionState = 'requested';
  parent.version++;
  const before = snapshot(h);
  const index = h.storage.faults.calls.length;
  const replay = ok(await h.c.actOnDecisionCommitment(req));
  assert.deepEqual(replay.commitment, original.commitment);
  assert.equal(replay.historical, true);
  assert.deepEqual(snapshot(h), before);
  assert.ok(h.storage.faults.calls.slice(index).every((c) => c.stage === 'read'));
  for (const field of ['creationToken', 'creationReceiptId', 'creationFingerprint'])
    assert.ok(!JSON.stringify(replay).includes(field));
});

test('M24-18/19 concurrent scope changes and reassignment/submission preserve one winner', async () => {
  const h = await fixture();
  const a = h.build('update', { patch: { title: 'First' } });
  const b = h.build('update', { patch: { title: 'Second' } });
  const results = await Promise.all([
    h.c.updateDecisionCommitment(a),
    h.c.updateDecisionCommitment(b),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(h.child().version, 2);
  const k = await fixture();
  await accept(k);
  k.seed('target', 'assignee', 'confirmed');
  const assign = k.build('act', {
    action: 'reassign',
    assigneeAccountId: 'target',
    reason: 'Change',
  });
  const submitReq = k.build('act', { action: 'submit', completionNote: 'Concurrent work' });
  k.storage.transactionBarrierSize = 2;
  const race = await Promise.all([
    k.c.actOnDecisionCommitment(assign),
    k.c.actOnDecisionCommitment(submitReq),
  ]);
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert.equal(k.child().version, 3);
});

for (const field of ['version', 'status', 'deletionState']) {
  test(`M24-20/21/51 atomic parent ${field} guard`, async () => {
    const h = await fixture();
    const original = structuredClone(h.child());
    h.storage.beforeTransactionExecute = async () => {
      const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
      if (field === 'version') parent.version++;
      if (field === 'status') parent.status = 'archived';
      if (field === 'deletionState') parent.deletionState = 'requested';
    };
    const req = h.build('act', { action: 'accept' });
    assert.equal((await h.c.actOnDecisionCommitment(req)).ok, false);
    assert.deepEqual(h.child(), original);
    const before = snapshot(h);
    const retry = await h.c.actOnDecisionCommitment(req);
    assert.equal(retry.ok, field === 'status');
    if (field !== 'status') assert.deepEqual(snapshot(h), before);
  });
}

test('M24-06/49 reopening by other manager leaves binding absent until a new assignee offer/confirmation', async () => {
  const h = await fixture();
  await accept(h);
  ok(
    await h.call('act', { action: 'cancel', reason: 'Pause', cancellationDisposition: 'ordinary' }),
  );
  ok(await h.call('act', { action: 'reopen', reason: 'New cycle' }, 'creator'));
  assert.equal(h.child().assigneeConsentCycle, undefined);
  code(await h.call('act', { action: 'accept' }), 'FORBIDDEN');
  ok(await h.call('participation', { action: 'offer', role: 'assignee' }));
  ok(
    await h.call(
      'participation',
      { action: 'confirm', role: 'assignee', participantAccountId: 'manager' },
      'creator',
    ),
  );
  await accept(h);
});

for (const action of ['withdraw', 'revoke']) {
  test(`M24-15/49/52 ${action} invalidates an old consenting assignee request permanently`, async () => {
    const h = await fixture();
    await accept(h);
    const stale = h.build('act', { action: 'submit', completionNote: 'Stale work' });
    ok(
      await h.call(
        'participation',
        {
          action,
          role: 'assignee',
          reason: 'Consent removed',
          ...(action === 'revoke' ? { participantAccountId: 'manager' } : {}),
        },
        action === 'revoke' ? 'creator' : 'manager',
      ),
    );
    const before = snapshot(h);
    code(await h.c.actOnDecisionCommitment(stale), 'CONFLICT');
    assert.deepEqual(snapshot(h), before);
    code(await h.call('act', { action: 'submit', completionNote: 'Revoked work' }), 'FORBIDDEN');
    ok(await h.call('participation', { action: 'offer', role: 'assignee' }));
    ok(
      await h.call(
        'participation',
        { action: 'confirm', role: 'assignee', participantAccountId: 'manager' },
        'creator',
      ),
    );
    code(await h.c.actOnDecisionCommitment(stale), 'CONFLICT');
  });
}

test('M24-23 deletion cancellation cannot revive old reserved command', async () => {
  const h = await fixture();
  const req = h.build('act', { action: 'accept' });
  h.storage.failTransaction = true;
  assert.equal((await h.c.actOnDecisionCommitment(req)).ok, false);
  const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
  parent.deletionState = 'requested';
  parent.version++;
  code(await h.c.actOnDecisionCommitment(req), 'DELETION_PENDING');
  delete parent.deletionState;
  parent.version++;
  const before = snapshot(h);
  code(await h.c.actOnDecisionCommitment(req), 'CONFLICT');
  assert.deepEqual(snapshot(h), before);
});

test('M24-22 child transaction ordered before freeze remains historical and no later command mutates', async () => {
  const h = await fixture();
  const req = h.build('act', { action: 'accept' });
  h.storage.faults.add('transaction.after', () => {
    const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
    parent.deletionState = 'requested';
    parent.version++;
  });
  ok(await h.c.actOnDecisionCommitment(req));
  assert.equal(h.child().status, 'open');
  const before = snapshot(h);
  code(
    await h.call('act', { action: 'submit', completionNote: 'Not allowed after freeze' }),
    'DELETION_PENDING',
  );
  assert.deepEqual(snapshot(h), before);
  assert.equal(ok(await h.c.actOnDecisionCommitment(req)).historical, true);
});

for (const stage of ['reservation.before', 'reservation.after']) {
  test(`M24-15/17/49 participant claim ${stage} leaves no partial cycle and explicit retry only`, async () => {
    const h = await fixture();
    const req = h.build('participation', { action: 'offer', role: 'reviewer' }, 'worker');
    h.storage.faults.add(
      stage,
      new Error('private marker'),
      (ctx) => ctx.entity === PARTICIPANT_ENTITY,
    );
    const before = structuredClone(h.child());
    assert.equal((await h.c.manageCommitmentParticipation(req)).ok, false);
    assert.deepEqual(h.child(), before);
    assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').length, 1); // B create only
    ok(await h.c.manageCommitmentParticipation(req));
    assert.equal(h.part('worker', 'reviewer').state, 'offered');
  });
}

for (const target of ['audit', 'participant'])
  for (const corruption of ['missing', 'foreign', 'extra']) {
    test(`M24-49/52 malformed ${target} ${corruption} collision cannot be overwritten`, async () => {
      const h = await fixture();
      const req = h.build('participation', { action: 'offer', role: 'reviewer' }, 'worker');
      h.storage.failTransaction = true;
      assert.equal((await h.c.manageCommitmentParticipation(req)).ok, false);
      const entity = target === 'audit' ? AUDIT_ENTITY : PARTICIPANT_ENTITY;
      const entries = [...h.storage.entities.get(entity).entries()];
      const [id, raw] = entries.find(([, value]) => value.creationState === 'reserved');
      const bad = { ...raw };
      if (corruption === 'missing') delete bad.creationToken;
      if (corruption === 'foreign') bad.creationToken = 'b'.repeat(64);
      if (corruption === 'extra') bad.version = 1;
      h.storage.entities.get(entity).set(id, bad);
      const before = snapshot(h);
      for (let i = 0; i < 2; i++) {
        code(await h.c.manageCommitmentParticipation(req), 'CONFLICT');
        assert.deepEqual(snapshot(h), before);
      }
    });
  }

test('M24-17/49/52 compound reviewer recovery with lost acknowledgement stays within nine reads and six unique keys', async () => {
  const h = await fixture();
  await submit(h);
  await reviewer(h, 'old');
  ok(await h.call('participation', { action: 'offer', role: 'reviewer' }, 'new'));
  const req = h.build('participation', {
    action: 'confirm',
    role: 'reviewer',
    participantAccountId: 'new',
    reason: 'Replacement',
  });
  h.storage.failTransaction = true;
  assert.equal((await h.c.manageCommitmentParticipation(req)).ok, false);
  const start = h.storage.faults.calls.length;
  h.storage.faults.add('transaction.after', new Error('lost acknowledgement'));
  const result = ok(await h.c.manageCommitmentParticipation(req));
  assert.equal(result.historical, true);
  assert.equal(result.participantEffects.length, 2);
  const calls = h.storage.faults.calls.slice(start);
  assert.equal(calls.filter((c) => c.stage === 'read').length, 9);
  const tx = calls.find((c) => c.stage === 'transaction.before').context.operations;
  assert.equal(tx.length, 6);
  assert.equal(new Set(tx.map((op) => op.key)).size, 6);
  const before = snapshot(h);
  ok(await h.c.manageCommitmentParticipation(req));
  assert.deepEqual(snapshot(h), before);
});

test('M24-18/49 reviewer replacement race preserves exactly one nominated consenting generation', async () => {
  const h = await fixture();
  await submit(h);
  await reviewer(h, 'old');
  for (const person of ['a', 'b'])
    ok(await h.call('participation', { action: 'offer', role: 'reviewer' }, person));
  const a = h.build('participation', {
    action: 'confirm',
    role: 'reviewer',
    participantAccountId: 'a',
    reason: 'Replace A',
  });
  const b = h.build('participation', {
    action: 'confirm',
    role: 'reviewer',
    participantAccountId: 'b',
    reason: 'Replace B',
  });
  const result = await Promise.all([
    h.c.manageCommitmentParticipation(a),
    h.c.manageCommitmentParticipation(b),
  ]);
  assert.equal(result.filter((r) => r.ok).length, 1);
  assert.equal(h.part('old', 'reviewer').state, 'revoked');
  assert.ok(['a', 'b'].includes(h.child().reviewerAccountId));
});

test('M24-17/52 equal-intent simultaneous completion and changed-intent UUID reuse are isolated', async () => {
  const h = await fixture();
  const req = h.build('act', { action: 'accept' });
  const results = await Promise.all([
    h.c.actOnDecisionCommitment(req),
    h.c.actOnDecisionCommitment(req),
  ]);
  assert.ok(results.some((r) => r.ok));
  const replay = ok(await h.c.actOnDecisionCommitment(req));
  assert.equal(replay.historical, true);
  const bad = structuredClone(req);
  bad.payload.action = 'decline';
  bad.payload.reason = 'Changed intent';
  code(await h.c.actOnDecisionCommitment(bad), 'IDEMPOTENCY_CONFLICT');
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()].find(
    (r) => r.operation === 'commitment.act',
  );
  const before = snapshot(h);
  for (const hidden of [
    'creationToken',
    'creationReceiptId',
    'creationFingerprint',
    receipt.creationToken,
    receipt.fingerprint,
  ])
    assert.ok(!JSON.stringify([replay, h.diagnostics]).includes(hidden));
  assert.deepEqual(snapshot(h), before);
});

test('M24-35/51 submit evidence is locally guarded without Jira provider calls or completion inference', async () => {
  const { WORK_LINK_ENTITY } = await import('../src/decisions/forge-repository.mjs');
  const h = await fixture();
  await accept(h);
  const id = 'worklink_' + 'e'.repeat(32);
  h.storage.entities
    .get(WORK_LINK_ENTITY)
    .set(id, { decisionId: PARENT_ID, status: 'active', version: 1, jiraStatus: 'Done' });
  const result = ok(
    await h.call('act', {
      action: 'submit',
      completionNote: 'Explicit submission',
      evidenceWorkLinkId: id,
    }),
  );
  assert.equal(result.commitment.status, 'submitted');
  assert.equal(result.commitment.evidenceWorkLinkId, undefined);
  const event = [...h.storage.entities.get(AUDIT_ENTITY).values()].find(
    (v) => v.action === 'commitment.submitted',
  );
  assert.equal(event.changes.evidenceChanged, true);
  assert.ok(!JSON.stringify(event.changes).includes(id));
});

test('M24-35 positive ownership and exact participant version/cycle guards prevent races without altering marker identity', async () => {
  const h = await fixture();
  const markerKeys = ['creationToken', 'creationReceiptId', 'creationFingerprint', 'creationState'];
  const markers = Object.fromEntries(markerKeys.map((key) => [key, h.child()[key]]));
  const pmarkers = Object.fromEntries(markerKeys.map((key) => [key, h.part('manager')[key]]));
  const req = h.build('act', { action: 'accept' });
  h.storage.beforeTransactionExecute = async () => {
    h.part('manager').consentCycle++;
  };
  assert.equal((await h.c.actOnDecisionCommitment(req)).ok, false);
  assert.equal(h.child().status, 'assigned');
  for (const key of markerKeys) {
    assert.equal(h.child()[key], markers[key]);
    assert.equal(h.part('manager')[key], pmarkers[key]);
  }
  const tx = h.storage.faults.calls.filter((c) => c.stage === 'transaction.before').at(-1)
    .context.operations;
  const guard = tx
    .find((op) => op.entity.entityName === PARTICIPANT_ENTITY)
    .entity.conditions.filters();
  for (const field of [...markerKeys, 'version', 'consentCycle'])
    assert.ok(guard.some((item) => item.property === field));
});

for (const endpoint of ['act', 'update', 'participation']) {
  test(`M24-21 deletion freeze blocks ${endpoint} before any reservation`, async () => {
    const h = await fixture();
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
    const before = snapshot(h);
    const patch =
      endpoint === 'act'
        ? { action: 'accept' }
        : endpoint === 'update'
          ? { patch: { title: 'Forbidden' } }
          : { action: 'offer', role: 'reviewer' };
    code(await h.call(endpoint, patch), 'DELETION_PENDING');
    assert.deepEqual(snapshot(h), before);
  });
}
for (const status of ['draft', 'proposed', 'approved']) {
  test(`M24-08 decision ${status} stays unchanged through child mutation`, async () => {
    const h = await fixture();
    const parent = h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID);
    parent.status = status;
    const before = structuredClone(parent);
    await accept(h);
    assert.deepEqual(parent, before);
  });
}

test('M24-15/49/52 previous nominee version is fingerprint-bound and cannot change on reserved retry', async () => {
  const h = await fixture();
  await submit(h);
  await reviewer(h, 'old');
  ok(await h.call('participation', { action: 'offer', role: 'reviewer' }, 'new'));
  const req = h.build('participation', {
    action: 'confirm',
    role: 'reviewer',
    participantAccountId: 'new',
    reason: 'Explicit replace',
  });
  h.storage.failTransaction = true;
  assert.equal((await h.c.manageCommitmentParticipation(req)).ok, false);
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()].find(
    (r) => r.operation === 'commitment.participation' && r.state === 'reserved',
  );
  assert.deepEqual(receipt.resultParticipation.expectedPreviousParticipant, {
    id: participantId(h.id, 'old', 'reviewer'),
    version: h.part('old', 'reviewer').version,
    consentCycle: h.part('old', 'reviewer').consentCycle,
  });
  h.part('old', 'reviewer').version++;
  const before = snapshot(h);
  code(await h.c.manageCommitmentParticipation(req), 'CONFLICT');
  assert.deepEqual(snapshot(h), before);
});

test('M24-35 evidence removal races submission and inclusive preflight budgets reject before claims', async () => {
  const { WORK_LINK_ENTITY } = await import('../src/decisions/forge-repository.mjs');
  const h = await fixture();
  await accept(h);
  const id = 'worklink_' + 'e'.repeat(32);
  h.storage.entities
    .get(WORK_LINK_ENTITY)
    .set(id, { decisionId: PARENT_ID, status: 'active', version: 1 });
  h.storage.beforeTransactionExecute = async () => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(id).status = 'removed';
  };
  const before = structuredClone(h.child());
  assert.equal(
    (
      await h.call('act', {
        action: 'submit',
        completionNote: 'Still submitted explicitly',
        evidenceWorkLinkId: id,
      })
    ).ok,
    false,
  );
  assert.deepEqual(h.child(), before);
  const k = await fixture();
  k.repo.prepareMutation = () => {
    throw new Error('budget refusal');
  };
  const all = snapshot(k);
  assert.equal((await k.call('act', { action: 'accept' })).ok, false);
  assert.deepEqual(snapshot(k), all);
});

for (const state of ['absent', 'offered', 'confirmed', 'accepted', 'withdrawn', 'revoked']) {
  test(`M24-06/49 reopen self-offer from participant ${state} requires renewed consent`, async () => {
    const h = await fixture();
    h.child().status = 'cancelled';
    h.child().cancellationDisposition = 'ordinary';
    if (state === 'absent')
      h.storage.entities.get(PARTICIPANT_ENTITY).delete(participantId(h.id, 'manager', 'assignee'));
    else h.seed('manager', 'assignee', state, { selected: true, cycle: 3 });
    ok(await h.call('act', { action: 'reopen', reason: 'Fresh work cycle' }));
    assert.equal(h.part('manager').state, 'confirmed');
    assert.equal(h.part('manager').consentCycle, state === 'absent' ? 1 : 4);
    assert.equal(h.child().status, 'assigned');
    code(
      await h.call('act', { action: 'submit', completionNote: 'No implicit consent' }),
      'FORBIDDEN',
    );
  });
}
for (const oldState of ['confirmed', 'accepted'])
  for (const newState of ['offered', 'confirmed', 'accepted']) {
    test(`M24-49 replacement ${oldState}/${newState} revokes one cycle and confirms another`, async () => {
      const h = await fixture();
      h.seed('old', 'reviewer', oldState, { selected: true, cycle: 2 });
      h.seed('new', 'reviewer', newState, { cycle: 4 });
      const result = ok(
        await h.call('participation', {
          action: 'confirm',
          role: 'reviewer',
          participantAccountId: 'new',
          reason: 'Explicit reviewer replacement',
        }),
      );
      assert.equal(result.participantEffects.length, 2);
      assert.equal(h.part('old', 'reviewer').state, 'revoked');
      assert.equal(h.part('old', 'reviewer').consentCycle, 2);
      assert.equal(h.part('new', 'reviewer').state, 'confirmed');
      assert.equal(h.part('new', 'reviewer').consentCycle, newState === 'offered' ? 4 : 5);
    });
  }

test('M24-07/35 reassign accepted target with prior reviewer retains identity and binds previous version', async () => {
  const h = await fixture();
  await accept(h);
  h.seed('old', 'reviewer', 'accepted', { selected: true });
  h.seed('target', 'assignee', 'accepted', { cycle: 3 });
  const before = { ...h.part('target') };
  ok(
    await h.call('act', {
      action: 'reassign',
      assigneeAccountId: 'target',
      reason: 'Fresh responsibility',
    }),
  );
  assert.equal(h.part('target').consentCycle, 4);
  assert.equal(h.part('target').creationToken, before.creationToken);
  assert.equal(h.child().reviewerAccountId, undefined);
  const receipt = [...h.storage.entities.get(MUTATION_ENTITY).values()].find(
    (r) => r.operation === 'commitment.act' && r.resultParticipation.expectedPreviousParticipant,
  );
  assert.equal(
    receipt.resultParticipation.expectedPreviousParticipant.id,
    participantId(h.id, 'old', 'reviewer'),
  );
});

test('M24-05/49 initial confirmation cannot smuggle replacement-only reason changes into audit', async () => {
  for (const role of ['assignee', 'reviewer']) {
    const h = await fixture();
    ok(await h.call('participation', { action: 'offer', role }, 'worker'));
    const before = snapshot(h);
    code(
      await h.call('participation', {
        action: 'confirm',
        role,
        participantAccountId: 'worker',
        reason: 'Not a replacement',
      }),
      'VALIDATION_ERROR',
    );
    assert.deepEqual(snapshot(h), before);
    ok(await h.call('participation', { action: 'confirm', role, participantAccountId: 'worker' }));
  }
});
