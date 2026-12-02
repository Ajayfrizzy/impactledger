import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { Buffer } from 'node:buffer';

import { DecisionError, toResolverResult } from '../decisions/errors.mjs';
import { payload, stableId, trustedContext } from '../decisions/service.mjs';
import { decisionId, rejectUnknownFields } from '../decisions/validation.mjs';

export const EXPORT_SCHEMA_VERSION = 'impactledger.decision-export.v2';
export const EXPORT_LIMITS = Object.freeze({
  auditPageSize: 50,
  auditPages: 5,
  workLinkPageSize: 10,
  workLinkPagesPerStatus: 3,
  jiraConcurrency: 3,
  responseBytes: 512 * 1024,
});

function requireExportAccess(decision, actorAccountId) {
  if (
    decision.ownerAccountId !== actorAccountId &&
    decision.createdByAccountId !== actorAccountId
  ) {
    throw new DecisionError(
      'FORBIDDEN',
      'Only the decision owner or original creator can export this decision and its history.',
    );
  }
}

function availabilityFrom(error) {
  if (error instanceof DecisionError && error.code === 'WORK_ITEM_UNAVAILABLE') {
    return 'unavailable';
  }
  return 'provider-unavailable';
}

async function mapConcurrent(values, concurrency, operation) {
  const results = new Array(values.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      results[index] = await operation(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
  return results;
}

async function collectPages({ readPage, pageSize, maxPages }) {
  const byId = new Map();
  const seenCursors = new Set();
  let cursor;
  let pagesRead = 0;
  let nextCursor;
  let cursorLoop = false;

  while (pagesRead < maxPages) {
    const page = await readPage(cursor, pageSize);
    if (!page || !Array.isArray(page.values)) {
      throw new Error('Storage returned an invalid export page.');
    }
    pagesRead += 1;
    for (const value of page.values) {
      if (value && typeof value.id === 'string' && !byId.has(value.id)) {
        byId.set(value.id, value);
      }
    }
    nextCursor = page.nextCursor;
    if (!nextCursor) break;
    if (seenCursors.has(nextCursor)) {
      cursorLoop = true;
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return {
    values: [...byId.values()],
    pagesRead,
    truncated: Boolean(nextCursor),
    cursorLoop,
  };
}

function storedDecision(decision) {
  return {
    classification: 'customer-authored-and-lifecycle',
    id: decision.id,
    title: decision.title,
    description: decision.description,
    rationale: decision.rationale,
    ...(decision.projectKey ? { projectKey: decision.projectKey } : {}),
    status: decision.status,
    ownerAccountId: decision.ownerAccountId,
    createdByAccountId: decision.createdByAccountId,
    version: decision.version,
    createdAt: decision.createdAt,
    updatedAt: decision.updatedAt,
    ...(decision.supersededByDecisionId
      ? { supersededByDecisionId: decision.supersededByDecisionId }
      : {}),
  };
}

function storedWorkLink(link, workItem, observedAt) {
  return {
    classification: 'stored-explicit-association',
    availability: 'available',
    record: {
      id: link.id,
      decisionId: link.decisionId,
      relationshipIntent: link.relationshipIntent,
      creatorAccountId: link.creatorAccountId,
      status: link.status,
      version: link.version,
      createdAt: link.createdAt,
      updatedAt: link.updatedAt,
      ...(link.removedAt ? { removedAt: link.removedAt } : {}),
      ...(link.removedByAccountId ? { removedByAccountId: link.removedByAccountId } : {}),
    },
    jiraWorkItem: {
      classification: 'live-jira-derived',
      observedAt,
      id: workItem.id,
      key: workItem.key,
      summary: workItem.summary,
      statusName: workItem.statusName,
      projectKey: workItem.projectKey,
    },
  };
}

function unavailableWorkLink(availability) {
  return {
    classification: 'stored-explicit-association',
    availability,
    omitted: true,
    reason:
      availability === 'unavailable'
        ? 'Stored link and Jira details were omitted because the Jira item is not currently visible.'
        : 'Stored link and Jira details were omitted because Jira permission could not be verified.',
  };
}

function auditRecord(event, authorizedWorkLinkIds) {
  if (event.workLinkId && !authorizedWorkLinkIds.has(event.workLinkId)) {
    return {
      classification: 'historical-operational-evidence',
      availability: 'unavailable',
      action: 'decision.work-link.activity',
      occurredAt: event.occurredAt,
      decisionVersion: event.decisionVersion,
      omission: 'Work-link identifiers, changes, and provenance were omitted.',
    };
  }
  return {
    classification: 'historical-operational-evidence',
    availability: 'available',
    id: event.id,
    decisionId: event.decisionId,
    action: event.action,
    actorAccountId: event.actorAccountId,
    occurredAt: event.occurredAt,
    decisionVersion: event.decisionVersion,
    ...(event.workLinkId ? { workLinkId: event.workLinkId } : {}),
    ...(event.workLinkVersion ? { workLinkVersion: event.workLinkVersion } : {}),
    changes: event.changes,
  };
}

function sortByTimeAndId(values, timeField) {
  return values.sort(
    (left, right) =>
      String(right[timeField]).localeCompare(String(left[timeField])) ||
      String(left.id ?? '').localeCompare(String(right.id ?? '')),
  );
}

function addWarning(warnings, warning) {
  if (!warnings.includes(warning)) warnings.push(warning);
}

function enforceResponseBudget(result) {
  // Forge serializes the resolver envelope too; budget its bytes with the export document.
  const originalAuditCount = result.auditHistory.records.length;
  const originalWorkLinkCount = result.workLinks.records.length;
  const requiresTruncation =
    Buffer.byteLength(JSON.stringify({ ok: true, data: result }), 'utf8') >
    EXPORT_LIMITS.responseBytes;
  if (requiresTruncation) {
    result.completeness.coverage = 'bounded-partial';
    result.completeness.allAvailablePagesRead = false;
    result.completeness.payloadTruncated = true;
    result.completeness.omitted.payloadTruncatedAuditEvents = 0;
    result.completeness.omitted.payloadTruncatedWorkLinks = 0;
    addWarning(result.completeness.limitations, 'response-size-limit-reached');
  }
  while (
    Buffer.byteLength(JSON.stringify({ ok: true, data: result }), 'utf8') >
    EXPORT_LIMITS.responseBytes
  ) {
    if (result.auditHistory.records.length > 0) {
      result.auditHistory.records.pop();
    } else if (result.workLinks.records.length > 0) {
      result.workLinks.records.pop();
    } else {
      throw new DecisionError('EXPORT_TOO_LARGE', 'This decision is too large to export safely.');
    }
    result.completeness.omitted.payloadTruncatedAuditEvents =
      originalAuditCount - result.auditHistory.records.length;
    result.completeness.omitted.payloadTruncatedWorkLinks =
      originalWorkLinkCount - result.workLinks.records.length;
  }
  result.completeness.returned.auditEvents = result.auditHistory.records.length;
  result.completeness.returned.workLinks = result.workLinks.records.length;
  return result;
}

export function createDecisionExportService({
  admission,
  repository,
  workItemProvider,
  now = () => new Date().toISOString(),
}) {
  [repository, workItemProvider] = protectDependencies('export', admission, [
    repository,
    workItemProvider,
  ]);
  if (!workItemProvider) throw new Error('A server-side Jira work-item provider is required.');

  const service = {
    exportDecision(request) {
      return toResolverResult(async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId']);
        const id = decisionId(input.decisionId);
        const initialDecision = await repository.getDecision(installationKey, id);
        if (!initialDecision) throw new DecisionError('NOT_FOUND', 'Decision not found.');
        requireExportAccess(initialDecision, actorAccountId);

        const generatedAt = now();
        const auditPage = await collectPages({
          pageSize: EXPORT_LIMITS.auditPageSize,
          maxPages: EXPORT_LIMITS.auditPages,
          readPage: (cursor, limit) =>
            repository.listAuditEvents(installationKey, id, { cursor, limit }),
        });
        const activeLinksPage = await collectPages({
          pageSize: EXPORT_LIMITS.workLinkPageSize,
          maxPages: EXPORT_LIMITS.workLinkPagesPerStatus,
          readPage: (cursor, limit) =>
            repository.listWorkLinks(installationKey, {
              decisionId: id,
              status: 'active',
              cursor,
              limit,
            }),
        });
        const removedLinksPage = await collectPages({
          pageSize: EXPORT_LIMITS.workLinkPageSize,
          maxPages: EXPORT_LIMITS.workLinkPagesPerStatus,
          readPage: (cursor, limit) =>
            repository.listWorkLinks(installationKey, {
              decisionId: id,
              status: 'removed',
              cursor,
              limit,
            }),
        });
        const rawLinks = sortByTimeAndId(
          [...activeLinksPage.values, ...removedLinksPage.values],
          'updatedAt',
        );
        const exportedLinks = await mapConcurrent(
          rawLinks,
          EXPORT_LIMITS.jiraConcurrency,
          async (link) => {
            try {
              const workItem = await workItemProvider.getVisibleWorkItem(link.jiraIssueId);
              return storedWorkLink(link, workItem, generatedAt);
            } catch (error) {
              return unavailableWorkLink(availabilityFrom(error));
            }
          },
        );
        const authorizedWorkLinkIds = new Set(
          exportedLinks
            .filter((link) => link.availability === 'available')
            .map((link) => link.record.id),
        );
        const auditRecords = sortByTimeAndId(auditPage.values, 'occurredAt').map((event) =>
          auditRecord(event, authorizedWorkLinkIds),
        );
        const finalDecision = await repository.getDecision(installationKey, id);
        if (!finalDecision) {
          throw new DecisionError('NOT_FOUND', 'Decision not found.');
        }
        requireExportAccess(finalDecision, actorAccountId);

        const pageTruncated =
          auditPage.truncated || activeLinksPage.truncated || removedLinksPage.truncated;
        const cursorLoop =
          auditPage.cursorLoop || activeLinksPage.cursorLoop || removedLinksPage.cursorLoop;
        const unavailable = exportedLinks.filter(
          (link) => link.availability === 'unavailable',
        ).length;
        const providerUnavailable = exportedLinks.filter(
          (link) => link.availability === 'provider-unavailable',
        ).length;
        const limitations = ['non-transactional-eventually-consistent-pagination'];
        if (pageTruncated) addWarning(limitations, 'record-page-limit-reached');
        if (cursorLoop) addWarning(limitations, 'storage-cursor-could-not-progress');
        if (initialDecision.version !== finalDecision.version) {
          addWarning(limitations, 'decision-changed-during-export');
        }
        if (unavailable > 0) addWarning(limitations, 'jira-items-unavailable');
        if (providerUnavailable > 0) addWarning(limitations, 'jira-permission-check-unavailable');

        const result = {
          schemaVersion: EXPORT_SCHEMA_VERSION,
          exportId: stableId('export', installationKey, id, actorAccountId, generatedAt),
          generatedAt,
          scope: {
            type: 'single-decision',
            decisionId: id,
            requestedByAccountId: actorAccountId,
            authorization: 'owner-or-creator',
            excludedCategories: [
              'mutation-receipts',
              'request-fingerprints',
              'reservation-internals',
              'jira-relationship-evidence',
              'installation-wide-data',
            ],
          },
          decision: storedDecision(finalDecision),
          deletionReview: {
            classification: 'historical-operational-evidence',
            state: finalDecision.deletionState ?? 'none',
            ...(finalDecision.deletionRequestedAt
              ? { requestedAt: finalDecision.deletionRequestedAt }
              : {}),
            ...(finalDecision.deletionRequestedByAccountId
              ? { requestedByAccountId: finalDecision.deletionRequestedByAccountId }
              : {}),
            physicalErasurePerformed: false,
          },
          auditHistory: {
            classification: 'historical-operational-evidence',
            order: 'occurredAt-descending-then-id',
            records: auditRecords,
          },
          workLinks: {
            classification: 'stored-explicit-associations-with-live-jira-hydration',
            order: 'updatedAt-descending-then-id',
            records: exportedLinks,
          },
          completeness: {
            complete: false,
            coverage: pageTruncated || cursorLoop ? 'bounded-partial' : 'all-pages-read',
            snapshotConsistency: 'best-effort-non-transactional',
            allAvailablePagesRead: !pageTruncated && !cursorLoop,
            decisionVersionAtStart: initialDecision.version,
            decisionVersionAtEnd: finalDecision.version,
            pagesRead: {
              auditEvents: auditPage.pagesRead,
              activeWorkLinks: activeLinksPage.pagesRead,
              removedWorkLinks: removedLinksPage.pagesRead,
            },
            returned: {
              auditEvents: auditRecords.length,
              workLinks: exportedLinks.length,
            },
            omitted: {
              unavailableWorkLinks: unavailable,
              providerUnavailableWorkLinks: providerUnavailable,
              internalMutationRecords: 'all',
            },
            limits: EXPORT_LIMITS,
            limitations,
          },
          warnings: [
            'This is a decision-scoped export, not an organization-wide data export.',
            'Downloaded copies are outside Forge access controls and must be protected by the recipient.',
            'A deletion-review request does not perform physical erasure.',
            'Jira-derived fields reflect only what the requesting user could access at generation time.',
          ],
        };

        return enforceResponseBudget(result);
      });
    },
  };
  return protectService('export', service, admission);
}
