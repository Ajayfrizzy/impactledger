import { exact, str, positive, domain, iso } from '../cases/api';
export interface MonitoringObservation {
  contractVersion: 1;
  decisionId: string;
  decisionVersion: number;
  observedAt: string;
  generation: string;
  historicalCoverage: string;
  coverage: 'bounded-observation';
  complete: false;
  limitations: string[];
  indicators: {
    kind: string;
    id: string;
    classification: string;
    version?: number;
    action?: string;
    changedFields?: string[];
    commitmentId?: string;
  }[];
  cases: {
    id: string;
    decisionId: string;
    version: number;
    state: string;
    health: {
      state: string;
      historicalVerified: boolean;
      reasons: string[];
      historicalDependencyProof: string;
    };
    proposals: {
      id: string;
      version: number;
      state: string;
      stale: boolean;
      outstanding?: boolean;
    }[];
    coverage: string;
  }[];
  commitments: {
    id: string;
    decisionId: string;
    version: number;
    status: string;
    overdue: boolean;
  }[];
}
export function parseMonitoring(raw: unknown, id: string, version: number): MonitoringObservation {
  exact(raw, ['ok', 'data']);
  if (raw.ok !== true || new TextEncoder().encode(JSON.stringify(raw)).length > 524288)
    throw new Error('Monitoring unavailable');
  const d = raw.data;
  exact(d, [
    'contractVersion',
    'decisionId',
    'decisionVersion',
    'observedAt',
    'generation',
    'indicators',
    'cases',
    'commitments',
    'historicalCoverage',
    'coverage',
    'complete',
    'limitations',
  ]);
  if (
    d.contractVersion !== 1 ||
    d.decisionId !== id ||
    d.decisionVersion !== version ||
    !iso(d.observedAt) ||
    typeof d.generation !== 'string' ||
    !/^[a-f0-9]{64}$/.test(d.generation) ||
    !['historical-gap', 'bounded-verified-history'].includes(String(d.historicalCoverage)) ||
    d.coverage !== 'bounded-observation' ||
    d.complete !== false ||
    !Array.isArray(d.indicators) ||
    d.indicators.length > 140 ||
    !Array.isArray(d.cases) ||
    d.cases.length > 3 ||
    !Array.isArray(d.commitments) ||
    d.commitments.length > 5 ||
    !Array.isArray(d.limitations) ||
    d.limitations.length > 8 ||
    d.limitations.some((v) => !str(v, 100))
  )
    throw new Error('Invalid monitoring observation');
  for (const i of d.indicators) {
    exact(
      i,
      ['kind', 'id', 'classification', 'version', 'action', 'changedFields', 'commitmentId'],
      ['kind', 'id', 'classification'],
    );
    if (
      !['decision-change', 'work-association-change', 'commitment-change'].includes(
        String(i.kind),
      ) ||
      !domain(
        i.id,
        i.kind === 'decision-change'
          ? 'decisionchange'
          : i.kind === 'commitment-change'
            ? 'commitmentaudit'
            : 'audit',
      ) ||
      !['administrative', 'baseline', 'supersession', 'lifecycle', 'material'].includes(
        String(i.classification),
      ) ||
      (i.commitmentId !== undefined && !domain(i.commitmentId, 'commitment')) ||
      (i.version !== undefined && !positive(i.version)) ||
      (i.action !== undefined && !str(i.action, 100)) ||
      (i.changedFields !== undefined &&
        (!Array.isArray(i.changedFields) ||
          i.changedFields.length > 16 ||
          i.changedFields.some((v) => !str(v, 100))))
    )
      throw new Error('Invalid change indicator');
  }
  for (const c of d.cases) {
    exact(c, ['id', 'decisionId', 'version', 'state', 'health', 'proposals', 'coverage']);
    exact(c.health, ['state', 'historicalVerified', 'reasons', 'historicalDependencyProof']);
    if (
      !domain(c.id, 'impactcase') ||
      c.decisionId !== id ||
      !positive(c.version) ||
      !str(c.state, 100) ||
      !['healthy', 'reassessment-needed', 'unavailable'].includes(String(c.health.state)) ||
      typeof c.health.historicalVerified !== 'boolean' ||
      !str(c.health.historicalDependencyProof, 100) ||
      !Array.isArray(c.health.reasons) ||
      c.health.reasons.length > 32 ||
      c.health.reasons.some((v) => !str(v, 100)) ||
      !Array.isArray(c.proposals) ||
      c.proposals.length > 24 ||
      c.coverage !== 'bounded-observed-page'
    )
      throw new Error('Invalid case summary');
    for (const p of c.proposals) {
      exact(
        p,
        ['id', 'version', 'state', 'stale', 'outstanding'],
        ['id', 'version', 'state', 'stale'],
      );
      if (
        !domain(p.id, 'impactproposal') ||
        !positive(p.version) ||
        !str(p.state, 100) ||
        typeof p.stale !== 'boolean' ||
        (p.outstanding !== undefined && typeof p.outstanding !== 'boolean')
      )
        throw new Error('Invalid negotiation summary');
    }
  }
  for (const c of d.commitments) {
    exact(c, ['id', 'decisionId', 'version', 'status', 'overdue']);
    if (
      !domain(c.id, 'commitment') ||
      c.decisionId !== id ||
      !positive(c.version) ||
      !['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'].includes(String(c.status)) ||
      typeof c.overdue !== 'boolean'
    )
      throw new Error('Invalid commitment summary');
  }
  return d as unknown as MonitoringObservation;
}

export type MonitoringPage =
  | { status: 'complete'; data: MonitoringObservation }
  | { status: 'partial'; pages: number; observedKeys: number; continuation: string };
export function parseMonitoringPage(raw: unknown, id: string, version: number): MonitoringPage {
  if (!raw || typeof raw !== 'object' || !('ok' in raw) || raw.ok !== true || !('data' in raw))
    throw Error('Monitoring unavailable');
  const envelope = raw as { ok: true; data: Record<string, unknown> };
  const data = envelope.data;
  if (!data || typeof data !== 'object') throw Error('Invalid monitoring page');
  if (data.observation === undefined)
    return { status: 'complete', data: parseMonitoring(raw, id, version) };
  const progress = data.observation as Record<string, unknown>;
  if (
    !progress ||
    typeof progress !== 'object' ||
    !['partial', 'complete'].includes(String(progress.status)) ||
    !Number.isInteger(progress.pages) ||
    Number(progress.pages) < 1 ||
    Number(progress.pages) > 32 ||
    !Number.isInteger(progress.observedKeys) ||
    Number(progress.observedKeys) < 0 ||
    Number(progress.observedKeys) > 1536
  )
    throw Error('Invalid monitoring progress');
  if (progress.status === 'partial') {
    exact(data, [
      'contractVersion',
      'decisionId',
      'decisionVersion',
      'observation',
      'coverage',
      'complete',
    ]);
    exact(progress, ['status', 'pages', 'observedKeys', 'continuation']);
    if (
      data.contractVersion !== 1 ||
      data.decisionId !== id ||
      data.decisionVersion !== version ||
      data.coverage !== 'incomplete-observation' ||
      data.complete !== false ||
      typeof progress.continuation !== 'string' ||
      !/^[A-Za-z0-9_-]{1,1024}$/.test(progress.continuation)
    )
      throw Error('Invalid monitoring continuation');
    return {
      status: 'partial',
      pages: Number(progress.pages),
      observedKeys: Number(progress.observedKeys),
      continuation: progress.continuation,
    };
  }
  exact(progress, ['status', 'pages', 'observedKeys']);
  const complete = { ...data };
  delete complete.observation;
  return { status: 'complete', data: parseMonitoring({ ok: true, data: complete }, id, version) };
}
