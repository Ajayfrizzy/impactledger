import { committedValue, validAuditIdentity } from '../decisions/ownership.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { AUDIT, CASE } from '../cases/schema.mjs';
import { validRecord, id as m3id, hash } from '../cases/records.mjs';
import { WORKSPACE, validDependency } from '../dependencies/records.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { AUDIT_ENTITY as COMMITMENT_AUDIT } from '../commitments/schema.mjs';
import {
  CHANGE_ENTITY,
  validCommitted,
  validatedAudit,
  digest,
  changeKey,
} from '../changes/records.mjs';
import {
  exact,
  domain,
  version,
  text,
  iso,
  decision,
  fail,
  rawPage,
  encodeCursor,
  decodeCursor,
} from './validation.mjs';
export const SOURCES = ['decision', 'commitment', 'case', 'change', 'dependency'];
export const CATEGORIES = [
  'material',
  'administrative',
  'lifecycle',
  'response',
  'negotiation',
  'dependency',
  'verified',
];
const legacyActions = [
  'decision.created',
  'decision.updated',
  'decision.transitioned',
  'decision.deletion-requested',
  'decision.deletion-cancelled',
  'decision.work-link.created',
  'decision.work-link.removed',
];
const authoredFields = [
  'title',
  'description',
  'rationale',
  'projectKey',
  'status',
  'supersededByDecisionId',
  'assigneeAccountId',
  'reviewerAccountId',
  'dueDate',
  'cancellationDisposition',
  'completionNote',
  'lastReason',
];
function safeDetails(changes) {
  const out = {};
  for (const field of authoredFields) {
    const d = changes[field];
    if (d === undefined) continue;
    if (!d || typeof d !== 'object' || Array.isArray(d)) continue;
    if (Object.keys(d).some((k) => !['from', 'to'].includes(k))) continue;
    if (['from', 'to'].every((k) => typeof d[k] === 'string' && d[k].length <= 5000))
      out[field] = { from: d.from, to: d.to };
  }
  if (typeof changes.reason === 'string' && changes.reason.length <= 1000)
    out.reason = changes.reason;
  if (changes.termsDelta)
    for (const [field, d] of Object.entries(changes.termsDelta))
      out[field] = { from: d.from, to: d.to };
  if (changes.participant) out.response = { ...changes.participant };
  if (typeof changes.command === 'string') out.command = changes.command;
  if (changes.edgeId) out.edgeId = changes.edgeId;
  if (changes.commitmentId) out.commitmentId = changes.commitmentId;
  if (changes.proposalId) out.proposalId = changes.proposalId;
  return out;
}
function categorize(action) {
  if (action.startsWith('dependency.')) return 'dependency';
  if (action.includes('deletion')) return 'administrative';
  if (action === 'resolve' || action === 'commitment.completion-accepted') return 'verified';
  if (action.startsWith('proposal-')) return 'negotiation';
  if (
    [
      'join',
      'nominate',
      'acknowledge',
      'accept-responsibility',
      'challenge',
      'decline',
      'request-revision',
      'withdraw',
      'remove-required',
    ].includes(action) ||
    action.includes('.participation.')
  )
    return 'response';
  if (
    [
      'decision.updated',
      'decision.work-link.created',
      'decision.work-link.removed',
      'decision.work-link.reactivated',
      'commitment.updated',
      'edit',
    ].includes(action)
  )
    return 'material';
  return 'lifecycle';
}
function description(action, category) {
  if (action === 'proposal-accept')
    return 'Proposal accepted; application is a separate explicit action.';
  if (action === 'proposal-applied') return 'Accepted terms successfully applied atomically.';
  if (action === 'resolve')
    return 'Historical resolution independently verified; current health is a separate assessment.';
  if (action === 'acknowledge')
    return 'Affected party acknowledged context; this is not execution consent.';
  if (category === 'administrative')
    return 'Administrative deletion-review change; material organizational impact is not inferred.';
  return action.replaceAll('.', ' · ').replaceAll('-', ' ');
}
export async function timeline({ input, tenant, get, page, ledger, now }) {
  exact(
    input,
    ['decisionId', 'source', 'cursor', 'caseId', 'workspaceId', 'category', 'pageSize'],
    ['decisionId', 'source'],
  );
  const pageSize = input.pageSize ?? 20;
  if (![1, 2, 5, 10, 20].includes(pageSize)) fail();
  domain(input.decisionId, 'decision');
  if (
    !SOURCES.includes(input.source) ||
    (input.category !== undefined && !CATEGORIES.includes(input.category)) ||
    (input.caseId !== undefined && input.source !== 'case') ||
    (input.workspaceId !== undefined && input.source !== 'dependency')
  )
    fail();
  const parent = decision(await get('impactledger-decision', input.decisionId), input.decisionId);
  const source = input.source;
  let aggregateVersionLimit;
  if (input.caseId) {
    domain(input.caseId, 'impactcase');
    const c = await get(CASE, input.caseId);
    if (!validRecord(CASE, c, input.caseId) || c.decisionId !== parent.id) fail();
    aggregateVersionLimit = c.version;
  }
  if (source === 'dependency') {
    domain(input.workspaceId, 'dependencyworkspace');
    const w = await get(WORKSPACE, input.workspaceId);
    if (
      !validDependency(WORKSPACE, w, input.workspaceId) ||
      w.installationBinding !== hash(tenant) ||
      !w.nodes.some((n) => n.decisionId === parent.id)
    )
      fail();
    aggregateVersionLimit = w.version;
  }
  const binding = [
    tenant,
    'timeline',
    Object.fromEntries(Object.entries(input).filter(([k]) => !['cursor', 'pageSize'].includes(k))),
  ];
  const cursor = decodeCursor(input.cursor, binding);
  const entity =
    source === 'decision'
      ? 'impactledger-audit-event'
      : source === 'commitment'
        ? COMMITMENT_AUDIT
        : source === 'change'
          ? CHANGE_ENTITY
          : AUDIT;
  const aggregate = input.caseId ?? input.workspaceId;
  const result = await page({
    entity,
    index:
      source === 'change'
        ? 'by-decision-version'
        : aggregate
          ? 'by-aggregate-time'
          : 'by-decision-time',
    partition: [aggregate ?? parent.id],
    cursor,
    limit: pageSize,
  });
  if (cursor && result.nextCursor === cursor) fail();
  const proposalCache = new Map();
  const events = [];
  let gap = false;
  for (const { key, value: raw } of rawPage(result, ledger, pageSize)) {
    try {
      let eventDecisionId = parent.id;
      let action, aggregateId, aggregateKind, eventVersion, details, occurredAt, actor, closure;
      if (source === 'change') {
        if (
          !validCommitted(raw, key) ||
          raw.decisionId !== parent.id ||
          raw.toVersion > parent.version ||
          key !== changeKey(raw.mutationId)
        )
          fail();
        const audit = await get('impactledger-audit-event', raw.auditId);
        const delta = validatedAudit(raw, audit);
        if (
          digest({
            auditId: raw.auditId,
            changes: delta,
            actor: audit.actorAccountId,
            version: audit.decisionVersion,
          }) !== raw.evidenceDigest
        )
          fail();
        action =
          raw.kind === 'administrative'
            ? audit.action
            : raw.kind === 'successor'
              ? 'decision.superseded'
              : audit.action;
        aggregateId = parent.id;
        aggregateKind = 'decision';
        eventVersion = raw.toVersion;
        details = safeDetails(delta);
        occurredAt = raw.occurredAt;
        actor = raw.actorAccountId;
      } else if (source === 'decision') {
        if (!validAuditIdentity(raw, key)) fail();
        const auditValue = committedValue(raw);
        exact(
          auditValue,
          [
            'decisionId',
            'action',
            'actorAccountId',
            'occurredAt',
            'decisionVersion',
            'changes',
            'workLinkId',
            'workLinkVersion',
          ],
          ['decisionId', 'action', 'actorAccountId', 'occurredAt', 'decisionVersion', 'changes'],
        );
        if (
          raw.decisionId !== parent.id ||
          !legacyActions.includes(raw.action) ||
          raw.decisionVersion > parent.version
        )
          fail();
        version(raw.decisionVersion);
        if (!raw.changes || typeof raw.changes !== 'object' || Array.isArray(raw.changes)) fail();
        if (raw.action.startsWith('decision.work-link.')) {
          domain(raw.workLinkId, 'worklink');
          version(raw.workLinkVersion);
          if (!validAuditIdentity(raw, key)) fail();
        } else if (!validAuditIdentity(raw, key)) fail();
        action =
          raw.action === 'decision.work-link.created' && raw.workLinkVersion > 1
            ? 'decision.work-link.reactivated'
            : raw.action === 'decision.transitioned' && raw.changes.status?.to === 'superseded'
              ? 'decision.superseded'
              : raw.action;
        aggregateId = raw.workLinkId ?? parent.id;
        aggregateKind = raw.workLinkId ? 'work-association' : 'decision';
        eventVersion = raw.workLinkVersion ?? raw.decisionVersion;
        details = safeDetails(raw.changes);
        occurredAt = raw.occurredAt;
        actor = raw.actorAccountId;
      } else if (source === 'commitment') {
        if (!committed({ ...raw, id: key }, 'audit') || raw.decisionId !== parent.id) fail();
        action = raw.action;
        aggregateId = raw.commitmentId;
        aggregateKind = 'commitment';
        eventVersion = raw.commitmentVersion;
        details = safeDetails(raw.changes);
        occurredAt = raw.occurredAt;
        actor = raw.actorAccountId;
      } else {
        if (
          !validRecord(AUDIT, raw, key) ||
          key !== m3id('m3audit', [raw.aggregateId, raw.creationReceiptId]) ||
          (aggregate ? raw.aggregateId !== aggregate : raw.decisionId !== parent.id)
        )
          fail();
        if (source !== 'dependency' && raw.decisionId !== parent.id) fail();
        if (aggregateVersionLimit !== undefined && raw.aggregateVersion > aggregateVersionLimit)
          fail();
        eventDecisionId = raw.decisionId;
        if (source === 'dependency' && !raw.action.startsWith('dependency.')) fail();
        if (
          raw.action.startsWith('dependency.') &&
          ![
            'dependency.create',
            'dependency.enroll',
            'dependency.propose',
            'dependency.approve',
            'dependency.activate',
            'dependency.reject',
            'dependency.withdraw',
            'dependency.propose-removal',
            'dependency.approve-removal',
            'dependency.remove',
          ].includes(raw.action)
        )
          fail();
        action = raw.action;
        aggregateId = raw.aggregateId;
        aggregateKind = raw.action.startsWith('dependency.') ? 'workspace' : 'case';
        eventVersion = raw.aggregateVersion;
        details = safeDetails(raw.changes);
        occurredAt = raw.occurredAt;
        actor = raw.actorAccountId;
        if (raw.changes.closure) closure = structuredClone(raw.changes.closure);
        if (raw.changes.proposalId) {
          const key = raw.changes.proposalId;
          if (!proposalCache.has(key)) proposalCache.set(key, get(PROPOSAL, key));
          const proposal = await proposalCache.get(key);
          if (
            !validRecord(PROPOSAL, proposal, key) ||
            proposal.caseId !== raw.aggregateId ||
            proposal.decisionId !== raw.decisionId
          )
            fail();
          details.proposalKind = proposal.kind;
        }
      }
      text(actor, 200);
      version(eventVersion);
      if (!iso(occurredAt)) fail();
      const category = categorize(action);
      if (input.category && input.category !== category) continue;
      events.push({
        id: `${source}:${key}`,
        source,
        recordId: key,
        decisionId: eventDecisionId,
        aggregateId,
        aggregateKind,
        version: eventVersion,
        actorAccountId: actor,
        occurredAt,
        category,
        action,
        description:
          action === 'proposal-created' && details.proposalKind === 'participation'
            ? 'Affected party requested participation; manager approval and self consent remain separate.'
            : action === 'proposal-accept' && details.proposalKind === 'participation'
              ? 'Manager explicitly approved participation; acceptance remains self-authored.'
              : description(action, category),
        details,
        ...(closure ? { closure } : {}),
      });
    } catch {
      gap = true;
    }
  }
  events.sort(
    (a, b) =>
      b.occurredAt.localeCompare(a.occurredAt) ||
      a.source.localeCompare(b.source) ||
      a.recordId.localeCompare(b.recordId),
  );
  return {
    contractVersion: 1,
    decisionId: parent.id,
    source,
    observedAt: now(),
    events,
    coverage: 'bounded-source-stream',
    complete: false,
    historicalCoverage: gap ? 'historical-gap' : 'validated-observed-events',
    limitations: [
      'independent-source-continuation',
      'page-local-chronology-not-complete-global-order',
      'eventual-index-may-overlap-or-omit',
      'no-provider-traversal',
      ...(events.length ? [] : ['empty-page-not-proof-of-no-history']),
    ],
    ...(result.nextCursor ? { nextCursor: encodeCursor(result.nextCursor, binding) } : {}),
  };
}
