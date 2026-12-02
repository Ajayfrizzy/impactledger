import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { DecisionError } from '../decisions/errors.mjs';
import { decisionId, pageLimit } from '../decisions/validation.mjs';
import { accountId } from '../commitments/validation.mjs';
import {
  boundedInventoryResult,
  inventoryFailure,
  INVENTORY_LIMITS,
  INVENTORY_LIMITATIONS,
  object,
  parentStamp,
  summarizeInventoryPage,
  validParent,
} from './inventory-validation.mjs';

const legacyMethods = ['getDecision', 'listAuditEvents', 'listWorkLinks', 'listMutations'];
const candidateMethods = [
  'listDecisionCommitmentCandidates',
  'listDecisionCommitmentAuditCandidates',
  'listDecisionCommitmentReceiptCandidates',
  'listCommitmentParticipantCandidates',
];

/**
 * Internal, non-destructive dependency observation. No resolver registration or production admin
 * authority is supplied here. Every successful result remains unsafe to delete, even on empty pages.
 */
export function createLifecyclePlanner({
  admission,
  repository,
  commitmentInventory,
  installationAuthorizer,
  now = () => new Date().toISOString(),
}) {
  [repository, commitmentInventory, installationAuthorizer] = protectDependencies(
    'inventory',
    admission,
    [repository, commitmentInventory, installationAuthorizer],
  );
  if (typeof installationAuthorizer?.requireInstallationAdmin !== 'function')
    throw inventoryFailure();
  const service = {
    async planDecisionDeletion(input) {
      try {
        if (
          !object(input) ||
          Object.keys(input).some(
            (k) => !['installationKey', 'actorAccountId', 'targetDecisionId', 'limit'].includes(k),
          )
        )
          throw new DecisionError('VALIDATION_ERROR', 'The inventory request is invalid.');
        const { installationKey, actorAccountId, targetDecisionId, limit = 25 } = input;
        if (
          typeof installationKey !== 'string' ||
          !installationKey.trim() ||
          installationKey.length > 256 ||
          typeof actorAccountId !== 'string' ||
          !actorAccountId.trim()
        )
          throw new DecisionError(
            'UNAUTHENTICATED',
            'A trusted installation and administrator identity is required.',
          );
        accountId(actorAccountId);
        const id = decisionId(targetDecisionId);
        const boundedLimit = pageLimit(limit);
        if (
          !legacyMethods.every((method) => typeof repository?.[method] === 'function') ||
          !candidateMethods.every((method) => typeof commitmentInventory?.[method] === 'function')
        )
          throw inventoryFailure();
        // No storage work precedes this injected trusted boundary. A browser/manager role is insufficient.
        try {
          const authorized = await installationAuthorizer.requireInstallationAdmin({
            installationKey,
            actorAccountId,
          });
          if (authorized === false)
            throw new DecisionError('FORBIDDEN', 'Installation administration is required.');
        } catch (error) {
          if (
            error instanceof DecisionError &&
            ['UNAUTHENTICATED', 'FORBIDDEN'].includes(error.code)
          )
            throw new DecisionError(error.code, 'Installation administration is required.');
          throw inventoryFailure();
        }
        let storageReads = 0;
        let indexedPages = 0;
        let rawRows = 0;
        const read = async (operation) => {
          if (storageReads >= INVENTORY_LIMITS.storageReads) throw inventoryFailure();
          storageReads++;
          try {
            return await operation();
          } catch {
            throw inventoryFailure();
          }
        };
        const start = await read(() => repository.getDecision(installationKey, id));
        if (start === undefined) throw new DecisionError('NOT_FOUND', 'Decision not found.');
        if (!validParent(start, id)) throw inventoryFailure();
        if (!Object.hasOwn(start, 'deletionState'))
          throw new DecisionError(
            'DELETION_PENDING',
            'Request deletion review before planning its inventory.',
          );
        // Snapshot only bounded metadata: an injected adapter can mutate/alias its objects while awaited.
        const stamp = parentStamp(start);
        const dependencies = {};
        const blockers = new Set([
          'inbound-decision-reference-scan-unavailable',
          'audit-retention-decision-required',
        ]);
        async function page(category, operation, options = {}) {
          if (indexedPages >= INVENTORY_LIMITS.indexedPages) throw inventoryFailure();
          indexedPages++;
          const value = await read(operation);
          const summary = summarizeInventoryPage(value, {
            category,
            parentId: id,
            limit: boundedLimit,
            ...options,
          });
          rawRows += summary.observedCounts.returned;
          if (rawRows > INVENTORY_LIMITS.rows) throw inventoryFailure();
          if (summary.truncated) blockers.add('dependency-scan-truncated');
          for (const anomaly of summary.anomalies) {
            blockers.add(
              anomaly.reason === 'association-mismatch'
                ? 'association-mismatch'
                : anomaly.reason === 'inconsistent-duplicate'
                  ? 'inconsistent-dependency'
                  : anomaly.reason === 'reserved-unverified'
                    ? 'unverified-reservation'
                    : 'invalid-dependency-candidates',
            );
          }
          return summary;
        }
        // Sequential materialization avoids retaining twelve raw pages alongside the bounded summaries.
        dependencies.auditEvents = await page(
          'auditEvents',
          () => repository.listAuditEvents(installationKey, id, { limit: boundedLimit }),
          { legacy: true },
        );
        dependencies.activeWorkLinks = await page(
          'activeWorkLinks',
          () =>
            repository.listWorkLinks(installationKey, {
              decisionId: id,
              status: 'active',
              limit: boundedLimit,
            }),
          { legacy: true },
        );
        dependencies.removedWorkLinks = await page(
          'removedWorkLinks',
          () =>
            repository.listWorkLinks(installationKey, {
              decisionId: id,
              status: 'removed',
              limit: boundedLimit,
            }),
          { legacy: true },
        );
        dependencies.reservedMutations = await page(
          'reservedMutations',
          () =>
            repository.listMutations(installationKey, {
              decisionId: id,
              state: 'reserved',
              limit: boundedLimit,
            }),
          { legacy: true },
        );
        dependencies.completedMutations = await page(
          'completedMutations',
          () =>
            repository.listMutations(installationKey, {
              decisionId: id,
              state: 'completed',
              limit: boundedLimit,
            }),
          { legacy: true },
        );
        // Independent index partitions can disagree during lag (for example one receipt in both
        // states). Preserve the observations, but explicitly invalidate consistency, never infer repair.
        function flagOverlappingIdentities(groups) {
          const seen = new Map();
          for (const group of groups)
            for (const value of group.values) {
              const previous = seen.get(value.id);
              if (previous && previous !== group) {
                previous.validationState = 'contains-invalid';
                group.validationState = 'contains-invalid';
                blockers.add('inconsistent-dependency');
              } else seen.set(value.id, group);
            }
        }
        flagOverlappingIdentities([dependencies.activeWorkLinks, dependencies.removedWorkLinks]);
        flagOverlappingIdentities([
          dependencies.reservedMutations,
          dependencies.completedMutations,
        ]);
        if (dependencies.activeWorkLinks.values.length) blockers.add('active-work-links');
        if (dependencies.reservedMutations.values.length) blockers.add('reserved-mutations');
        dependencies.commitments = await page('commitments', () =>
          commitmentInventory.listDecisionCommitmentCandidates(installationKey, id, {
            limit: boundedLimit,
          }),
        );
        dependencies.commitmentAuditEvents = await page('commitmentAuditEvents', () =>
          commitmentInventory.listDecisionCommitmentAuditCandidates(installationKey, id, {
            limit: boundedLimit,
          }),
        );
        dependencies.commitmentMutations = {
          reserved: await page(
            'commitmentMutations',
            () =>
              commitmentInventory.listDecisionCommitmentReceiptCandidates(
                installationKey,
                id,
                'reserved',
                { limit: boundedLimit },
              ),
            { state: 'reserved' },
          ),
          completed: await page(
            'commitmentMutations',
            () =>
              commitmentInventory.listDecisionCommitmentReceiptCandidates(
                installationKey,
                id,
                'completed',
                { limit: boundedLimit },
              ),
            { state: 'completed' },
          ),
        };
        flagOverlappingIdentities(Object.values(dependencies.commitmentMutations));
        if (dependencies.commitmentMutations.reserved.values.length)
          blockers.add('reserved-commitment-mutations');
        const selectedChildren = dependencies.commitments.values
          .slice(0, INVENTORY_LIMITS.children)
          .map((c) => c.id);
        dependencies.commitmentParticipants = {};
        for (const childId of selectedChildren)
          dependencies.commitmentParticipants[childId] = await page(
            'commitmentParticipants',
            () =>
              commitmentInventory.listCommitmentParticipantCandidates(installationKey, childId, {
                limit: boundedLimit,
              }),
            { childId },
          );
        flagOverlappingIdentities(Object.values(dependencies.commitmentParticipants));
        const participantChildrenOmitted =
          dependencies.commitments.truncated ||
          dependencies.commitments.validationState !== 'valid' ||
          dependencies.commitments.values.length > selectedChildren.length;
        if (participantChildrenOmitted) blockers.add('participant-coverage-incomplete');
        const end = await read(() => repository.getDecision(installationKey, id));
        const parentDrift =
          !validParent(end, id) ||
          JSON.stringify(stamp) !== JSON.stringify(parentStamp(end)) ||
          end.deletionState !== 'requested';
        if (parentDrift) blockers.add('parent-drift');
        for (const limitation of INVENTORY_LIMITATIONS) blockers.add(limitation);
        const observedAt = now();
        if (typeof observedAt !== 'string' || new Date(observedAt).toISOString() !== observedAt)
          throw inventoryFailure();
        return boundedInventoryResult({
          decision: {
            id: stamp.id,
            version: stamp.version,
            status: stamp.status,
            deletionState: stamp.deletionState,
          },
          dependencies,
          blockers: [...blockers],
          safeToDelete: false,
          observedAt,
          parentDrift,
          selectedChildren,
          participantChildrenOmitted,
          coverage: 'bounded-observation',
          limitations: [...INVENTORY_LIMITATIONS],
          observedCounts: {
            commitments: dependencies.commitments.values.length,
            commitmentAuditEvents: dependencies.commitmentAuditEvents.values.length,
            reservedCommitmentMutations: dependencies.commitmentMutations.reserved.values.length,
            completedCommitmentMutations: dependencies.commitmentMutations.completed.values.length,
            commitmentParticipants: Object.values(dependencies.commitmentParticipants).reduce(
              (n, p) => n + p.values.length,
              0,
            ),
            rawRows,
          },
          limits: {
            recordsPerCategory: boundedLimit,
            storageReads,
            indexedPages,
            rawRows,
            participantChildren: selectedChildren.length,
            maxStorageReads: INVENTORY_LIMITS.storageReads,
            maxRawRows: INVENTORY_LIMITS.rows,
            outputBytes: INVENTORY_LIMITS.outputBytes,
          },
        });
      } catch (error) {
        if (
          error instanceof DecisionError &&
          [
            'UNAUTHENTICATED',
            'FORBIDDEN',
            'VALIDATION_ERROR',
            'NOT_FOUND',
            'DELETION_PENDING',
          ].includes(error.code)
        )
          throw error;
        throw inventoryFailure();
      }
    },
  };
  return protectService('inventory', service, admission);
}
