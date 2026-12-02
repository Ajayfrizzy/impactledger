import { invoke } from '../bridge';
import { exact, domain, str, positive, iso, validateClosures, type Closure } from '../cases/api';
export const panels = [
  'decision-review',
  'awaiting-response',
  'challenges',
  'negotiations',
  'dependency-risk',
  'overdue',
  'historical',
  'reassessment',
] as const;
export const sources = ['decision', 'commitment', 'case', 'change', 'dependency'] as const;
export const categories = [
  'material',
  'administrative',
  'lifecycle',
  'response',
  'negotiation',
  'dependency',
  'verified',
] as const;
export type Panel = (typeof panels)[number] | 'case-directory';
export type Source = (typeof sources)[number];
export interface Target {
  kind: 'decision' | 'case' | 'commitment' | 'workspace' | 'proposal';
  id: string;
  decisionId?: string;
  caseId?: string;
}
export interface Item extends Target {
  title: string;
  version: number;
  status: string;
  explanation: string;
  health: string;
  historicalVerified: boolean;
  related: (Target & { state?: string })[];
  dueDate?: string;
}
export interface Overview {
  contractVersion: 1;
  panel: Panel;
  observedAt: string;
  coverage: 'bounded-observed-page';
  complete: false;
  coherence: 'individual-record-observations';
  values: Item[];
  observedMetrics: { records: number; byState: Record<string, number> };
  limitations: string[];
  nextCursor?: string;
}
export interface TimelineEvent {
  id: string;
  source: Source;
  recordId: string;
  decisionId: string;
  aggregateId: string;
  aggregateKind: string;
  version: number;
  actorAccountId: string;
  occurredAt: string;
  category: string;
  action: string;
  description: string;
  details: Record<string, unknown>;
  closure?: Closure;
}
export interface Timeline {
  contractVersion: 1;
  decisionId: string;
  source: Source;
  observedAt: string;
  events: TimelineEvent[];
  coverage: 'bounded-source-stream';
  complete: false;
  historicalCoverage: string;
  limitations: string[];
  nextCursor?: string;
}
function lists(values: unknown, max: number): asserts values is unknown[] {
  if (!Array.isArray(values) || values.length > max) throw new Error('Invalid bounded list');
}
function limitations(v: unknown) {
  lists(v, 8);
  if (v.some((s) => !str(s, 200))) throw new Error('Invalid limitations');
}
function cursor(v: unknown) {
  if (v !== undefined && (!str(v, 8192) || !/^[A-Za-z0-9_-]+$/.test(String(v))))
    throw new Error('Invalid continuation');
}
function identity(kind: unknown, id: unknown) {
  const prefixes: Record<string, string> = {
    decision: 'decision',
    case: 'impactcase',
    commitment: 'commitment',
    workspace: 'dependencyworkspace',
    proposal: 'impactproposal',
  };
  if (typeof kind !== 'string' || !Object.hasOwn(prefixes, kind) || !domain(id, prefixes[kind]))
    throw new Error('Invalid authored target');
}
export function parseOverview(v: unknown, panel: Panel): Overview {
  exact(
    v,
    [
      'contractVersion',
      'panel',
      'observedAt',
      'coverage',
      'complete',
      'coherence',
      'values',
      'observedMetrics',
      'limitations',
      'nextCursor',
    ],
    [
      'contractVersion',
      'panel',
      'observedAt',
      'coverage',
      'complete',
      'coherence',
      'values',
      'observedMetrics',
      'limitations',
    ],
  );
  if (
    v.contractVersion !== 1 ||
    v.panel !== panel ||
    !iso(v.observedAt) ||
    v.coverage !== 'bounded-observed-page' ||
    v.complete !== false ||
    v.coherence !== 'individual-record-observations'
  )
    throw new Error('Invalid overview');
  lists(v.values, 20);
  limitations(v.limitations);
  cursor(v.nextCursor);
  const ids = new Set(),
    counts: Record<string, number> = {};
  for (const item of v.values) {
    exact(
      item,
      [
        'id',
        'kind',
        'decisionId',
        'title',
        'version',
        'status',
        'explanation',
        'health',
        'historicalVerified',
        'related',
        'dueDate',
      ],
      [
        'id',
        'kind',
        'title',
        'version',
        'status',
        'explanation',
        'health',
        'historicalVerified',
        'related',
      ],
    );
    identity(item.kind, item.id);
    const statuses: Record<string, string[]> = {
      decision: ['proposed', 'approved'],
      case: ['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled'],
      commitment: ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'],
      workspace: ['requires-observation'],
    };
    if (typeof item.kind !== 'string' || !statuses[item.kind]?.includes(String(item.status)))
      throw new Error('Invalid source status');

    if (ids.has(item.id)) throw new Error('Duplicate target');
    ids.add(item.id);
    if (
      (item.decisionId !== undefined && !domain(item.decisionId, 'decision')) ||
      !str(item.title, 200) ||
      !positive(item.version) ||
      !str(item.status, 100) ||
      !str(item.explanation, 1000) ||
      ![
        'requires-detailed-assessment',
        'not-assessed',
        'reassessment-needed',
        'cancelled-or-unverified',
      ].includes(String(item.health)) ||
      typeof item.historicalVerified !== 'boolean'
    )
      throw new Error('Invalid item');
    if (
      item.dueDate !== undefined &&
      (typeof item.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate))
    )
      throw new Error('Invalid date');
    lists(item.related, 4);
    for (const related of item.related) {
      exact(related, ['id', 'kind', 'decisionId', 'state'], ['id', 'kind']);
      identity(related.kind, related.id);
      if (
        (related.decisionId !== undefined && !domain(related.decisionId, 'decision')) ||
        (related.state !== undefined &&
          ![
            'requires-inspection',
            'unavailable',
            'accepted-but-unapplied',
            'awaiting-response',
          ].includes(String(related.state)))
      )
        throw new Error('Invalid related target');
    }
    counts[String(item.status)] = (counts[String(item.status)] ?? 0) + 1;
  }
  exact(v.observedMetrics, ['records', 'byState']);
  exact(v.observedMetrics.byState, Object.keys(counts));
  const metrics = v.observedMetrics;
  const byState = metrics.byState as Record<string, unknown>;
  if (
    metrics.records !== v.values.length ||
    Object.entries(counts).some(([key, count]) => byState[key] !== count)
  )
    throw new Error('Invalid observed metric');
  return v as unknown as Overview;
}
export function parseTimeline(v: unknown, decisionId: string, source: Source): Timeline {
  exact(
    v,
    [
      'contractVersion',
      'decisionId',
      'source',
      'observedAt',
      'events',
      'coverage',
      'complete',
      'historicalCoverage',
      'limitations',
      'nextCursor',
    ],
    [
      'contractVersion',
      'decisionId',
      'source',
      'observedAt',
      'events',
      'coverage',
      'complete',
      'historicalCoverage',
      'limitations',
    ],
  );
  if (
    v.contractVersion !== 1 ||
    v.decisionId !== decisionId ||
    v.source !== source ||
    !iso(v.observedAt) ||
    v.coverage !== 'bounded-source-stream' ||
    v.complete !== false ||
    !['historical-gap', 'validated-observed-events'].includes(String(v.historicalCoverage))
  )
    throw new Error('Invalid timeline');
  lists(v.events, 20);
  limitations(v.limitations);
  cursor(v.nextCursor);
  const ids = new Set();
  for (const e of v.events) {
    exact(
      e,
      [
        'id',
        'source',
        'recordId',
        'decisionId',
        'aggregateId',
        'aggregateKind',
        'version',
        'actorAccountId',
        'occurredAt',
        'category',
        'action',
        'description',
        'details',
        'closure',
      ],
      [
        'id',
        'source',
        'recordId',
        'decisionId',
        'aggregateId',
        'aggregateKind',
        'version',
        'actorAccountId',
        'occurredAt',
        'category',
        'action',
        'description',
        'details',
      ],
    );
    const prefix =
      source === 'decision'
        ? 'audit'
        : source === 'commitment'
          ? 'commitmentaudit'
          : source === 'change'
            ? 'decisionchange'
            : 'm3audit';
    if (
      e.source !== source ||
      !domain(e.recordId, prefix) ||
      e.id !== `${source}:${e.recordId}` ||
      ids.has(e.id) ||
      (source === 'dependency' ? !domain(e.decisionId, 'decision') : e.decisionId !== decisionId) ||
      !positive(e.version) ||
      !str(e.actorAccountId, 200) ||
      !iso(e.occurredAt) ||
      !categories.includes(e.category as (typeof categories)[number]) ||
      !str(e.action, 100) ||
      !str(e.description, 1000)
    )
      throw new Error('Invalid event');
    ids.add(e.id);
    const kinds: Record<string, string> = {
      decision: 'decision',
      case: 'impactcase',
      commitment: 'commitment',
      workspace: 'dependencyworkspace',
      'work-association': 'worklink',
    };
    if (
      typeof e.aggregateKind !== 'string' ||
      !Object.hasOwn(kinds, e.aggregateKind) ||
      !domain(e.aggregateId, kinds[e.aggregateKind])
    )
      throw new Error('Invalid aggregate');
    exact(
      e.details,
      [
        'title',
        'description',
        'rationale',
        'projectKey',
        'status',
        'supersededByDecisionId',
        'assigneeAccountId',
        'reviewerAccountId',
        'dueDate',
        'cancellationDisposition',
        'completionNote',
        'lastReason',
        'reason',
        'response',
        'command',
        'edgeId',
        'commitmentId',
        'proposalId',
        'proposalKind',
      ],
      [],
    );
    for (const [k, d] of Object.entries(e.details)) {
      if (
        ['reason', 'command', 'edgeId', 'commitmentId', 'proposalId', 'proposalKind'].includes(k)
      ) {
        if (!str(d, 1000)) throw new Error('Invalid detail');
      } else if (k === 'response') {
        exact(
          d,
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
        if (!str(d.accountId, 200) || !str(d.action, 100) || !positive(d.generation))
          throw new Error('Invalid response');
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
          ].includes(String(d.action)) ||
          (d.reason !== undefined && !str(d.reason, 1000)) ||
          ['participantVersion', 'resultingGeneration'].some(
            (k) => d[k] !== undefined && !positive(d[k]),
          ) ||
          ['from', 'to'].some(
            (k) =>
              d[k] !== undefined &&
              ![
                'unset',
                'joined',
                'acknowledged',
                'accepted',
                'challenged',
                'declined',
                'revision-requested',
                'withdrawn',
              ].includes(String(d[k])),
          )
        )
          throw new Error('Invalid response binding');
      } else {
        exact(d, ['from', 'to']);
        if (!str(d.from, 5000) || !str(d.to, 5000)) throw new Error('Invalid delta');
      }
    }
    if (e.closure !== undefined) validateClosures([e.closure]);
  }
  for (let i = 1; i < v.events.length; i++) {
    const a = v.events[i - 1] as TimelineEvent,
      b = v.events[i] as TimelineEvent;
    if (a.occurredAt < b.occurredAt || (a.occurredAt === b.occurredAt && a.recordId > b.recordId))
      throw new Error('Invalid chronology');
  }
  return v as unknown as Timeline;
}
export async function consequenceCall(
  method: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  const raw: unknown = await invoke(method, payload);
  exact(raw, ['ok', 'data', 'error'], ['ok']);
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 262144)
    throw new Error('Consequence response exceeded its allocation.');
  if (raw.ok !== true) throw new Error('Consequence observation is unavailable. Retry explicitly.');
  exact(raw, ['ok', 'data']);
  return raw.data;
}
