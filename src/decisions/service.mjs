import { createHash } from 'node:crypto';

import { DecisionError, toResolverResult } from './errors.mjs';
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

function trustedContext(request) {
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

function payload(request) {
  return expectObject(request?.payload ?? {});
}

function stableId(prefix, ...parts) {
  return `${prefix}_${createHash('sha256').update(parts.join('\u001f')).digest('hex').slice(0, 32)}`;
}

function publicDecision(decision) {
  const result = { ...decision };
  delete result.lastRequestId;
  return result;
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

function requireMutationAccess(decision, actorAccountId) {
  if (
    decision.ownerAccountId !== actorAccountId &&
    decision.createdByAccountId !== actorAccountId
  ) {
    throw new DecisionError('FORBIDDEN', 'Only the decision owner can change this record.');
  }
}

export function createDecisionService({ repository, now = () => new Date().toISOString() }) {
  return {
    createDecision(request) {
      return toResolverResult(async () => {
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
        const decision = {
          id: stableId('decision', actorAccountId, clientRequestId),
          title: boundedText(input.title, 'title', { max: 120 }),
          description: boundedText(input.description, 'description', { max: 5000 }),
          rationale: boundedText(input.rationale, 'rationale', { max: 5000 }),
          ...(optionalProjectKey(input.projectKey) ? { projectKey: optionalProjectKey(input.projectKey) } : {}),
          status: 'draft',
          ownerAccountId: actorAccountId,
          createdByAccountId: actorAccountId,
          version: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
          lastRequestId: clientRequestId,
        };
        const event = auditEvent({
          decision,
          action: 'decision.created',
          actorAccountId,
          occurredAt: timestamp,
          changes: { status: { from: '(unset)', to: 'draft' } },
        });
        const stored = await repository.createDecisionWithAudit(installationKey, decision, event);
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    listDecisions(request) {
      return toResolverResult(async () => {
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
      return toResolverResult(async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId']);
        const id = decisionId(input.decisionId);
        const decision = await repository.getDecision(installationKey, id);
        if (!decision) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        const auditEvents = await repository.listAuditEvents(installationKey, id);
        return { decision: publicDecision(decision), auditEvents };
      });
    },

    updateDecision(request) {
      return toResolverResult(async () => {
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
        if (current.lastRequestId === clientRequestId) {
          return { decision: publicDecision(current), duplicate: true };
        }
        if (!['draft', 'proposed'].includes(current.status)) {
          throw new DecisionError(
            'INVALID_TRANSITION',
            'Approved, superseded, and archived decision content is immutable.',
          );
        }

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
          ...(patch.projectKey !== undefined ? { projectKey: optionalProjectKey(patch.projectKey) } : {}),
        };
        const changes = Object.fromEntries(
          Object.entries(normalizedPatch)
            .filter(([field, value]) => current[field] !== value)
            .map(([field, value]) => [
              field,
              { from: current[field] ?? '(unset)', to: value ?? '(unset)' },
            ]),
        );
        if (Object.keys(changes).length === 0) {
          return { decision: publicDecision(current), duplicate: true };
        }
        const timestamp = now();
        const updated = {
          ...current,
          ...normalizedPatch,
          version: current.version + 1,
          updatedAt: timestamp,
          lastRequestId: clientRequestId,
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
          clientRequestId,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },

    transitionDecision(request) {
      return toResolverResult(async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'expectedVersion', 'status', 'clientRequestId']);
        const id = decisionId(input.decisionId);
        const version = expectedVersion(input.expectedVersion);
        const nextStatus = decisionStatus(input.status);
        const clientRequestId = requestId(input.clientRequestId);
        const current = await repository.getDecision(installationKey, id);
        if (!current) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        requireMutationAccess(current, actorAccountId);
        if (current.lastRequestId === clientRequestId) {
          return { decision: publicDecision(current), duplicate: true };
        }
        if (!ALLOWED_TRANSITIONS[current.status].includes(nextStatus)) {
          throw new DecisionError(
            'INVALID_TRANSITION',
            `A ${current.status} decision cannot transition to ${nextStatus}.`,
          );
        }
        const timestamp = now();
        const updated = {
          ...current,
          status: nextStatus,
          version: current.version + 1,
          updatedAt: timestamp,
          lastRequestId: clientRequestId,
        };
        const event = auditEvent({
          decision: updated,
          action: 'decision.transitioned',
          actorAccountId,
          occurredAt: timestamp,
          changes: { status: { from: current.status, to: nextStatus } },
        });
        const stored = await repository.updateDecisionWithAudit(
          installationKey,
          updated,
          event,
          version,
          clientRequestId,
        );
        return { decision: publicDecision(stored.decision), duplicate: stored.duplicate };
      });
    },
  };
}
