import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { DecisionError, toResolverResult } from '../decisions/errors.mjs';
import {
  mutationFingerprint,
  mutationRecord,
  payload,
  requireActiveDecisionLifecycle,
  requireMutationAccess,
  stableId,
  trustedContext,
} from '../decisions/service.mjs';
import {
  cursor,
  decisionId,
  expectedVersion,
  pageLimit,
  rejectUnknownFields,
  requestId,
} from '../decisions/validation.mjs';
import { explicitLinkEvidence, observedJiraRelationshipEvidence } from './evidence.mjs';
import { evidenceCoverage } from './evidence-coverage.mjs';
import { jiraIssueReference, relationshipIntent, workLinkId } from './validation.mjs';

function publicLink(link) {
  const safe = { ...link };
  delete safe.jiraIssueId;
  delete safe.jiraIssueKey;
  delete safe.reservationFingerprint;
  delete safe.reservationMutationId;
  delete safe.reservationActorAccountId;
  delete safe.reservationVersion;
  delete safe.creationFingerprint;
  delete safe.creationActorAccountId;
  return safe;
}

function availabilityFrom(error) {
  if (error instanceof DecisionError && error.code === 'WORK_ITEM_UNAVAILABLE') {
    return 'unavailable';
  }
  return 'provider-unavailable';
}

async function visibleLink(link, workItemProvider, knownWorkItem) {
  let workItem = knownWorkItem;
  let availability = 'available';
  if (!workItem) {
    try {
      workItem = await workItemProvider.getVisibleWorkItem(link.jiraIssueId);
    } catch (error) {
      availability = availabilityFrom(error);
    }
  }

  return {
    link: publicLink(link),
    workItem: {
      availability,
      ...(availability === 'available' ? workItem : {}),
    },
    evidence: explicitLinkEvidence(link, availability, workItem),
  };
}

function workLinkMutation({ actorAccountId, clientRequestId, decisionId, operation, input, now }) {
  return mutationRecord({
    id: stableId('mutation', actorAccountId, clientRequestId),
    fingerprint: mutationFingerprint({ operation, decisionId, ...input }),
    actorAccountId,
    operation,
    decisionId,
    createdAt: now,
  });
}

async function replayCompletedMutation(repository, installationKey, mutation) {
  const existing = await repository.getMutation(installationKey, mutation.id);
  if (!existing) return undefined;
  if (
    existing.fingerprint !== mutation.fingerprint ||
    existing.actorAccountId !== mutation.actorAccountId ||
    existing.operation !== mutation.operation ||
    existing.decisionId !== mutation.decisionId
  ) {
    throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
  }
  return existing.state === 'completed' ? existing.resultWorkLink : undefined;
}

function linkAuditEvent({ link, decisionVersion, action, actorAccountId, occurredAt }) {
  return {
    id: stableId('audit', link.id, String(link.version), action),
    decisionId: link.decisionId,
    workLinkId: link.id,
    action,
    actorAccountId,
    occurredAt,
    decisionVersion,
    workLinkVersion: link.version,
    changes: {
      relationshipIntent: link.relationshipIntent,
      status: link.status,
    },
  };
}

function assertLinkMutationAllowed(decision, actorAccountId) {
  requireMutationAccess(decision, actorAccountId);
  requireActiveDecisionLifecycle(decision);
  if (decision.status === 'archived') {
    throw new DecisionError('FORBIDDEN', 'Archived decisions cannot change work links.');
  }
}

async function requireDecision(repository, installationKey, id) {
  const decision = await repository.getDecision(installationKey, id);
  if (!decision) throw new DecisionError('NOT_FOUND', 'Decision not found.');
  return decision;
}

export function createWorkLinkService({
  admission,
  repository,
  workItemProvider,
  now = () => new Date().toISOString(),
}) {
  [repository, workItemProvider] = protectDependencies('workLink', admission, [
    repository,
    workItemProvider,
  ]);
  if (!workItemProvider) throw new Error('A server-side Jira work-item provider is required.');

  const service = {
    createWorkLink(request) {
      return toResolverResult(async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, [
          'decisionId',
          'jiraIssue',
          'relationshipIntent',
          'clientRequestId',
        ]);
        const id = decisionId(input.decisionId);
        const issueReference = jiraIssueReference(input.jiraIssue);
        const intent = relationshipIntent(input.relationshipIntent);
        const clientRequestId = requestId(input.clientRequestId);
        const decision = await requireDecision(repository, installationKey, id);
        requireMutationAccess(decision, actorAccountId);

        const timestamp = now();
        const mutation = workLinkMutation({
          actorAccountId,
          clientRequestId,
          decisionId: id,
          operation: 'decision.work-link.create',
          input: { issueReference, relationshipIntent: intent },
          now: timestamp,
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) {
          return {
            ...(await visibleLink(replay, workItemProvider)),
            duplicate: true,
          };
        }
        assertLinkMutationAllowed(decision, actorAccountId);

        const visibleWorkItem = await workItemProvider.getVisibleWorkItem(issueReference);
        const linkId = stableId('worklink', id, visibleWorkItem.id);
        const existing = await repository.getWorkLink(installationKey, linkId);
        const equivalentCommittedCreate =
          existing?.status === 'active' &&
          existing.creationFingerprint === mutation.fingerprint &&
          existing.creationActorAccountId === actorAccountId;
        if (existing?.status === 'active' && !equivalentCommittedCreate) {
          throw new DecisionError(
            'WORK_LINK_ALREADY_EXISTS',
            'This Jira work item is already linked to the decision.',
          );
        }

        const link = {
          id: linkId,
          decisionId: id,
          jiraIssueId: visibleWorkItem.id,
          jiraIssueKey: visibleWorkItem.key,
          relationshipIntent: intent,
          creatorAccountId: actorAccountId,
          status: 'active',
          version: existing?.status === 'removed' ? existing.version + 1 : 1,
          createdAt: existing?.createdAt ?? timestamp,
          updatedAt: timestamp,
        };
        const event = linkAuditEvent({
          link,
          decisionVersion: decision.version,
          action: 'decision.work-link.created',
          actorAccountId,
          occurredAt: timestamp,
        });
        const stored =
          existing?.status === 'removed'
            ? await repository.updateWorkLinkWithAudit(
                installationKey,
                link,
                event,
                existing.version,
                mutation,
                { decisionId: decision.id, expectedVersion: decision.version },
              )
            : await repository.createWorkLinkWithAudit(installationKey, link, event, mutation, {
                decisionId: decision.id,
                expectedVersion: decision.version,
              });
        return {
          ...(await visibleLink(stored.workLink, workItemProvider, visibleWorkItem)),
          duplicate: stored.duplicate,
        };
      });
    },

    listWorkLinks(request) {
      return toResolverResult(async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'status', 'cursor', 'limit']);
        const id = decisionId(input.decisionId);
        await requireDecision(repository, installationKey, id);
        const status = input.status ?? 'active';
        if (!['active', 'removed'].includes(status)) {
          throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
            fieldErrors: { status: 'Choose active or removed links.' },
          });
        }
        const page = await repository.listWorkLinks(installationKey, {
          decisionId: id,
          status,
          cursor: cursor(input.cursor),
          limit: pageLimit(input.limit),
        });
        return {
          values: await Promise.all(page.values.map((link) => visibleLink(link, workItemProvider))),
          nextCursor: page.nextCursor,
        };
      });
    },

    getWorkLink(request) {
      return toResolverResult(async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'workLinkId']);
        const id = decisionId(input.decisionId);
        const linkId = workLinkId(input.workLinkId);
        await requireDecision(repository, installationKey, id);
        const link = await repository.getWorkLink(installationKey, linkId);
        if (!link || link.decisionId !== id || link.status === 'reserved') {
          throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link not found.');
        }
        return visibleLink(link, workItemProvider);
      });
    },

    listRelationshipEvidence(request) {
      return toResolverResult(async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'workLinkId', 'cursor', 'limit']);
        const id = decisionId(input.decisionId);
        const linkId = workLinkId(input.workLinkId);
        await requireDecision(repository, installationKey, id);
        const link = await repository.getWorkLink(installationKey, linkId);
        if (!link || link.decisionId !== id || link.status !== 'active') {
          throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link not found.');
        }

        const observedAt = now();
        const page = await workItemProvider.listVisibleRelationships(link.jiraIssueId, {
          cursor: cursor(input.cursor),
          limit: Math.min(pageLimit(input.limit), 10),
        });
        const authorizedRelationships = page.values.filter(
          (relationship) => relationship.availability === 'available',
        );
        const hasUnavailableRelationships = authorizedRelationships.length !== page.values.length;
        const partial = page.partial || hasUnavailableRelationships;
        return {
          source: page.source,
          values: authorizedRelationships.map((relationship) => ({
            evidence: observedJiraRelationshipEvidence({
              decisionId: id,
              workLink: link,
              sourceWorkItem: page.source,
              relationship,
              observedAt,
            }),
            relationship: {
              direction: relationship.end,
              label: relationship.label,
              typeName: relationship.typeName,
              availability: 'available',
              target: relationship.target,
            },
          })),
          nextCursor: page.nextCursor,
          coverage: evidenceCoverage(partial),
          // Backward-compatible alias for coverage.processingState === 'partial'.
          partial,
          limitations: [
            ...new Set([
              ...page.limitations,
              ...(hasUnavailableRelationships ? ['one-or-more-related-items-unavailable'] : []),
            ]),
          ],
        };
      });
    },

    removeWorkLink(request) {
      return toResolverResult(async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, [
          'decisionId',
          'workLinkId',
          'expectedVersion',
          'clientRequestId',
        ]);
        const id = decisionId(input.decisionId);
        const linkId = workLinkId(input.workLinkId);
        const version = expectedVersion(input.expectedVersion);
        const clientRequestId = requestId(input.clientRequestId);
        const decision = await requireDecision(repository, installationKey, id);
        requireMutationAccess(decision, actorAccountId);

        const timestamp = now();
        const mutation = workLinkMutation({
          actorAccountId,
          clientRequestId,
          decisionId: id,
          operation: 'decision.work-link.remove',
          input: { workLinkId: linkId, expectedVersion: version },
          now: timestamp,
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) {
          return {
            ...(await visibleLink(replay, workItemProvider)),
            duplicate: true,
          };
        }
        assertLinkMutationAllowed(decision, actorAccountId);
        const current = await repository.getWorkLink(installationKey, linkId);
        if (!current || current.decisionId !== id || current.status === 'reserved') {
          throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link not found.');
        }
        if (current.status === 'removed') {
          throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link is already removed.');
        }
        const removed = {
          ...current,
          status: 'removed',
          version: current.version + 1,
          updatedAt: timestamp,
          removedAt: timestamp,
          removedByAccountId: actorAccountId,
        };
        const event = linkAuditEvent({
          link: removed,
          decisionVersion: decision.version,
          action: 'decision.work-link.removed',
          actorAccountId,
          occurredAt: timestamp,
        });
        const stored = await repository.updateWorkLinkWithAudit(
          installationKey,
          removed,
          event,
          version,
          mutation,
          { decisionId: decision.id, expectedVersion: decision.version },
        );
        return {
          ...(await visibleLink(stored.workLink, workItemProvider)),
          duplicate: stored.duplicate,
        };
      });
    },
  };
  return protectService('workLink', service, admission);
}
