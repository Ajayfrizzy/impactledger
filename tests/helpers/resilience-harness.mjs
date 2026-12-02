import { localAdmission } from './local-admission.mjs';
import assert from 'node:assert/strict';
import { FakeStorage } from './fake-storage.mjs';
import { repositoryFaults } from './fault-plan.mjs';
import {
  persistentSnapshot,
  assertPersistentState,
  assertProtectedMarkersAbsent,
  assertDiagnostic,
} from './state-assertions.mjs';
import {
  ForgeDecisionRepository,
  DECISION_ENTITY,
  WORK_LINK_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
} from '../../src/decisions/forge-repository.mjs';
import { stableId, createDecisionService } from '../../src/decisions/service.mjs';
import { AllowProjectAuthorizer } from '../../src/decisions/project-authorizer.mjs';
import { createWorkLinkService } from '../../src/work-links/service.mjs';
import { createDecisionExportService } from '../../src/export/service.mjs';
import { JiraWorkItemProvider } from '../../src/work-links/jira-work-item-provider.mjs';
import { jiraSequence, jiraResponse, jiraIssue, routeBuilder } from './jira-faults.mjs';

export { DECISION_ENTITY, WORK_LINK_ENTITY, AUDIT_ENTITY, MUTATION_ENTITY };
export const TIME = '2026-11-15T00:00:00.000Z';
export const ID = `decision_${'a'.repeat(32)}`;
export const LINK_ID = `worklink_${'b'.repeat(32)}`;
export const UUID = '11111111-1111-4111-8111-111111111111';
export const UUID2 = '22222222-2222-4222-8222-222222222222';
export const PRIVATE = ['PRIVATE_', 'PROTECTED_', 'Simulated', 'stack trace'];
export const request = (payload, accountId = 'owner', installationId = 'fixture') => ({
  payload,
  context: { accountId, installationId },
});
export const decision = (extra = {}) => ({
  id: ID,
  title: 'Fixture',
  description: 'Description',
  rationale: 'Rationale',
  status: 'draft',
  ownerAccountId: 'owner',
  createdByAccountId: 'owner',
  version: 1,
  createdAt: TIME,
  updatedAt: TIME,
  ...extra,
});
export const link = (index = 0, extra = {}) => ({
  id: index === 0 ? LINK_ID : `worklink_${String(index).padStart(32, '0')}`,
  decisionId: ID,
  jiraIssueId: String(10000 + index),
  jiraIssueKey: `OPS-${index + 1}`,
  relationshipIntent: 'implements',
  creatorAccountId: 'owner',
  status: 'active',
  version: 1,
  createdAt: TIME,
  updatedAt: TIME,
  reservationFingerprint: 'PRIVATE_RESERVATION',
  creationFingerprint: 'PRIVATE_FINGERPRINT',
  ...extra,
});
export const audit = (index = 0, extra = {}) => ({
  id: `audit_${String(index).padStart(32, '0')}`,
  decisionId: ID,
  action: 'decision.updated',
  actorAccountId: 'owner',
  occurredAt: TIME,
  decisionVersion: 1,
  changes: {},
  ...extra,
});
export const receipt = (extra = {}) => {
  const value = {
    id: 'receipt-one',
    decisionId: ID,
    actorAccountId: 'owner',
    operation: 'decision.create',
    fingerprint: 'PRIVATE_REQUEST_FINGERPRINT',
    state: 'reserved',
    createdAt: TIME,
    ...extra,
  };
  const operations = {
    create: 'decision.create',
    decision: 'decision.create',
    update: 'decision.update',
    'decision-update': 'decision.update',
    link: 'decision.work-link.create',
    'link-create': 'decision.work-link.create',
    recover: 'decision.work-link.create',
    'link-recover': 'decision.work-link.create',
    remove: 'decision.work-link.remove',
    'link-remove': 'decision.work-link.remove',
  };
  return {
    ...value,
    id: value.id.startsWith('mutation_') ? value.id : stableId('mutation', value.id),
    operation: operations[value.operation] ?? value.operation,
  };
};
export const visibleResponse = (reference = '10000') =>
  jiraResponse(jiraIssue({ id: reference, key: `OPS-${reference}` }));
export const sensitiveError = () =>
  Object.assign(new Error('PRIVATE_STORAGE_VALUE stack trace'), { code: 'PRIVATE_PLATFORM_CODE' });

export function harness({ audits = [], links = [], record = decision(), steps = [] } = {}) {
  const storage = new FakeStorage();
  const put = (entity, value) => {
    const { id, ...stored } = structuredClone(value);
    storage.entities.get(entity).set(id, stored);
  };
  if (record) put(DECISION_ENTITY, record);
  audits.forEach((value) => put(AUDIT_ENTITY, value));
  links.forEach((value) => put(WORK_LINK_ENTITY, value));
  const raw = new ForgeDecisionRepository({ storage });
  const wrapper = repositoryFaults(raw);
  const jira = jiraSequence(steps);
  const provider = new JiraWorkItemProvider({ apiClient: jira.apiClient, routeBuilder });
  const options = {
    admission: localAdmission(),
    repository: wrapper.repository,
    workItemProvider: provider,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => TIME,
  };
  return {
    storage,
    put,
    raw,
    wrapper,
    jira,
    decisionService: createDecisionService(options),
    linkService: createWorkLinkService(options),
    exportService: createDecisionExportService(options),
    snapshot: () => persistentSnapshot(storage),
    unchanged: (before) => assertPersistentState(storage, before),
  };
}

// Scoped logger capture uses node:test cleanup; no production diagnostic hook is introduced.
export function diagnostics(t) {
  const records = [];
  t.mock.method(console, 'error', (...args) => {
    assert.equal(args.length, 1);
    records.push(args[0]);
  });
  return records;
}
export function internalFailure(result, records, expected = {}) {
  assert.deepEqual(result, {
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'ImpactLedger could not complete the request.' },
  });
  assert.equal(records.length, 1);
  assertDiagnostic(records[0], {
    operation: 'decision.unknown',
    stage: 'unclassified',
    category: 'unclassified',
    platformCode: 'UNCLASSIFIED',
    ...expected,
  });
  assertProtectedMarkersAbsent({ result, records }, PRIVATE);
}
export function assertReadOnly(h, before) {
  h.unchanged(before);
  assert.equal(
    h.storage.faults.calls.some(
      ({ stage }) => stage.startsWith('reservation.') || stage.startsWith('transaction.'),
    ),
    false,
  );
}
