import { localAdmission } from './local-admission.mjs';
// Test-only composition of the actual M1.8 and M2.4 service/repository boundaries.
import assert from 'node:assert/strict';
import { FakeStorage } from './fake-storage.mjs';
import { ForgeDecisionRepository, DECISION_ENTITY } from '../../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../../src/decisions/service.mjs';
import { AllowProjectAuthorizer } from '../../src/decisions/project-authorizer.mjs';
import { createWorkLinkService } from '../../src/work-links/service.mjs';
import { JiraWorkItemProvider } from '../../src/work-links/jira-work-item-provider.mjs';
import { createDecisionExportService } from '../../src/export/service.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { ForgeCommitmentLifecycleRepository } from '../../src/commitments/lifecycle-repository.mjs';
import { createCommitmentService, participantId } from '../../src/commitments/service.mjs';
import { createCommitmentLifecycleService } from '../../src/commitments/lifecycle-service.mjs';
import { createCommitmentObservationService } from '../../src/commitments/observation-service.mjs';
import {
  COMMITMENT_ENTITIES,
  COMMITMENT_ENTITY,
  PARTICIPANT_ENTITY,
} from '../../src/commitments/schema.mjs';
import { jiraIssue, jiraResponse, routeBuilder } from './jira-faults.mjs';

const TIME = '2026-11-17T08:00:00.000Z';
const INSTALLATION = 'local-e-integrated';
export const data = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
};
export const error = (result, code) => {
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, code);
};
const snapshot = (h) => structuredClone(h.storage.entities);
const readCalls = (h) =>
  h.storage.faults.calls.filter((c) => c.stage === 'read' || c.stage === 'page').length;
export async function inventoryJourney({ installation = INSTALLATION } = {}) {
  const storage = new FakeStorage({ rejectUndeclaredId: true });
  for (const entity of COMMITMENT_ENTITIES) storage.entities.set(entity.name, new Map());
  const repository = new ForgeDecisionRepository({ storage });
  const commitments = new ForgeCommitmentRepository({ storage });
  const logs = [];
  let clock = TIME;
  const options = { now: () => clock, diagnosticLogger: (v) => logs.push(v) };
  let sequence = 0;
  let jiraCalls = 0;
  const uuid = () => `${(++sequence).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;
  const request = (payload, actor = 'manager') => ({
    context: { accountId: actor, installationId: installation },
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
    installation,
    advance: (milliseconds = 1000) => {
      clock = new Date(Date.parse(clock) + milliseconds).toISOString();
    },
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
export async function enroll(h, actor, role) {
  data(await h.call('manageCommitmentParticipation', { action: 'offer', role }, actor));
  data(
    await h.call('manageCommitmentParticipation', {
      action: 'confirm',
      role,
      participantAccountId: actor,
    }),
  );
}
