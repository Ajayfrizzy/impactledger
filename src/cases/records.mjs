import { validateDependencyProof } from '../dependencies/historical-proof.mjs';
import { workspaceShape } from '../dependencies/records.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { validProposal, validateProposal } from '../negotiation/records.mjs';
import { agreement, validateResponse } from '../negotiation/participation.mjs';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { CASE_ENTITIES, CASE, AUDIT, RECEIPT, MEMBERSHIP, MARKERS } from './schema.mjs';
import { DecisionError } from '../decisions/errors.mjs';
export const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
const stable = (v) =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, stable(v[k])]),
        )
      : v;
export const hash = (v) =>
  createHash('sha256')
    .update(JSON.stringify(stable(v)))
    .digest('hex');
export const id = (prefix, value) => `${prefix}_${hash(value).slice(0, 32)}`;
export function fail(code = 'CONFLICT') {
  const dependencyMessages = {
    DEPENDENCY_CYCLE: 'Dependency would create a directed cycle.',
    DEPENDENCY_BLOCKED:
      'Enforced prerequisites are not currently verified. Refresh the dependency workspace.',
    DEPENDENCY_UNAVAILABLE: 'Dependency proof is unavailable. Refresh and reassess.',
    DEPENDENCY_BUDGET:
      'Dependency case closure exceeds the supported atomic allocation;no closure was written.',
  };
  if (dependencyMessages[code]) throw new DecisionError(code, dependencyMessages[code]);

  throw new DecisionError(
    code,
    code === 'FORBIDDEN'
      ? 'This operation is not permitted.'
      : code === 'NOT_FOUND'
        ? 'Resolution case is unavailable.'
        : 'Resolution case cannot continue. Reload and retry explicitly.',
  );
}
export function exact(v, allowed, required = allowed) {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !allowed.includes(k)) ||
    required.some((k) => !Object.hasOwn(v, k))
  )
    fail('VALIDATION_ERROR');
}
export function text(v, max) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) fail('VALIDATION_ERROR');
  return v.trim();
}
export function version(v) {
  if (!Number.isSafeInteger(v) || v < 1 || v > 2147483647) fail('VALIDATION_ERROR');
  return v;
}
export function domain(v, prefix) {
  if (typeof v !== 'string' || !new RegExp(`^${prefix}_[a-f0-9]{32}$`).test(v))
    fail('VALIDATION_ERROR');
  return v;
}
export const manager = (p, a) => [p.ownerAccountId, p.createdByAccountId].includes(a);
export function active(p, expected) {
  if (Object.hasOwn(p, 'deletionState')) fail('DELETION_PENDING');
  if (p.version !== expected) fail();
  if (!['draft', 'proposed', 'approved'].includes(p.status)) fail('FORBIDDEN');
}
export const marker = (r) => ({
  creationState: 'reserved',
  creationToken: r.creationToken,
  creationReceiptId: r.id,
  creationFingerprint: r.fingerprint,
});
export const owned = (v, r) => {
  try {
    exact(v, MARKERS);
    return hash(v) === hash(marker(r));
  } catch {
    return false;
  }
};
export const committedMarkers = (r) => ({ ...marker(r), creationState: 'committed' });
const iso = (v) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export const STATES = ['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled'];
export function evidenceRef(v) {
  const common = ['provider', 'kind', 'workLinkId', 'sourceId', 'targetId'];
  const extra =
    v?.kind === 'issue-relationship'
      ? ['direction', 'relationshipType', 'relationshipId']
      : v?.provider === 'teamwork-graph'
        ? ['queryContractVersion', ...(v.kind === 'team-space' ? ['firstHopTeamId'] : [])]
        : [];
  exact(v, [...common, ...extra]);
  domain(v.workLinkId, 'worklink');
  if (v.provider === 'jira-rest') {
    if (!['explicit-link', 'issue-relationship'].includes(v.kind) || !/^\d+$/.test(v.targetId))
      fail('VALIDATION_ERROR');
    if (
      v.kind === 'issue-relationship' &&
      (!/^\d+$/.test(v.sourceId) ||
        !/^\d+$/.test(v.relationshipType) ||
        !/^\d+$/.test(v.relationshipId) ||
        !['inward', 'outward'].includes(v.direction))
    )
      fail('VALIDATION_ERROR');
    if (v.kind === 'explicit-link') domain(v.sourceId, 'decision');
  } else if (v.provider === 'teamwork-graph') {
    if (
      !['issue-goal', 'space-team', 'team-space'].includes(v.kind) ||
      v.queryContractVersion !== 1 ||
      ![v.sourceId, v.targetId].every(
        (x) => typeof x === 'string' && x.length <= 512 && x.startsWith('ari:cloud:'),
      ) ||
      (v.kind === 'team-space' && v.firstHopTeamId !== v.sourceId)
    )
      fail('VALIDATION_ERROR');
  } else fail('VALIDATION_ERROR');
  return v;
}
export function validRecord(entity, raw, key) {
  try {
    if (entity === PROPOSAL) return validProposal(raw, key);
    const spec = CASE_ENTITIES.find((v) => v.name === entity);
    if (!spec) return false;
    const allowed = Object.keys(spec.attributes),
      optional =
        entity === CASE
          ? ['lastReason', 'outstandingProposals']
          : entity === RECEIPT
            ? ['result', 'completedAt', 'proposalResult']
            : [];
    exact(
      raw,
      allowed,
      allowed.filter((k) => !optional.includes(k)),
    );
    for (const [k, v] of Object.entries(raw)) {
      if (spec.attributes[k].type === 'string' && (typeof v !== 'string' || !v.trim()))
        return false;
      if (
        spec.attributes[k].type === 'integer' &&
        (!Number.isSafeInteger(v) || v < 0 || v > 2147483647)
      )
        return false;
    }
    domain(raw.decisionId, 'decision');
    if (entity !== RECEIPT) domain(raw.creationReceiptId, 'm3mutation');
    if (
      entity !== RECEIPT &&
      (raw.creationState !== 'committed' ||
        !/^[a-f0-9]{64}$/.test(raw.creationToken) ||
        !/^[a-f0-9]{64}$/.test(raw.creationFingerprint))
    )
      return false;
    const dependency =
      (entity === RECEIPT && raw.operation?.startsWith('dependency.')) ||
      (entity === AUDIT && raw.action?.startsWith('dependency.'));
    domain(
      entity === CASE ? key : (raw.aggregateId ?? raw.caseId),
      dependency ? 'dependencyworkspace' : 'impactcase',
    );
    if (entity === CASE) {
      validatePublic(publicCase({ ...raw, id: key }));
      if (raw.provenance !== raw.evidenceRef?.provider) return false;
      domain(raw.changeId, 'decisionchange');
      version(raw.version);
      version(raw.changeVersion);
      version(raw.consentGeneration);
      evidenceRef(raw.evidenceRef);
      if (
        !/^[a-f0-9]{64}$/.test(raw.findingSignature) ||
        !['jira-rest', 'teamwork-graph'].includes(raw.provenance) ||
        !STATES.includes(raw.state) ||
        !['verified', 'unverified'].includes(raw.reviewStatus)
      )
        return false;
      for (const [k, max] of [
        ['title', 200],
        ['description', 4000],
        ['proposedResolution', 4000],
      ])
        text(raw[k], max);
      if (
        !Array.isArray(raw.participants) ||
        raw.participants.length > 16 ||
        new Set(raw.participants.map((p) => p.accountId)).size !== raw.participants.length
      )
        return false;
      raw.participants.forEach(validateResponse);
      if (
        !Array.isArray(raw.commitmentRefs) ||
        raw.commitmentRefs.length > 3 ||
        new Set(raw.commitmentRefs.map((c) => c.commitmentId)).size !== raw.commitmentRefs.length
      )
        return false;
      for (const c of raw.commitmentRefs) {
        exact(c, ['commitmentId', 'linkedVersion', 'membershipId']);
        domain(c.commitmentId, 'commitment');
        domain(c.membershipId, 'casemembership');
        version(c.linkedVersion);
      }
      if (
        !Array.isArray(raw.closureHistory) ||
        raw.closureHistory.length > 8 ||
        !iso(raw.createdAt) ||
        !iso(raw.updatedAt)
      )
        return false;
    } else if (entity === RECEIPT) {
      domain(key, 'm3mutation');
      if (dependency) {
        if (
          !['dependency.create', 'dependency.enroll', 'dependency.edge'].includes(raw.operation) ||
          !['reserved', 'completed'].includes(raw.state) ||
          !/^[a-f0-9]{64}$/.test(raw.creationToken) ||
          !/^[a-f0-9]{64}$/.test(raw.fingerprint) ||
          !iso(raw.createdAt)
        )
          return false;
        if (raw.state === 'completed') {
          workspaceShape(raw.result);
          if (
            raw.result.id !== raw.aggregateId ||
            raw.result.version !== raw.expectedVersion + 1 ||
            !iso(raw.completedAt)
          )
            return false;
        } else if (raw.result !== undefined || raw.completedAt !== undefined) return false;
        return bytes(raw) <= 98304;
      }
      if (
        ![
          'createImpactCase',
          'actImpactCase',
          'linkImpactCaseCommitment',
          'createImpactProposal',
          'actImpactProposal',
          'applyImpactProposal',
        ].includes(raw.operation)
      )
        return false;
      const negotiation = [
        'createImpactProposal',
        'actImpactProposal',
        'applyImpactProposal',
      ].includes(raw.operation);
      if (raw.state === 'completed' && negotiation !== Object.hasOwn(raw, 'proposalResult'))
        return false;
      if (raw.state === 'reserved' && raw.proposalResult !== undefined) return false;
      if (raw.proposalResult !== undefined) {
        validateProposal(raw.proposalResult);
        if (
          raw.proposalResult.caseId !== raw.aggregateId ||
          raw.proposalResult.decisionId !== raw.decisionId
        )
          return false;
      }
      if (raw.state === 'completed') {
        validatePublic(raw.result);
        if (
          raw.result.id !== raw.aggregateId ||
          raw.result.decisionId !== raw.decisionId ||
          (!raw.proposalResult && raw.result.version !== raw.expectedVersion + 1) ||
          (raw.proposalResult &&
            ![raw.expectedVersion, raw.expectedVersion + 1].includes(raw.result.version)) ||
          (raw.operation === 'applyImpactProposal' &&
            raw.proposalResult?.application?.mutationId !== key)
        )
          return false;
      }
      if (
        !['reserved', 'completed'].includes(raw.state) ||
        !/^[a-f0-9]{64}$/.test(raw.creationToken) ||
        !/^[a-f0-9]{64}$/.test(raw.fingerprint) ||
        !iso(raw.createdAt)
      )
        return false;
      if (
        raw.state === 'completed'
          ? !raw.result || !iso(raw.completedAt)
          : raw.result !== undefined || raw.completedAt !== undefined
      )
        return false;
    } else if (entity === MEMBERSHIP) {
      domain(key, 'casemembership');
      domain(raw.commitmentId, 'commitment');
      version(raw.linkedVersion);
      if (!iso(raw.createdAt)) return false;
    } else {
      domain(key, 'm3audit');
      if (dependency) {
        version(raw.aggregateVersion);
        if (!iso(raw.occurredAt)) return false;
        exact(
          raw.changes,
          ['workspaceVersion', 'command', 'edgeId', 'commitmentId', 'reason'],
          ['workspaceVersion', 'command'],
        );
        version(raw.changes.workspaceVersion);
        text(raw.changes.command, 100);
        if (raw.aggregateVersion !== raw.changes.workspaceVersion) return false;
        if (raw.changes.edgeId !== undefined) domain(raw.changes.edgeId, 'dependencyedge');
        if (raw.changes.commitmentId !== undefined) domain(raw.changes.commitmentId, 'commitment');
        if (raw.changes.reason !== undefined) text(raw.changes.reason, 1000);
        return bytes(raw) <= 16384;
      }
      if (
        ![
          'created',
          'commitment-linked',
          'assess',
          'edit',
          'join',
          'accept-responsibility',
          'withdraw',
          'agree',
          'start-execution',
          'resolve',
          'cancel',
          'reopen',
          'nominate',
          'acknowledge',
          'challenge',
          'decline',
          'request-revision',
          'proposal-created',
          'proposal-accept',
          'proposal-reject',
          'proposal-withdraw',
          'proposal-applied',
        ].includes(raw.action)
      )
        return false;
      version(raw.aggregateVersion);
      if (!iso(raw.occurredAt)) return false;
      exact(
        raw.changes,
        [
          'from',
          'to',
          'reason',
          'participant',
          'commitmentId',
          'closure',
          'termsDelta',
          'proposalId',
        ],
        [],
      );
      if (!['unset', ...STATES].includes(raw.changes.from) || !STATES.includes(raw.changes.to))
        return false;
      if (raw.changes.reason !== undefined) text(raw.changes.reason, 1000);
      if (raw.changes.commitmentId !== undefined) domain(raw.changes.commitmentId, 'commitment');
      if (raw.changes.participant !== undefined) {
        const p = raw.changes.participant;
        exact(
          p,
          [
            'accountId',
            'action',
            'generation',
            'reason',
            'from',
            'to',
            'participantVersion',
            'resultingGeneration',
          ],
          ['accountId', 'action', 'generation'],
        );
        text(p.accountId, 200);
        version(p.generation);
        if (
          ![
            'join',
            'nominate',
            'remove-required',
            'acknowledge',
            'accept-responsibility',
            'withdraw',
            'challenge',
            'decline',
            'request-revision',
          ].includes(p.action)
        )
          return false;
        if (p.reason !== undefined && p.reason !== '') text(p.reason, 1000);
        if (p.resultingGeneration !== undefined) {
          version(p.resultingGeneration);
          if (![p.generation, p.generation + 1].includes(p.resultingGeneration)) return false;
        }
        if (p.participantVersion !== undefined) version(p.participantVersion);
        for (const key of ['from', 'to'])
          if (
            p[key] !== undefined &&
            ![
              'unset',
              'joined',
              'acknowledged',
              'accepted',
              'challenged',
              'declined',
              'revision-requested',
              'withdrawn',
            ].includes(p[key])
          )
            return false;
      }
      if (raw.changes.proposalId !== undefined) domain(raw.changes.proposalId, 'impactproposal');
      if (raw.changes.termsDelta !== undefined) {
        exact(raw.changes.termsDelta, ['title', 'description', 'proposedResolution'], []);
        for (const [k, d] of Object.entries(raw.changes.termsDelta)) {
          exact(d, ['from', 'to']);
          text(d.from, k === 'title' ? 200 : 4000);
          text(d.to, k === 'title' ? 200 : 4000);
        }
      }
      if (raw.changes.closure !== undefined) validateClosure(raw.changes.closure);
    }
    return (
      bytes(raw) <=
      {
        [CASE]: raw.closureHistory?.some((h) => h.dependencyProof) ? 131072 : 32768,
        [AUDIT]: raw.changes?.termsDelta || raw.changes?.closure?.dependencyProof ? 65536 : 16384,
        [RECEIPT]: raw.result?.closureHistory?.some((h) => h.dependencyProof) ? 147456 : 49152,
        [MEMBERSHIP]: 2048,
      }[entity]
    );
  } catch {
    return false;
  }
}
export function publicCase(v) {
  const keys = [
    'id',
    'decisionId',
    'changeId',
    'changeVersion',
    'provenance',
    'title',
    'description',
    'proposedResolution',
    'ownerAccountId',
    'state',
    'reviewStatus',
    'consentGeneration',
    'participants',
    'commitmentRefs',
    'version',
    'createdAt',
    'updatedAt',
    'createdByAccountId',
    'lastReason',
    'closureHistory',
    'outstandingProposals',
  ];
  return Object.fromEntries(
    keys.filter((k) => Object.hasOwn(v, k)).map((k) => [k, structuredClone(v[k])]),
  );
}
export const accepted = agreement;

const PUBLIC_FIELDS = [
  'id',
  'decisionId',
  'changeId',
  'changeVersion',
  'provenance',
  'title',
  'description',
  'proposedResolution',
  'ownerAccountId',
  'state',
  'reviewStatus',
  'consentGeneration',
  'participants',
  'commitmentRefs',
  'version',
  'createdAt',
  'updatedAt',
  'createdByAccountId',
  'lastReason',
  'closureHistory',
  'outstandingProposals',
];
export const validateParticipant = validateResponse;
export function validateClosure(h) {
  exact(
    h,
    [
      'caseVersion',
      'consentGeneration',
      'caseParticipants',
      'commitments',
      'closedBy',
      'closedAt',
      'dependencyProof',
    ],
    ['caseVersion', 'consentGeneration', 'caseParticipants', 'commitments', 'closedBy', 'closedAt'],
  );
  if (h.dependencyProof !== undefined) {
    validateDependencyProof(h.dependencyProof);
    if (
      h.dependencyProof.enrollments.some(
        (e) => !h.commitments?.some((c) => c.commitmentId === e.commitmentId),
      )
    )
      fail();
    if (
      h.dependencyProof.relationships.some(
        (r) => !h.commitments?.some((c) => c.commitmentId === r.dependentId),
      )
    )
      fail();
  }
  version(h.caseVersion);
  version(h.consentGeneration);
  text(h.closedBy, 200);
  if (
    !iso(h.closedAt) ||
    !Array.isArray(h.caseParticipants) ||
    h.caseParticipants.length < 1 ||
    h.caseParticipants.length > 16 ||
    !Array.isArray(h.commitments) ||
    h.commitments.length < 1 ||
    h.commitments.length > 3
  )
    fail();
  h.caseParticipants.forEach(validateParticipant);
  if (
    new Set(h.caseParticipants.map((p) => p.accountId)).size !== h.caseParticipants.length ||
    new Set(h.commitments.map((c) => c.commitmentId)).size !== h.commitments.length
  )
    fail();
  const required = h.caseParticipants.some((p) => p.required !== undefined)
    ? h.caseParticipants.filter((p) => p.required === true)
    : h.caseParticipants.filter((p) => p.state !== 'withdrawn');
  if (
    !required.length ||
    !required.every((p) => p.state === 'accepted' && p.generation === h.consentGeneration)
  )
    fail();
  for (const c of h.commitments) {
    exact(c, ['commitmentId', 'version', 'reviewActor', 'reviewedAt', 'auditId', 'participants']);
    domain(c.commitmentId, 'commitment');
    version(c.version);
    text(c.reviewActor, 200);
    domain(c.auditId, 'commitmentaudit');
    if (
      !iso(c.reviewedAt) ||
      !Array.isArray(c.participants) ||
      c.participants.length < 1 ||
      c.participants.length > 2
    )
      fail();
    for (const p of c.participants) {
      exact(p, ['role', 'accountId', 'version', 'consentCycle']);
      if (!['assignee', 'reviewer'].includes(p.role)) fail();
      text(p.accountId, 200);
      version(p.version);
      version(p.consentCycle);
    }
    if (
      c.participants[0].role !== 'assignee' ||
      c.participants[0].accountId === c.reviewActor ||
      (c.participants.length === 2 &&
        (c.participants[1].role !== 'reviewer' || c.participants[1].accountId !== c.reviewActor))
    )
      fail();
  }
}
export function validatePublic(v) {
  exact(
    v,
    PUBLIC_FIELDS,
    PUBLIC_FIELDS.filter((k) => !['lastReason', 'outstandingProposals'].includes(k)),
  );
  domain(v.id, 'impactcase');
  domain(v.decisionId, 'decision');
  domain(v.changeId, 'decisionchange');
  version(v.version);
  version(v.changeVersion);
  version(v.consentGeneration);
  for (const [k, max] of [
    ['title', 200],
    ['description', 4000],
    ['proposedResolution', 4000],
    ['ownerAccountId', 200],
    ['createdByAccountId', 200],
  ])
    text(v[k], max);
  if (v.lastReason !== undefined) text(v.lastReason, 1000);
  if (
    !STATES.includes(v.state) ||
    !['verified', 'unverified'].includes(v.reviewStatus) ||
    (v.state === 'resolved' && v.reviewStatus !== 'verified') ||
    (v.state !== 'resolved' && v.reviewStatus !== 'unverified') ||
    !['jira-rest', 'teamwork-graph'].includes(v.provenance) ||
    !iso(v.createdAt) ||
    !iso(v.updatedAt) ||
    !Array.isArray(v.participants) ||
    v.participants.length > 16 ||
    !Array.isArray(v.commitmentRefs) ||
    v.commitmentRefs.length > 3 ||
    !Array.isArray(v.closureHistory) ||
    v.closureHistory.length > 8
  )
    fail();
  if (v.outstandingProposals !== undefined) {
    if (
      !Array.isArray(v.outstandingProposals) ||
      v.outstandingProposals.length > 4 ||
      new Set(v.outstandingProposals.map((p) => p.proposalId)).size !==
        v.outstandingProposals.length ||
      new Set(v.outstandingProposals.map((p) => p.targetId)).size !== v.outstandingProposals.length
    )
      fail();
    for (const p of v.outstandingProposals) {
      exact(p, ['proposalId', 'targetId']);
      domain(p.proposalId, 'impactproposal');
      if (!/^impactcase_[a-f0-9]{32}$|^commitment_[a-f0-9]{32}$/.test(p.targetId)) fail();
    }
  }
  v.participants.forEach(validateParticipant);
  v.closureHistory.forEach(validateClosure);
  if (
    new Set(v.participants.map((p) => p.accountId)).size !== v.participants.length ||
    new Set(v.commitmentRefs.map((c) => c.commitmentId)).size !== v.commitmentRefs.length ||
    v.closureHistory.some((h) => h.caseVersion > v.version) ||
    (v.state === 'resolved' && v.closureHistory.at(-1)?.caseVersion !== v.version)
  )
    fail();
  for (const c of v.commitmentRefs) {
    exact(c, ['commitmentId', 'linkedVersion', 'membershipId']);
    domain(c.commitmentId, 'commitment');
    version(c.linkedVersion);
    domain(c.membershipId, 'casemembership');
  }
  return v;
}
