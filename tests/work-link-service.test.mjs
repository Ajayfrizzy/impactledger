import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DecisionError } from '../src/decisions/errors.mjs';
import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';

const emptyCommitmentInventory = {
  async listDecisionCommitmentCandidates() {
    return { values: [] };
  },
  async listDecisionCommitmentAuditCandidates() {
    return { values: [] };
  },
  async listDecisionCommitmentReceiptCandidates() {
    return { values: [] };
  },
  async listCommitmentParticipantCandidates() {
    return { values: [] };
  },
};

const ACTOR = 'account-owner';
const OTHER_ACTOR = 'account-other';
const INSTALLATION = 'installation-one';
const OTHER_INSTALLATION = 'installation-two';
const CREATE_DECISION_REQUEST = '11111111-1111-4111-8111-111111111111';
const CREATE_LINK_REQUEST = '22222222-2222-4222-8222-222222222222';
const REMOVE_LINK_REQUEST = '33333333-3333-4333-8333-333333333333';

function request(payload, accountId = ACTOR, installationId = INSTALLATION) {
  return { payload, context: { accountId, installationId } };
}

class StubWorkItemProvider {
  constructor() {
    this.error = undefined;
    this.calls = [];
    this.relationshipValues = undefined;
  }

  async getVisibleWorkItem(reference) {
    this.calls.push(reference);
    if (this.error) throw this.error;
    return {
      id: '10001',
      key: 'IMP-1',
      summary: 'Ship the decision register',
      statusName: 'In Progress',
      projectKey: 'IMP',
    };
  }

  async listVisibleRelationships(reference) {
    const source = await this.getVisibleWorkItem(reference);
    return {
      source,
      values: this.relationshipValues ?? [
        {
          id: '90001',
          end: 'outward',
          typeId: '10000',
          typeName: 'Blocks',
          label: 'blocks',
          availability: 'available',
          target: {
            id: '10002',
            key: 'IMP-2',
            summary: 'Dependent work',
            statusName: 'To Do',
            projectKey: 'IMP',
          },
        },
      ],
      nextCursor: undefined,
      partial: false,
      limitations: [],
    };
  }
}

async function fixture() {
  const repository = new InMemoryDecisionRepository();
  const provider = new StubWorkItemProvider();
  let tick = 0;
  const now = () => `2026-10-29T12:00:${String(tick++).padStart(2, '0')}.000Z`;
  const decisionService = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now,
  });
  const workLinkService = createWorkLinkService({
    admission: localAdmission(),
    repository,
    workItemProvider: provider,
    now,
  });
  const created = await decisionService.createDecision(
    request({
      title: 'Adopt durable work links',
      description: 'Associate decisions with Jira work items.',
      rationale: 'Evidence needs stable, permission-safe seeds.',
      clientRequestId: CREATE_DECISION_REQUEST,
    }),
  );
  assert.equal(created.ok, true);
  return {
    repository,
    provider,
    decisionService,
    workLinkService,
    decision: created.data.decision,
  };
}

function createLinkPayload(decisionId, overrides = {}) {
  return {
    decisionId,
    jiraIssue: 'IMP-1',
    relationshipIntent: 'implements',
    clientRequestId: CREATE_LINK_REQUEST,
    ...overrides,
  };
}

async function workLinkPersistenceState(repository, decisionId) {
  const [decision, auditEvents, activeLinks, removedLinks, reservedMutations, completedMutations] =
    await Promise.all([
      repository.getDecision(INSTALLATION, decisionId),
      repository.listAuditEvents(INSTALLATION, decisionId, { limit: 50 }),
      repository.listWorkLinks(INSTALLATION, {
        decisionId,
        status: 'active',
        limit: 50,
      }),
      repository.listWorkLinks(INSTALLATION, {
        decisionId,
        status: 'removed',
        limit: 50,
      }),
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
    activeLinks: activeLinks.values,
    removedLinks: removedLinks.values,
    reservedMutations: reservedMutations.values,
    completedMutations: completedMutations.values,
  };
}

describe('Decision work-link service (simulated Forge behavior)', () => {
  test('creates a permission-checked explicit link with deterministic evidence', async () => {
    const { workLinkService, decision } = await fixture();

    const result = await workLinkService.createWorkLink(
      request(createLinkPayload(decision.id, { actorAccountId: 'untrusted' })),
    );

    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');

    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    assert.equal(created.data.link.creatorAccountId, ACTOR);
    assert.equal(created.data.link.relationshipIntent, 'implements');
    assert.equal(created.data.link.status, 'active');
    assert.equal(created.data.workItem.summary, 'Ship the decision register');
    assert.equal(created.data.evidence.evidenceClass, 'explicit-link');
    assert.equal(created.data.evidence.requiresConfirmation, false);
  });

  test('rejects owner-only mutations by a non-owner', async () => {
    const { repository, provider, workLinkService, decision } = await fixture();
    const beforeCreate = await workLinkPersistenceState(repository, decision.id);
    const createDenied = await workLinkService.createWorkLink(
      request(createLinkPayload(decision.id), OTHER_ACTOR),
    );

    assert.equal(createDenied.ok, false);
    assert.equal(createDenied.error.code, 'FORBIDDEN');
    assert.deepEqual(await workLinkPersistenceState(repository, decision.id), beforeCreate);
    assert.deepEqual(provider.calls, []);

    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    const beforeRemove = await workLinkPersistenceState(repository, decision.id);
    const jiraReadsBeforeRemove = provider.calls.length;
    const removeDenied = await workLinkService.removeWorkLink(
      request(
        {
          decisionId: decision.id,
          workLinkId: created.data.link.id,
          expectedVersion: 1,
          clientRequestId: REMOVE_LINK_REQUEST,
        },
        OTHER_ACTOR,
      ),
    );
    assert.equal(removeDenied.ok, false);
    assert.equal(removeDenied.error.code, 'FORBIDDEN');
    assert.deepEqual(await workLinkPersistenceState(repository, decision.id), beforeRemove);
    assert.equal(provider.calls.length, jiraReadsBeforeRemove);
  });

  test('rejects removed-link reactivation by a non-owner without creating state', async () => {
    const { repository, provider, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    const removed = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: created.data.link.version,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    assert.equal(removed.ok, true);

    const before = await workLinkPersistenceState(repository, decision.id);
    const jiraReadsBefore = provider.calls.length;
    const denied = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          relationshipIntent: 'depends-on',
          clientRequestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        }),
        OTHER_ACTOR,
      ),
    );

    assert.equal(denied.ok, false);
    assert.equal(denied.error.code, 'FORBIDDEN');
    assert.deepEqual(await workLinkPersistenceState(repository, decision.id), before);
    assert.equal(provider.calls.length, jiraReadsBefore);
  });

  test('preserves installation isolation for decision and link reads', async () => {
    const { workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);

    const list = await workLinkService.listWorkLinks(
      request({ decisionId: decision.id }, ACTOR, OTHER_INSTALLATION),
    );
    assert.equal(list.ok, false);
    assert.equal(list.error.code, 'NOT_FOUND');
  });

  test('returns one neutral create response for forbidden and missing Jira items', async () => {
    const results = [];
    for (const simulatedStatus of [403, 404]) {
      const { provider, workLinkService, decision } = await fixture();
      provider.error = new DecisionError(
        'WORK_ITEM_UNAVAILABLE',
        'The Jira work item is unavailable or not visible to you.',
      );
      const result = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
      results.push({ simulatedStatus, publicResult: result });
    }

    assert.deepEqual(results[0].publicResult, results[1].publicResult);
    assert.deepEqual(results[0].publicResult, {
      ok: false,
      error: {
        code: 'WORK_ITEM_UNAVAILABLE',
        message: 'The Jira work item is unavailable or not visible to you.',
      },
    });
  });

  test('suppresses stored identifiers and protected metadata after permission loss', async () => {
    const { provider, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    provider.error = new DecisionError(
      'WORK_ITEM_UNAVAILABLE',
      'The Jira work item is unavailable or not visible to you.',
    );

    const page = await workLinkService.listWorkLinks(request({ decisionId: decision.id }));
    assert.equal(page.ok, true);
    assert.equal(page.data.values[0].workItem.availability, 'unavailable');
    assert.equal(page.data.values[0].workItem.key, undefined);
    assert.equal(page.data.values[0].workItem.summary, undefined);
    assert.equal(page.data.values[0].link.jiraIssueId, undefined);
    assert.equal(page.data.values[0].evidence.objectRef.id, undefined);
  });

  test('rejects duplicate active links even when references normalize to the same issue', async () => {
    const { workLinkService, decision } = await fixture();
    const first = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const second = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          jiraIssue: '10001',
          relationshipIntent: 'affected-by',
          clientRequestId: '44444444-4444-4444-8444-444444444444',
        }),
      ),
    );

    assert.equal(first.ok, true);
    assert.equal(second.ok, false);
    assert.equal(second.error.code, 'WORK_LINK_ALREADY_EXISTS');
  });

  test('returns the original durable result for historical idempotent retries', async () => {
    const { workLinkService, decision } = await fixture();
    const input = createLinkPayload(decision.id);
    const created = await workLinkService.createWorkLink(request(input));
    assert.equal(created.ok, true);
    const removed = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: created.data.link.version,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    assert.equal(removed.ok, true);

    const replay = await workLinkService.createWorkLink(request(input));
    assert.equal(replay.ok, true);
    assert.equal(replay.data.duplicate, true);
    assert.equal(replay.data.link.status, 'active');
    assert.equal(replay.data.link.version, 1);
  });

  test('retrieves link detail and reactivates a removed deterministic link', async () => {
    const { workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    const detail = await workLinkService.getWorkLink(
      request({ decisionId: decision.id, workLinkId: created.data.link.id }),
    );
    assert.equal(detail.ok, true);
    assert.equal(detail.data.workItem.key, 'IMP-1');

    const removed = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 1,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    assert.equal(removed.ok, true);
    const reactivated = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          relationshipIntent: 'depends-on',
          clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        }),
      ),
    );
    assert.equal(reactivated.ok, true);
    assert.equal(reactivated.data.link.id, created.data.link.id);
    assert.equal(reactivated.data.link.version, 3);
    assert.equal(reactivated.data.link.relationshipIntent, 'depends-on');
  });

  test('rejects request ID reuse with changed content', async () => {
    const { workLinkService, decision } = await fixture();
    await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const conflict = await workLinkService.createWorkLink(
      request(createLinkPayload(decision.id, { relationshipIntent: 'depends-on' })),
    );

    assert.equal(conflict.ok, false);
    assert.equal(conflict.error.code, 'IDEMPOTENCY_CONFLICT');
  });

  test('resumes a reserved creation after a simulated transaction failure', async () => {
    const { repository, workLinkService, decision } = await fixture();
    repository.failNextTransaction = true;
    const input = createLinkPayload(decision.id);
    const failed = await workLinkService.createWorkLink(request(input));
    assert.equal(failed.ok, false);
    assert.equal(failed.error.code, 'INTERNAL_ERROR');

    const retry = await workLinkService.createWorkLink(request(input));
    assert.equal(retry.ok, true);
    assert.equal(retry.data.link.status, 'active');
  });

  test('recovers an equivalent request after interruption at the work-link reservation boundary', async () => {
    const { repository, workLinkService, decision } = await fixture();
    repository.interruptAfterWorkLinkReservation = true;
    const failed = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(failed.ok, false);

    const recovered = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          clientRequestId: '12121212-1212-4212-8212-121212121212',
        }),
      ),
    );
    assert.equal(recovered.ok, true);
    assert.equal(recovered.data.duplicate, true);
    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.equal(
      audit.values.filter((event) => event.action === 'decision.work-link.created').length,
      1,
    );
  });

  test('recovers both receipts when interruption occurs before link reservation', async () => {
    const { repository, workLinkService, decision } = await fixture();
    repository.interruptAfterMutationReservation = true;
    const original = createLinkPayload(decision.id);
    const failed = await workLinkService.createWorkLink(request(original));
    assert.equal(failed.ok, false);

    const replacement = await workLinkService.createWorkLink(
      request({
        ...original,
        clientRequestId: '13131313-1313-4313-8313-131313131313',
      }),
    );
    assert.equal(replacement.ok, true);
    const replay = await workLinkService.createWorkLink(request(original));
    assert.equal(replay.ok, true);
    assert.equal(replay.data.duplicate, true);
  });

  test('returns observed Jira evidence with provenance and no causation claim', async () => {
    const { workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const page = await workLinkService.listRelationshipEvidence(
      request({ decisionId: decision.id, workLinkId: created.data.link.id, limit: 10 }),
    );

    assert.equal(page.ok, true);
    assert.equal(page.data.values[0].relationship.direction, 'outward');
    assert.equal(page.data.values[0].evidence.source, 'jira-rest');
    assert.deepEqual(page.data.coverage, {
      processingState: 'complete',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    });
    assert.match(page.data.values[0].evidence.explanation, /does not establish/);
    assert.equal(page.data.values[0].evidence.provenance.explicitWorkLinkId, created.data.link.id);
  });

  test('preserves viewer-scoped coverage across the provider and resolver boundary', async () => {
    const { repository, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const responses = [
      {
        ok: true,
        status: 200,
        json: async () => ({
          id: '10001',
          key: 'IMP-1',
          fields: {
            summary: 'Visible source',
            status: { name: 'In Progress' },
            project: { key: 'IMP' },
            // This is the complete collection returned for this viewer. The provider cannot infer
            // whether Jira omitted a relationship that this viewer is not allowed to discover.
            issuelinks: [],
          },
        }),
      },
    ];
    const provider = new JiraWorkItemProvider({
      apiClient: {
        asUser() {
          return { requestJira: async () => responses.shift() };
        },
      },
      routeBuilder(strings, ...values) {
        return strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');
      },
    });
    const service = createWorkLinkService({
      admission: localAdmission(),
      repository,
      workItemProvider: provider,
      now: () => '2026-11-02T09:00:00.000Z',
    });

    const page = await service.listRelationshipEvidence(
      request({ decisionId: decision.id, workLinkId: created.data.link.id }),
    );
    assert.equal(page.ok, true);
    assert.deepEqual(page.data.values, []);
    assert.equal(page.data.partial, false);
    assert.deepEqual(page.data.coverage, {
      processingState: 'complete',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    });

    const forgedCoverage = await service.listRelationshipEvidence(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        coverage: { processingState: 'complete', globalCoverage: 'complete' },
      }),
    );
    assert.equal(forgedCoverage.ok, false);
    assert.equal(forgedCoverage.error.code, 'VALIDATION_ERROR');
  });

  for (const availability of ['unavailable', 'provider-unavailable']) {
    test(`serializes only a neutral partial state for ${availability} relationship targets`, async () => {
      const { provider, workLinkService, decision } = await fixture();
      const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
      provider.relationshipValues = [
        {
          id: 'protected-relationship-90001',
          end: 'outward',
          typeId: 'protected-type-10000',
          typeName: 'Privileged dependency',
          label: 'privately blocks',
          targetId: '10099',
          target: { id: '10099', key: 'SECRET-99', summary: 'Restricted initiative' },
          availability,
        },
      ];

      const result = await workLinkService.listRelationshipEvidence(
        request({ decisionId: decision.id, workLinkId: created.data.link.id }),
      );
      assert.equal(result.ok, true);
      assert.deepEqual(result.data.values, []);
      assert.equal(result.data.partial, true);
      assert.deepEqual(result.data.coverage, {
        processingState: 'partial',
        visibilityCoverage: 'current-viewer',
        globalCoverage: 'not-verifiable',
      });
      assert.deepEqual(result.data.limitations, ['one-or-more-related-items-unavailable']);
      assert.doesNotMatch(
        JSON.stringify(result),
        /protected|Privileged|privately|outward|10099|SECRET-99|Restricted initiative/,
      );
    });
  }

  test('reflects source permission revocation on every evidence read', async () => {
    const { provider, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    provider.error = new DecisionError(
      'WORK_ITEM_UNAVAILABLE',
      'The Jira work item is unavailable or not visible to you.',
    );

    const result = await workLinkService.listRelationshipEvidence(
      request({ decisionId: decision.id, workLinkId: created.data.link.id }),
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'WORK_ITEM_UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(result), /IMP-1|10001|Ship the decision register/);
  });

  test('coalesces equivalent concurrent creates into one link and one duplicate replay', async () => {
    const { workLinkService, decision } = await fixture();
    const [first, second] = await Promise.all([
      workLinkService.createWorkLink(request(createLinkPayload(decision.id))),
      workLinkService.createWorkLink(
        request(
          createLinkPayload(decision.id, {
            clientRequestId: '55555555-5555-4555-8555-555555555555',
          }),
        ),
      ),
    ]);

    assert.equal([first, second].filter((result) => result.ok).length, 2);
    assert.equal([first, second].filter((result) => result.data.duplicate).length, 1);
    assert.equal(first.data.link.id, second.data.link.id);
  });

  test('enforces optimistic concurrency on removal', async () => {
    const { workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);

    const result = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 99,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'CONFLICT');
  });

  test('commits link lifecycle audit events with the link mutation', async () => {
    const { repository, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 1,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );

    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.deepEqual(
      audit.values.map((event) => event.action),
      ['decision.work-link.removed', 'decision.work-link.created', 'decision.created'],
    );
    assert.equal(audit.values[0].workLinkId, created.data.link.id);
  });

  test('freezes link creation and removal while deletion review is pending', async () => {
    const { decisionService, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const deletion = await decisionService.requestDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        clientRequestId: '68686868-6868-4868-8868-686868686868',
      }),
    );
    const removal = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 1,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    const anotherLink = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          jiraIssue: 'IMP-2',
          clientRequestId: '69696969-6969-4969-8969-696969696969',
        }),
      ),
    );

    assert.equal(deletion.ok, true);
    assert.equal(removal.error.code, 'DELETION_PENDING');
    assert.equal(anotherLink.error.code, 'DELETION_PENDING');
    const links = await workLinkService.listWorkLinks(request({ decisionId: decision.id }));
    assert.equal(links.data.values.length, 1);
    assert.equal(links.data.values[0].link.status, 'active');
  });

  test('orders a concurrent create after deletion and leaves no partial commit', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    let deletion;
    repository.beforeWorkLinkTransaction = async () => {
      deletion = await decisionService.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '70707070-7070-4070-8070-707070707070',
        }),
      );
    };

    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));

    assert.equal(deletion.ok, true);
    assert.equal(created.ok, false);
    assert.equal(created.error.code, 'DELETION_PENDING');
    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.equal(
      audit.values.filter((event) => event.action === 'decision.work-link.created').length,
      0,
    );
    const reserved = await repository.listMutations(INSTALLATION, {
      decisionId: decision.id,
      state: 'reserved',
      limit: 50,
    });
    assert.equal(reserved.values.length, 1);

    const planner = createLifecyclePlanner({
      admission: localAdmission(),
      repository,
      commitmentInventory: emptyCommitmentInventory,
      installationAuthorizer: { requireInstallationAdmin: async () => undefined },
    });
    const plan = await planner.planDecisionDeletion({
      installationKey: INSTALLATION,
      actorAccountId: 'trusted-admin',
      targetDecisionId: decision.id,
    });
    assert.equal(plan.safeToDelete, false);
    assert.ok(plan.blockers.includes('reserved-mutations'));
  });

  test('allows a create ordered before deletion and reports the active-link blocker', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const deletion = await decisionService.requestDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        clientRequestId: '71717171-7171-4171-8171-717171717171',
      }),
    );
    assert.equal(created.ok, true);
    assert.equal(deletion.ok, true);

    const planner = createLifecyclePlanner({
      admission: localAdmission(),
      repository,
      commitmentInventory: emptyCommitmentInventory,
      installationAuthorizer: { requireInstallationAdmin: async () => undefined },
    });
    const plan = await planner.planDecisionDeletion({
      installationKey: INSTALLATION,
      actorAccountId: 'trusted-admin',
      targetDecisionId: decision.id,
    });
    assert.equal(plan.safeToDelete, false);
    assert.ok(plan.blockers.includes('active-work-links'));
  });

  test('orders concurrent removal after deletion without audit or receipt completion', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    repository.beforeWorkLinkTransaction = () =>
      decisionService.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '72727272-7272-4272-8272-727272727272',
        }),
      );

    const removal = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 1,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );

    assert.equal(removal.error.code, 'DELETION_PENDING');
    const active = await repository.getWorkLink(INSTALLATION, created.data.link.id);
    assert.equal(active.status, 'active');
    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.equal(
      audit.values.filter((event) => event.action === 'decision.work-link.removed').length,
      0,
    );
  });

  test('orders concurrent reactivation after deletion without changing the removed link', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    const removed = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: 1,
        clientRequestId: REMOVE_LINK_REQUEST,
      }),
    );
    assert.equal(removed.ok, true);
    repository.beforeWorkLinkTransaction = () =>
      decisionService.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '73737373-7373-4373-8373-737373737373',
        }),
      );

    const reactivated = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          clientRequestId: '74747474-7474-4474-8474-747474747474',
        }),
      ),
    );

    assert.equal(reactivated.error.code, 'DELETION_PENDING');
    const current = await repository.getWorkLink(INSTALLATION, created.data.link.id);
    assert.equal(current.status, 'removed');
    assert.equal(current.version, 2);
  });

  test('fails equivalent reservation recovery closed when deletion wins the commit order', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    repository.interruptAfterWorkLinkReservation = true;
    const interrupted = await workLinkService.createWorkLink(
      request(createLinkPayload(decision.id)),
    );
    assert.equal(interrupted.ok, false);
    repository.beforeWorkLinkTransaction = () =>
      decisionService.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '75757575-7575-4575-8575-757575757575',
        }),
      );

    const recovery = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          clientRequestId: '76767676-7676-4676-8676-767676767676',
        }),
      ),
    );

    assert.equal(recovery.error.code, 'DELETION_PENDING');
    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.equal(
      audit.values.filter((event) => event.action === 'decision.work-link.created').length,
      0,
    );
    const reserved = await repository.listMutations(INSTALLATION, {
      decisionId: decision.id,
      state: 'reserved',
      limit: 50,
    });
    assert.equal(reserved.values.length, 2);
  });

  test('does not complete a new equivalent receipt after deletion wins', async () => {
    const { repository, decisionService, workLinkService, decision } = await fixture();
    const created = await workLinkService.createWorkLink(request(createLinkPayload(decision.id)));
    assert.equal(created.ok, true);
    repository.beforeWorkLinkTransaction = () =>
      decisionService.requestDecisionDeletion(
        request({
          decisionId: decision.id,
          expectedVersion: 1,
          clientRequestId: '77777777-7777-4777-8777-777777777771',
        }),
      );

    const equivalent = await workLinkService.createWorkLink(
      request(
        createLinkPayload(decision.id, {
          clientRequestId: '77777777-7777-4777-8777-777777777772',
        }),
      ),
    );

    assert.equal(equivalent.error.code, 'DELETION_PENDING');
    const reserved = await repository.listMutations(INSTALLATION, {
      decisionId: decision.id,
      state: 'reserved',
      limit: 50,
    });
    assert.equal(reserved.values.length, 1);
    const audit = await repository.listAuditEvents(INSTALLATION, decision.id, { limit: 50 });
    assert.equal(
      audit.values.filter((event) => event.action === 'decision.work-link.created').length,
      1,
    );
  });

  test('replays completed history while frozen and resumes mutations after cancellation', async () => {
    const { decisionService, workLinkService, decision } = await fixture();
    const input = createLinkPayload(decision.id);
    const created = await workLinkService.createWorkLink(request(input));
    const deletion = await decisionService.requestDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: 1,
        clientRequestId: '77777777-7777-4777-8777-777777777770',
      }),
    );

    const replay = await workLinkService.createWorkLink(request(input));
    assert.equal(replay.ok, true);
    assert.equal(replay.data.duplicate, true);
    const cancelled = await decisionService.cancelDecisionDeletion(
      request({
        decisionId: decision.id,
        expectedVersion: deletion.data.decision.version,
        clientRequestId: '78787878-7878-4878-8878-787878787878',
      }),
    );
    assert.equal(cancelled.ok, true);
    const removed = await workLinkService.removeWorkLink(
      request({
        decisionId: decision.id,
        workLinkId: created.data.link.id,
        expectedVersion: created.data.link.version,
        clientRequestId: '79797979-7979-4979-8979-797979797979',
      }),
    );
    assert.equal(removed.ok, true);
  });

  test('paginates filtered active links without returning removed records', async () => {
    const { provider, workLinkService, decision } = await fixture();
    const requestIds = [
      '77777777-7777-4777-8777-777777777777',
      '88888888-8888-4888-8888-888888888888',
      '99999999-9999-4999-8999-999999999999',
    ];
    for (let index = 1; index <= 3; index += 1) {
      provider.getVisibleWorkItem = async () => ({
        id: String(10000 + index),
        key: `IMP-${index}`,
        summary: `Work item ${index}`,
        statusName: 'To Do',
        projectKey: 'IMP',
      });
      const created = await workLinkService.createWorkLink(
        request(
          createLinkPayload(decision.id, {
            jiraIssue: `IMP-${index}`,
            clientRequestId: requestIds[index - 1],
          }),
        ),
      );
      assert.equal(created.ok, true);
      if (index === 2) {
        await workLinkService.removeWorkLink(
          request({
            decisionId: decision.id,
            workLinkId: created.data.link.id,
            expectedVersion: 1,
            clientRequestId: '66666666-6666-4666-8666-666666666666',
          }),
        );
      }
    }

    const first = await workLinkService.listWorkLinks(
      request({ decisionId: decision.id, limit: 1 }),
    );
    const second = await workLinkService.listWorkLinks(
      request({ decisionId: decision.id, limit: 1, cursor: first.data.nextCursor }),
    );
    assert.equal(first.ok, true);
    assert.equal(first.data.values.length, 1);
    assert.equal(second.data.values.length, 1);
    assert.equal(second.data.nextCursor, undefined);
  });
});
