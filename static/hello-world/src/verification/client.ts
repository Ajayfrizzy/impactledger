import { graphContext } from '../impact-assessment/graph-context-contract';
import { candidate, type ResolutionCandidate } from '../impact-assessment/map-contract';
import { mutation as parseCaseMutation, detail as parseCaseDetail } from '../cases/api';
import { invoke, view } from '../bridge';

import { FIXTURE } from './config';
export { FIXTURE };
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
      jiraIssue: FIXTURE.jiraIssue,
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
const meters = [
  'sdkRequests',
  'readUnits',
  'writeUnits',
  'readBytes',
  'writeBytes',
  'computeGBMillis',
  'logBytes',
  'retainedBytes',
] as const;
type Inspection = {
  state: string;
  activeLeases: number;
  controlInitialized: boolean;
  idleLeases: number;
  missingLeases: number;
  remaining?: string;
};
function inspection(value: unknown): Inspection | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('state' in value) ||
    typeof value.state !== 'string' ||
    !['CLOSED', 'MAINTENANCE', 'TEST', 'JUDGING'].includes(value.state) ||
    !('activeLeases' in value) ||
    typeof value.activeLeases !== 'number' ||
    ![0, 1, 2].includes(value.activeLeases) ||
    !('controlInitialized' in value) ||
    typeof value.controlInitialized !== 'boolean' ||
    !('idleLeases' in value) ||
    typeof value.idleLeases !== 'number' ||
    ![0, 1, 2].includes(value.idleLeases) ||
    !('missingLeases' in value) ||
    typeof value.missingLeases !== 'number' ||
    ![0, 1, 2].includes(value.missingLeases) ||
    value.activeLeases + value.idleLeases + value.missingLeases !== 2
  )
    return;
  const pool = 'resourceRemaining' in value ? value.resourceRemaining : undefined;
  const entries = meters.map(
    (key) => [key, pool && typeof pool === 'object' ? Reflect.get(pool, key) : undefined] as const,
  );
  return {
    state: value.state,
    activeLeases: value.activeLeases,
    controlInitialized: value.controlInitialized,
    idleLeases: value.idleLeases,
    missingLeases: value.missingLeases,
    ...(entries.every(([, v]) => Number.isSafeInteger(v) && v >= 0)
      ? { remaining: entries.map(([k, v]) => k + '=' + v).join(', ') }
      : {}),
  };
}
type MaintenanceEvidence = {
  operation: string;
  verified: true;
  counts: Record<string, number>;
  fixtureVersion?: number;
  fixtureKeys?: number;
  shapes?: { distinctKeys: number; bytes: number; invalid: boolean; rejected: boolean }[];
  digests?: { probe: number; before: string; after: string }[];
  revision?: number;
  authorityDigest?: string;
  primitiveProof?: string;
};
function maintenanceEvidence(value: unknown, operation: string): MaintenanceEvidence {
  if (!value || typeof value !== 'object') throw Error('Invalid maintenance evidence');
  const v = value as Record<string, unknown>;
  const hex = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
  const count = (x: unknown, max: number): x is number =>
    typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 && x <= max;
  if (v.operation !== operation || v.verified !== true || !v.counts || typeof v.counts !== 'object')
    throw Error('Invalid maintenance evidence');
  const c = v.counts as Record<string, unknown>;
  if (
    !count(c.reads, 128) ||
    !count(c.claims, 32) ||
    !count(c.transactions, 8) ||
    !count(c.bytes, 8388608)
  )
    throw Error('Invalid maintenance evidence');
  const counts = { reads: c.reads, claims: c.claims, transactions: c.transactions, bytes: c.bytes };
  if (operation === 'initialize-consistency') {
    if (
      !count(v.revision, 2147483647) ||
      v.revision < 1 ||
      !hex(v.authorityDigest) ||
      !hex(v.primitiveProof)
    )
      throw Error('Invalid maintenance evidence');
    return {
      operation,
      verified: true,
      counts,
      revision: v.revision,
      authorityDigest: v.authorityDigest,
      primitiveProof: v.primitiveProof,
    };
  }
  if (
    operation !== 'verify-supported-primitives' ||
    v.fixtureVersion !== 1 ||
    v.fixtureKeys !== 23 ||
    !Array.isArray(v.shapes) ||
    v.shapes.length !== 3 ||
    !Array.isArray(v.digests) ||
    v.digests.length !== 23
  )
    throw Error('Invalid maintenance evidence');
  const shapes = v.shapes.map((x: unknown, i: number) => {
    if (!x || typeof x !== 'object') throw Error('Invalid maintenance evidence');
    const shape = x as Record<string, unknown>;
    if (
      shape.distinctKeys !== (i === 0 ? 21 : 22) ||
      !count(shape.bytes, 524288) ||
      shape.bytes === 0 ||
      shape.invalid !== (i === 2) ||
      shape.rejected !== (i === 2)
    )
      throw Error('Invalid maintenance evidence');
    return {
      distinctKeys: shape.distinctKeys as number,
      bytes: shape.bytes,
      invalid: shape.invalid as boolean,
      rejected: shape.rejected as boolean,
    };
  });
  const digests = v.digests.map((x: unknown, i: number) => {
    if (!x || typeof x !== 'object') throw Error('Invalid maintenance evidence');
    const d = x as Record<string, unknown>;
    if (d.probe !== i || !hex(d.before) || !hex(d.after))
      throw Error('Invalid maintenance evidence');
    return { probe: i, before: d.before, after: d.after };
  });
  return { operation, verified: true, counts, fixtureVersion: 1, fixtureKeys: 23, shapes, digests };
}
type Envelope = { ok: boolean; data?: { generation?: number }; error?: { code?: string } };
export type Receipt = {
  status: 'PASS' | 'DENIED' | 'INCOMPLETE';
  code?: string;
  generation?: number;
  inspection?: Inspection;
  maintenance?: MaintenanceEvidence;
};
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
  let closing = false;
  const run = async (
    resolver: string,
    payload: Record<string, unknown>,
    observe?: (value: unknown) => void,
  ) => {
    const emergency = resolver === 'admissionOperator' && payload.action === 'close';
    if (closing || (pending && !emergency)) throw Error('A verification step is already running');
    if (emergency) closing = true;
    else pending = true;
    try {
      const raw = await transport<Envelope>(resolver, payload);
      const result = receipt(raw);
      const envelope = raw && typeof raw === 'object' && 'body' in raw ? raw.body : raw;
      if (result.status === 'PASS' && observe) observe(envelope.data);
      if (
        result.status === 'PASS' &&
        resolver === 'admissionOperator' &&
        payload.action === 'inspect'
      ) {
        const summary = inspection(envelope.data);
        if (summary) result.inspection = summary;
      }
      if (
        result.status === 'PASS' &&
        resolver === 'admissionOperator' &&
        payload.action === 'run-maintenance'
      )
        result.maintenance = maintenanceEvidence(envelope.data, String(payload.operation));
      if (result.generation !== undefined && resolver === 'admissionOperator')
        generation = Math.max(generation ?? 0, result.generation);
      return result;
    } finally {
      if (emergency) closing = false;
      else pending = false;
    }
  };
  return Object.freeze({
    async participant(
      action: 'Nominate participant' | 'Accept responsibility' | 'Check non-manager denial',
    ) {
      // This prevents a wrong-browser click; the resolver remains authoritative for the actor.
      const context = await view.getContext();
      const expected =
        action === 'Nominate participant'
          ? FIXTURE.operatorAccountId
          : FIXTURE.participantAccountId;
      if (context.accountId !== expected) throw Error('Open this step in the assigned account');
      const common = {
        decisionId: FIXTURE.decisionId,
        expectedDecisionVersion: 1,
        caseId: FIXTURE.caseId,
      };
      if (action === 'Check non-manager denial')
        return run('actImpactCase', {
          ...common,
          expectedVersion: 1,
          clientRequestId: '00000307-1111-4111-8111-111111111111',
          action: 'assess',
        }).then((result) =>
          result.status === 'DENIED' && result.code === 'FORBIDDEN'
            ? result
            : { status: 'INCOMPLETE' as const },
        );
      const nominate = action === 'Nominate participant';
      if (!nominate && action !== 'Accept responsibility')
        throw Error('Unknown participant action');
      return run(
        'actImpactCase',
        nominate
          ? {
              ...common,
              expectedVersion: 2,
              clientRequestId: '00000305-1111-4111-8111-111111111111',
              action: 'nominate',
              participantAccountId: FIXTURE.participantAccountId,
              expectedParticipantVersion: 0,
              required: true,
              reason: 'Bounded functional participation',
            }
          : {
              ...common,
              expectedVersion: 3,
              clientRequestId: '00000306-1111-4111-8111-111111111111',
              action: 'accept-responsibility',
              expectedParticipantVersion: 1,
              consentGeneration: 2,
            },
        (value) => {
          const record = parseCaseMutation(value, FIXTURE.decisionId).case;
          const person = record.participants.find(
            (p) => p.accountId === FIXTURE.participantAccountId,
          );
          if (
            record.id !== FIXTURE.caseId ||
            record.version !== (nominate ? 3 : 4) ||
            record.consentGeneration !== 2 ||
            !person ||
            person.version !== (nominate ? 1 : 2) ||
            person.state !== (nominate ? 'joined' : 'accepted')
          )
            throw Error('Unexpected participant result');
        },
      );
    },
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
      let verified = true;
      return run(step.resolver, structuredClone(step.payload), (value) => {
        if (scenario === 'Discover current-user graph context') {
          const context = graphContext(
            { ok: true, data: value },
            FIXTURE.decisionId,
            FIXTURE.expectedDecisionVersion,
          );
          verified = context.graph.edges.some(
            (edge) =>
              edge.kind === 'issue-goal' && edge.coverage === 'observed' && edge.pathIds.length > 0,
          );
        }
        if (scenario === 'Link reviewed Jira fixture') {
          const view = value as {
            link?: { decisionId?: string; status?: string };
            workItem?: { availability?: string; key?: string };
          };
          verified =
            view?.link?.decisionId === FIXTURE.decisionId &&
            view.link.status === 'active' &&
            view.workItem?.availability === 'available' &&
            view.workItem.key === FIXTURE.jiraIssue;
        }
      }).then((result) =>
        result.status === 'PASS' && !verified
          ? { ...result, status: 'INCOMPLETE' as const }
          : result,
      );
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
