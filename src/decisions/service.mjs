import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { createHash } from 'node:crypto';

import { DecisionError, toResolverResult, withInternalStage } from './errors.mjs';
import {
  ALLOWED_TRANSITIONS,
  boundedText,
  cursor,
  decisionId,
  decisionStatus,
  expectObject,
  expectedVersion,
  optionalProjectKey,
  pageLimit,
  rejectUnknownFields,
  requestId,
} from './validation.mjs';

export function trustedContext(request) {
  const context = request?.context;
  if (!context || typeof context.accountId !== 'string' || context.accountId.length < 1) {
    throw new DecisionError('UNAUTHENTICATED', 'Sign in to use ImpactLedger.');
  }

  // Forge-managed storage is installation-isolated. This trusted context key
  // exists only to let the local adapter prove the same boundary in tests; no
  // payload field is ever accepted as a tenant selector.
  const installationKey =
    typeof context.installationId === 'string' && context.installationId.length > 0
      ? context.installationId
      : 'forge-managed-installation';

  return { actorAccountId: context.accountId, installationKey };
}

export function payload(request) {
  return expectObject(request?.payload ?? {});
}

export function stableId(prefix, ...parts) {
  return `${prefix}_${createHash('sha256').update(parts.join('\u001f')).digest('hex').slice(0, 32)}`;
}

export function mutationFingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function publicDecision(decision) {
  return { ...decision };
}

export function mutationRecord({
  id,
  fingerprint,
  actorAccountId,
  operation,
  decisionId,
  createdAt,
}) {
  return {
    id,
    fingerprint,
    actorAccountId,
    operation,
    decisionId,
    state: 'reserved',
    createdAt,
  };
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
  if (existing.state === 'completed' && typeof repository.verifyChangeReplay === 'function')
    await repository.verifyChangeReplay(installationKey, mutation, existing);
  return existing.state === 'completed'
    ? { decision: publicDecision(existing.resultDecision), duplicate: true }
    : undefined;
}

function auditEvent({ decision, action, actorAccountId, occurredAt, changes }) {
  return {
    id: stableId('audit', decision.id, String(decision.version), action),
    decisionId: decision.id,
    action,
    actorAccountId,
    occurredAt,
    decisionVersion: decision.version,
    changes,
  };
}

export function requireMutationAccess(decision, actorAccountId) {
  if (
    decision.ownerAccountId !== actorAccountId &&
    decision.createdByAccountId !== actorAccountId
  ) {
    throw new DecisionError('FORBIDDEN', 'Only the decision owner can change this record.');
  }
}

export function requireActiveDecisionLifecycle(decision) {
  if (decision.deletionState === 'requested') {
    throw new DecisionError(
      'DELETION_PENDING',
      'This decision is frozen while its deletion request is under review.',
    );
  }
}

export function decisionCapabilities(decision, actorAccountId) {
  const canMutate =
    decision.ownerAccountId === actorAccountId || decision.createdByAccountId === actorAccountId;
  const deletionPending = decision.deletionState === 'requested';
  const activeMutationAccess = canMutate && !deletionPending;
  const canChangeLinks = activeMutationAccess && decision.status !== 'archived';

  // These flags mirror, but never replace, the checks in each mutation
  // resolver. They are derived only from the trusted Forge actor and the
  // current stored decision so React can avoid presenting unusable controls.
  return {
    canEditDecision: activeMutationAccess && ['draft', 'proposed'].includes(decision.status),
    allowedTransitions: activeMutationAccess ? [...ALLOWED_TRANSITIONS[decision.status]] : [],
    canExportDecision: canMutate,
    canExportFollowThrough: canMutate,
    canExportConsequences: canMutate,
    canCreateWorkLink: canChangeLinks,
    canRemoveWorkLink: canChangeLinks,
    canReactivateWorkLink: canChangeLinks,
    canRequestDeletionReview: canMutate && !deletionPending,
    canCancelDeletionReview: canMutate && deletionPending,
  };
}

export function createDecisionService({
  admission,
  repository,
  projectAuthorizer,
  now = () => new Date().toISOString(),
  diagnosticLogger = console.error,
}) {
  [repository, projectAuthorizer] = protectDependencies('decision', admission, [
    repository,
    projectAuthorizer,
  ]);
  if (!projectAuthorizer) {
    throw new Error('A server-side Jira project authorizer is required.');
  }

  const resolve = (operationId, operation) =>
    toResolverResult(operation, { operationId, diagnosticLogger });

  const service = {
    createDecision(request) {
      return resolve('decision.create', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, [
          'title',
          'description',
          'rationale',
          'projectKey',
          'clientRequestId',
        ]);
        const clientRequestId = requestId(input.clientRequestId);
        const timestamp = now();
        const projectKey = optionalProjectKey(input.projectKey);
        const normalized = {
          title: boundedText(input.title, 'title', { max: 120 }),
          description: boundedText(input.description, 'description', { max: 5000 }),
          rationale: boundedText(input.rationale, 'rationale', { max: 5000 }),
          ...(projectKey ? { projectKey } : {}),
        };
        const decision = {
          id: stableId('decision', actorAccountId, clientRequestId),
          ...normalized,
          status: 'draft',
          ownerAccountId: actorAccountId,
          createdByAccountId: actorAccountId,
          version: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        const mutation = mutationRecord({
          id: stableId('mutation', actorAccountId, clientRequestId),
          fingerprint: mutationFingerprint({
            operation: 'create',
            actorAccountId,
            ...normalized,
          }),
          actorAccountId,
          operation: 'decision.create',
          decisionId: decision.id,
          createdAt: timestamp,
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) return replay;
        await withInternalStage('jira.project.authorize', () =>
          projectAuthorizer.requireBrowsePermission(projectKey),
        );
        const event = auditEvent({
          decision,
          action: 'decision.created',
          actorAccountId,
          occurredAt: timestamp,
          changes: { status: { from: '(unset)', to: 'draft' } },
        });
        const stored = await repository.createDecisionWithAudit(
          installationKey,
          decision,
          event,
          mutation,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    listDecisions(request) {
      return resolve('decision.list', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['status', 'projectKey', 'ownedByMe', 'cursor', 'limit']);
        if (input.ownedByMe !== undefined && typeof input.ownedByMe !== 'boolean') {
          throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
            fieldErrors: { ownedByMe: 'Must be true or false.' },
          });
        }
        const page = await repository.listDecisions(installationKey, {
          ...(input.status ? { status: decisionStatus(input.status) } : {}),
          ...(optionalProjectKey(input.projectKey)
            ? { projectKey: optionalProjectKey(input.projectKey) }
            : {}),
          ...(input.ownedByMe ? { ownerAccountId: actorAccountId } : {}),
          cursor: cursor(input.cursor),
          limit: pageLimit(input.limit),
        });
        return { ...page, values: page.values.map(publicDecision) };
      });
    },

    getDecision(request) {
      return resolve('decision.get', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId']);
        const id = decisionId(input.decisionId);
        const decision = await repository.getDecision(installationKey, id);
        if (!decision) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        const auditPage = await repository.listAuditEvents(installationKey, id, { limit: 50 });
        return {
          decision: publicDecision(decision),
          capabilities: decisionCapabilities(decision, actorAccountId),
          ...(request.context.installationId && {
            workspaceRecoveryScope: mutationFingerprint([
              'workspace-recovery',
              installationKey,
              actorAccountId,
            ]),
          }),
          auditEvents: auditPage.values,
          auditNextCursor: auditPage.nextCursor,
        };
      });
    },

    listDecisionAudit(request) {
      return resolve('decision.audit.list', async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'cursor', 'limit']);
        const id = decisionId(input.decisionId);
        if (!(await repository.getDecision(installationKey, id))) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        return repository.listAuditEvents(installationKey, id, {
          cursor: cursor(input.cursor),
          limit: pageLimit(input.limit),
        });
      });
    },

    updateDecision(request) {
      return resolve('decision.update', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'expectedVersion', 'patch', 'clientRequestId']);
        const id = decisionId(input.decisionId);
        const version = expectedVersion(input.expectedVersion);
        const clientRequestId = requestId(input.clientRequestId);
        const patch = expectObject(input.patch);
        rejectUnknownFields(patch, ['title', 'description', 'rationale', 'projectKey']);
        if (Object.keys(patch).length === 0) {
          throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
            fieldErrors: { patch: 'At least one editable field is required.' },
          });
        }
        const current = await repository.getDecision(installationKey, id);
        if (!current) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        requireMutationAccess(current, actorAccountId);
        requireActiveDecisionLifecycle(current);
        const normalizedPatch = {
          ...(patch.title !== undefined
            ? { title: boundedText(patch.title, 'title', { max: 120 }) }
            : {}),
          ...(patch.description !== undefined
            ? { description: boundedText(patch.description, 'description', { max: 5000 }) }
            : {}),
          ...(patch.rationale !== undefined
            ? { rationale: boundedText(patch.rationale, 'rationale', { max: 5000 }) }
            : {}),
          ...(patch.projectKey !== undefined
            ? { projectKey: optionalProjectKey(patch.projectKey) }
            : {}),
        };
        const requestFingerprint = mutationFingerprint({
          operation: 'update',
          decisionId: id,
          expectedVersion: version,
          patch: normalizedPatch,
        });
        const mutation = mutationRecord({
          id: stableId('mutation', actorAccountId, clientRequestId),
          fingerprint: requestFingerprint,
          actorAccountId,
          operation: 'decision.update',
          decisionId: id,
          createdAt: now(),
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) return replay;
        if (!['draft', 'proposed'].includes(current.status)) {
          throw new DecisionError(
            'INVALID_TRANSITION',
            'Approved, superseded, and archived decision content is immutable.',
          );
        }
        if (normalizedPatch.projectKey && normalizedPatch.projectKey !== current.projectKey) {
          await withInternalStage('jira.project.authorize', () =>
            projectAuthorizer.requireBrowsePermission(normalizedPatch.projectKey),
          );
        }
        const changes = Object.fromEntries(
          Object.entries(normalizedPatch)
            .filter(([field, value]) => current[field] !== value)
            .map(([field, value]) => [
              field,
              { from: current[field] ?? '(unset)', to: value ?? '(unset)' },
            ]),
        );
        if (Object.keys(changes).length === 0) {
          return { decision: publicDecision(current), duplicate: false };
        }
        const timestamp = now();
        const updated = {
          ...current,
          ...normalizedPatch,
          version: current.version + 1,
          updatedAt: timestamp,
        };
        if (
          Object.hasOwn(normalizedPatch, 'projectKey') &&
          normalizedPatch.projectKey === undefined
        ) {
          delete updated.projectKey;
        }
        const event = auditEvent({
          decision: updated,
          action: 'decision.updated',
          actorAccountId,
          occurredAt: timestamp,
          changes,
        });
        const stored = await repository.updateDecisionWithAudit(
          installationKey,
          updated,
          event,
          version,
          mutation,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    transitionDecision(request) {
      return resolve('decision.transition', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, [
          'decisionId',
          'expectedVersion',
          'status',
          'successorDecisionId',
          'clientRequestId',
        ]);
        const id = decisionId(input.decisionId);
        const version = expectedVersion(input.expectedVersion);
        const nextStatus = decisionStatus(input.status);
        const clientRequestId = requestId(input.clientRequestId);
        const current = await repository.getDecision(installationKey, id);
        if (!current) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        requireMutationAccess(current, actorAccountId);
        requireActiveDecisionLifecycle(current);
        const requestedSuccessorId =
          input.successorDecisionId === undefined
            ? undefined
            : decisionId(input.successorDecisionId);
        const requestFingerprint = mutationFingerprint({
          operation: 'transition',
          decisionId: id,
          expectedVersion: version,
          status: nextStatus,
          ...(requestedSuccessorId ? { successorDecisionId: requestedSuccessorId } : {}),
        });
        const mutation = mutationRecord({
          id: stableId('mutation', actorAccountId, clientRequestId),
          fingerprint: requestFingerprint,
          actorAccountId,
          operation: 'decision.transition',
          decisionId: id,
          createdAt: now(),
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) return replay;
        if (!ALLOWED_TRANSITIONS[current.status].includes(nextStatus)) {
          throw new DecisionError(
            'INVALID_TRANSITION',
            `A ${current.status} decision cannot transition to ${nextStatus}.`,
          );
        }
        let successor;
        if (nextStatus === 'superseded') {
          if (input.successorDecisionId === undefined) {
            throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
              fieldErrors: {
                successorDecisionId: 'An approved successor decision is required.',
              },
            });
          }
          const successorId = requestedSuccessorId;
          if (successorId === current.id) {
            throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
              fieldErrors: { successorDecisionId: 'A decision cannot supersede itself.' },
            });
          }
          successor = await repository.getDecision(installationKey, successorId);
          if (!successor || successor.status !== 'approved') {
            throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
              fieldErrors: {
                successorDecisionId: 'Choose an approved decision in this installation.',
              },
            });
          }
          requireMutationAccess(successor, actorAccountId);
        } else if (input.successorDecisionId !== undefined) {
          throw new DecisionError('VALIDATION_ERROR', 'Check the highlighted fields.', {
            fieldErrors: {
              successorDecisionId: 'A successor is only valid when superseding a decision.',
            },
          });
        }
        const timestamp = now();
        const updated = {
          ...current,
          status: nextStatus,
          ...(successor ? { supersededByDecisionId: successor.id } : {}),
          version: current.version + 1,
          updatedAt: timestamp,
        };
        const event = auditEvent({
          decision: updated,
          action: 'decision.transitioned',
          actorAccountId,
          occurredAt: timestamp,
          changes: {
            status: { from: current.status, to: nextStatus },
            ...(successor
              ? {
                  supersededByDecisionId: {
                    from: '(unset)',
                    to: successor.id,
                  },
                }
              : {}),
          },
        });
        const stored = await repository.updateDecisionWithAudit(
          installationKey,
          updated,
          event,
          version,
          mutation,
          successor,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    requestDecisionDeletion(request) {
      return resolve('decision.deletion.request', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'expectedVersion', 'clientRequestId']);
        const id = decisionId(input.decisionId);
        const version = expectedVersion(input.expectedVersion);
        const clientRequestId = requestId(input.clientRequestId);
        const current = await repository.getDecision(installationKey, id);
        if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
        requireMutationAccess(current, actorAccountId);

        const timestamp = now();
        const mutation = mutationRecord({
          id: stableId('mutation', actorAccountId, clientRequestId),
          fingerprint: mutationFingerprint({
            operation: 'request-deletion',
            decisionId: id,
            expectedVersion: version,
          }),
          actorAccountId,
          operation: 'decision.deletion-request',
          decisionId: id,
          createdAt: timestamp,
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) return replay;
        if (current.deletionState === 'requested') {
          throw new DecisionError('DELETION_PENDING', 'A deletion request is already pending.');
        }

        const updated = {
          ...current,
          deletionState: 'requested',
          deletionRequestedAt: timestamp,
          deletionRequestedByAccountId: actorAccountId,
          version: current.version + 1,
          updatedAt: timestamp,
        };
        const event = auditEvent({
          decision: updated,
          action: 'decision.deletion-requested',
          actorAccountId,
          occurredAt: timestamp,
          changes: { deletionState: { from: '(unset)', to: 'requested' } },
        });
        const stored = await repository.updateDecisionWithAudit(
          installationKey,
          updated,
          event,
          version,
          mutation,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    cancelDecisionDeletion(request) {
      return resolve('decision.deletion.cancel', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'expectedVersion', 'clientRequestId']);
        const id = decisionId(input.decisionId);
        const version = expectedVersion(input.expectedVersion);
        const clientRequestId = requestId(input.clientRequestId);
        const current = await repository.getDecision(installationKey, id);
        if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
        requireMutationAccess(current, actorAccountId);

        const timestamp = now();
        const mutation = mutationRecord({
          id: stableId('mutation', actorAccountId, clientRequestId),
          fingerprint: mutationFingerprint({
            operation: 'cancel-deletion',
            decisionId: id,
            expectedVersion: version,
          }),
          actorAccountId,
          operation: 'decision.deletion-cancel',
          decisionId: id,
          createdAt: timestamp,
        });
        const replay = await replayCompletedMutation(repository, installationKey, mutation);
        if (replay) return replay;
        if (current.deletionState !== 'requested') {
          throw new DecisionError('VALIDATION_ERROR', 'No deletion request is pending.');
        }

        const updated = {
          ...current,
          version: current.version + 1,
          updatedAt: timestamp,
        };
        delete updated.deletionState;
        delete updated.deletionRequestedAt;
        delete updated.deletionRequestedByAccountId;
        const event = auditEvent({
          decision: updated,
          action: 'decision.deletion-cancelled',
          actorAccountId,
          occurredAt: timestamp,
          changes: { deletionState: { from: 'requested', to: '(unset)' } },
        });
        const stored = await repository.updateDecisionWithAudit(
          installationKey,
          updated,
          event,
          version,
          mutation,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },
  };
  return protectService('decision', service, admission);
}
