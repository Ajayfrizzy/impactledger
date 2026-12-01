import { exact, str, domain, positive, iso, participant, validateClosures } from '../cases/api';
type RecordValue = Record<string, unknown>;
export interface ConsequenceDocument extends RecordValue {
  schemaVersion: 'impactledger.consequence-export.v1';
  decision: RecordValue;
}
const reject = (): never => {
  throw new Error('Consequence export could not be validated. Prepare it again.');
};
const list = (v: unknown, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length > max) reject();
  return v as unknown[];
};
const text = (v: unknown, max: number) => {
  if (!str(v, max)) reject();
};
const ver = (v: unknown) => {
  if (!positive(v)) reject();
};
const hex = (v: unknown) => {
  if (typeof v !== 'string' || !/^[a-f0-9]{64}$/.test(v)) reject();
};
function fields(v: unknown, keys: string[], optional: string[] = []): asserts v is RecordValue {
  exact(
    v,
    keys,
    keys.filter((k) => !optional.includes(k)),
  );
}
function delta(v: unknown) {
  fields(v, ['from', 'to']);
  if (!['from', 'to'].every((k) => typeof v[k] === 'string' || typeof v[k] === 'number')) reject();
}
function history(v: unknown) {
  fields(
    v,
    [
      'caseVersion',
      'consentGeneration',
      'closedBy',
      'closedAt',
      'caseParticipants',
      'commitments',
      'dependencyEvidence',
    ],
    ['dependencyEvidence'],
  );
  const copy = { ...v };
  delete copy.dependencyEvidence;
  validateClosures([copy]);
  if (v.dependencyEvidence !== undefined) {
    fields(v.dependencyEvidence, ['digest', 'disclosure']);
    hex(v.dependencyEvidence.digest);
    if (v.dependencyEvidence.disclosure !== 'source-references-excluded') reject();
  }
}
function terms(v: unknown, kind: unknown) {
  fields(
    v,
    kind === 'case'
      ? ['proposedResolution']
      : kind === 'commitment'
        ? ['title', 'description', 'dueDate']
        : [],
    kind === 'commitment' ? ['title', 'description', 'dueDate'] : [],
  );
  for (const [k, val] of Object.entries(v)) {
    if (val === null && kind === 'commitment' && k !== 'title') continue;
    text(val, k === 'title' ? 200 : 4000);
    if (k === 'dueDate' && !/^\d{4}-\d{2}-\d{2}$/.test(String(val))) reject();
  }
}
function bindings(v: unknown) {
  if (list(v, 4).length < 1) reject();
  for (const b of list(v, 4)) {
    fields(b, ['role', 'version', 'generation']);
    if (
      !['manager', 'affected', 'assignee', 'reviewer'].includes(String(b.role)) ||
      !Number.isInteger(b.version) ||
      Number(b.version) < 0 ||
      !Number.isInteger(b.generation) ||
      Number(b.generation) < 0
    )
      reject();
  }
}
export function validateConsequence(raw: unknown, decisionId: string): ConsequenceDocument {
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 524288) reject();
  fields(raw, ['ok', 'data']);
  if (raw.ok !== true) reject();
  const d = raw.data;
  const arrays = [
    'changes',
    'cases',
    'proposals',
    'auditHistory',
    'workspaces',
    'dependencies',
    'externalReferences',
  ];
  fields(d, [
    'schemaVersion',
    'generatedAt',
    'requestedByAccountId',
    'decision',
    ...arrays,
    'completeness',
  ]);
  if (d.schemaVersion !== 'impactledger.consequence-export.v1' || !iso(d.generatedAt)) reject();
  text(d.requestedByAccountId, 200);
  const root = d.decision;
  fields(
    root,
    [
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
    ],
    [
      'projectKey',
      'supersededByDecisionId',
      'deletionState',
      'deletionRequestedAt',
      'deletionRequestedByAccountId',
    ],
  );
  if (
    root.id !== decisionId ||
    !domain(root.id, 'decision') ||
    ![root.ownerAccountId, root.createdByAccountId].includes(d.requestedByAccountId) ||
    !iso(root.createdAt) ||
    !iso(root.updatedAt) ||
    !['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(String(root.status))
  )
    reject();
  ver(root.version);
  text(root.title, 120);
  text(root.description, 5000);
  text(root.rationale, 5000);
  text(root.ownerAccountId, 200);
  text(root.createdByAccountId, 200);
  if (root.supersededByDecisionId !== undefined && !domain(root.supersededByDecisionId, 'decision'))
    reject();
  if (root.projectKey !== undefined && !/^[A-Z][A-Z0-9_]{1,19}$/.test(String(root.projectKey)))
    reject();
  if (
    root.deletionState !== undefined &&
    (root.deletionState !== 'requested' ||
      !iso(root.deletionRequestedAt) ||
      !str(root.deletionRequestedByAccountId, 200))
  )
    reject();
  const included = new Set<string>([decisionId]),
    byKind: Record<string, Set<string>> = {};
  const maxima: Record<string, number> = {
    changes: 20,
    cases: 3,
    proposals: 20,
    auditHistory: 20,
    workspaces: 3,
    dependencies: 12,
    externalReferences: 512,
  };
  for (const key of arrays) {
    const values = list(d[key], maxima[key]);
    byKind[key] = new Set();
    for (const value of values) {
      fields(
        value,
        key === 'externalReferences'
          ? ['kind', 'id', 'classification']
          : Object.keys((value ?? {}) as object),
      );
      if (typeof value.id !== 'string' || byKind[key].has(value.id)) reject();
      byKind[key].add(String(value.id));
      if (key !== 'externalReferences') included.add(String(value.id));
    }
  }
  const references = new Set<string>();
  for (const r of d.externalReferences as unknown[]) {
    fields(r, ['kind', 'id', 'classification']);
    const prefixes: Record<string, string> = {
      decision: 'decision',
      change: 'decisionchange',
      commitment: 'commitment',
      'commitment-audit': 'commitmentaudit',
      proposal: 'impactproposal',
    };
    if (
      typeof r.kind !== 'string' ||
      !Object.hasOwn(prefixes, r.kind) ||
      !domain(r.id, prefixes[r.kind]) ||
      r.classification !== 'external-authored-reference' ||
      included.has(String(r.id))
    )
      reject();
    references.add(`${r.kind}:${r.id}`);
  }
  const used = new Set<string>();
  const ref = (kind: string, id: unknown) => {
    const prefixes: Record<string, string> = {
      decision: 'decision',
      change: 'decisionchange',
      commitment: 'commitment',
      'commitment-audit': 'commitmentaudit',
      proposal: 'impactproposal',
    };
    if (!Object.hasOwn(prefixes, kind) || !domain(id, prefixes[kind])) reject();
    if (typeof id !== 'string') reject();
    if (included.has(String(id))) return;
    if (!references.has(`${kind}:${id}`)) reject();
    used.add(`${kind}:${id}`);
  };
  if (root.supersededByDecisionId) ref('decision', root.supersededByDecisionId);
  const closureRefs = (h: RecordValue) => {
    history(h);
    for (const c of h.commitments as RecordValue[]) {
      ref('commitment', c.commitmentId);
      ref('commitment-audit', c.auditId);
    }
  };
  for (const c of d.changes as unknown[]) {
    fields(c, [
      'id',
      'decisionId',
      'kind',
      'fromVersion',
      'toVersion',
      'actorAccountId',
      'occurredAt',
      'changes',
    ]);
    if (
      !domain(c.id, 'decisionchange') ||
      c.decisionId !== decisionId ||
      !iso(c.occurredAt) ||
      !['baseline', 'revision', 'successor', 'lifecycle', 'administrative'].includes(
        String(c.kind),
      ) ||
      !Number.isInteger(c.fromVersion) ||
      Number(c.fromVersion) < 0
    )
      reject();
    ver(c.toVersion);
    if (
      Number(c.toVersion) !== Number(c.fromVersion) + 1 ||
      Number(c.toVersion) > Number(root.version)
    )
      reject();
    text(c.actorAccountId, 200);
    fields(
      c.changes,
      [
        'title',
        'description',
        'rationale',
        'projectKey',
        'status',
        'supersededByDecisionId',
        'deletionState',
        'deletionRequestedAt',
        'deletionRequestedByAccountId',
      ],
      [
        'title',
        'description',
        'rationale',
        'projectKey',
        'status',
        'supersededByDecisionId',
        'deletionState',
        'deletionRequestedAt',
        'deletionRequestedByAccountId',
      ],
    );
    for (const [key, v] of Object.entries(c.changes)) {
      delta(v);
      for (const value of Object.values(v as RecordValue)) {
        text(
          value,
          key === 'title' ? 120 : ['description', 'rationale'].includes(key) ? 5000 : 512,
        );
      }
      if (key === 'supersededByDecisionId') {
        for (const id of Object.values(v as RecordValue))
          if (domain(id, 'decision')) ref('decision', id);
      }
    }
  }
  for (const c of d.cases as unknown[]) {
    fields(
      c,
      [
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
        'participants',
        'commitmentRefs',
        'closureHistory',
      ],
      ['lastReason'],
    );
    if (
      !domain(c.id, 'impactcase') ||
      c.decisionId !== decisionId ||
      !domain(c.changeId, 'decisionchange') ||
      !iso(c.createdAt) ||
      !iso(c.updatedAt) ||
      !['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled'].includes(
        String(c.state),
      ) ||
      !['unverified', 'verified'].includes(String(c.reviewStatus))
    )
      reject();
    ver(c.version);
    ver(c.changeVersion);
    if (Number(c.changeVersion) > Number(root.version)) reject();
    ver(c.consentGeneration);
    text(c.title, 200);
    text(c.description, 4000);
    text(c.proposedResolution, 4000);
    text(c.ownerAccountId, 200);
    text(c.createdByAccountId, 200);
    if (c.lastReason !== undefined) text(c.lastReason, 1000);
    ref('change', c.changeId);
    for (const p of list(c.participants, 16)) participant(p);
    for (const r of list(c.commitmentRefs, 3)) {
      fields(r, ['commitmentId', 'linkedVersion']);
      if (!domain(r.commitmentId, 'commitment')) reject();
      ver(r.linkedVersion);
      ref('commitment', r.commitmentId);
    }
    for (const h of list(c.closureHistory, 8)) closureRefs(h as RecordValue);
  }
  for (const p of d.proposals as unknown[]) {
    fields(
      p,
      [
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
        'application',
      ],
      ['predecessorId', 'reason', 'application'],
    );
    if (
      !domain(p.id, 'impactproposal') ||
      p.decisionId !== decisionId ||
      !byKind.cases.has(String(p.caseId)) ||
      !['case', 'commitment', 'participation'].includes(String(p.kind)) ||
      !['proposed', 'accepted', 'rejected', 'withdrawn', 'superseded', 'applied'].includes(
        String(p.state),
      ) ||
      !iso(p.createdAt) ||
      !iso(p.updatedAt)
    )
      reject();
    text(p.createdByAccountId, 200);
    ver(p.version);
    ver(p.caseGeneration);
    ver(p.caseVersion);
    const parentCase = (d.cases as RecordValue[]).find((c) => c.id === p.caseId)!;
    if (
      Number(p.caseVersion) > Number(parentCase.version) ||
      Number(p.caseGeneration) > Number(parentCase.consentGeneration)
    )
      reject();
    hex(p.termsDigest);
    terms(p.terms, p.kind);
    terms(p.before, p.kind);
    if (
      p.kind === 'commitment' &&
      (!Object.keys(p.terms as object).length ||
        Object.keys(p.terms as object)
          .sort()
          .join() !==
          Object.keys(p.before as object)
            .sort()
            .join())
    )
      reject();
    if (
      p.kind === 'case'
        ? p.targetId !== p.caseId || p.targetVersion !== p.caseVersion
        : p.kind === 'commitment'
          ? !domain(p.targetId, 'commitment') || !positive(p.targetVersion)
          : p.targetId !== p.createdByAccountId || p.targetVersion !== 0
    )
      reject();
    const partyActors = new Set<string>();
    for (const party of list(p.parties, 19)) {
      fields(party, ['actor', 'bindings']);
      text(party.actor, 200);
      if (partyActors.has(String(party.actor))) reject();
      partyActors.add(String(party.actor));
      bindings(party.bindings);
    }
    const acceptedActors = new Set<string>();
    for (const a of list(p.acceptances, 19)) {
      fields(a, ['actor', 'termsDigest', 'proposalVersion', 'acceptedAt', 'bindings']);
      text(a.actor, 200);
      if (a.termsDigest !== p.termsDigest || !iso(a.acceptedAt)) reject();
      if (
        !partyActors.has(String(a.actor)) ||
        acceptedActors.has(String(a.actor)) ||
        Number(a.proposalVersion) >= Number(p.version)
      )
        reject();
      if (
        !(p.parties as RecordValue[]).some(
          (party) =>
            party.actor === a.actor &&
            JSON.stringify(party.bindings) === JSON.stringify(a.bindings),
        )
      )
        reject();
      acceptedActors.add(String(a.actor));
      ver(a.proposalVersion);
      bindings(a.bindings);
    }
    if (
      ['accepted', 'applied'].includes(String(p.state)) &&
      acceptedActors.size !== partyActors.size
    )
      reject();
    if (
      p.kind === 'participation' &&
      (partyActors.size ||
        acceptedActors.size ||
        p.application !== undefined ||
        p.predecessorId !== undefined ||
        p.state === 'accepted')
    )
      reject();
    if (
      p.kind !== 'participation' &&
      !(p.parties as RecordValue[]).some((party) =>
        (party.bindings as RecordValue[]).some((b) => b.role === 'manager'),
      )
    )
      reject();
    if (p.predecessorId) {
      if (!domain(p.predecessorId, 'impactproposal')) reject();
      ref('proposal', p.predecessorId);
    }
    if (p.kind === 'commitment') ref('commitment', p.targetId);
    if (p.reason !== undefined) text(p.reason, 1000);
    if (p.application !== undefined) {
      const a = p.application;
      fields(a, ['appliedBy', 'appliedAt', 'targetId', 'resultVersion', 'values']);
      if (
        p.state !== 'applied' ||
        a.targetId !== p.targetId ||
        !iso(a.appliedAt) ||
        JSON.stringify(a.values) !== JSON.stringify(p.terms)
      )
        reject();
      text(a.appliedBy, 200);
      ver(a.resultVersion);
      if (p.kind === 'commitment') ref('commitment', a.targetId);
    } else if (p.state === 'applied' && p.kind !== 'participation') reject();
  }
  for (const a of d.auditHistory as unknown[]) {
    fields(a, [
      'id',
      'decisionId',
      'aggregateId',
      'aggregateVersion',
      'actorAccountId',
      'action',
      'occurredAt',
      'changes',
    ]);
    if (
      !domain(a.id, 'm3audit') ||
      a.decisionId !== decisionId ||
      !byKind.cases.has(String(a.aggregateId)) ||
      !iso(a.occurredAt)
    )
      reject();
    text(a.actorAccountId, 200);
    ver(a.aggregateVersion);
    if (
      !(d.cases as RecordValue[]).some(
        (c) => c.id === a.aggregateId && Number(c.version) >= Number(a.aggregateVersion),
      )
    )
      reject();
    text(a.action, 100);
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
      ].includes(String(a.action))
    )
      reject();
    fields(
      a.changes,
      [
        'from',
        'to',
        'reason',
        'participant',
        'commitmentId',
        'termsDelta',
        'proposalId',
        'closure',
      ],
      [
        'from',
        'to',
        'reason',
        'participant',
        'commitmentId',
        'termsDelta',
        'proposalId',
        'closure',
      ],
    );
    for (const k of ['from', 'to', 'reason'])
      if (a.changes[k] !== undefined) text(a.changes[k], 1000);
    if (a.changes.participant !== undefined) {
      fields(
        a.changes.participant,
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
        ['reason', 'from', 'to', 'participantVersion', 'resultingGeneration'],
      );
      text(a.changes.participant.accountId, 200);
      text(a.changes.participant.action, 100);
      ver(a.changes.participant.generation);
      const p = a.changes.participant;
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
        ].includes(String(p.action))
      )
        reject();
      for (const key of ['reason', 'from', 'to'])
        if (p[key] !== undefined && !(key === 'reason' && p[key] === '')) text(p[key], 1000);
      for (const key of ['participantVersion', 'resultingGeneration'])
        if (p[key] !== undefined) ver(p[key]);
    }
    if (a.changes.termsDelta !== undefined) {
      fields(
        a.changes.termsDelta,
        ['title', 'description', 'proposedResolution'],
        ['title', 'description', 'proposedResolution'],
      );
      for (const v of Object.values(a.changes.termsDelta)) delta(v);
    }
    if (a.changes.commitmentId) ref('commitment', a.changes.commitmentId);
    if (a.changes.proposalId && !byKind.proposals.has(String(a.changes.proposalId))) reject();
    if (a.changes.closure) closureRefs(a.changes.closure as RecordValue);
  }
  for (const w of d.workspaces as unknown[]) {
    fields(w, ['id', 'version', 'coverage']);
    if (!domain(w.id, 'dependencyworkspace') || w.coverage !== 'selected-decision-relationships')
      reject();
    ver(w.version);
  }
  for (const e of d.dependencies as unknown[]) {
    fields(e, [
      'id',
      'workspaceId',
      'prerequisiteId',
      'dependentId',
      'version',
      'rationale',
      'approvals',
      'workspaceVersion',
    ]);
    if (
      !domain(e.id, 'dependencyedge') ||
      !byKind.workspaces.has(String(e.workspaceId)) ||
      !domain(e.prerequisiteId, 'commitment') ||
      !domain(e.dependentId, 'commitment') ||
      e.prerequisiteId === e.dependentId
    )
      reject();
    ver(e.version);
    ver(e.workspaceVersion);
    if (
      !(d.workspaces as RecordValue[]).some(
        (w) => w.id === e.workspaceId && w.version === e.workspaceVersion,
      )
    )
      reject();
    text(e.rationale, 1000);
    ref('commitment', e.prerequisiteId);
    ref('commitment', e.dependentId);
    for (const a of list(e.approvals, 2)) {
      fields(a, ['actor', 'roles', 'at']);
      text(a.actor, 200);
      if (
        !iso(a.at) ||
        list(a.roles, 2).some((r) => !['prerequisite', 'dependent'].includes(String(r)))
      )
        reject();
    }
  }
  if (used.size !== references.size) reject();
  const comp = d.completeness;
  fields(comp, [
    'complete',
    'coverage',
    'snapshotConsistency',
    'payloadLimited',
    'categories',
    'limitations',
  ]);
  if (
    comp.complete !== false ||
    comp.coverage !== 'bounded-authored-observation' ||
    comp.snapshotConsistency !== 'non-transactional' ||
    typeof comp.payloadLimited !== 'boolean'
  )
    reject();
  fields(comp.categories, ['decision', ...arrays]);
  for (const key of ['decision', ...arrays]) {
    const c = comp.categories[key];
    fields(c, ['coverage', 'hasMore', 'returned', 'payloadLimited']);
    if (
      !['bounded-page', 'selected-records', 'excluded', 'unavailable'].includes(
        String(c.coverage),
      ) ||
      typeof c.hasMore !== 'boolean' ||
      typeof c.payloadLimited !== 'boolean' ||
      c.returned !== (key === 'decision' ? 1 : (d[key] as unknown[]).length)
    )
      reject();
  }
  const rootCoverage = comp.categories.decision as RecordValue;
  if (
    rootCoverage.coverage !== 'selected-records' ||
    rootCoverage.hasMore !== false ||
    rootCoverage.payloadLimited !== false
  )
    reject();
  if (
    comp.payloadLimited !==
    Object.values(comp.categories).some((c) => (c as RecordValue).payloadLimited === true)
  )
    reject();
  const expected = [
    'eventually-consistent-indexes',
    'sampled-cases-and-workspaces',
    'protected-evidence-excluded',
    'current-health-excluded',
    'not-a-complete-backup',
    'external-references-not-fetched',
    'cross-decision-dependencies-excluded',
  ];
  if (JSON.stringify(comp.limitations) !== JSON.stringify(expected)) reject();
  return d as unknown as ConsequenceDocument;
}
