import { graphContext } from '../impact-assessment/graph-context-contract';
import { candidate, type ResolutionCandidate } from '../impact-assessment/map-contract';
import { mutation as parseCaseMutation, detail as parseCaseDetail } from '../cases/api';
import { invoke } from '../bridge';

// Fictional fixture inputs. No installation identity or actor is supplied as resolver authority.
export const FIXTURE = Object.freeze({
  decisionId: 'decision_ca601c49075270143c6fd95b8cbbbb9b',
  expectedDecisionVersion: 1,
  approvalDigest: 'a'.repeat(64),
  financeDigest: 'b'.repeat(64),
  drainEvidenceDigest: 'c'.repeat(64),
  testPlanDigest: 'd'.repeat(64),
});
export const PRODUCT_SCENARIOS = Object.freeze({
  'Create fictional fixture decision': {
    resolver: 'createDecision',
    payload: {
      clientRequestId: '00000301-1111-4111-8111-111111111111',
      title: 'R-G03B.1 fictional verification decision',
      description: 'Approved fictional authored fixture only',
      rationale: 'Verify hosted admission and current-user authorization',
    },
  },
  'Link reviewed Jira fixture': {
    resolver: 'createDecisionWorkLink',
    payload: {
      decisionId: FIXTURE.decisionId,
      clientRequestId: '00000302-1111-4111-8111-111111111111',
      jiraIssue: 'VERIFY-1',
      relationshipIntent: 'implements',
    },
  },
  'Read fixture decision': { resolver: 'getDecision', payload: { decisionId: FIXTURE.decisionId } },
  'Observe fixture changes': {
    resolver: 'getDecisionMonitoring',
    payload: { decisionId: FIXTURE.decisionId, expectedDecisionVersion: 1 },
  },
  'Discover current-user graph context': {
    resolver: 'getDecisionGraphContext',
    payload: { decisionId: FIXTURE.decisionId, expectedDecisionVersion: 1 },
  },
  'Read fixture cases': {
    resolver: 'listImpactCases',
    payload: { decisionId: FIXTURE.decisionId },
  },
});
export type Scenario = keyof typeof PRODUCT_SCENARIOS;
export type OperatorAction =
  | 'inspect'
  | 'close'
  | 'enter-maintenance'
  | 'admit-test'
  | 'verify-supported-primitives'
  | 'initialize-consistency';
type Envelope = { ok: boolean; data?: { generation?: number }; error?: { code?: string } };
export type Receipt = { status: 'PASS' | 'DENIED'; code?: string; generation?: number };
const receipt = (input: unknown): Receipt => {
  // Bridge's installed response union also permits an explicit metadata envelope.
  const value = input && typeof input === 'object' && 'body' in input ? input.body : input;
  if (!value || typeof value !== 'object' || !('ok' in value) || typeof value.ok !== 'boolean')
    throw Error('Invalid verification response');
  const result = value as Envelope;
  return {
    status: result.ok ? 'PASS' : 'DENIED',
    ...(typeof result.error?.code === 'string' && /^[A-Z_]{1,64}$/.test(result.error.code)
      ? { code: result.error.code }
      : {}),
    ...(result.ok &&
    typeof result.data?.generation === 'number' &&
    Number.isSafeInteger(result.data.generation) &&
    result.data.generation >= 0
      ? { generation: result.data.generation }
      : {}),
  };
};
// Finite, manual steps only: no arbitrary resolver, payload, key, ARI, actor or approval editor.
export function createVerificationClient(transport: typeof invoke = invoke) {
  let generation: number | undefined;
  let changeId: string | undefined;
  let selected: ResolutionCandidate | undefined;
  let currentCase: { id: string; version: number; state: string } | undefined;
  let pending = false;
  const run = async (
    resolver: string,
    payload: Record<string, unknown>,
    observe?: (value: unknown) => void,
  ) => {
    if (pending) throw Error('A verification step is already running');
    pending = true;
    try {
      const raw = await transport<Envelope>(resolver, payload);
      const result = receipt(raw);
      const envelope = raw && typeof raw === 'object' && 'body' in raw ? raw.body : raw;
      if (result.status === 'PASS' && observe) observe(envelope.data);
      if (result.generation !== undefined) generation = result.generation;
      return result;
    } finally {
      pending = false;
    }
  };
  return Object.freeze({
    workflow(
      action:
        | 'Read fixture history'
        | 'Observe Graph candidate'
        | 'Create Graph-derived case'
        | 'Refresh case evidence'
        | 'Assess fixture case'
        | 'Read case consequences',
    ) {
      if (action === 'Read fixture history')
        return run('listDecisionChanges', { decisionId: FIXTURE.decisionId }, (value) => {
          const page = value as {
            values?: { id?: string; decisionId?: string; toVersion?: number }[];
          };
          const found = page?.values?.find(
            (v) =>
              v.decisionId === FIXTURE.decisionId &&
              v.toVersion === 1 &&
              /^decisionchange_[a-f0-9]{32}$/.test(v.id ?? ''),
          );
          if (!found?.id) throw Error('Fixture change unavailable');
          changeId = found.id;
          selected = undefined;
        });
      if (action === 'Observe Graph candidate') {
        if (!changeId) throw Error('Read fixture history first');
        return run(
          'getDecisionGraphContext',
          { decisionId: FIXTURE.decisionId, expectedDecisionVersion: 1, changeId },
          (value) => {
            const context = graphContext({ ok: true, data: value }, FIXTURE.decisionId, 1);
            const edge = context.graph.edges.find(
              (v) => v.kind === 'issue-goal' && v.pathIds.length,
            );
            if (!edge) throw Error('No current-user Graph candidate');
            selected = candidate(context.graph, edge, edge.pathIds[0], context);
            if (
              selected.evidenceRef.provider !== 'teamwork-graph' ||
              selected.changeId !== changeId
            )
              throw Error('No verified Graph candidate');
          },
        );
      }
      const remember = (value: unknown) => {
        const record = parseCaseMutation(value, FIXTURE.decisionId).case;
        currentCase = { id: record.id, version: record.version, state: record.state };
      };
      if (action === 'Create Graph-derived case') {
        if (!selected) throw Error('Observe a current Graph candidate first');
        return run(
          'createImpactCase',
          {
            decisionId: FIXTURE.decisionId,
            expectedDecisionVersion: 1,
            clientRequestId: '00000303-1111-4111-8111-111111111111',
            candidate: selected,
            title: 'Fictional organizational impact review',
            description: 'Authored verification assessment;no copied provider labels',
            proposedResolution: 'Review the connected goal with independent participants',
          },
          remember,
        );
      }
      if (!currentCase) throw Error('Create or refresh the fixture case first');
      if (action === 'Refresh case evidence')
        return run(
          'getImpactCase',
          { decisionId: FIXTURE.decisionId, caseId: currentCase.id },
          (value) => {
            const record = parseCaseDetail(value, FIXTURE.decisionId).case;
            currentCase = { id: record.id, version: record.version, state: record.state };
          },
        );
      if (action === 'Assess fixture case') {
        if (currentCase.state !== 'identified')
          throw Error('This fixture assessment was already applied');
        return run(
          'actImpactCase',
          {
            decisionId: FIXTURE.decisionId,
            expectedDecisionVersion: 1,
            caseId: currentCase.id,
            expectedVersion: currentCase.version,
            clientRequestId: '00000304-1111-4111-8111-111111111111',
            action: 'assess',
          },
          remember,
        );
      }
      if (action === 'Read case consequences')
        return run('listConsequenceTimeline', {
          decisionId: FIXTURE.decisionId,
          caseId: currentCase.id,
          source: 'case',
        });
      throw Error('Unknown workflow action');
    },
    product(scenario: Scenario) {
      if (!Object.hasOwn(PRODUCT_SCENARIOS, scenario)) throw Error('Unknown verification scenario');
      const step = PRODUCT_SCENARIOS[scenario];
      return run(step.resolver, structuredClone(step.payload));
    },
    operator(action: OperatorAction) {
      if (
        ![
          'inspect',
          'close',
          'enter-maintenance',
          'admit-test',
          'verify-supported-primitives',
          'initialize-consistency',
        ].includes(action)
      )
        throw Error('Unknown operator action');
      const common = { requestId: crypto.randomUUID() };
      if (action === 'inspect') return run('admissionOperator', { ...common, action });
      if (generation === undefined) throw Error('Inspect the installation first');
      const expectedGeneration = generation;
      if (action === 'close')
        return run('admissionOperator', {
          ...common,
          action,
          expectedGeneration,
          reason: 'End reviewed verification window',
        });
      if (action === 'verify-supported-primitives' || action === 'initialize-consistency')
        return run('admissionOperator', {
          ...common,
          action: 'run-maintenance',
          expectedGeneration,
          operation: action,
          fixtureVersion: 1,
        });
      return run('admissionOperator', {
        ...common,
        action,
        expectedGeneration,
        approvalDigest: FIXTURE.approvalDigest,
        financeDigest: FIXTURE.financeDigest,
        drainEvidenceDigest: FIXTURE.drainEvidenceDigest,
        ...(action === 'admit-test' ? { testPlanDigest: FIXTURE.testPlanDigest } : {}),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    },
  });
}
