import { dueDate } from '../commitments/validation.mjs';
import { exact, domain, version, text, fail, hash, bytes } from '../cases/records.mjs';
export const PROPOSAL_STATES = [
  'proposed',
  'accepted',
  'rejected',
  'withdrawn',
  'superseded',
  'applied',
];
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
export const digest = (p) =>
  hash([p.kind, p.targetId, p.targetVersion, p.terms, p.before, p.caseGeneration, p.parties]);
export function publicProposal(p) {
  return Object.fromEntries(
    fields.filter((k) => Object.hasOwn(p, k)).map((k) => [k, structuredClone(p[k])]),
  );
}
const iso = (v) =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export function validateProposal(p) {
  exact(
    p,
    fields,
    fields.filter((k) => !['predecessorId', 'reason', 'application'].includes(k)),
  );
  domain(p.id, 'impactproposal');
  domain(p.decisionId, 'decision');
  domain(p.caseId, 'impactcase');
  version(p.version);
  version(p.caseGeneration);
  version(p.caseVersion);
  if (
    !['participation', 'case', 'commitment'].includes(p.kind) ||
    !PROPOSAL_STATES.includes(p.state) ||
    !iso(p.createdAt) ||
    !iso(p.updatedAt)
  )
    fail();
  text(p.createdByAccountId, 200);
  if (p.kind === 'commitment') {
    domain(p.targetId, 'commitment');
    version(p.targetVersion);
    exact(p.terms, ['title', 'description', 'dueDate'], []);
    if (!Object.keys(p.terms).length) fail();
    for (const [k, v] of Object.entries(p.terms)) {
      if (v === null && k !== 'title') continue;
      text(v, k === 'title' ? 200 : 4000);
      if (k === 'dueDate') dueDate(v);
    }
    exact(p.before, Object.keys(p.terms));
    for (const [k, v] of Object.entries(p.before)) {
      if (v === null && k !== 'title') continue;
      text(v, k === 'title' ? 200 : 4000);
      if (k === 'dueDate') dueDate(v);
    }
  } else if (p.kind === 'case') {
    if (p.targetId !== p.caseId || p.targetVersion !== p.caseVersion) fail();
    exact(p.terms, ['proposedResolution']);
    text(p.terms.proposedResolution, 4000);
    exact(p.before, ['proposedResolution']);
    text(p.before.proposedResolution, 4000);
  } else {
    if (p.targetId !== p.createdByAccountId || p.targetVersion !== 0) fail();
    exact(p.terms, []);
    exact(p.before, []);
  }
  if (
    !Array.isArray(p.parties) ||
    p.parties.length > 19 ||
    !Array.isArray(p.acceptances) ||
    p.acceptances.length > 19 ||
    new Set(p.parties.map((x) => x.actor)).size !== p.parties.length ||
    new Set(p.acceptances.map((x) => x.actor)).size !== p.acceptances.length
  )
    fail();
  for (const party of p.parties) {
    exact(party, ['actor', 'bindings']);
    text(party.actor, 200);
    if (!Array.isArray(party.bindings) || !party.bindings.length || party.bindings.length > 4)
      fail();
    for (const b of party.bindings) {
      exact(b, ['role', 'version', 'generation']);
      if (
        !['manager', 'affected', 'assignee', 'reviewer'].includes(b.role) ||
        !Number.isInteger(b.version) ||
        b.version < 0 ||
        !Number.isInteger(b.generation) ||
        b.generation < 0
      )
        fail();
    }
  }
  if (p.termsDigest !== digest(p)) fail();
  for (const a of p.acceptances) {
    exact(a, ['actor', 'termsDigest', 'proposalVersion', 'acceptedAt', 'bindings']);
    if (
      !iso(a.acceptedAt) ||
      a.termsDigest !== p.termsDigest ||
      !p.parties.some((x) => x.actor === a.actor && hash(x.bindings) === hash(a.bindings))
    )
      fail();
    version(a.proposalVersion);
    if (a.proposalVersion >= p.version) fail();
  }
  if (
    p.kind !== 'participation' &&
    ['accepted', 'applied'].includes(p.state) &&
    p.acceptances.length !== p.parties.length
  )
    fail();
  if (
    p.kind === 'participation' &&
    (p.parties.length ||
      p.acceptances.length ||
      p.application ||
      p.predecessorId ||
      p.state === 'accepted')
  )
    fail();
  if (
    p.kind !== 'participation' &&
    !p.parties.some((p) => p.bindings.some((b) => b.role === 'manager'))
  )
    fail();
  if (p.predecessorId !== undefined) domain(p.predecessorId, 'impactproposal');
  if (p.reason !== undefined) text(p.reason, 1000);
  if (p.application !== undefined) {
    exact(
      p.application,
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
      p.state !== 'applied' ||
      p.application.proposalId !== p.id ||
      p.application.termsDigest !== p.termsDigest ||
      p.application.targetId !== p.targetId ||
      hash(p.application.values) !== hash(p.terms) ||
      !iso(p.application.appliedAt)
    )
      fail();
    version(p.application.resultVersion);
    version(p.application.acceptedVersion);
    domain(p.application.mutationId, 'm3mutation');
    if (p.application.commitmentMutationId !== undefined)
      domain(p.application.commitmentMutationId, 'commitmentmutation');
    text(p.application.appliedBy, 200);
  }
  if (p.state === 'applied' && p.kind !== 'participation' && !p.application) fail();
  if (bytes(p) > 32768) fail();
  return p;
}
export function validProposal(raw, key) {
  try {
    exact(
      raw,
      [
        ...fields.filter((k) => k !== 'id'),
        'creationState',
        'creationToken',
        'creationReceiptId',
        'creationFingerprint',
      ],
      fields
        .filter((k) => !['id', 'predecessorId', 'reason', 'application'].includes(k))
        .concat(['creationState', 'creationToken', 'creationReceiptId', 'creationFingerprint']),
    );
    if (
      raw.creationState !== 'committed' ||
      !['creationToken', 'creationFingerprint'].every((k) => /^[a-f0-9]{64}$/.test(raw[k]))
    )
      return false;
    domain(raw.creationReceiptId, 'm3mutation');
    validateProposal(publicProposal({ ...raw, id: key }));
    return true;
  } catch {
    return false;
  }
}
