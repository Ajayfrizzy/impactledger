import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { DecisionError, toResolverResult } from '../decisions/errors.mjs';
import { payload, trustedContext } from '../decisions/service.mjs';
import { decisionId, rejectUnknownFields } from '../decisions/validation.mjs';
import { accountId, commitmentId, enforceBudget, STATUSES } from './validation.mjs';
import { committed } from './storage-shapes.mjs';

const missing = () => {
  throw new DecisionError('NOT_FOUND', 'The commitment or decision was not found.');
};
const frozen = (parent) => Object.hasOwn(parent, 'deletionState');
const same = (a, b, fields) => Boolean(a && b && fields.every((key) => a[key] === b[key]));
const parentFields = [
  'id',
  'version',
  'status',
  'ownerAccountId',
  'createdByAccountId',
  'deletionState',
];
const childFields = [
  'id',
  'decisionId',
  'version',
  'status',
  'assigneeAccountId',
  'reviewerAccountId',
  'assigneeConsentCycle',
  'reviewerConsentCycle',
  'evidenceWorkLinkId',
];
const validLink = (link, parent) =>
  link &&
  link.decisionId === parent.id &&
  link.status === 'active' &&
  Number.isInteger(link.version) &&
  link.version > 0 &&
  typeof link.jiraIssueId === 'string' &&
  link.jiraIssueId.length > 0;
const metadataFields = ['id', 'key', 'summary', 'statusName', 'projectKey'];
function visibleMetadata(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    metadataFields.some(
      (key) => typeof value[key] !== 'string' || !value[key].trim() || value[key].length > 4000,
    )
  )
    return undefined;
  return Object.fromEntries(metadataFields.map((key) => [key, value[key]]));
}

// Read-only observations: these paths never reserve receipts or infer authored outcomes from Jira.
export function createCommitmentObservationService({
  admission,
  repository,
  decisions,
  workItemProvider,
  now = () => new Date().toISOString(),
  diagnosticLogger = console.error,
}) {
  [repository, decisions, workItemProvider] = protectDependencies('observation', admission, [
    repository,
    decisions,
    workItemProvider,
  ]);
  const resolve = (name, operation) =>
    toResolverResult(
      async () => enforceBudget({ ok: true, data: await operation() }, 'response').data,
      { operationId: name, diagnosticLogger },
    );
  function context(request, child = false) {
    const { installationKey, actorAccountId } = trustedContext(request);
    accountId(actorAccountId);
    const input = payload(request);
    rejectUnknownFields(input, child ? ['decisionId', 'commitmentId'] : ['decisionId']);
    return {
      installationKey,
      id: decisionId(input.decisionId),
      ...(child ? { childId: commitmentId(input.commitmentId) } : {}),
    };
  }
  async function parentRead(installation, id) {
    const parent = await decisions.getDecision(installation, id);
    if (!parent) missing();
    return parent;
  }
  const service = {
    getDecisionCommitmentProgress(request) {
      return resolve('commitment.progress', async () => {
        const { installationKey, id } = context(request);
        const parent = await parentRead(installationKey, id);
        const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
        let pagesRead = 0;
        let processed = 0;
        let nextCursor;
        let cursorLoop = false;
        let overflow = false;
        const cursors = new Set();
        const ids = new Set();
        const cancellations = { ordinary: 0, unverifiedClosure: 0 };
        do {
          const page = await repository.listCommitments(installationKey, id, {
            limit: 50,
            ...(nextCursor ? { cursor: nextCursor } : {}),
          });
          pagesRead += 1;
          if (!page || !Array.isArray(page.values)) throw new Error('Invalid page');
          overflow ||= page.values.length > 50;
          for (const value of page.values.slice(0, 50)) {
            processed += 1;
            if (!committed(value, 'commitment') || value.decisionId !== id || ids.has(value.id))
              continue;
            ids.add(value.id);
            counts[value.status] += 1;
            if (value.status === 'cancelled')
              cancellations[
                value.cancellationDisposition === 'ordinary' ? 'ordinary' : 'unverifiedClosure'
              ] += 1;
          }
          nextCursor = page.nextCursor;
          if (
            nextCursor !== undefined &&
            (typeof nextCursor !== 'string' || !nextCursor || nextCursor.length > 2048)
          )
            throw new Error('Invalid cursor');
          if (nextCursor && cursors.has(nextCursor)) {
            cursorLoop = true;
            break;
          }
          if (nextCursor) cursors.add(nextCursor);
        } while (nextCursor && pagesRead < 3 && processed < 150);
        const finalParent = await decisions.getDecision(installationKey, id);
        const denominator = ids.size - counts.cancelled;
        return {
          observedCount: ids.size,
          counts,
          cancellations,
          observedRatio:
            denominator > 0 ? Math.round((100 * counts.fulfilled) / denominator) : null,
          pagesRead,
          observedAt: now(),
          truncated: overflow || Boolean(nextCursor),
          cursorLoop,
          coverage: 'bounded-observation',
          parentDrift: !same(parent, finalParent, parentFields),
        };
      });
    },
    getCommitmentJiraEvidence(request) {
      return resolve('commitment.evidence', async () => {
        const { installationKey, id, childId } = context(request, true);
        const parent = await parentRead(installationKey, id);
        const child = await repository.getCommitment(installationKey, childId);
        if (!committed(child, 'commitment') || child.decisionId !== id) missing();
        const unavailable = (availability = 'unavailable') => ({
          availability,
          observedAt: now(),
        });
        if (frozen(parent) || !child.evidenceWorkLinkId) return unavailable();
        const link = await decisions.getWorkLink(installationKey, child.evidenceWorkLinkId);
        if (!validLink(link, parent)) return unavailable();
        let workItem;
        let availability = 'available';
        try {
          workItem = visibleMetadata(await workItemProvider.getVisibleWorkItem(link.jiraIssueId));
          if (!workItem || workItem.id !== link.jiraIssueId) availability = 'provider-unavailable';
        } catch (error) {
          availability =
            error instanceof DecisionError && error.code === 'WORK_ITEM_UNAVAILABLE'
              ? 'unavailable'
              : 'provider-unavailable';
        }
        // Re-read all three even on denial: the one provider observation is not an atomic snapshot.
        const finalParent = await decisions.getDecision(installationKey, id);
        const finalChild = await repository.getCommitment(installationKey, childId);
        const finalLink = await decisions.getWorkLink(installationKey, child.evidenceWorkLinkId);
        if (
          !same(parent, finalParent, parentFields) ||
          frozen(finalParent ?? {}) ||
          !committed(finalChild, 'commitment') ||
          !same(child, finalChild, childFields) ||
          !validLink(finalLink, parent) ||
          !same(link, finalLink, ['id', 'decisionId', 'version', 'status', 'jiraIssueId'])
        )
          return unavailable('stale');
        if (availability !== 'available') return unavailable(availability);
        return { availability: 'available', observedAt: now(), workItem };
      });
    },
  };
  return protectService('observation', service, admission);
}
