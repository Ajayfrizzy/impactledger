import { CASE } from '../cases/schema.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { validRecord, hash } from '../cases/records.mjs';
import { COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { WORKSPACE, validDependency } from '../dependencies/records.mjs';
import {
  exact,
  domain,
  decision,
  fail,
  rawPage,
  encodeCursor,
  decodeCursor,
} from './validation.mjs';
export const PANELS = [
  'decision-review',
  'awaiting-response',
  'challenges',
  'negotiations',
  'dependency-risk',
  'overdue',
  'historical',
  'reassessment',
  'case-directory',
];
const casePanels = PANELS.filter(
  (p) => !['decision-review', 'dependency-risk', 'overdue'].includes(p),
);
const caseStates = ['identified', 'assessing', 'agreed', 'executing', 'resolved', 'cancelled'];
export async function overview({ input, tenant, actor, get, page, ledger, now }) {
  exact(
    input,
    ['panel', 'cursor', 'decisionId', 'state', 'ownedByMe', 'projectKey', 'requiresMyResponse'],
    ['panel'],
  );
  const panel = input.panel;
  if (
    input.requiresMyResponse !== undefined &&
    (typeof input.requiresMyResponse !== 'boolean' || !casePanels.includes(panel))
  )
    fail();
  if (
    !PANELS.includes(panel) ||
    (input.ownedByMe !== undefined && typeof input.ownedByMe !== 'boolean')
  )
    fail();
  if (
    input.projectKey !== undefined &&
    (panel !== 'decision-review' || !/^[A-Z][A-Z0-9_]{1,19}$/.test(input.projectKey))
  )
    fail();
  if (input.decisionId !== undefined) {
    if (!casePanels.includes(panel) && !['overdue', 'dependency-risk'].includes(panel)) fail();
    domain(input.decisionId, 'decision');
  }
  if (panel === 'dependency-risk' && (input.state !== undefined || input.ownedByMe)) fail();
  if (input.state !== undefined) {
    const states =
      panel === 'decision-review'
        ? ['draft', 'proposed', 'approved', 'superseded', 'archived']
        : panel === 'overdue'
          ? ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled']
          : caseStates;
    if (!states.includes(input.state)) fail();
  }
  const binding = [
    tenant,
    actor,
    'overview',
    Object.fromEntries(Object.entries(input).filter(([k]) => k !== 'cursor')),
  ];
  const cursor = decodeCursor(input.cursor, binding);
  if (input.decisionId)
    decision(await get('impactledger-decision', input.decisionId), input.decisionId);
  let plan;
  if (panel === 'decision-review') {
    plan = {
      entity: 'impactledger-decision',
      index: input.projectKey
        ? 'by-project-updated'
        : input.ownedByMe
          ? 'by-owner-updated'
          : input.state
            ? 'by-status-updated'
            : 'by-updated',
      ...(input.projectKey
        ? { partition: [input.projectKey] }
        : input.ownedByMe
          ? { partition: [actor] }
          : input.state
            ? { partition: [input.state] }
            : {}),
    };
  } else if (panel === 'dependency-risk') plan = { entity: WORKSPACE, index: 'by-updated' };
  else if (panel === 'overdue')
    plan = {
      entity: COMMITMENT_ENTITY,
      index: input.decisionId
        ? 'by-decision-updated'
        : input.ownedByMe
          ? 'by-assignee-updated'
          : 'by-due-date',
      ...(input.decisionId
        ? { partition: [input.decisionId] }
        : input.ownedByMe
          ? { partition: [actor] }
          : {}),
      ascending: !input.decisionId && !input.ownedByMe,
    };
  else
    plan = {
      entity: CASE,
      index: input.decisionId ? 'by-decision-updated' : 'by-updated',
      ...(input.decisionId ? { partition: [input.decisionId] } : {}),
    };
  const result = await page({ ...plan, cursor }),
    rows = rawPage(result, ledger),
    values = [];
  if (cursor && result.nextCursor === cursor) fail();
  let proposalsRead = 0,
    gap = false;
  for (const { key, value: raw } of rows) {
    try {
      let item;
      if (panel === 'decision-review') {
        const d = decision(raw, key);
        if (
          (input.state && d.status !== input.state) ||
          (input.ownedByMe && d.ownerAccountId !== actor) ||
          (input.projectKey && d.projectKey !== input.projectKey)
        )
          continue;
        if (!['proposed', 'approved'].includes(d.status)) continue;
        item = {
          id: key,
          kind: 'decision',
          decisionId: key,
          title: d.title,
          version: d.version,
          status: d.status,
          explanation:
            'Explicit impact review is available; no provider relationship is confirmed impact.',
          health: 'requires-detailed-assessment',
          historicalVerified: false,
          related: [],
        };
      } else if (panel === 'overdue') {
        const c = { ...raw, id: key };
        if (!committed(c, 'commitment')) {
          gap = true;
          continue;
        }
        if (input.decisionId && c.decisionId !== input.decisionId) fail();
        if (
          (input.state && c.status !== input.state) ||
          (input.ownedByMe && c.assigneeAccountId !== actor)
        )
          continue;
        if (
          !c.dueDate ||
          c.dueDate >= now().slice(0, 10) ||
          ['fulfilled', 'cancelled'].includes(c.status)
        )
          continue;
        item = {
          id: key,
          kind: 'commitment',
          decisionId: c.decisionId,
          title: c.title,
          version: c.version,
          status: c.status,
          dueDate: c.dueDate,
          explanation:
            'Authored due date is before the current UTC date; explicit follow-through required.',
          health: 'not-assessed',
          historicalVerified: false,
          related: [],
        };
      } else if (panel === 'dependency-risk') {
        if (!validDependency(WORKSPACE, raw, key) || raw.installationBinding !== hash(tenant)) {
          gap = true;
          continue;
        }
        if (input.decisionId && !raw.nodes.some((n) => n.decisionId === input.decisionId)) continue;
        item = {
          id: key,
          kind: 'workspace',
          title: raw.title,
          version: raw.version,
          status: 'requires-observation',
          explanation:
            'Inspect the complete authorized workspace to observe direct blockers and upstream risks.',
          health: 'requires-detailed-assessment',
          historicalVerified: false,
          related: raw.nodes
            .slice(0, 4)
            .map((n) => ({ id: n.commitmentId, kind: 'commitment', decisionId: n.decisionId })),
        };
      } else {
        if (!validRecord(CASE, raw, key)) {
          gap = true;
          continue;
        }
        if (input.decisionId && raw.decisionId !== input.decisionId) fail();
        if (
          (input.state && raw.state !== input.state) ||
          (input.ownedByMe && raw.ownerAccountId !== actor)
        )
          continue;
        const required = raw.participants.filter((p) => p.required === true);
        const pending = required.filter(
          (p) => p.state !== 'accepted' || p.generation !== raw.consentGeneration,
        );
        if (input.requiresMyResponse && !pending.some((p) => p.accountId === actor)) continue;
        const challenged = raw.participants.filter(
          (p) =>
            p.required === true &&
            ['challenged', 'declined', 'revision-requested'].includes(p.state),
        );
        const past = raw.closureHistory.at(-1),
          terminal = ['resolved', 'cancelled'].includes(raw.state);
        const drift = Boolean(
          past &&
          (raw.version !== past.caseVersion ||
            raw.consentGeneration !== past.consentGeneration ||
            raw.state !== 'resolved'),
        );
        const outstanding = raw.outstandingProposals ?? [];
        if (
          (panel === 'awaiting-response' && (terminal || !pending.length)) ||
          (panel === 'challenges' && (terminal || !challenged.length)) ||
          (panel === 'negotiations' && !outstanding.length) ||
          (panel === 'historical' && !past) ||
          (panel === 'reassessment' && !(past || challenged.length || outstanding.length))
        )
          continue;
        const related = [];
        let explanation =
          panel === 'awaiting-response'
            ? `${pending.length} required current-generation responses remain; acknowledgement is not execution consent.`
            : panel === 'challenges'
              ? 'Authored challenges, declines or revision requests require explicit attention.'
              : panel === 'negotiations'
                ? 'Authoritative outstanding proposal references require explicit response or application.'
                : panel === 'historical'
                  ? 'Immutable verified closure retained; current execution health requires detailed reassessment.'
                  : drift
                    ? 'Current case version, consent or lifecycle differs from historical closure.'
                    : 'Detailed current health is not assessed by this lightweight queue.';
        if (panel === 'negotiations') {
          for (const ref of outstanding) {
            if (proposalsRead >= 4) {
              related.push({
                id: ref.proposalId,
                kind: 'proposal',
                decisionId: raw.decisionId,
                state: 'requires-inspection',
              });
              continue;
            }
            proposalsRead++;
            const proposal = await get(PROPOSAL, ref.proposalId);
            if (
              !validRecord(PROPOSAL, proposal, ref.proposalId) ||
              proposal.decisionId !== raw.decisionId ||
              proposal.caseId !== key ||
              proposal.targetId !== ref.targetId ||
              !['proposed', 'accepted'].includes(proposal.state)
            ) {
              gap = true;
              related.push({
                id: ref.proposalId,
                kind: 'proposal',
                decisionId: raw.decisionId,
                state: 'unavailable',
              });
              continue;
            }
            related.push({
              id: ref.proposalId,
              kind: 'proposal',
              decisionId: raw.decisionId,
              state: proposal.state === 'accepted' ? 'accepted-but-unapplied' : 'awaiting-response',
            });
          }
          if (outstanding.length && related.some((r) => r.state === 'requires-inspection'))
            explanation += ' Remaining proposal states require explicit case drill-down.';
        }
        item = {
          id: key,
          kind: 'case',
          decisionId: raw.decisionId,
          title: raw.title,
          version: raw.version,
          status: raw.state,
          explanation,
          health:
            raw.state === 'cancelled'
              ? 'cancelled-or-unverified'
              : drift
                ? 'reassessment-needed'
                : 'requires-detailed-assessment',
          historicalVerified: Boolean(past),
          related,
        };
      }
      values.push(item);
    } catch {
      gap = true;
    }
  }
  const byState = {};
  for (const value of values) byState[value.status] = (byState[value.status] ?? 0) + 1;
  return {
    contractVersion: 1,
    panel,
    observedAt: now(),
    coverage: 'bounded-observed-page',
    complete: false,
    coherence: 'individual-record-observations',
    values,
    observedMetrics: { records: values.length, byState },
    limitations: [
      'counts-of-observed-page-not-installation-totals',
      'eventual-index-empty-is-not-absence',
      'detailed-health-not-hydrated',
      ...(gap ? ['historical-or-current-record-gap'] : []),
    ],
    ...(result.nextCursor ? { nextCursor: encodeCursor(result.nextCursor, binding) } : {}),
  };
}
