import { WhereConditions } from '@forge/kvs';
import { AUDIT, RECEIPT } from '../../src/cases/schema.mjs';
import { hash, id, owned, validRecord } from '../../src/cases/records.mjs';
import { WORKSPACE, validDependency, publicDependency } from '../../src/dependencies/records.mjs';

const ambiguous = 'ambiguous-or-conflicting';
export async function reconcileWorkspace({
  decisionId,
  actor,
  installationId,
  from,
  until,
  query,
  get,
}) {
  const matches = [];
  for (const state of ['reserved', 'completed']) {
    const page = await query(RECEIPT, [decisionId, state], WhereConditions.between(from, until));
    if (!Array.isArray(page?.results) || page.nextCursor || page.results.length > 2)
      return ambiguous;
    for (const { key, value } of page.results) {
      if (
        !validRecord(RECEIPT, value, key) ||
        value.state !== state ||
        value.decisionId !== decisionId ||
        value.createdAt < from ||
        value.createdAt > until
      )
        return ambiguous;
      if (value.operation === 'dependency.create' && value.actorAccountId === actor)
        matches.push({ ...value, id: key });
    }
  }
  const auditPage = await query(AUDIT, [decisionId], WhereConditions.between(from, until));
  if (!Array.isArray(auditPage?.results) || auditPage.nextCursor || auditPage.results.length > 2)
    return ambiguous;
  const events = [];
  for (const { key, value } of auditPage.results) {
    if (
      !validRecord(AUDIT, value, key) ||
      value.decisionId !== decisionId ||
      value.occurredAt < from ||
      value.occurredAt > until
    )
      return ambiguous;
    if (value.action === 'dependency.create' && value.actorAccountId === actor)
      events.push({ key, value });
  }
  if (!matches.length) return events.length ? ambiguous : 'no-durable-mutation-established';
  if (matches.length !== 1) return ambiguous;
  const [r] = matches;
  const receipt = await get(RECEIPT, r.id);
  if (!receipt || hash({ ...receipt, id: r.id }) !== hash(r) || r.expectedVersion !== 0)
    return ambiguous;
  const workspace = await get(WORKSPACE, r.aggregateId);
  const auditKey = id('m3audit', [r.aggregateId, r.id]);
  const audit = await get(AUDIT, auditKey);
  if (r.state === 'reserved')
    return !events.length && [workspace, audit].every((v) => v === undefined || owned(v, r))
      ? 'reserved-or-incomplete'
      : ambiguous;
  const linked = (v) =>
    v?.creationReceiptId === r.id &&
    v.creationToken === r.creationToken &&
    v.creationFingerprint === r.fingerprint;
  if (
    events.length !== 1 ||
    events[0].key !== auditKey ||
    hash(events[0].value) !== hash(audit ?? null) ||
    !validDependency(WORKSPACE, workspace, r.aggregateId) ||
    !validRecord(AUDIT, audit, auditKey) ||
    !linked(workspace) ||
    !linked(audit) ||
    workspace.installationBinding !== hash(installationId) ||
    workspace.createdAt !== r.createdAt ||
    workspace.createdByAccountId !== actor ||
    (workspace.version === 1 &&
      hash(publicDependency(WORKSPACE, { ...workspace, id: r.aggregateId })) !== hash(r.result)) ||
    r.result.createdAt !== r.createdAt ||
    r.result.createdByAccountId !== actor ||
    audit.aggregateId !== r.aggregateId ||
    audit.decisionId !== decisionId ||
    audit.actorAccountId !== actor ||
    audit.action !== 'dependency.create' ||
    audit.changes.command !== 'create' ||
    audit.aggregateVersion !== 1 ||
    audit.occurredAt !== r.createdAt
  )
    return ambiguous;
  return 'completed-with-workspace-and-audit';
}
