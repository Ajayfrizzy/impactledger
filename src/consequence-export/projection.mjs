import { validateClosure } from '../cases/records.mjs';
export const pick = (raw, keys) =>
  Object.fromEntries(
    keys.filter((k) => raw[k] !== undefined).map((k) => [k, structuredClone(raw[k])]),
  );
export const ROOT = [
  'id',
  'title',
  'description',
  'rationale',
  'projectKey',
  'status',
  'ownerAccountId',
  'createdByAccountId',
  'version',
  'createdAt',
  'updatedAt',
  'supersededByDecisionId',
  'deletionState',
  'deletionRequestedAt',
  'deletionRequestedByAccountId',
];
export const RESPONSE = [
  'accountId',
  'state',
  'version',
  'generation',
  'acceptedAt',
  'required',
  'approvedBy',
  'approvedAt',
  'reason',
];
export function closure(raw) {
  validateClosure(raw);
  return {
    ...pick(raw, ['caseVersion', 'consentGeneration', 'closedBy', 'closedAt']),
    caseParticipants: raw.caseParticipants.map((p) => pick(p, RESPONSE)),
    commitments: raw.commitments.map((c) => ({
      ...pick(c, ['commitmentId', 'version', 'reviewActor', 'reviewedAt', 'auditId']),
      participants: c.participants.map((p) =>
        pick(p, ['role', 'accountId', 'version', 'consentCycle']),
      ),
    })),
    ...(raw.dependencyProof
      ? {
          dependencyEvidence: {
            digest: raw.dependencyProof.digest,
            disclosure: 'source-references-excluded',
          },
        }
      : {}),
  };
}
export function caseProjection(raw, key) {
  return {
    ...pick({ ...raw, id: key }, [
      'id',
      'decisionId',
      'changeId',
      'changeVersion',
      'title',
      'description',
      'proposedResolution',
      'ownerAccountId',
      'state',
      'reviewStatus',
      'consentGeneration',
      'version',
      'createdAt',
      'updatedAt',
      'createdByAccountId',
      'lastReason',
    ]),
    participants: raw.participants.map((p) => pick(p, RESPONSE)),
    commitmentRefs: raw.commitmentRefs.map((r) => pick(r, ['commitmentId', 'linkedVersion'])),
    closureHistory: raw.closureHistory.map(closure),
  };
}
export function proposal(raw, key) {
  return {
    ...pick({ ...raw, id: key }, [
      'id',
      'decisionId',
      'caseId',
      'kind',
      'state',
      'createdByAccountId',
      'createdAt',
      'updatedAt',
      'targetId',
      'version',
      'caseGeneration',
      'caseVersion',
      'targetVersion',
      'terms',
      'before',
      'termsDigest',
      'parties',
      'acceptances',
      'predecessorId',
      'reason',
    ]),
    ...(raw.application
      ? {
          application: pick(raw.application, [
            'appliedBy',
            'appliedAt',
            'targetId',
            'resultVersion',
            'values',
          ]),
        }
      : {}),
  };
}
export function audit(raw, key) {
  return {
    ...pick({ ...raw, id: key }, [
      'id',
      'decisionId',
      'aggregateId',
      'aggregateVersion',
      'actorAccountId',
      'action',
      'occurredAt',
    ]),
    changes: {
      ...pick(raw.changes, [
        'from',
        'to',
        'reason',
        'participant',
        'commitmentId',
        'termsDelta',
        'proposalId',
      ]),
      ...(raw.changes.closure ? { closure: closure(raw.changes.closure) } : {}),
    },
  };
}
function externalRefs(data) {
  const included = new Set([
    data.decision.id,
    ...['changes', 'cases', 'proposals', 'workspaces', 'dependencies'].flatMap((k) =>
      data[k].map((v) => v.id),
    ),
  ]);
  const refs = new Map();
  const add = (kind, id) => {
    if (id && !included.has(id))
      refs.set(kind + ':' + id, { kind, id, classification: 'external-authored-reference' });
  };
  add('decision', data.decision.supersededByDecisionId);
  for (const c of data.changes)
    for (const [key, delta] of Object.entries(c.changes))
      if (key === 'supersededByDecisionId')
        for (const id of [delta.from, delta.to])
          if (/^decision_[a-f0-9]{32}$/.test(id)) add('decision', id);
  const history = (h) => {
    for (const c of h.commitments) {
      add('commitment', c.commitmentId);
      add('commitment-audit', c.auditId);
    }
  };
  for (const c of data.cases) {
    add('change', c.changeId);
    for (const ref of c.commitmentRefs) add('commitment', ref.commitmentId);
    for (const h of c.closureHistory) history(h);
  }
  for (const p of data.proposals) {
    add('proposal', p.predecessorId);
    if (p.kind === 'commitment') add('commitment', p.targetId);
    if (p.application?.targetId?.startsWith('commitment_'))
      add('commitment', p.application.targetId);
  }
  for (const a of data.auditHistory) {
    add('commitment', a.changes.commitmentId);
    if (a.changes.closure) history(a.changes.closure);
  }
  for (const edge of data.dependencies) {
    add('commitment', edge.prerequisiteId);
    add('commitment', edge.dependentId);
  }
  return [...refs.values()].sort((a, b) =>
    (a.kind + ':' + a.id).localeCompare(b.kind + ':' + b.id),
  );
}
export function reconcile(data) {
  const counts = Object.fromEntries(
    ['proposals', 'auditHistory', 'workspaces'].map((k) => [k, data[k].length]),
  );
  const cases = new Set(data.cases.map((r) => r.id));
  data.proposals = data.proposals.filter((r) => cases.has(r.caseId));
  const proposals = new Set(data.proposals.map((r) => r.id));
  data.auditHistory = data.auditHistory.filter(
    (r) =>
      cases.has(r.aggregateId) && (!r.changes.proposalId || proposals.has(r.changes.proposalId)),
  );
  const used = new Set(data.dependencies.map((r) => r.workspaceId));
  data.workspaces = data.workspaces.filter((r) => used.has(r.id));
  data.externalReferences = externalRefs(data);
  for (const k of Object.keys(counts))
    if (data[k].length < counts[k]) data.completeness.categories[k].hasMore = true;
  for (const k of [
    'decision',
    'changes',
    'cases',
    'proposals',
    'auditHistory',
    'workspaces',
    'dependencies',
    'externalReferences',
  ])
    data.completeness.categories[k].returned = k === 'decision' ? 1 : data[k].length;
  return data;
}
export function bound(data, bytes, maximum = 524288) {
  reconcile(data);
  while (bytes({ ok: true, data }) > maximum) {
    const key = ['auditHistory', 'proposals', 'cases', 'changes', 'dependencies'].find(
      (k) => data[k].length,
    );
    if (!key) throw new Error('Consequence root exceeds export allocation');
    const before = Object.fromEntries(
      ['changes', 'cases', 'proposals', 'auditHistory', 'dependencies', 'workspaces'].map((k) => [
        k,
        data[k].length,
      ]),
    );
    data[key].pop();
    data.completeness.payloadLimited = true;
    data.completeness.categories.externalReferences.payloadLimited = true;
    reconcile(data);
    for (const k of Object.keys(before))
      if (data[k].length < before[k]) data.completeness.categories[k].payloadLimited = true;
  }
  return data;
}
