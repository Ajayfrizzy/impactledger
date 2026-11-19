import { localAdmission } from './helpers/local-admission.mjs';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { ForgeDecisionRepository, DECISION_ENTITY } from '../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createDecisionExportService } from '../src/export/service.mjs';
import { ForgeCommitmentInventory } from '../src/lifecycle/forge-commitment-inventory.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';
import { ForgeCommitmentRepository } from '../src/commitments/forge-repository.mjs';
import { ForgeCommitmentLifecycleRepository } from '../src/commitments/lifecycle-repository.mjs';
import { createCommitmentService, participantId } from '../src/commitments/service.mjs';
import { createCommitmentLifecycleService } from '../src/commitments/lifecycle-service.mjs';
import { createCommitmentObservationService } from '../src/commitments/observation-service.mjs';
import {
  COMMITMENT_ENTITIES,
  COMMITMENT_ENTITY,
  PARTICIPANT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  CREATION_FIELDS,
} from '../src/commitments/schema.mjs';
import { jiraIssue, jiraResponse, routeBuilder } from './helpers/jira-faults.mjs';

const TIME = '2026-11-17T08:00:00.000Z';
const INSTALLATION = 'local-e-integrated';
const data = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
};
const error = (result, code) => {
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, code);
};
const snapshot = (h) => structuredClone(h.storage.entities);
const readCalls = (h) =>
  h.storage.faults.calls.filter((c) => c.stage === 'read' || c.stage === 'page').length;
function authoredSafe(value) {
  const text = JSON.stringify(value);
  for (const marker of [
    'creationToken',
    'creationReceiptId',
    'creationFingerprint',
    'evidenceWorkLinkId',
    'Fictional visible work',
    'OPS-1',
  ])
    assert.ok(!text.includes(marker), marker);
}
async function fixture() {
  const storage = new FakeStorage({ rejectUndeclaredId: true });
  for (const entity of COMMITMENT_ENTITIES) storage.entities.set(entity.name, new Map());
  const repository = new ForgeDecisionRepository({ storage });
  const commitments = new ForgeCommitmentRepository({ storage });
  const logs = [];
  const options = { now: () => TIME, diagnosticLogger: (v) => logs.push(v) };
  let sequence = 0;
  let jiraCalls = 0;
  const uuid = () => `${(++sequence).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;
  const request = (payload, actor = 'manager') => ({
    context: { accountId: actor, installationId: INSTALLATION },
    payload,
  });
  const provider = new JiraWorkItemProvider({
    routeBuilder,
    apiClient: {
      asUser() {
        return {
          async requestJira() {
            jiraCalls++;
            return jiraResponse(
              jiraIssue({
                fields: {
                  summary: 'Fictional visible work',
                  status: { name: 'Done' },
                  project: { key: 'OPS' },
                  issuelinks: [],
                },
              }),
            );
          },
        };
      },
    },
  });
  const decisions = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    ...options,
  });
  const b = createCommitmentService({
    admission: localAdmission(),
    repository: commitments,
    decisions: repository,
    ...options,
  });
  const c = createCommitmentLifecycleService({
    admission: localAdmission(),
    repository: new ForgeCommitmentLifecycleRepository({ storage }),
    decisions: repository,
    ...options,
  });
  const d = createCommitmentObservationService({
    admission: localAdmission(),
    repository: commitments,
    decisions: repository,
    workItemProvider: provider,
    ...options,
  });
  const links = createWorkLinkService({
    admission: localAdmission(),
    repository,
    workItemProvider: provider,
    ...options,
  });
  const exports = createDecisionExportService({
    admission: localAdmission(),
    repository,
    workItemProvider: provider,
    ...options,
  });
  async function approvedParent(title = 'Integrated decision') {
    let parent = data(
      await decisions.createDecision(
        request({
          title,
          description: 'Authored scope',
          rationale: 'Integrated local verification',
          clientRequestId: uuid(),
        }),
      ),
    ).decision;
    for (const status of ['proposed', 'approved'])
      parent = data(
        await decisions.transitionDecision(
          request({
            decisionId: parent.id,
            expectedVersion: parent.version,
            status,
            clientRequestId: uuid(),
          }),
        ),
      ).decision;
    return parent;
  }
  const parent = await approvedParent();
  const h = {
    storage,
    repository,
    commitments,
    decisions,
    b,
    c,
    d,
    links,
    exports,
    provider,
    logs,
    uuid,
    request,
    approvedParent,
    parent,
    id: undefined,
    jiraCalls: () => jiraCalls,
  };
  h.parentValue = () => storage.entities.get(DECISION_ENTITY).get(parent.id);
  h.child = () => storage.entities.get(COMMITMENT_ENTITY).get(h.id);
  h.part = (actor, role) =>
    storage.entities.get(PARTICIPANT_ENTITY).get(participantId(h.id, actor, role));
  h.createRequest = (patch = {}) =>
    request({
      decisionId: parent.id,
      expectedDecisionVersion: h.parentValue().version,
      clientRequestId: uuid(),
      title: 'Authored follow-through',
      assigneeAccountId: 'manager',
      ...patch,
    });
  h.create = async (patch = {}) => {
    const value = data(await b.createDecisionCommitment(h.createRequest(patch)));
    h.id = value.commitment.id;
    return value;
  };
  h.command = (kind, patch, actor = 'manager') => {
    const payload = {
      decisionId: parent.id,
      commitmentId: h.id,
      expectedDecisionVersion: h.parentValue().version,
      expectedVersion: h.child().version,
      clientRequestId: uuid(),
      ...patch,
    };
    const role =
      kind === 'manageCommitmentParticipation'
        ? patch.role
        : ['accept-completion', 'reject-completion'].includes(patch.action)
          ? 'reviewer'
          : 'assignee';
    const needsConsent =
      kind === 'manageCommitmentParticipation' ||
      ['accept', 'decline', 'submit', 'reassign'].includes(patch.action) ||
      (['accept-completion', 'reject-completion'].includes(patch.action) && actor !== 'manager');
    if (needsConsent) {
      const p = h.part(patch.participantAccountId ?? patch.assigneeAccountId ?? actor, role);
      payload.expectedParticipationVersion ??=
        p?.version ?? (kind === 'manageCommitmentParticipation' ? 0 : 1);
      payload.expectedConsentCycle ??=
        p?.consentCycle ?? (kind === 'manageCommitmentParticipation' ? 0 : 1);
    }
    return request(payload, actor);
  };
  h.call = async (kind, patch, actor) => {
    const req = h.command(kind, patch, actor);
    storage.faults.calls.length = 0;
    const beforeJira = jiraCalls;
    const result = await c[kind](req);
    assert.ok(readCalls(h) <= 9);
    assert.equal(jiraCalls, beforeJira);
    for (const call of storage.faults.calls.filter((c) => c.stage === 'transaction.before')) {
      const ops = call.context.operations;
      assert.ok(ops.length <= 7);
      assert.equal(new Set(ops.map((op) => op.key)).size, ops.length);
    }
    assert.ok(storage.faults.calls.filter((c) => c.stage === 'reservation.before').length <= 4);
    return result;
  };
  h.transition = async (status, extra = {}) =>
    data(
      await decisions.transitionDecision(
        request({
          decisionId: parent.id,
          expectedVersion: h.parentValue().version,
          status,
          clientRequestId: uuid(),
          ...extra,
        }),
      ),
    );
  h.freeze = async () =>
    data(
      await decisions.requestDecisionDeletion(
        request({
          decisionId: parent.id,
          expectedVersion: h.parentValue().version,
          clientRequestId: uuid(),
        }),
      ),
    );
  h.unfreeze = async () =>
    data(
      await decisions.cancelDecisionDeletion(
        request({
          decisionId: parent.id,
          expectedVersion: h.parentValue().version,
          clientRequestId: uuid(),
        }),
      ),
    );
  h.readRequest = () => request({ decisionId: parent.id, commitmentId: h.id }, 'reader');
  h.progress = async () => {
    storage.faults.calls.length = 0;
    const beforeJira = jiraCalls;
    const before = snapshot(h);
    const result = data(
      await d.getDecisionCommitmentProgress(request({ decisionId: parent.id }, 'reader')),
    );
    assert.ok(readCalls(h) <= 5);
    assert.equal(jiraCalls, beforeJira);
    assert.deepEqual(snapshot(h), before);
    return result;
  };
  return h;
}
async function enroll(h, actor, role) {
  data(await h.call('manageCommitmentParticipation', { action: 'offer', role }, actor));
  data(
    await h.call('manageCommitmentParticipation', {
      action: 'confirm',
      role,
      participantAccountId: actor,
    }),
  );
}

test('M24-13/26/30/37/45/49/50/53 E1: real B/C/D adapters compose with legacy decision, link and export services', async () => {
  const h = await fixture();
  const link = data(
    await h.links.createWorkLink(
      h.request({
        decisionId: h.parent.id,
        jiraIssue: 'OPS-1',
        relationshipIntent: 'implements',
        clientRequestId: h.uuid(),
      }),
    ),
  ).link;
  const exportRequest = h.request({ decisionId: h.parent.id });
  const exportBefore = data(await h.exports.exportDecision(exportRequest));
  await h.create({ evidenceWorkLinkId: link.id });
  const ownership = Object.fromEntries(CREATION_FIELDS.map((key) => [key, h.child()[key]]));
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
  h.storage.faults.calls.length = 0;
  const jiraBefore = h.jiraCalls();
  const beforeEvidence = snapshot(h);
  const evidence = data(await h.d.getCommitmentJiraEvidence(h.readRequest()));
  assert.equal(evidence.workItem.statusName, 'Done');
  assert.equal(h.jiraCalls() - jiraBefore, 1);
  assert.equal(readCalls(h), 6);
  assert.deepEqual(snapshot(h), beforeEvidence);
  assert.equal(h.child().status, 'open');
  await enroll(h, 'assignee', 'assignee');
  data(
    await h.call('actOnDecisionCommitment', {
      action: 'reassign',
      assigneeAccountId: 'assignee',
      reason: 'Explicit confirmed handoff',
    }),
  );
  assert.equal(h.part('assignee', 'assignee').state, 'confirmed');
  assert.equal(h.child().status, 'assigned');
  assert.equal(h.child().evidenceWorkLinkId, undefined);
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }, 'assignee'));
  data(
    await h.call(
      'actOnDecisionCommitment',
      {
        action: 'submit',
        completionNote: 'Authored completion, not inferred from Done',
        evidenceWorkLinkId: link.id,
      },
      'assignee',
    ),
  );
  error(
    await h.call('actOnDecisionCommitment', { action: 'accept-completion' }, 'assignee'),
    'FORBIDDEN',
  );
  await enroll(h, 'reviewer', 'reviewer');
  data(
    await h.call(
      'manageCommitmentParticipation',
      { action: 'accept-review', role: 'reviewer' },
      'reviewer',
    ),
  );
  error(
    await h.call(
      'updateDecisionCommitment',
      { patch: { title: 'Unauthorized scope' } },
      'reviewer',
    ),
    'FORBIDDEN',
  );
  error(
    await h.decisions.updateDecision(
      h.request(
        {
          decisionId: h.parent.id,
          expectedVersion: h.parentValue().version,
          clientRequestId: h.uuid(),
          patch: { title: 'Unauthorized manager' },
        },
        'reviewer',
      ),
    ),
    'FORBIDDEN',
  );
  const reviewRequest = h.command(
    'actOnDecisionCommitment',
    { action: 'accept-completion' },
    'reviewer',
  );
  data(await h.c.actOnDecisionCommitment(reviewRequest));
  assert.equal(h.child().status, 'fulfilled');
  assert.equal(h.child().reviewedByAccountId, 'reviewer');
  assert.deepEqual(
    Object.fromEntries(CREATION_FIELDS.map((key) => [key, h.child()[key]])),
    ownership,
  );
  assert.equal((await h.progress()).observedRatio, 100);
  assert.deepEqual(data(await h.exports.exportDecision(exportRequest)), exportBefore);
  authoredSafe(await h.b.listCommitmentAudit(h.readRequest()));
  const beforeChild = structuredClone(h.child());
  await h.transition('archived');
  assert.deepEqual(h.child(), beforeChild);
  await h.freeze();
  const frozen = snapshot(h);
  const beforeFrozenJira = h.jiraCalls();
  assert.equal(
    data(await h.d.getCommitmentJiraEvidence(h.readRequest())).availability,
    'unavailable',
  );
  assert.equal(h.jiraCalls(), beforeFrozenJira);
  const replay = data(await h.c.actOnDecisionCommitment(reviewRequest));
  assert.equal(replay.historical, true);
  authoredSafe(replay);
  assert.deepEqual(snapshot(h), frozen);
  assert.deepEqual(h.logs, []);
});

for (const status of ['archived', 'superseded'])
  test(`M24-08/21/30/51 E2: actual ${status} transition preserves children and permits only explicit resolution`, async () => {
    const h = await fixture();
    await h.create();
    const childBefore = structuredClone(h.child());
    if (status === 'superseded') {
      const successor = await h.approvedParent('Approved successor');
      await h.transition(status, { successorDecisionId: successor.id });
    } else await h.transition(status);
    assert.deepEqual(h.child(), childBefore);
    const noNewWork = snapshot(h);
    error(await h.b.createDecisionCommitment(h.createRequest()), 'VALIDATION_ERROR');
    assert.deepEqual(snapshot(h), noNewWork);
    error(
      await h.call('updateDecisionCommitment', { patch: { title: 'New scope' } }),
      'VALIDATION_ERROR',
    );
    data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
    data(
      await h.call('actOnDecisionCommitment', {
        action: 'submit',
        completionNote: 'Explicit authored submission',
      }),
    );
    data(
      await h.call('actOnDecisionCommitment', {
        action: 'cancel',
        reason: 'No independent verification available',
        cancellationDisposition: 'unverified-closure',
      }),
    );
    assert.equal(h.child().status, 'cancelled');
    assert.equal(h.child().completionNote, 'Explicit authored submission');
    assert.equal(h.child().reviewedByAccountId, undefined);
    const p = await h.progress();
    assert.equal(p.observedRatio, null);
    assert.deepEqual(p.cancellations, { ordinary: 0, unverifiedClosure: 1 });
    const resolved = snapshot(h);
    error(
      await h.call('actOnDecisionCommitment', {
        action: 'reopen',
        reason: 'Cannot create new archived work',
      }),
      'VALIDATION_ERROR',
    );
    assert.deepEqual(snapshot(h), resolved);
    await h.freeze();
    error(
      await h.call('actOnDecisionCommitment', { action: 'reopen', reason: 'Cannot bypass freeze' }),
      'DELETION_PENDING',
    );
  });

test('M24-15/16/21/23/35/48/52 E3: interrupted actual-key claims survive freeze and cannot rebase recovery', async () => {
  const h = await fixture();
  const request = h.createRequest();
  h.storage.faults.add(
    'reservation.after',
    Error('Local lost claim acknowledgement'),
    ({ entity }) => entity === COMMITMENT_ENTITY,
  );
  error(await h.b.createDecisionCommitment(request), 'CONFLICT');
  assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'reserved');
  const target = structuredClone([...h.storage.entities.get(COMMITMENT_ENTITY).values()][0]);
  assert.equal(target.creationState, 'reserved');
  assert.deepEqual(Object.keys(target).sort(), [...CREATION_FIELDS].sort());
  const pendingBytes =
    Buffer.byteLength(JSON.stringify([...h.storage.entities.get(MUTATION_ENTITY).values()][0])) +
    Buffer.byteLength(JSON.stringify(target));
  assert.ok(pendingBytes > 0);
  assert.equal(
    data(await h.b.listDecisionCommitments(h.request({ decisionId: h.parent.id }))).values.length,
    0,
  );
  await h.freeze();
  const frozen = snapshot(h);
  error(await h.b.createDecisionCommitment(request), 'DELETION_PENDING');
  assert.deepEqual(snapshot(h), frozen);
  await h.unfreeze();
  const unfrozen = snapshot(h);
  h.storage.faults.calls.length = 0;
  error(await h.b.createDecisionCommitment(request), 'CONFLICT');
  assert.ok(readCalls(h) <= 9);
  assert.deepEqual(snapshot(h), unfrozen);
  assert.deepEqual([...h.storage.entities.get(COMMITMENT_ENTITY).values()][0], target);
  assert.equal(h.storage.entities.get(AUDIT_ENTITY).size, 0);
  assert.equal(h.storage.entities.get(PARTICIPANT_ENTITY).size, 0);
  assert.equal(
    h.storage.faults.calls.some(
      (c) => c.stage.startsWith('reservation.') || c.stage.startsWith('transaction.'),
    ),
    false,
  );
  assert.equal(h.jiraCalls(), 0);
});

test('M24-46 E4: prior legacy omission corrected by bounded observation, never a complete erasure inventory', async () => {
  const h = await fixture();
  await h.create();
  await h.freeze();
  const planner = createLifecyclePlanner({
    admission: localAdmission(),
    repository: h.repository,
    commitmentInventory: new ForgeCommitmentInventory({ storage: h.storage }),
    installationAuthorizer: {
      async requireInstallationAdmin({ actorAccountId }) {
        assert.equal(actorAccountId, 'local-test-admin');
      },
    },
  });
  const before = snapshot(h);
  h.storage.faults.calls.length = 0;
  const result = await planner.planDecisionDeletion({
    installationKey: INSTALLATION,
    actorAccountId: 'local-test-admin',
    targetDecisionId: h.parent.id,
    limit: 1,
  });
  assert.equal(result.safeToDelete, false);
  assert.ok(result.blockers.includes('dependency-scan-truncated'));
  assert.deepEqual(snapshot(h), before);
  const queried = h.storage.faults.calls
    .filter((c) => c.stage === 'page')
    .map((c) => c.context.entity);
  for (const entity of COMMITMENT_ENTITIES) assert.ok(queried.includes(entity.name));
  // E-G01.B adds category awareness. The original omission is retained in Git/report history;
  // these positive assertions replace it without weakening non-destruction or completeness limits.
  assert.equal(Object.hasOwn(result.dependencies, 'commitments'), true);
  assert.equal(result.dependencies.commitments.values.length, 1);
  assert.equal(result.coverage, 'bounded-observation');
  assert.ok(result.limitations.includes('raw-unindexed-records-unverified'));
  assert.ok(result.limitations.includes('inbound-references-unverified'));
  assert.ok(h.storage.entities.get(COMMITMENT_ENTITY).size > 0);
  assert.ok(h.storage.entities.get(PARTICIPANT_ENTITY).size > 0);
});

for (const [field, lengths, max] of [
  ['reason', [0, 1, 1000, 1001], 1000],
  ['completionNote', [0, 1, 2000, 2001], 2000],
]) {
  for (const length of lengths)
    test(`M24-05 E5: ${field} length ${length} through the real lifecycle boundary`, async () => {
      const h = await fixture();
      await h.create();
      if (field === 'completionNote')
        data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
      const before = snapshot(h);
      const result = await h.call(
        'actOnDecisionCommitment',
        field === 'reason'
          ? { action: 'cancel', cancellationDisposition: 'ordinary', reason: 'r'.repeat(length) }
          : { action: 'submit', completionNote: 'n'.repeat(length) },
      );
      if (length === 0 || length > max) {
        error(result, 'VALIDATION_ERROR');
        assert.deepEqual(snapshot(h), before);
      } else {
        const value = data(result).commitment;
        assert.equal(value[field === 'reason' ? 'lastReason' : 'completionNote'].length, length);
        assert.equal(value.status, field === 'reason' ? 'cancelled' : 'submitted');
      }
    });
}
for (const field of ['commitment version', 'participant version', 'consent cycle'])
  test(`M24-34/49 E6: ${field} overflow cannot publish a new cycle or event`, async () => {
    const h = await fixture();
    await h.create();
    if (field === 'commitment version') h.child().version = 2147483647;
    if (field === 'participant version') h.part('manager', 'assignee').version = 2147483647;
    if (field === 'consent cycle') {
      h.part('manager', 'assignee').consentCycle = 2147483647;
      h.child().assigneeConsentCycle = 2147483647;
    }
    const before = snapshot(h);
    const result = await h.call(
      'actOnDecisionCommitment',
      field === 'consent cycle'
        ? { action: 'reassign', assigneeAccountId: 'manager', reason: 'Explicit fresh proposal' }
        : { action: 'accept' },
    );
    error(result, 'VALIDATION_ERROR');
    assert.deepEqual(snapshot(h), before);
    assert.equal(
      h.storage.faults.calls.some(
        (c) => c.stage.startsWith('reservation.') || c.stage.startsWith('transaction.'),
      ),
      false,
    );
  });
