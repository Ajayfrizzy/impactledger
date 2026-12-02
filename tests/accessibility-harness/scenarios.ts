// Public, fictional UI snapshots. These are not backend authorization evidence.
export const TIME = '2026-11-20T12:00:00.000Z';
export const scenarioNames = [
  'populated',
  'draft-edit',
  'draft-edit-unauthorized',
  'proposed-edit',
  'immutable-superseded',
  'immutable-archived',
  'loading',
  'empty',
  'validation',
  'permission',
  'identity-failure',
  'assignment',
  'review',
  'review-revoked',
  'review-old-cycle',
  'review-replaced',
  'review-wrong-role',
  'review-not-independent',
  'review-stale-version',
  'review-frozen',
  'review-withdrawn',
  'evidence-loading',
  'stale-retry',
  'export-failure',
  'deletion',
] as const;
export type Scenario = (typeof scenarioNames)[number];
export const fixtureActor = (scenario: Scenario) =>
  scenario.startsWith('review')
    ? 'fictional-reviewer'
    : scenario === 'draft-edit-unauthorized'
      ? 'fictional-viewer'
      : 'fictional-owner';
// Literal presentation fixtures; compared with decisionCapabilities in the Node-only contract test.
const ownerApproved = {
  canEditDecision: false,
  allowedTransitions: ['superseded', 'archived'],
  canExportDecision: true,
  canCreateWorkLink: true,
  canRemoveWorkLink: true,
  canReactivateWorkLink: true,
  canRequestDeletionReview: true,
  canCancelDeletionReview: false,
};
const viewer = {
  canEditDecision: false,
  allowedTransitions: [] as string[],
  canExportDecision: false,
  canCreateWorkLink: false,
  canRemoveWorkLink: false,
  canReactivateWorkLink: false,
  canRequestDeletionReview: false,
  canCancelDeletionReview: false,
};
export function snapshot(scenario: Scenario) {
  const decision = {
    id: `decision_${(scenario.startsWith('draft-edit') || scenario === 'proposed-edit' ? '8' : '1').repeat(32)}`,
    title: 'Fictional local decision',
    description: 'Only deterministic fictional data.',
    rationale: 'Accessibility verification.',
    status: scenario.startsWith('draft-edit')
      ? 'draft'
      : scenario === 'proposed-edit'
        ? 'proposed'
        : scenario === 'immutable-superseded'
          ? 'superseded'
          : scenario === 'immutable-archived'
            ? 'archived'
            : 'approved',
    projectKey: 'DEMO',
    ownerAccountId: 'fictional-owner',
    createdByAccountId: 'fictional-owner',
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  };
  const commitment = {
    id: `commitment_${'2'.repeat(32)}`,
    decisionId: decision.id,
    title: 'Fictional follow-through',
    assigneeAccountId: 'fictional-owner',
    createdByAccountId: 'fictional-owner',
    reviewerAccountId: 'fictional-reviewer',
    assigneeConsentCycle: 1,
    reviewerConsentCycle: 1,
    status: scenario.startsWith('review')
      ? 'submitted'
      : scenario === 'assignment'
        ? 'assigned'
        : 'open',
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
    ...(scenario.startsWith('review')
      ? {
          completionNote: 'Fictional submitted work',
          submittedByAccountId: 'fictional-owner',
          submittedAt: TIME,
        }
      : {}),
  };
  const participants = ['assignee', 'reviewer'].map((role, i) => ({
    id: `commitmentparticipant_${String(i + 3).repeat(32)}`,
    decisionId: decision.id,
    commitmentId: commitment.id,
    accountId: role === 'assignee' ? 'fictional-owner' : 'fictional-reviewer',
    role,
    state: scenario === 'assignment' ? 'confirmed' : 'accepted',
    version: 1,
    consentCycle: 1,
    confirmedByAccountId: 'fictional-owner',
    createdAt: TIME,
    updatedAt: TIME,
  }));
  // Literal contexts only; no policy decisions or computed authorization in this fixture.
  if (scenario === 'review-revoked') participants[1].state = 'revoked';
  if (scenario === 'review-withdrawn') participants[1].state = 'withdrawn';
  if (scenario === 'review-old-cycle') commitment.reviewerConsentCycle = 2;
  if (scenario === 'review-replaced') {
    participants[1].state = 'revoked';
    commitment.reviewerAccountId = 'fictional-replacement';
    commitment.reviewerConsentCycle = 2;
  }
  if (scenario === 'review-wrong-role') participants.splice(1, 1);
  if (scenario === 'review-not-independent')
    Object.assign(commitment, { submittedByAccountId: 'fictional-reviewer' });
  if (scenario === 'review-stale-version') commitment.version = 2;
  if (scenario === 'review-frozen')
    Object.assign(decision, {
      deletionState: 'requested',
      deletionRequestedAt: TIME,
      deletionRequestedByAccountId: 'fictional-owner',
    });
  const capabilities =
    scenario.startsWith('review') || scenario === 'draft-edit-unauthorized'
      ? viewer
      : scenario === 'draft-edit'
        ? { ...ownerApproved, canEditDecision: true, allowedTransitions: ['proposed', 'archived'] }
        : scenario === 'proposed-edit'
          ? {
              ...ownerApproved,
              canEditDecision: true,
              allowedTransitions: ['approved', 'archived'],
            }
          : scenario === 'immutable-superseded'
            ? { ...ownerApproved, allowedTransitions: ['archived'] }
            : scenario === 'immutable-archived'
              ? {
                  ...ownerApproved,
                  allowedTransitions: [],
                  canCreateWorkLink: false,
                  canRemoveWorkLink: false,
                  canReactivateWorkLink: false,
                }
              : ownerApproved;
  return {
    decision,
    commitment,
    participants,
    capabilities: structuredClone(capabilities),
    decisionAudit: [] as Array<Record<string, unknown>>,
    // Receipts are never simulated. This explicit empty collection makes non-fabrication testable.
    mutationReceipts: [] as Array<Record<string, unknown>>,
  };
}

export const reviewRequest = {
  decisionId: `decision_${'1'.repeat(32)}`,
  commitmentId: `commitment_${'2'.repeat(32)}`,
  expectedDecisionVersion: 1,
  expectedVersion: 1,
  action: 'accept-completion',
  expectedParticipationVersion: 1,
  expectedConsentCycle: 1,
};
const errorEnvelope = (code: string, message: string) => ({ ok: false, error: { code, message } });
const conflict = errorEnvelope('CONFLICT', 'This record changed. Reload before trying again.');
const forbidden = errorEnvelope('FORBIDDEN', 'This operation is not permitted.');
type Snapshot = ReturnType<typeof snapshot>;
export type ScriptStep = {
  id: string;
  scenario: Scenario;
  actor: string;
  operation: string;
  payload: Record<string, unknown>; // UUID validated by transport, bound on first delivery.
  before: Snapshot;
  after: Snapshot;
  response: unknown;
  evidence: string;
  expectedFrontend: string;
};
// These are finite scripts, not a role/state/action table. Any unmatched context is unsupported.
export const reviewScripts: ScriptStep[] = [
  ['review', undefined],
  ['review-revoked', forbidden],
  ['review-old-cycle', forbidden],
  ['review-replaced', forbidden],
  ['review-wrong-role', conflict],
  ['review-not-independent', forbidden],
  ['review-stale-version', conflict],
  [
    'review-frozen',
    errorEnvelope('DELETION_PENDING', 'This decision is frozen while deletion review is pending.'),
  ],
  ['review-withdrawn', forbidden],
].map(([id, response]) => {
  const scenario = id as Scenario;
  const before = snapshot(scenario);
  const after = structuredClone(before);
  if (id === 'review')
    Object.assign(after.commitment, {
      status: 'fulfilled',
      version: 2,
      reviewedByAccountId: 'fictional-reviewer',
      reviewedAt: TIME,
    });
  return {
    id: String(id),
    scenario,
    actor: 'fictional-reviewer',
    operation: 'actOnDecisionCommitment',
    payload: reviewRequest,
    before,
    after,
    response: response ?? {
      ok: true,
      data: { commitment: after.commitment, duplicate: false, historical: false },
    },
    evidence:
      'lifecycle-policy.planLifecycle/consent; commitment-lifecycle M24-03/11/50, M24-49/50; Node differential oracle',
    expectedFrontend:
      id === 'review'
        ? 'Show fulfilled fictional snapshot after explicit acceptance.'
        : 'Show public failure; retain submitted snapshot, no fictional completion.',
  };
});
// Original G.3 regression mutates the review fixture and supplies cycle 999. Exact preserved input.
const revokedBefore = snapshot('review');
revokedBefore.participants[1].state = 'revoked';
reviewScripts.push({
  id: 'historical-revoked-999',
  scenario: 'review',
  actor: 'fictional-reviewer',
  operation: 'actOnDecisionCommitment',
  payload: { ...reviewRequest, expectedConsentCycle: 999 },
  before: revokedBefore,
  after: structuredClone(revokedBefore),
  response: conflict,
  evidence: 'lifecycle-policy expected() precedes consent state check; Node differential oracle',
  expectedFrontend: 'Public conflict, no fictional completion.',
});

// G.5 finite decision steps, validated against the real service in Node, never a browser policy.
const immutable = errorEnvelope(
  'INVALID_TRANSITION',
  'Approved, superseded, and archived decision content is immutable.',
);
const decisionConflict = errorEnvelope(
  'CONFLICT',
  'This decision changed. Reload it before trying again.',
);
const decisionForbidden = errorEnvelope(
  'FORBIDDEN',
  'Only the decision owner can change this record.',
);
export const decisionScripts: ScriptStep[] = [];
for (const scenario of [
  'populated',
  'draft-edit',
  'draft-edit-unauthorized',
  'proposed-edit',
  'immutable-superseded',
  'immutable-archived',
] as const) {
  const before = snapshot(scenario);
  const after = structuredClone(before);
  const success = scenario === 'draft-edit' || scenario === 'proposed-edit';
  if (success) {
    Object.assign(after.decision, { title: 'Fictional revised', version: 2, updatedAt: TIME });
    after.decisionAudit = [
      {
        id: 'audit_f16cb5ee51ece10c8f5a601f3762fca8',
        decisionId: before.decision.id,
        action: 'decision.updated',
        actorAccountId: 'fictional-owner',
        occurredAt: TIME,
        decisionVersion: 2,
        changes: { title: { from: before.decision.title, to: 'Fictional revised' } },
      },
    ];
  }
  decisionScripts.push({
    id: scenario + '-update',
    scenario,
    actor: fixtureActor(scenario),
    operation: 'updateDecision',
    payload: {
      decisionId: before.decision.id,
      expectedVersion: 1,
      patch: { title: 'Fictional revised' },
    },
    before,
    after,
    response: success
      ? { ok: true, data: { decision: after.decision, duplicate: false } }
      : scenario === 'draft-edit-unauthorized'
        ? decisionForbidden
        : immutable,
    evidence:
      'decision-service tests: permitted fields, stale/duplicate, capabilities, approved immutability; Node service oracle',
    expectedFrontend: success
      ? 'Explicit save shows revised draft/proposed v2 and one scripted audit event.'
      : 'No edit capability; direct request fails, whole snapshot/audit/receipts unchanged.',
  });
  if (success)
    decisionScripts.push({
      id: scenario + '-stale-update',
      scenario,
      actor: fixtureActor(scenario),
      operation: 'updateDecision',
      payload: {
        decisionId: before.decision.id,
        expectedVersion: 1,
        patch: { title: 'Fictional stale' },
      },
      before: after,
      after: structuredClone(after),
      response: decisionConflict,
      evidence:
        'decision-service rejects stale updates and handles duplicate mutations once; fresh UUID, no receipt replay fixture',
      expectedFrontend: 'Conflict, keep winning title/version/audit and retain reload guidance.',
    });
}

// The real DecisionForm submits every maintained field. Admit only this exact reviewed variant.
for (const id of ['draft-edit-update', 'proposed-edit-update']) {
  const step = decisionScripts.find((s) => s.id === id)!;
  decisionScripts.push({
    ...structuredClone(step),
    id: id + '-form',
    payload: {
      ...step.payload,
      patch: {
        title: 'Fictional revised',
        description: step.before.decision.description,
        rationale: step.before.decision.rationale,
        projectKey: step.before.decision.projectKey,
      },
    },
  });
}
