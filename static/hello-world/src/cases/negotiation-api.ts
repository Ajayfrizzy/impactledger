import { caseCall, caseRecord, exact, str, positive, iso, domain, type ImpactCase } from './api';
export interface Party {
  actor: string;
  bindings: { role: string; version: number; generation: number }[];
}
export interface Proposal {
  id: string;
  decisionId: string;
  caseId: string;
  kind: 'participation' | 'case' | 'commitment';
  version: number;
  state: 'proposed' | 'accepted' | 'rejected' | 'withdrawn' | 'superseded' | 'applied';
  createdByAccountId: string;
  createdAt: string;
  updatedAt: string;
  caseGeneration: number;
  caseVersion: number;
  targetId: string;
  targetVersion: number;
  terms: Record<string, string | null>;
  before: Record<string, string | null>;
  termsDigest: string;
  parties: Party[];
  acceptances: {
    actor: string;
    termsDigest: string;
    proposalVersion: number;
    acceptedAt: string;
    bindings: Party['bindings'];
  }[];
  predecessorId?: string;
  reason?: string;
  application?: {
    proposalId: string;
    acceptedVersion: number;
    termsDigest: string;
    targetId: string;
    resultVersion: number;
    values: Record<string, string | null>;
    mutationId: string;
    appliedBy: string;
    appliedAt: string;
    commitmentMutationId?: string;
  };
}
const fields = [
  'id',
  'decisionId',
  'caseId',
  'kind',
  'version',
  'state',
  'createdByAccountId',
  'createdAt',
  'updatedAt',
  'caseGeneration',
  'caseVersion',
  'targetId',
  'targetVersion',
  'terms',
  'before',
  'termsDigest',
  'parties',
  'acceptances',
  'predecessorId',
  'reason',
  'application',
];
const hex = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
function bindings(v: unknown) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 4) throw new Error('Invalid bindings');
  for (const b of v) {
    exact(b, ['role', 'version', 'generation']);
    if (
      !['manager', 'affected', 'assignee', 'reviewer'].includes(String(b.role)) ||
      !Number.isInteger(b.version) ||
      Number(b.version) < 0 ||
      !Number.isInteger(b.generation) ||
      Number(b.generation) < 0
    )
      throw new Error('Invalid party');
  }
}
export function proposalRecord(v: unknown, decisionId: string, caseId: string): Proposal {
  exact(
    v,
    fields,
    fields.filter((k) => !['predecessorId', 'reason', 'application'].includes(k)),
  );
  if (
    !domain(v.id, 'impactproposal') ||
    v.decisionId !== decisionId ||
    v.caseId !== caseId ||
    !['participation', 'case', 'commitment'].includes(String(v.kind)) ||
    !['proposed', 'accepted', 'rejected', 'withdrawn', 'superseded', 'applied'].includes(
      String(v.state),
    ) ||
    !positive(v.version) ||
    !positive(v.caseGeneration) ||
    !positive(v.caseVersion) ||
    !str(v.createdByAccountId, 200) ||
    !iso(v.createdAt) ||
    !iso(v.updatedAt) ||
    !hex(v.termsDigest)
  )
    throw new Error('Invalid proposal');
  const allowed =
    v.kind === 'commitment'
      ? ['title', 'description', 'dueDate']
      : v.kind === 'case'
        ? ['proposedResolution']
        : [];
  exact(v.terms, allowed, v.kind === 'case' ? allowed : []);
  exact(v.before, Object.keys(v.terms));
  if (v.kind !== 'participation' && !Object.keys(v.terms).length) throw new Error('Empty proposal');
  for (const [k, value] of Object.entries(v.terms)) {
    if (value === null && v.kind === 'commitment' && k !== 'title') continue;
    if (
      !str(value, k === 'title' ? 200 : 4000) ||
      (k === 'dueDate' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value)))
    )
      throw new Error('Invalid terms');
  }
  for (const [k, value] of Object.entries(v.before))
    if (value !== null && !str(value, k === 'title' ? 200 : 4000))
      throw new Error('Invalid previous terms');
  if (
    v.kind === 'case'
      ? v.targetId !== caseId || v.targetVersion !== v.caseVersion
      : v.kind === 'commitment'
        ? !domain(v.targetId, 'commitment') || !positive(v.targetVersion)
        : v.targetId !== v.createdByAccountId || v.targetVersion !== 0
  )
    throw new Error('Invalid target');
  if (
    !Array.isArray(v.parties) ||
    v.parties.length > 19 ||
    !Array.isArray(v.acceptances) ||
    v.acceptances.length > 19 ||
    new Set(v.parties.map((p) => p.actor)).size !== v.parties.length ||
    new Set(v.acceptances.map((p) => p.actor)).size !== v.acceptances.length
  )
    throw new Error('Invalid parties');
  for (const p of v.parties) {
    exact(p, ['actor', 'bindings']);
    if (!str(p.actor, 200)) throw new Error('Invalid actor');
    bindings(p.bindings);
  }
  for (const a of v.acceptances) {
    exact(a, ['actor', 'termsDigest', 'proposalVersion', 'acceptedAt', 'bindings']);
    bindings(a.bindings);
    if (
      a.termsDigest !== v.termsDigest ||
      !positive(a.proposalVersion) ||
      !iso(a.acceptedAt) ||
      !v.parties.some(
        (p) => p.actor === a.actor && JSON.stringify(p.bindings) === JSON.stringify(a.bindings),
      )
    )
      throw new Error('Invalid acceptance');
  }
  if (
    (v.predecessorId !== undefined && !domain(v.predecessorId, 'impactproposal')) ||
    (v.reason !== undefined && !str(v.reason, 1000))
  )
    throw new Error('Invalid history');
  if (v.application !== undefined) {
    const a = v.application;
    exact(
      a,
      [
        'proposalId',
        'acceptedVersion',
        'termsDigest',
        'targetId',
        'resultVersion',
        'values',
        'mutationId',
        'appliedBy',
        'appliedAt',
        'commitmentMutationId',
      ],
      [
        'proposalId',
        'acceptedVersion',
        'termsDigest',
        'targetId',
        'resultVersion',
        'values',
        'mutationId',
        'appliedBy',
        'appliedAt',
      ],
    );
    if (
      v.state !== 'applied' ||
      a.proposalId !== v.id ||
      a.termsDigest !== v.termsDigest ||
      a.targetId !== v.targetId ||
      !positive(a.resultVersion) ||
      !positive(a.acceptedVersion) ||
      !domain(a.mutationId, 'm3mutation') ||
      !str(a.appliedBy, 200) ||
      !iso(a.appliedAt) ||
      JSON.stringify(a.values) !== JSON.stringify(v.terms) ||
      (a.commitmentMutationId !== undefined &&
        !domain(a.commitmentMutationId, 'commitmentmutation'))
    )
      throw new Error('Invalid application');
  }
  if (
    (v.state === 'accepted' &&
      v.kind !== 'participation' &&
      v.parties.length !== v.acceptances.length) ||
    (v.state === 'applied' && v.kind !== 'participation' && !v.application)
  )
    throw new Error('Incomplete proposal');
  return v as unknown as Proposal;
}
export async function proposalCall(
  method: string,
  payload: Record<string, unknown>,
  decisionId: string,
  caseId: string,
): Promise<{
  proposal?: Proposal;
  case?: ImpactCase;
  values?: Proposal[];
  nextCursor?: string;
  applicable?: boolean;
}> {
  const raw = await caseCall(method, payload);
  if (method === 'listImpactProposals') {
    exact(
      raw,
      ['values', 'nextCursor', 'coverage', 'complete'],
      ['values', 'coverage', 'complete'],
    );
    if (
      !Array.isArray(raw.values) ||
      raw.values.length > 20 ||
      raw.coverage !== 'bounded-observed-page' ||
      raw.complete !== false ||
      (raw.nextCursor !== undefined && !str(raw.nextCursor, 4096))
    )
      throw new Error('Invalid page');
    return {
      values: raw.values.map((p) => proposalRecord(p, decisionId, caseId)),
      nextCursor: raw.nextCursor as string | undefined,
    };
  }
  if (method === 'getImpactProposal') {
    exact(raw, ['proposal', 'applicable', 'limitations']);
    if (
      typeof raw.applicable !== 'boolean' ||
      JSON.stringify(raw.limitations) !==
        JSON.stringify(['present-authority-only', 'pre-M34-authored-history-may-be-unavailable'])
    )
      throw new Error('Invalid applicability');
    return {
      proposal: proposalRecord(raw.proposal, decisionId, caseId),
      applicable: raw.applicable,
    };
  }
  exact(raw, ['case', 'proposal', 'duplicate', 'historical']);
  if (typeof raw.duplicate !== 'boolean' || typeof raw.historical !== 'boolean')
    throw new Error('Invalid mutation');
  return {
    proposal: proposalRecord(raw.proposal, decisionId, caseId),
    case: caseRecord(raw.case, decisionId),
  };
}
