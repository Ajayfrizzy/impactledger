import { invoke } from '../bridge';
export const states = [
  'identified',
  'assessing',
  'agreed',
  'executing',
  'resolved',
  'cancelled',
] as const;
export interface CaseParticipant {
  accountId: string;
  state:
    | 'joined'
    | 'acknowledged'
    | 'accepted'
    | 'challenged'
    | 'declined'
    | 'revision-requested'
    | 'withdrawn';
  required?: boolean;
  approvedBy?: string;
  approvedAt?: string;
  reason?: string;
  version: number;
  generation: number;
  acceptedAt?: string;
}
export interface Closure {
  caseVersion: number;
  consentGeneration: number;
  caseParticipants: CaseParticipant[];
  commitments: {
    commitmentId: string;
    version: number;
    reviewActor: string;
    reviewedAt: string;
    auditId: string;
    participants: { role: string; accountId: string; version: number; consentCycle: number }[];
  }[];
  closedBy: string;
  closedAt: string;
  dependencyProof?: {
    schemaVersion: 1;
    digest: string;
    references: { kind: string; id: string; version?: number }[];
    enrollments: { commitmentId: string; workspaceId: string; membershipId: string }[];
    relationships: {
      workspaceId: string;
      workspaceVersion: number;
      edgeId: string;
      dependentId: string;
      prerequisiteId: string;
      prerequisiteVersion: number;
    }[];
  };
}
export interface ImpactCase {
  id: string;
  decisionId: string;
  changeId: string;
  changeVersion: number;
  provenance: 'jira-rest' | 'teamwork-graph';
  title: string;
  description: string;
  proposedResolution: string;
  ownerAccountId: string;
  state: (typeof states)[number];
  reviewStatus: 'verified' | 'unverified';
  consentGeneration: number;
  participants: CaseParticipant[];
  commitmentRefs: { commitmentId: string; linkedVersion: number; membershipId: string }[];
  version: number;
  createdAt: string;
  updatedAt: string;
  createdByAccountId: string;
  lastReason?: string;
  closureHistory: Closure[];
  outstandingProposals?: { proposalId: string; targetId: string }[];
}
export interface CaseDetail {
  case: ImpactCase;
  evidence: {
    availability: 'unavailable' | 'available';
    provider?: string;
    kind?: string;
    source?: string;
    target?: string;
    observedAt?: string;
    classification?: string;
  };
  resolutionHealth: 'healthy' | 'reassessment-needed' | 'unavailable';
  reassessmentReasons?: string[];
  capabilities: { canManage: boolean; canParticipate: boolean };
}
export interface CaseAudit {
  id: string;
  aggregateId: string;
  aggregateVersion: number;
  actorAccountId: string;
  action: string;
  occurredAt: string;
  changes: Record<string, unknown>;
}
export interface Page<T> {
  values: T[];
  nextCursor?: string;
  coverage: 'bounded-observed-page';
  complete: false;
  exclusions?: string[];
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
export function exact(
  v: unknown,
  allowed: string[],
  required = allowed,
): asserts v is Record<string, unknown> {
  if (
    !object(v) ||
    Object.keys(v).some((k) => !allowed.includes(k)) ||
    required.some((k) => !Object.hasOwn(v, k))
  )
    throw new Error('Invalid case response');
}
export const str = (v: unknown, max = 4000) =>
  typeof v === 'string' && v.length > 0 && v.length <= max;
export const positive = (v: unknown) =>
  Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= 2147483647;
export const iso = (v: unknown) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export const domain = (v: unknown, p: string) =>
  typeof v === 'string' && new RegExp(`^${p}_[a-f0-9]{32}$`).test(v);
export function participant(v: unknown) {
  exact(
    v,
    [
      'accountId',
      'state',
      'version',
      'generation',
      'acceptedAt',
      'required',
      'approvedBy',
      'approvedAt',
      'reason',
    ],
    ['accountId', 'state', 'version', 'generation'],
  );
  if (
    !str(v.accountId, 200) ||
    ![
      'joined',
      'acknowledged',
      'accepted',
      'challenged',
      'declined',
      'revision-requested',
      'withdrawn',
    ].includes(String(v.state)) ||
    !positive(v.version) ||
    !positive(v.generation) ||
    (v.state === 'accepted' && !iso(v.acceptedAt))
  )
    throw new Error('Invalid participant');
  if (
    (v.required !== undefined &&
      (typeof v.required !== 'boolean' || !str(v.approvedBy, 200) || !iso(v.approvedAt))) ||
    (v.required === undefined && (v.approvedBy !== undefined || v.approvedAt !== undefined)) ||
    (v.reason !== undefined && !str(v.reason, 1000))
  )
    throw new Error('Invalid approval');
}
export function caseRecord(v: unknown, decisionId: string): ImpactCase {
  const fields = [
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
  exact(
    v,
    fields,
    fields.filter((k) => !['lastReason', 'outstandingProposals'].includes(k)),
  );
  if (
    !domain(v.id, 'impactcase') ||
    v.decisionId !== decisionId ||
    !domain(v.changeId, 'decisionchange') ||
    !positive(v.changeVersion) ||
    !positive(v.version) ||
    !positive(v.consentGeneration) ||
    !states.includes(v.state as ImpactCase['state']) ||
    !['verified', 'unverified'].includes(String(v.reviewStatus)) ||
    !['jira-rest', 'teamwork-graph'].includes(String(v.provenance)) ||
    !str(v.title, 200) ||
    !str(v.description) ||
    !str(v.proposedResolution) ||
    !str(v.ownerAccountId, 200) ||
    !str(v.createdByAccountId, 200) ||
    !iso(v.createdAt) ||
    !iso(v.updatedAt) ||
    (v.lastReason !== undefined && !str(v.lastReason, 1000))
  )
    throw new Error('Invalid case');
  if (
    !Array.isArray(v.participants) ||
    v.participants.length > 16 ||
    new Set(v.participants.map((p) => (object(p) ? p.accountId : null))).size !==
      v.participants.length
  )
    throw new Error('Invalid participants');
  v.participants.forEach(participant);
  if (!Array.isArray(v.commitmentRefs) || v.commitmentRefs.length > 3)
    throw new Error('Invalid commitments');
  for (const c of v.commitmentRefs) {
    exact(c, ['commitmentId', 'linkedVersion', 'membershipId']);
    if (
      !domain(c.commitmentId, 'commitment') ||
      !domain(c.membershipId, 'casemembership') ||
      !positive(c.linkedVersion)
    )
      throw new Error('Invalid commitment');
  }
  if (
    new Set(v.commitmentRefs.map((c) => c.commitmentId)).size !== v.commitmentRefs.length ||
    !Array.isArray(v.closureHistory) ||
    v.closureHistory.length > 8
  )
    throw new Error('Invalid history');
  if (v.outstandingProposals !== undefined) {
    if (
      !Array.isArray(v.outstandingProposals) ||
      v.outstandingProposals.length > 4 ||
      new Set(v.outstandingProposals.map((p) => p.proposalId)).size !==
        v.outstandingProposals.length
    )
      throw new Error('Invalid negotiations');
    for (const p of v.outstandingProposals) {
      exact(p, ['proposalId', 'targetId']);
      if (
        !domain(p.proposalId, 'impactproposal') ||
        (!domain(p.targetId, 'impactcase') && !domain(p.targetId, 'commitment'))
      )
        throw new Error('Invalid outstanding target');
    }
  }
  validateClosures(v.closureHistory);
  return v as unknown as ImpactCase;
}
export function validateClosures(history: unknown) {
  if (!Array.isArray(history) || history.length > 8) throw new Error('Invalid closure history');
  for (const h of history) {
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
      [
        'caseVersion',
        'consentGeneration',
        'caseParticipants',
        'commitments',
        'closedBy',
        'closedAt',
      ],
    );
    if (h.dependencyProof !== undefined) {
      const proof = h.dependencyProof;
      exact(proof, ['schemaVersion', 'digest', 'references', 'relationships', 'enrollments']);
      if (!Array.isArray(proof.enrollments) || proof.enrollments.length > 3)
        throw new Error('Invalid enrollment proof');
      for (const e of proof.enrollments) {
        exact(e, ['commitmentId', 'workspaceId', 'membershipId']);
        if (
          !domain(e.commitmentId, 'commitment') ||
          !domain(e.workspaceId, 'dependencyworkspace') ||
          !domain(e.membershipId, 'dependencymember')
        )
          throw new Error('Invalid enrollment reference');
      }
      if (!Array.isArray(proof.relationships) || proof.relationships.length > 12)
        throw new Error('Invalid historical relationships');
      for (const r of proof.relationships) {
        exact(r, [
          'workspaceId',
          'workspaceVersion',
          'edgeId',
          'dependentId',
          'prerequisiteId',
          'prerequisiteVersion',
        ]);
        if (
          !domain(r.workspaceId, 'dependencyworkspace') ||
          !positive(r.workspaceVersion) ||
          !domain(r.edgeId, 'dependencyedge') ||
          !domain(r.dependentId, 'commitment') ||
          !domain(r.prerequisiteId, 'commitment') ||
          !positive(r.prerequisiteVersion)
        )
          throw new Error('Invalid historical relationship');
      }
      if (
        proof.schemaVersion !== 1 ||
        typeof proof.digest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(proof.digest) ||
        !Array.isArray(proof.references) ||
        proof.references.length < 1 ||
        proof.references.length > 43
      )
        throw new Error('Invalid dependency proof');
      const prefixes: Record<string, string> = {
        workspace: 'dependencyworkspace',
        membership: 'dependencymember',
        commitment: 'commitment',
        decision: 'decision',
      };
      for (const r of proof.references) {
        exact(r, ['kind', 'id', 'version'], ['kind', 'id']);
        if (
          typeof r.kind !== 'string' ||
          !Object.hasOwn(prefixes, r.kind) ||
          !domain(r.id, prefixes[r.kind]) ||
          (r.kind !== 'membership' && !positive(r.version))
        )
          throw new Error('Invalid dependency reference');
      }
    }
    if (
      !positive(h.caseVersion) ||
      !positive(h.consentGeneration) ||
      !str(h.closedBy, 200) ||
      !iso(h.closedAt) ||
      !Array.isArray(h.caseParticipants) ||
      h.caseParticipants.length > 16 ||
      !Array.isArray(h.commitments) ||
      h.commitments.length < 1 ||
      h.commitments.length > 3
    )
      throw new Error('Invalid closure');
    h.caseParticipants.forEach(participant);
    for (const c of h.commitments) {
      exact(c, ['commitmentId', 'version', 'reviewActor', 'reviewedAt', 'auditId', 'participants']);
      if (
        !domain(c.commitmentId, 'commitment') ||
        !domain(c.auditId, 'commitmentaudit') ||
        !positive(c.version) ||
        !str(c.reviewActor, 200) ||
        !iso(c.reviewedAt) ||
        !Array.isArray(c.participants) ||
        c.participants.length < 1 ||
        c.participants.length > 2
      )
        throw new Error('Invalid review proof');
      for (const p of c.participants) {
        exact(p, ['role', 'accountId', 'version', 'consentCycle']);
        if (
          !['assignee', 'reviewer'].includes(String(p.role)) ||
          !str(p.accountId, 200) ||
          !positive(p.version) ||
          !positive(p.consentCycle)
        )
          throw new Error('Invalid consent');
      }
    }
  }
}
export async function caseCall(method: string, payload: Record<string, unknown>): Promise<unknown> {
  const raw: unknown = await invoke(method, payload);
  exact(raw, ['ok', 'data', 'error'], ['ok']);
  if (raw.ok === false && object(raw.error) && raw.error.code === 'DEPENDENCY_BUDGET')
    throw new Error(
      'Dependency case closure exceeds the atomic allocation. No closure was written;independent contract review is required.',
    );
  if (raw.ok !== true || !Object.hasOwn(raw, 'data') || Object.hasOwn(raw, 'error'))
    throw new Error(
      object(raw.error) && raw.error.code === 'CONFLICT'
        ? 'This case changed. Reload before retrying.'
        : 'Resolution cases are unavailable. Retry explicitly.',
    );
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 524288)
    throw new Error('Case response unavailable');
  return raw.data;
}
export function mutation(v: unknown, decision: string) {
  exact(v, ['case', 'duplicate', 'historical']);
  if (typeof v.duplicate !== 'boolean' || typeof v.historical !== 'boolean')
    throw new Error('Invalid result');
  return { case: caseRecord(v.case, decision), duplicate: v.duplicate, historical: v.historical };
}
export function detail(v: unknown, decision: string): CaseDetail {
  exact(
    v,
    ['case', 'evidence', 'resolutionHealth', 'capabilities', 'reassessmentReasons'],
    ['case', 'evidence', 'resolutionHealth', 'capabilities'],
  );
  if (
    v.reassessmentReasons !== undefined &&
    (!Array.isArray(v.reassessmentReasons) ||
      v.reassessmentReasons.length > 32 ||
      v.reassessmentReasons.some((r) => !str(r, 100)))
  )
    throw new Error('Invalid reassessment reasons');
  caseRecord(v.case, decision);
  exact(v.capabilities, ['canManage', 'canParticipate']);
  if (
    typeof v.capabilities.canManage !== 'boolean' ||
    typeof v.capabilities.canParticipate !== 'boolean' ||
    !['healthy', 'reassessment-needed', 'unavailable'].includes(String(v.resolutionHealth))
  )
    throw new Error('Invalid detail');
  if (object(v.evidence) && v.evidence.availability === 'unavailable')
    exact(v.evidence, ['availability']);
  else {
    exact(v.evidence, [
      'availability',
      'provider',
      'kind',
      'source',
      'target',
      'observedAt',
      'classification',
    ]);
    if (
      v.evidence.availability !== 'available' ||
      !['jira-rest', 'teamwork-graph'].includes(String(v.evidence.provider)) ||
      !['explicit-link', 'issue-relationship', 'issue-goal', 'space-team', 'team-space'].includes(
        String(v.evidence.kind),
      ) ||
      !str(v.evidence.source, 1200) ||
      !str(v.evidence.target, 1200) ||
      !iso(v.evidence.observedAt) ||
      v.evidence.classification !== 'present-relationship-observation'
    )
      throw new Error('Invalid evidence');
  }
  return v as unknown as CaseDetail;
}
export function page(v: unknown, decision: string): Page<ImpactCase> {
  exact(
    v,
    ['values', 'nextCursor', 'coverage', 'complete', 'exclusions'],
    ['values', 'coverage', 'complete', 'exclusions'],
  );
  if (
    !Array.isArray(v.values) ||
    v.values.length > 20 ||
    v.coverage !== 'bounded-observed-page' ||
    v.complete !== false ||
    (v.nextCursor !== undefined && !str(v.nextCursor, 4096)) ||
    JSON.stringify(v.exclusions) !== JSON.stringify(['private-provider-references', 'reservations'])
  )
    throw new Error('Invalid page');
  return { ...v, values: v.values.map((c) => caseRecord(c, decision)) } as Page<ImpactCase>;
}
export function auditPage(v: unknown, caseId: string): Page<CaseAudit> {
  exact(v, ['values', 'nextCursor', 'coverage', 'complete'], ['values', 'coverage', 'complete']);
  if (
    !Array.isArray(v.values) ||
    v.values.length > 20 ||
    v.coverage !== 'bounded-observed-page' ||
    v.complete !== false ||
    (v.nextCursor !== undefined && !str(v.nextCursor, 4096))
  )
    throw new Error('Invalid history');
  for (const e of v.values) {
    exact(e, [
      'id',
      'aggregateId',
      'aggregateVersion',
      'actorAccountId',
      'action',
      'occurredAt',
      'changes',
    ]);
    if (
      !domain(e.id, 'm3audit') ||
      e.aggregateId !== caseId ||
      !positive(e.aggregateVersion) ||
      !str(e.actorAccountId, 200) ||
      !str(e.action, 40) ||
      !iso(e.occurredAt)
    )
      throw new Error('Invalid audit');
    exact(
      e.changes,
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
    if (
      !['unset', ...states].includes(String(e.changes.from)) ||
      !states.includes(e.changes.to as ImpactCase['state'])
    )
      throw new Error('Invalid audit state');
    if (e.changes.reason !== undefined && !str(e.changes.reason, 1000))
      throw new Error('Invalid audit reason');
    if (e.changes.commitmentId !== undefined && !domain(e.changes.commitmentId, 'commitment'))
      throw new Error('Invalid audit link');
    if (e.changes.participant !== undefined) {
      exact(
        e.changes.participant,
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
      if (
        !str(e.changes.participant.accountId, 200) ||
        ![
          'join',
          'nominate',
          'remove-required',
          'withdraw',
          'accept-responsibility',
          'acknowledge',
          'challenge',
          'decline',
          'request-revision',
        ].includes(String(e.changes.participant.action)) ||
        !positive(e.changes.participant.generation)
      )
        throw new Error('Invalid audit consent');
      if (
        e.changes.participant.resultingGeneration !== undefined &&
        (!positive(e.changes.participant.resultingGeneration) ||
          ![
            e.changes.participant.generation,
            Number(e.changes.participant.generation) + 1,
          ].includes(e.changes.participant.resultingGeneration))
      )
        throw new Error('Invalid response generation');
      if (
        e.changes.participant.participantVersion !== undefined &&
        !positive(e.changes.participant.participantVersion)
      )
        throw new Error('Invalid response version');
    }
    if (e.changes.proposalId !== undefined && !domain(e.changes.proposalId, 'impactproposal'))
      throw new Error('Invalid proposal audit');
    if (e.changes.termsDelta !== undefined) {
      exact(e.changes.termsDelta, ['title', 'description', 'proposedResolution'], []);
      for (const [k, d] of Object.entries(e.changes.termsDelta)) {
        exact(d, ['from', 'to']);
        if (!str(d.from, k === 'title' ? 200 : 4000) || !str(d.to, k === 'title' ? 200 : 4000))
          throw new Error('Invalid historical terms');
      }
    }
    if (e.changes.closure !== undefined) validateClosures([e.changes.closure]);
  }
  return v as unknown as Page<CaseAudit>;
}
