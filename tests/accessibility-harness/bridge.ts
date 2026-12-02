import { validate } from './validation';
import { actor, context, deliver, ledger, scenario, state, scriptedMutation } from './controller';
import { TIME } from './scenarios';
const ok = (data: unknown) => ({ ok: true, data });
const fail = (code: string, message: string, fieldErrors?: Record<string, string>) => ({
  ok: false,
  error: { code, message, ...(fieldErrors ? { fieldErrors } : {}) },
});
export const fields: Record<string, string[]> = {
  updateDecisionCommitment: [
    'decisionId',
    'commitmentId',
    'expectedVersion',
    'expectedDecisionVersion',
    'clientRequestId',
    'patch',
  ],
  actOnDecisionCommitment: [
    'decisionId',
    'commitmentId',
    'expectedVersion',
    'expectedDecisionVersion',
    'clientRequestId',
    'action',
    'reason',
    'assigneeAccountId',
    'completionNote',
    'evidenceWorkLinkId',
    'cancellationDisposition',
    'expectedParticipationVersion',
    'expectedConsentCycle',
  ],
  manageCommitmentParticipation: [
    'decisionId',
    'commitmentId',
    'expectedVersion',
    'expectedDecisionVersion',
    'clientRequestId',
    'action',
    'role',
    'participantAccountId',
    'expectedParticipationVersion',
    'expectedConsentCycle',
    'reason',
  ],
  listDecisions: ['status', 'projectKey', 'ownedByMe', 'cursor', 'limit'],
  getDecision: ['decisionId'],
  listDecisionAudit: ['decisionId', 'cursor', 'limit'],
  createDecision: ['title', 'description', 'rationale', 'projectKey', 'clientRequestId'],
  updateDecision: ['decisionId', 'expectedVersion', 'patch', 'clientRequestId'],
  requestDecisionDeletion: ['decisionId', 'expectedVersion', 'clientRequestId'],
  cancelDecisionDeletion: ['decisionId', 'expectedVersion', 'clientRequestId'],
  listDecisionWorkLinks: ['decisionId', 'status', 'cursor', 'limit'],
  listDecisionCommitments: ['decisionId', 'status', 'cursor', 'limit'],
  listMyCommitments: ['cursor', 'limit'],
  getDecisionCommitment: ['decisionId', 'commitmentId'],
  listCommitmentParticipants: ['decisionId', 'commitmentId', 'cursor', 'limit'],
  listCommitmentAudit: ['decisionId', 'commitmentId', 'cursor', 'limit'],
  getDecisionCommitmentProgress: ['decisionId'],
  getCommitmentJiraEvidence: ['decisionId', 'commitmentId'],
  exportDecisionData: ['decisionId'],
};
export const supportedResolvers = Object.keys(fields);
export const view = { getContext: context };
export async function invoke<T>(name: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!fields[name]) throw Error(`Unsupported harness resolver: ${name}`);
  const invalid = validate(name, payload, fields[name]);
  if (invalid)
    return deliver(
      fail('VALIDATION_ERROR', 'Check the highlighted fields.', {
        [invalid]: 'Use a supported value.',
      }),
    ) as Promise<T>;
  if (payload.cursor !== undefined && payload.cursor !== `fixture:${scenario}:${name}:page2`)
    return deliver(fail('VALIDATION_ERROR', 'The pagination cursor is invalid.')) as Promise<T>;
  if (payload.decisionId !== undefined && payload.decisionId !== state.decision.id)
    return deliver(fail('NOT_FOUND', 'Fictional record unavailable.')) as Promise<T>;
  // Structural validity is not authority: only an exact reviewed fixture step can succeed.
  if (/^(create|update|actOn|manage|request|cancel)/.test(name)) {
    if (name === 'createDecision' && scenario === 'validation' && payload.title === 'reject')
      return deliver(
        fail('VALIDATION_ERROR', 'Check the highlighted fields.', {
          title: 'Choose another fictional title.',
        }),
      ) as Promise<T>;
    return deliver(scriptedMutation(name, payload)) as Promise<T>;
  }
  ledger.push({ name, payload: structuredClone(payload) });
  if (scenario === 'permission')
    return deliver(fail('FORBIDDEN', 'Fictional permission denied.')) as Promise<T>;
  if (scenario === 'stale-retry' && ledger.filter((x) => x.name === name).length === 1)
    throw Error('Fictional transport failure; explicitly retry.');
  const hold =
    scenario === 'loading' ||
    (scenario === 'evidence-loading' &&
      ['getCommitmentJiraEvidence', 'getDecisionCommitmentProgress'].includes(name));
  let response: unknown;
  const { decision, commitment, participants } = state;
  switch (name) {
    case 'listDecisions':
      response = ok({
        values: scenario === 'empty' || payload.cursor ? [] : [decision],
        ...(!payload.cursor && scenario !== 'empty'
          ? { nextCursor: `fixture:${scenario}:${name}:page2` }
          : {}),
      });
      break;
    case 'getDecision':
      response = ok({
        decision,
        capabilities: state.capabilities,
        auditEvents: state.decisionAudit,
      });
      break;
    case 'listDecisionAudit':
      response = ok({ values: state.decisionAudit });
      break;
    case 'listDecisionWorkLinks':
    case 'listCommitmentAudit':
      response = ok({ values: [] });
      break;
    case 'listDecisionCommitments':
    case 'listMyCommitments':
      response = ok({ values: [commitment] });
      break;
    case 'getDecisionCommitment':
      response = ok({ commitment, capabilities: {} });
      break;
    case 'listCommitmentParticipants':
      response = ok({ values: participants });
      break;
    case 'getCommitmentJiraEvidence':
      response = ok({ availability: 'unavailable', observedAt: TIME });
      break;
    case 'getDecisionCommitmentProgress':
      response = ok({
        observedCount: 1,
        counts: {
          assigned: Number(commitment.status === 'assigned'),
          open: Number(commitment.status === 'open'),
          submitted: Number(commitment.status === 'submitted'),
          fulfilled: Number(commitment.status === 'fulfilled'),
          cancelled: Number(commitment.status === 'cancelled'),
        },
        cancellations: {
          ordinary: Number(
            (commitment as unknown as Record<string, unknown>).cancellationDisposition ===
              'ordinary',
          ),
          unverifiedClosure: Number(
            (commitment as unknown as Record<string, unknown>).cancellationDisposition ===
              'unverified-closure',
          ),
        },
        observedRatio:
          commitment.status === 'cancelled' ? null : commitment.status === 'fulfilled' ? 100 : 0,
        pagesRead: 1,
        observedAt: TIME,
        truncated: false,
        cursorLoop: false,
        coverage: 'bounded-observation',
        parentDrift: false,
      });
      break;
    case 'exportDecisionData':
      response =
        scenario === 'export-failure' && ledger.filter((x) => x.name === name).length === 1
          ? fail('EXPORT_FAILED', 'Fictional export unavailable.')
          : ok(exportFixture(decision));
      break;
    default:
      throw Error(`No fixture: ${name}`);
  }
  void actor;
  return deliver(response, hold) as Promise<T>;
}

function exportFixture(decision: typeof state.decision) {
  return {
    schemaVersion: 'impactledger.decision-export.v2',
    exportId: 'export_44444444444444444444444444444444',
    generatedAt: '2026-10-29T14:00:00.000Z',
    scope: {
      type: 'single-decision',
      decisionId: decision.id,
      requestedByAccountId: 'account-owner',
      authorization: 'owner-or-creator',
      excludedCategories: ['mutation-receipts'],
    },
    decision: {
      classification: 'customer-authored-and-lifecycle',
      id: decision.id,
      title: decision.title,
      status: decision.status,
      version: decision.version,
    },
    deletionReview: {
      classification: 'historical-operational-evidence',
      state: 'none',
      physicalErasurePerformed: false,
    },
    auditHistory: {
      classification: 'historical-operational-evidence',
      order: 'occurredAt-descending-then-id',
      records: [],
    },
    workLinks: {
      classification: 'stored-explicit-associations-with-live-jira-hydration',
      order: 'updatedAt-descending-then-id',
      records: [{ availability: 'unavailable', omitted: true }],
    },
    completeness: {
      complete: false,
      coverage: 'all-pages-read',
      snapshotConsistency: 'best-effort-non-transactional',
      allAvailablePagesRead: true,
      returned: { auditEvents: 0, workLinks: 1 },
      omitted: {
        unavailableWorkLinks: 1,
        providerUnavailableWorkLinks: 0,
        internalMutationRecords: 'all',
      },
      limitations: ['non-transactional-eventually-consistent-pagination'],
    },
    warnings: ['Downloaded copies are outside Forge access controls.'],
  };
}
