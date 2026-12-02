import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { describe, test } from 'node:test';

import { DecisionError } from '../src/decisions/errors.mjs';
import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import {
  EXPORT_LIMITS,
  EXPORT_SCHEMA_VERSION,
  createDecisionExportService,
} from '../src/export/service.mjs';
import {
  AllowWorkItemProvider,
  JiraWorkItemProvider,
} from '../src/work-links/jira-work-item-provider.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';

const OWNER = 'account-owner';
const VIEWER = 'account-viewer';
const INSTALLATION = 'installation-one';
const OTHER_INSTALLATION = 'installation-two';

function request(payload, accountId = OWNER, installationId = INSTALLATION) {
  return { payload, context: { accountId, installationId } };
}

function jiraProviderForStatus(status) {
  return new JiraWorkItemProvider({
    apiClient: {
      asUser() {
        return { requestJira: async () => ({ ok: false, status }) };
      },
    },
    routeBuilder(strings, ...values) {
      return strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');
    },
  });
}

function decision(overrides = {}) {
  return {
    id: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    title: 'Export privacy operations',
    description: 'Provide a bounded customer export.',
    rationale: 'Portability must preserve authorization.',
    status: 'draft',
    ownerAccountId: OWNER,
    createdByAccountId: OWNER,
    version: 1,
    createdAt: '2026-10-29T12:00:00.000Z',
    updatedAt: '2026-10-29T12:00:00.000Z',
    ...overrides,
  };
}

function audit(index, overrides = {}) {
  return {
    id: `audit_${String(index).padStart(32, '0')}`,
    decisionId: decision().id,
    action: 'decision.updated',
    actorAccountId: OWNER,
    occurredAt: new Date(Date.UTC(2026, 9, 29, 12, 0, index)).toISOString(),
    decisionVersion: index,
    changes: { title: { from: `Before ${index}`, to: `After ${index}` } },
    ...overrides,
  };
}

function workLink(overrides = {}) {
  return {
    id: 'worklink_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    decisionId: decision().id,
    jiraIssueId: 'secret-issue-id-10001',
    jiraIssueKey: 'SECRET-1',
    relationshipIntent: 'implements',
    creatorAccountId: OWNER,
    status: 'active',
    version: 1,
    createdAt: '2026-10-29T12:00:00.000Z',
    updatedAt: '2026-10-29T12:01:00.000Z',
    reservationFingerprint: 'secret-reservation-fingerprint',
    creationFingerprint: 'secret-creation-fingerprint',
    ...overrides,
  };
}

function paged(values, cursor, limit) {
  const offset = cursor ? Number(cursor.slice('cursor_'.length)) : 0;
  const pageValues = values.slice(offset, offset + limit);
  const nextOffset = offset + pageValues.length;
  return {
    values: structuredClone(pageValues),
    nextCursor: nextOffset < values.length ? `cursor_${nextOffset}` : undefined,
  };
}

class ExportRepositoryStub {
  constructor({
    decisions = [decision(), decision()],
    audits = [],
    active = [],
    removed = [],
  } = {}) {
    this.decisions = decisions;
    this.audits = audits;
    this.active = active;
    this.removed = removed;
    this.decisionReads = 0;
    this.repeatCursor = false;
  }

  async getDecision() {
    const value = this.decisions[Math.min(this.decisionReads, this.decisions.length - 1)];
    this.decisionReads += 1;
    return structuredClone(value);
  }

  async listAuditEvents(_installationKey, _decisionId, { cursor, limit }) {
    if (this.repeatCursor && cursor === 'cursor_repeated') {
      return {
        values: structuredClone(this.audits.slice(0, limit)),
        nextCursor: 'cursor_repeated',
      };
    }
    const page = paged(this.audits, cursor, limit);
    if (this.repeatCursor && page.nextCursor) page.nextCursor = 'cursor_repeated';
    return page;
  }

  async listWorkLinks(_installationKey, { status, cursor, limit }) {
    return paged(status === 'active' ? this.active : this.removed, cursor, limit);
  }
}

async function inMemoryFixture(provider = new AllowWorkItemProvider()) {
  const repository = new InMemoryDecisionRepository();
  let tick = 0;
  const now = () => `2026-10-29T13:00:${String(tick++).padStart(2, '0')}.000Z`;
  const decisions = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now,
  });
  const links = createWorkLinkService({
    admission: localAdmission(),
    repository,
    workItemProvider: provider,
    now,
  });
  const created = await decisions.createDecision(
    request({
      title: 'Portable decision',
      description: 'Export this customer-authored record.',
      rationale: 'The owner requested portability.',
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    }),
  );
  const service = createDecisionExportService({
    admission: localAdmission(),
    repository,
    workItemProvider: provider,
    now,
  });
  return { repository, decisions, links, service, decision: created.data.decision };
}

async function exportPersistenceState(repository, decisionId) {
  const [decision, auditEvents, reservedMutations, completedMutations] = await Promise.all([
    repository.getDecision(INSTALLATION, decisionId),
    repository.listAuditEvents(INSTALLATION, decisionId, { limit: 50 }),
    repository.listMutations(INSTALLATION, {
      decisionId,
      state: 'reserved',
      limit: 50,
    }),
    repository.listMutations(INSTALLATION, {
      decisionId,
      state: 'completed',
      limit: 50,
    }),
  ]);
  return {
    decision,
    auditEvents: auditEvents.values,
    reservedMutations: reservedMutations.values,
    completedMutations: completedMutations.values,
  };
}

describe('decision data export service (local simulation)', () => {
  test('exports an owner-authorized decision without internal mutation data', async () => {
    const { links, service, decision: record } = await inMemoryFixture();
    await links.createWorkLink(
      request({
        decisionId: record.id,
        jiraIssue: 'IMP-1',
        relationshipIntent: 'implements',
        clientRequestId: '22222222-2222-4222-8222-222222222222',
      }),
    );

    const result = await service.exportDecision(request({ decisionId: record.id }));
    const serialized = JSON.stringify(result);

    assert.equal(result.ok, true);
    assert.equal(result.data.schemaVersion, EXPORT_SCHEMA_VERSION);
    assert.equal(result.data.scope.authorization, 'owner-or-creator');
    assert.equal(result.data.completeness.complete, false);
    assert.equal(result.data.completeness.coverage, 'all-pages-read');
    assert.equal(result.data.workLinks.records[0].jiraWorkItem.key, 'IMP-1');
    assert.doesNotMatch(
      serialized,
      /secret-reservation-fingerprint|secret-creation-fingerprint|reservationMutationId|resultDecision|resultWorkLink/,
    );
  });

  test('rejects non-owners, forged identity fields, and cross-installation access', async () => {
    const { service, decision: record } = await inMemoryFixture();
    const forbidden = await service.exportDecision(request({ decisionId: record.id }, VIEWER));
    const forged = await service.exportDecision(
      request(
        { decisionId: record.id, actorAccountId: OWNER, installationId: INSTALLATION },
        VIEWER,
      ),
    );
    const isolated = await service.exportDecision(
      request({ decisionId: record.id }, OWNER, OTHER_INSTALLATION),
    );
    const oversized = await service.exportDecision(
      request({ decisionId: record.id, limit: 100000, cursor: 'forged' }),
    );

    assert.equal(forbidden.error.code, 'FORBIDDEN');
    assert.equal(forged.error.code, 'VALIDATION_ERROR');
    assert.equal(isolated.error.code, 'NOT_FOUND');
    assert.equal(oversized.error.code, 'VALIDATION_ERROR');
  });

  test('rejects a non-owner before Jira hydration or any persistent export side effect', async () => {
    const jiraCalls = [];
    const provider = {
      async getVisibleWorkItem(reference) {
        jiraCalls.push(reference);
        throw new Error('A denied export must not hydrate Jira.');
      },
    };
    const { repository, service, decision: record } = await inMemoryFixture(provider);
    const before = await exportPersistenceState(repository, record.id);

    const result = await service.exportDecision(request({ decisionId: record.id }, VIEWER));

    assert.deepEqual(result, {
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message:
          'Only the decision owner or original creator can export this decision and its history.',
      },
    });
    assert.equal(result.data, undefined);
    assert.deepEqual(jiraCalls, []);
    assert.deepEqual(await exportPersistenceState(repository, record.id), before);
  });

  test('allows export while deletion review is pending without claiming erasure', async () => {
    const { decisions, service, decision: record } = await inMemoryFixture();
    const deletion = await decisions.requestDecisionDeletion(
      request({
        decisionId: record.id,
        expectedVersion: 1,
        clientRequestId: '33333333-3333-4333-8333-333333333333',
      }),
    );
    assert.equal(deletion.ok, true);

    const result = await service.exportDecision(request({ decisionId: record.id }));

    assert.equal(result.ok, true);
    assert.equal(result.data.deletionReview.state, 'requested');
    assert.equal(result.data.deletionReview.physicalErasurePerformed, false);
  });

  test('reads audit histories across pages and reports bounded truncation honestly', async () => {
    const completeRepository = new ExportRepositoryStub({
      audits: Array.from({ length: 130 }, (_, index) => audit(index + 1)),
    });
    const completeService = createDecisionExportService({
      admission: localAdmission(),
      repository: completeRepository,
      workItemProvider: new AllowWorkItemProvider(),
      now: () => '2026-10-29T14:00:00.000Z',
    });
    const complete = await completeService.exportDecision(request({ decisionId: decision().id }));

    const boundedRepository = new ExportRepositoryStub({
      audits: Array.from({ length: 260 }, (_, index) => audit(index + 1)),
    });
    const boundedService = createDecisionExportService({
      admission: localAdmission(),
      repository: boundedRepository,
      workItemProvider: new AllowWorkItemProvider(),
      now: () => '2026-10-29T14:00:00.000Z',
    });
    const bounded = await boundedService.exportDecision(request({ decisionId: decision().id }));

    assert.equal(complete.data.auditHistory.records.length, 130);
    assert.equal(complete.data.completeness.pagesRead.auditEvents, 3);
    assert.equal(complete.data.completeness.coverage, 'all-pages-read');
    assert.equal(bounded.data.auditHistory.records.length, 250);
    assert.equal(bounded.data.completeness.coverage, 'bounded-partial');
    assert.ok(bounded.data.completeness.limitations.includes('record-page-limit-reached'));
  });

  test('reports concurrent decision changes and non-progressing cursors as partial', async () => {
    const repository = new ExportRepositoryStub({
      decisions: [decision(), decision({ version: 2, title: 'Changed during export' })],
      audits: Array.from({ length: 60 }, (_, index) => audit(index + 1)),
    });
    repository.repeatCursor = true;
    const service = createDecisionExportService({
      admission: localAdmission(),
      repository,
      workItemProvider: new AllowWorkItemProvider(),
      now: () => '2026-10-29T14:00:00.000Z',
    });

    const result = await service.exportDecision(request({ decisionId: decision().id }));

    assert.equal(result.ok, true);
    assert.equal(result.data.completeness.coverage, 'bounded-partial');
    assert.ok(result.data.completeness.limitations.includes('decision-changed-during-export'));
    assert.ok(result.data.completeness.limitations.includes('storage-cursor-could-not-progress'));
  });

  test('bounds the serialized payload and reports records removed by that bound', async () => {
    const repository = new ExportRepositoryStub({
      audits: Array.from({ length: 10 }, (_, index) =>
        audit(index + 1, {
          changes: { description: { from: '', to: 'x'.repeat(100_000) } },
        }),
      ),
    });
    const service = createDecisionExportService({
      admission: localAdmission(),
      repository,
      workItemProvider: new AllowWorkItemProvider(),
      now: () => '2026-10-29T14:00:00.000Z',
    });

    const result = await service.exportDecision(request({ decisionId: decision().id }));

    assert.equal(result.ok, true);
    assert.equal(result.data.completeness.coverage, 'bounded-partial');
    assert.equal(result.data.completeness.payloadTruncated, true);
    assert.ok(result.data.completeness.omitted.payloadTruncatedAuditEvents > 0);
    assert.ok(
      Buffer.byteLength(JSON.stringify(result.data), 'utf8') <= EXPORT_LIMITS.responseBytes,
    );
  });

  test('suppresses hidden Jira references, link IDs, audit provenance, and internal secrets', async () => {
    const hiddenLink = workLink();
    const repository = new ExportRepositoryStub({
      audits: [
        audit(1, {
          id: 'audit-derived-from-protected-link',
          action: 'decision.work-link.created',
          workLinkId: hiddenLink.id,
          workLinkVersion: 1,
          changes: { protected: { from: 'SECRET-1', to: 'secret-issue-id-10001' } },
        }),
      ],
      active: [hiddenLink],
    });
    const provider = {
      async getVisibleWorkItem() {
        throw new DecisionError(
          'WORK_ITEM_UNAVAILABLE',
          'The Jira work item is unavailable or not visible to you.',
        );
      },
    };
    const service = createDecisionExportService({
      admission: localAdmission(),
      repository,
      workItemProvider: provider,
      now: () => '2026-10-29T14:00:00.000Z',
    });

    const result = await service.exportDecision(request({ decisionId: decision().id }));
    const serialized = JSON.stringify(result);

    assert.equal(result.ok, true);
    assert.equal(result.data.workLinks.records[0].availability, 'unavailable');
    assert.equal(result.data.auditHistory.records[0].availability, 'unavailable');
    assert.doesNotMatch(
      serialized,
      /SECRET-1|secret-issue-id-10001|worklink_b+|audit-derived|secret-reservation-fingerprint|secret-creation-fingerprint/i,
    );
  });

  test('emits identical export records, counts, and warnings for Jira 403 and 404', async () => {
    const results = [];
    for (const status of [403, 404]) {
      const service = createDecisionExportService({
        admission: localAdmission(),
        repository: new ExportRepositoryStub({ active: [workLink()] }),
        workItemProvider: jiraProviderForStatus(status),
        now: () => '2026-10-29T14:00:00.000Z',
      });
      results.push(await service.exportDecision(request({ decisionId: decision().id })));
    }

    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].data.workLinks.records[0].availability, 'unavailable');
    assert.equal(results[0].data.completeness.omitted.unavailableWorkLinks, 1);
    assert.deepEqual(results[0].data.completeness.limitations, [
      'non-transactional-eventually-consistent-pagination',
      'jira-items-unavailable',
    ]);
    assert.doesNotMatch(JSON.stringify(results), /403|404|SECRET-1|secret-issue-id-10001/);
  });

  test('filters mixed active and removed links with user-scoped Jira authorization', async () => {
    const activeVisible = workLink({
      id: 'worklink_11111111111111111111111111111111',
      jiraIssueId: '10001',
      jiraIssueKey: 'OPS-1',
      updatedAt: '2026-10-29T12:04:00.000Z',
    });
    const activeHidden = workLink({
      id: 'worklink_22222222222222222222222222222222',
      jiraIssueId: '10003',
      jiraIssueKey: 'SEC-1',
      relationshipIntent: 'affected-by',
      updatedAt: '2026-10-29T12:03:00.000Z',
    });
    const removedVisible = workLink({
      id: 'worklink_33333333333333333333333333333333',
      jiraIssueId: '10002',
      jiraIssueKey: 'WEB-1',
      status: 'removed',
      version: 2,
      updatedAt: '2026-10-29T12:02:00.000Z',
      removedAt: '2026-10-29T12:02:00.000Z',
      removedByAccountId: OWNER,
    });
    const removedHidden = workLink({
      id: 'worklink_44444444444444444444444444444444',
      jiraIssueId: '10004',
      jiraIssueKey: 'SEC-2',
      relationshipIntent: 'depends-on',
      status: 'removed',
      version: 2,
      updatedAt: '2026-10-29T12:01:00.000Z',
      removedAt: '2026-10-29T12:01:00.000Z',
      removedByAccountId: OWNER,
    });
    const links = [activeVisible, activeHidden, removedVisible, removedHidden];
    const audits = links.map((link, index) =>
      audit(index + 1, {
        id: `protected-audit-${index + 1}`,
        action:
          link.status === 'active' ? 'decision.work-link.created' : 'decision.work-link.removed',
        workLinkId: link.id,
        workLinkVersion: link.version,
        changes: {
          relationshipIntent: link.relationshipIntent,
          status: link.status,
          protectedReference: link.jiraIssueKey,
        },
      }),
    );

    const results = [];
    for (const hiddenStatus of [403, 404]) {
      const asUserCalls = [];
      const provider = new JiraWorkItemProvider({
        apiClient: {
          asUser() {
            return {
              requestJira: async (endpoint) => {
                asUserCalls.push(endpoint);
                const visible = String(endpoint).includes('/10001?')
                  ? {
                      id: '10001',
                      key: 'OPS-1',
                      summary: 'Visible active work',
                      statusName: 'In Progress',
                      projectKey: 'OPS',
                    }
                  : String(endpoint).includes('/10002?')
                    ? {
                        id: '10002',
                        key: 'WEB-1',
                        summary: 'Visible removed work',
                        statusName: 'Done',
                        projectKey: 'WEB',
                      }
                    : undefined;
                if (!visible) return { ok: false, status: hiddenStatus };
                return {
                  ok: true,
                  status: 200,
                  json: async () => ({
                    id: visible.id,
                    key: visible.key,
                    fields: {
                      summary: visible.summary,
                      status: { name: visible.statusName },
                      project: { key: visible.projectKey },
                    },
                  }),
                };
              },
            };
          },
        },
        routeBuilder(strings, ...values) {
          return strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');
        },
      });
      const service = createDecisionExportService({
        admission: localAdmission(),
        repository: new ExportRepositoryStub({
          audits,
          active: [activeVisible, activeHidden],
          removed: [removedVisible, removedHidden],
        }),
        workItemProvider: provider,
        now: () => '2026-10-29T14:00:00.000Z',
      });

      const result = await service.exportDecision(request({ decisionId: decision().id }));
      assert.equal(asUserCalls.length, 4);
      results.push(result);
    }

    assert.deepEqual(results[0], results[1]);
    const exported = results[0];
    assert.equal(exported.ok, true);
    assert.equal(exported.data.schemaVersion, 'impactledger.decision-export.v2');
    assert.equal(
      exported.data.workLinks.records.filter((link) => link.availability === 'available').length,
      2,
    );
    assert.equal(
      exported.data.workLinks.records.filter((link) => link.availability === 'unavailable').length,
      2,
    );
    assert.deepEqual(
      exported.data.workLinks.records
        .filter((link) => link.availability === 'available')
        .map((link) => link.jiraWorkItem.key)
        .sort(),
      ['OPS-1', 'WEB-1'],
    );
    assert.equal(
      exported.data.auditHistory.records.filter((event) => event.availability === 'available')
        .length,
      2,
    );
    assert.equal(
      exported.data.auditHistory.records.filter((event) => event.availability === 'unavailable')
        .length,
      2,
    );
    assert.ok(exported.data.scope.excludedCategories.includes('jira-relationship-evidence'));
    assert.doesNotMatch(
      JSON.stringify(exported),
      /SEC-1|SEC-2|10003|10004|worklink_2222|worklink_4444|protected-audit-2|protected-audit-4|403|404/,
    );
  });

  test('reflects permission changes and provider failures on every export request', async () => {
    const repository = new ExportRepositoryStub({ active: [workLink()] });
    let mode = 'visible';
    const provider = {
      async getVisibleWorkItem() {
        if (mode === 'hidden') {
          throw new DecisionError(
            'WORK_ITEM_UNAVAILABLE',
            'The Jira work item is unavailable or not visible to you.',
          );
        }
        if (mode === 'failed') throw new Error('provider transport detail');
        return {
          id: 'secret-issue-id-10001',
          key: 'SECRET-1',
          summary: 'Visible for this request',
          statusName: 'To Do',
          projectKey: 'SECRET',
        };
      },
    };
    const service = createDecisionExportService({
      admission: localAdmission(),
      repository,
      workItemProvider: provider,
      now: () => '2026-10-29T14:00:00.000Z',
    });

    const visible = await service.exportDecision(request({ decisionId: decision().id }));
    mode = 'hidden';
    const hidden = await service.exportDecision(request({ decisionId: decision().id }));
    mode = 'failed';
    const failed = await service.exportDecision(request({ decisionId: decision().id }));

    assert.equal(visible.data.workLinks.records[0].jiraWorkItem.key, 'SECRET-1');
    assert.doesNotMatch(JSON.stringify(hidden), /SECRET-1|secret-issue-id-10001/);
    assert.equal(failed.data.workLinks.records[0].availability, 'provider-unavailable');
    assert.doesNotMatch(JSON.stringify(failed), /transport detail/);
  });

  test('is read-only and safely repeatable for the same bounded view', async () => {
    const repository = new ExportRepositoryStub({ audits: [audit(1)] });
    const service = createDecisionExportService({
      admission: localAdmission(),
      repository,
      workItemProvider: new AllowWorkItemProvider(),
      now: () => '2026-10-29T14:00:00.000Z',
    });

    const first = await service.exportDecision(request({ decisionId: decision().id }));
    repository.decisionReads = 0;
    const replay = await service.exportDecision(request({ decisionId: decision().id }));

    assert.deepEqual(replay, first);
  });
});
