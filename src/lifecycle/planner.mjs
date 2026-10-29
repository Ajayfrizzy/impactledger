import { DecisionError } from '../decisions/errors.mjs';
import { decisionId, pageLimit } from '../decisions/validation.mjs';

function summarizePage(page, select) {
  return {
    values: page.values.map(select),
    truncated: Boolean(page.nextCursor),
  };
}

/**
 * Builds a bounded dependency plan without deleting data. This service is intentionally not
 * registered as a resolver: the current app has no reviewed way to prove installation-administrator
 * authority. A future activation must supply a trusted server-side authorizer.
 */
export function createLifecyclePlanner({ repository, installationAuthorizer }) {
  if (!installationAuthorizer) {
    throw new Error('A trusted installation-administrator authorizer is required.');
  }

  return {
    async planDecisionDeletion({ installationKey, actorAccountId, targetDecisionId, limit = 25 }) {
      if (typeof installationKey !== 'string' || installationKey.length < 1) {
        throw new DecisionError('UNAUTHENTICATED', 'A trusted installation context is required.');
      }
      if (typeof actorAccountId !== 'string' || actorAccountId.length < 1) {
        throw new DecisionError('UNAUTHENTICATED', 'A trusted administrator identity is required.');
      }
      const id = decisionId(targetDecisionId);
      const boundedLimit = pageLimit(limit);
      await installationAuthorizer.requireInstallationAdmin({ installationKey, actorAccountId });

      const decision = await repository.getDecision(installationKey, id);
      if (!decision) throw new DecisionError('NOT_FOUND', 'Decision not found.');

      const [auditPage, activeLinksPage, removedLinksPage, reservedPage, completedPage] =
        await Promise.all([
          repository.listAuditEvents(installationKey, id, { limit: boundedLimit }),
          repository.listWorkLinks(installationKey, {
            decisionId: id,
            status: 'active',
            limit: boundedLimit,
          }),
          repository.listWorkLinks(installationKey, {
            decisionId: id,
            status: 'removed',
            limit: boundedLimit,
          }),
          repository.listMutations(installationKey, {
            decisionId: id,
            state: 'reserved',
            limit: boundedLimit,
          }),
          repository.listMutations(installationKey, {
            decisionId: id,
            state: 'completed',
            limit: boundedLimit,
          }),
        ]);

      const dependencies = {
        auditEvents: summarizePage(auditPage, (event) => ({
          id: event.id,
          action: event.action,
          occurredAt: event.occurredAt,
        })),
        activeWorkLinks: summarizePage(activeLinksPage, (link) => ({
          id: link.id,
          version: link.version,
          updatedAt: link.updatedAt,
        })),
        removedWorkLinks: summarizePage(removedLinksPage, (link) => ({
          id: link.id,
          version: link.version,
          updatedAt: link.updatedAt,
        })),
        reservedMutations: summarizePage(reservedPage, (mutation) => ({
          id: mutation.id,
          operation: mutation.operation,
          createdAt: mutation.createdAt,
        })),
        completedMutations: summarizePage(completedPage, (mutation) => ({
          id: mutation.id,
          operation: mutation.operation,
          createdAt: mutation.createdAt,
          completedAt: mutation.completedAt,
        })),
      };
      const truncated = Object.values(dependencies).some((group) => group.truncated);
      const blockers = [
        ...(decision.deletionState === 'requested' ? [] : ['deletion-request-not-recorded']),
        ...(dependencies.activeWorkLinks.values.length > 0 ? ['active-work-links'] : []),
        ...(dependencies.reservedMutations.values.length > 0 ? ['reserved-mutations'] : []),
        ...(truncated ? ['dependency-scan-truncated'] : []),
        'inbound-decision-reference-scan-unavailable',
        'audit-retention-decision-required',
      ];

      return {
        decision: {
          id: decision.id,
          version: decision.version,
          status: decision.status,
          deletionState: decision.deletionState ?? 'none',
        },
        dependencies,
        blockers,
        safeToDelete: false,
        limits: {
          recordsPerCategory: boundedLimit,
          storageReads: 6,
        },
      };
    },
  };
}
