import { createNegotiationService } from '../../src/negotiation/service.mjs';
import assert from 'node:assert/strict';
import { FakeStorage } from './fake-storage.mjs';
import { localAdmission } from './local-admission.mjs';
import {
  ForgeDecisionRepository,
  WORK_LINK_ENTITY,
} from '../../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../../src/decisions/service.mjs';
import { ForgeChangeRepository } from '../../src/changes/service.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { ForgeCommitmentLifecycleRepository } from '../../src/commitments/lifecycle-repository.mjs';
import { createCommitmentService, participantId } from '../../src/commitments/service.mjs';
import { createCommitmentLifecycleService } from '../../src/commitments/lifecycle-service.mjs';
import {
  COMMITMENT_ENTITIES,
  COMMITMENT_ENTITY,
  PARTICIPANT_ENTITY,
} from '../../src/commitments/schema.mjs';
import { CASE_ENTITIES, CASE } from '../../src/cases/schema.mjs';
import { ForgeCaseRepository } from '../../src/cases/repository.mjs';
import { createCaseService } from '../../src/cases/service.mjs';
import { hash } from '../../src/cases/records.mjs';
export const cloud = '11111111-1111-4111-8111-111111111111';
export const ok = (r) => {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.data;
};
export async function caseHarness({ installationId = 'installation-a' } = {}) {
  const storage = new FakeStorage();
  for (const e of [...COMMITMENT_ENTITIES, ...CASE_ENTITIES])
    storage.entities.set(e.name, new Map());
  const decisions = new ForgeDecisionRepository({ storage }),
    changes = new ForgeChangeRepository({ storage });
  const admission = localAdmission(),
    now = () => '2026-11-29T12:00:00.000Z';
  let sequence = 0;
  const uuid = () => `${(++sequence).toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`;
  const request = (payload, actor = 'manager') => ({
    context: { accountId: actor, installationId, cloudId: cloud },
    payload,
  });
  const decisionService = createDecisionService({
    admission,
    repository: decisions,
    now,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const parent = ok(
    await decisionService.createDecision(
      request({
        clientRequestId: uuid(),
        title: 'Fictional credential migration',
        description: 'Authored original decision',
        rationale: 'Reduce risk',
      }),
    ),
  ).decision;
  const changeId = [...storage.entities.get('impactledger-decision-change').keys()][0];
  const linkId = `worklink_${'a'.repeat(32)}`;
  storage.entities
    .get(WORK_LINK_ENTITY)
    .set(linkId, { decisionId: parent.id, jiraIssueId: '1', version: 1, status: 'active' });
  const providerCalls = [];
  const provider = {
    jiraSource: async (id, ledger) => {
      ledger.jiraCalls++;
      providerCalls.push(['jira', id]);
      return {
        id,
        key: `API-${id}`,
        summary: 'Authorized current issue',
        projectId: '10',
        projectKey: 'API',
        projectName: 'Gateway',
        updatedAt: now(),
        relationships: [
          {
            id: '2',
            direction: 'outward',
            typeId: '10000',
            relationshipId: '100',
            type: 'Blocks',
            label: 'blocks',
          },
          {
            id: '2',
            direction: 'outward',
            typeId: '10001',
            relationshipId: '101',
            type: 'Relates',
            label: 'relates',
          },
        ],
      };
    },
    query: async (kind, source, site, ledger) => {
      ledger.graphCalls++;
      ledger.rawNodes++;
      ledger.graphBytes += 100;
      providerCalls.push([kind, source]);
      return {
        coverage: 'observed',
        nodes: [
          kind === 'goals'
            ? {
                id: `ari:cloud:townsquare:${site}:goal/safer-tokens`,
                type: 'AtlassianGoal',
                label: 'Visible goal',
              }
            : kind === 'teams'
              ? {
                  id: 'ari:cloud:identity::team/security',
                  type: 'AtlassianTeam',
                  label: 'Visible team',
                }
              : {
                  id: `ari:cloud:jira:${site}:project/20`,
                  type: 'JiraSpace',
                  label: 'Visible project',
                },
        ],
      };
    },
  };
  const transactionLedgers = [],
    resourceLedgers = [];
  const repository = new ForgeCaseRepository({
    storage,
    onTransaction: (v) => transactionLedgers.push(v),
  });
  const negotiationLedgers = [];
  const negotiation = createNegotiationService({
    onLedger: (v) => negotiationLedgers.push(v),
    admission,
    repository,
    decisions,
    lifecycleRepository: new ForgeCommitmentLifecycleRepository({ storage }),
    now,
  });
  const service = createCaseService({
    negotiation,
    admission,
    repository,
    decisions,
    changes,
    provider,
    now,
    onLedger: (v) => resourceLedgers.push(v),
  });
  const candidate = (kind = 'issue-relationship') => ({
    schemaVersion: 'impactledger.resolution-candidate.v2',
    decisionId: parent.id,
    decisionVersion: 1,
    changeId,
    generation: hash('generation'),
    edgeId: hash('edge'),
    pathId: hash('path'),
    evidenceRef:
      kind === 'issue-relationship'
        ? {
            provider: 'jira-rest',
            kind,
            workLinkId: linkId,
            sourceId: '1',
            targetId: '2',
            direction: 'outward',
            relationshipType: '10000',
            relationshipId: '100',
          }
        : kind === 'explicit-link'
          ? { provider: 'jira-rest', kind, workLinkId: linkId, sourceId: parent.id, targetId: '1' }
          : {
              provider: 'teamwork-graph',
              kind,
              workLinkId: linkId,
              sourceId:
                kind === 'issue-goal'
                  ? `ari:cloud:jira:${cloud}:issue/1`
                  : kind === 'space-team'
                    ? `ari:cloud:jira:${cloud}:project/10`
                    : 'ari:cloud:identity::team/security',
              targetId:
                kind === 'issue-goal'
                  ? `ari:cloud:townsquare:${cloud}:goal/safer-tokens`
                  : kind === 'space-team'
                    ? 'ari:cloud:identity::team/security'
                    : `ari:cloud:jira:${cloud}:project/20`,
              queryContractVersion: 1,
              ...(kind === 'team-space'
                ? { firstHopTeamId: 'ari:cloud:identity::team/security' }
                : {}),
            },
  });
  const createRequest = (patch = {}) =>
    request({
      decisionId: parent.id,
      expectedDecisionVersion: 1,
      clientRequestId: uuid(),
      candidate: candidate(),
      title: 'Assess service migration',
      description: 'I assess that consumer coordination is required.',
      proposedResolution: 'Validate and independently review the migration.',
      ...patch,
    });
  const create = async (patch = {}) =>
    ok(await service.createImpactCase(createRequest(patch))).case;
  const current = (id) => ({ ...storage.entities.get(CASE).get(id), id });
  const actRequest = (id, action, patch = {}, actor = 'manager') =>
    request(
      {
        decisionId: parent.id,
        expectedDecisionVersion: 1,
        caseId: id,
        expectedVersion: current(id).version,
        clientRequestId: uuid(),
        action,
        ...patch,
      },
      actor,
    );
  const act = (id, action, patch = {}, actor = 'manager') =>
    service.actImpactCase(actRequest(id, action, patch, actor));
  const commitmentsRepository = new ForgeCommitmentRepository({ storage });
  const commitments = createCommitmentService({
    admission,
    repository: commitmentsRepository,
    decisions,
    now,
  });
  const lifecycle = createCommitmentLifecycleService({
    admission,
    repository: new ForgeCommitmentLifecycleRepository({ storage }),
    decisions,
    now,
  });
  const newChild = async (parentId = parent.id, title = 'Verify migration') =>
    ok(
      await commitments.createDecisionCommitment(
        request({
          decisionId: parentId,
          expectedDecisionVersion: 1,
          clientRequestId: uuid(),
          title,
          assigneeAccountId: 'manager',
        }),
      ),
    ).commitment;
  const child = (id) => storage.entities.get(COMMITMENT_ENTITY).get(id);
  const childAct = (id, action, actor = 'manager', patch = {}) => {
    const c = child(id),
      role = ['accept-completion', 'reject-completion'].includes(action) ? 'reviewer' : 'assignee';
    const p = storage.entities.get(PARTICIPANT_ENTITY).get(participantId(id, actor, role));
    return lifecycle.actOnDecisionCommitment(
      request(
        {
          decisionId: c.decisionId,
          expectedDecisionVersion: 1,
          commitmentId: id,
          expectedVersion: c.version,
          clientRequestId: uuid(),
          action,
          ...(['accept', 'submit'].includes(action) || actor !== 'manager'
            ? {
                expectedParticipationVersion: p?.version ?? 0,
                expectedConsentCycle: p?.consentCycle ?? 0,
              }
            : {}),
          ...patch,
        },
        actor,
      ),
    );
  };
  const linkRequest = (caseId, childId) =>
    request({
      decisionId: parent.id,
      expectedDecisionVersion: 1,
      caseId,
      expectedVersion: current(caseId).version,
      clientRequestId: uuid(),
      commitmentId: childId,
      expectedCommitmentVersion: child(childId).version,
    });
  const consent = async (id, actor = 'manager') => {
    let c = current(id),
      p = c.participants.find((p) => p.accountId === actor);
    if (!p || p.required !== true) {
      ok(
        await act(
          id,
          'nominate',
          {
            participantAccountId: actor,
            expectedParticipantVersion: p?.version ?? 0,
            required: true,
            reason: 'Manager explicitly requires this participant',
          },
          'manager',
        ),
      );
      c = current(id);
      p = c.participants.find((p) => p.accountId === actor);
    }
    ok(
      await act(
        id,
        'accept-responsibility',
        { expectedParticipantVersion: p.version, consentGeneration: c.consentGeneration },
        actor,
      ),
    );
  };
  const fulfill = async (childId, evidenceWorkLinkId) => {
    ok(await childAct(childId, 'accept'));
    ok(
      await childAct(childId, 'submit', 'manager', {
        completionNote: 'Implemented migration and submitted for independent review.',
        ...(evidenceWorkLinkId ? { evidenceWorkLinkId } : {}),
      }),
    );
    for (const [action, actor] of [
      ['offer', 'reviewer'],
      ['confirm', 'manager'],
      ['accept-review', 'reviewer'],
    ]) {
      const participant = storage.entities
        .get(PARTICIPANT_ENTITY)
        .get(participantId(childId, 'reviewer', 'reviewer'));
      ok(
        await lifecycle.manageCommitmentParticipation(
          request(
            {
              decisionId: child(childId).decisionId,
              expectedDecisionVersion: 1,
              commitmentId: childId,
              expectedVersion: child(childId).version,
              clientRequestId: uuid(),
              role: 'reviewer',
              action,
              expectedParticipationVersion: participant?.version ?? 0,
              expectedConsentCycle: participant?.consentCycle ?? 0,
              ...(action === 'confirm' ? { participantAccountId: 'reviewer' } : {}),
            },
            actor,
          ),
        ),
      );
    }
    ok(await childAct(childId, 'accept-completion', 'reviewer'));
    return child(childId);
  };
  return {
    lifecycle,
    negotiationLedgers,
    negotiation,
    decisionService,
    commitments,
    fulfill,
    storage,
    repository,
    decisions,
    changes,
    provider,
    providerCalls,
    service,
    parent,
    request,
    uuid,
    candidate,
    createRequest,
    create,
    current,
    actRequest,
    act,
    transactionLedgers,
    resourceLedgers,
    newChild,
    child,
    childAct,
    linkRequest,
    consent,
    admission,
    now,
  };
}
