import { observedPage, authoredRecord, activeAssociations } from './integrity.mjs';
import { protectDependencies, protectService } from '../admission/boundary.mjs';
import { trustedContext, payload } from '../decisions/service.mjs';
import { decisionId, expectedVersion, rejectUnknownFields } from '../decisions/validation.mjs';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import { validCommitted, validatedAudit, digest, bytes } from '../changes/records.mjs';
import { CASE } from '../cases/schema.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { observeCaseHealth } from '../cases/health.mjs';
import { committed } from '../commitments/storage-shapes.mjs';

export function createMonitoringService({
  admission,
  decisions,
  changes,
  repository,
  commitments,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [decisions, changes, repository, commitments] = protectDependencies('monitoring', admission, [
    decisions,
    changes,
    repository,
    commitments,
  ]);
  return protectService(
    'monitoring',
    {
      getDecisionMonitoring(request) {
        return toResolverResult(
          async () => {
            const { installationKey: tenant, actorAccountId: actor } = trustedContext(request);
            const input = payload(request);
            rejectUnknownFields(input, ['decisionId', 'expectedDecisionVersion', 'changeId']);
            const id = decisionId(input.decisionId),
              version = expectedVersion(input.expectedDecisionVersion);
            if (
              input.changeId !== undefined &&
              !/^decisionchange_[a-f0-9]{32}$/.test(input.changeId)
            )
              throw new DecisionError('VALIDATION_ERROR', 'Invalid originating change.');
            const ledger = { reads: 0, writes: 0, jiraCalls: 0, graphCalls: 0, limit: 1664 };
            const read = async (fn) => {
              if (++ledger.reads > ledger.limit) throw new Error('Monitoring allocation exceeded');
              return fn();
            };
            try {
              const fence = await read(() => repository.dependencyConsistency(tenant));
              const parent = await read(() => decisions.getDecision(tenant, id));
              if (!parent || parent.id !== id)
                throw new DecisionError('NOT_FOUND', 'Decision not found.');
              if (parent.version !== version)
                throw new DecisionError('CONFLICT', 'Decision changed. Refresh.');
              const history = await read(() => changes.page(tenant, id));
              const indicators = [];
              let historicalGap = false;
              const observed = [];
              for (const candidate of history.values) {
                const record = await read(() => changes.get(tenant, candidate.id));
                if (
                  !validCommitted(record, candidate.id) ||
                  record.decisionId !== id ||
                  record.toVersion > version ||
                  digest(record) !==
                    digest(
                      Object.fromEntries(Object.entries(candidate).filter(([k]) => k !== 'id')),
                    )
                ) {
                  historicalGap = true;
                  continue;
                }
                try {
                  const audit = await read(() => changes.audit(tenant, record.auditId));
                  const delta = validatedAudit(record, audit);
                  if (
                    digest({
                      auditId: record.auditId,
                      changes: delta,
                      actor: audit.actorAccountId,
                      version: audit.decisionVersion,
                    }) !== record.evidenceDigest
                  )
                    throw new Error('Invalid history');
                  const classification =
                    record.kind === 'administrative'
                      ? 'administrative'
                      : record.kind === 'baseline'
                        ? 'baseline'
                        : record.kind === 'successor'
                          ? 'supersession'
                          : record.kind === 'lifecycle'
                            ? 'lifecycle'
                            : 'material';
                  indicators.push({
                    kind: 'decision-change',
                    id: candidate.id,
                    version: record.toVersion,
                    classification,
                    changedFields: record.changedFields,
                  });
                  observed.push(record);
                } catch {
                  historicalGap = true;
                }
              }
              if (!observed.some((r) => r.toVersion === version)) historicalGap = true;
              if (input.changeId) {
                const origin = await read(() => changes.get(tenant, input.changeId));
                if (
                  !validCommitted(origin, input.changeId) ||
                  origin.decisionId !== id ||
                  origin.toVersion > version
                )
                  throw new DecisionError('CONFLICT', 'Originating change unavailable.');
              }
              const audits = await read(() => decisions.listAuditEvents(tenant, id, { limit: 20 }));
              for (const event of audits.values)
                if (event.decisionId === id && /^decision\.work-link\./.test(event.action))
                  indicators.push({
                    kind: 'work-association-change',
                    id: event.id,
                    classification: 'material',
                    action:
                      event.action === 'decision.work-link.created' && event.workLinkVersion > 1
                        ? 'decision.work-link.reactivated'
                        : event.action,
                  });
              const links = await read(() =>
                decisions.listWorkLinks(tenant, { decisionId: id, status: 'active', limit: 20 }),
              );
              activeAssociations(links, id);
              const cases = await read(() => repository.page(CASE, id, undefined, 3));
              const summaries = [];
              for (const current of observedPage(cases, 3)) {
                authoredRecord(CASE, current, current.id, id);
                const initialCase = await read(() => repository.get(CASE, current.id));
                authoredRecord(CASE, initialCase, current.id, id);
                if (digest(initialCase) !== digest(current))
                  throw new DecisionError('CONFLICT', 'Case changed.');
                const health = await observeCaseHealth({
                  current,
                  parent,
                  repository,
                  read,
                  tenant,
                  cloud: request.context.cloudId,
                  decisionChanges: observed,
                  consistencyAvailable: Boolean(fence),
                });
                if (health.reasons.length && health.state === 'healthy')
                  health.state = 'reassessment-needed';
                const proposals = await read(() =>
                  repository.page(PROPOSAL, current.id, undefined, 20),
                );
                const outstandingIds = new Set(
                  (current.outstandingProposals ?? []).map((r) => r.proposalId),
                );
                const outstandingTargets = new Map();
                for (const ref of current.outstandingProposals ?? []) {
                  if (!outstandingTargets.has(ref.proposalId))
                    outstandingTargets.set(ref.proposalId, new Set());
                  outstandingTargets.get(ref.proposalId).add(ref.targetId);
                }
                const proposalSummaries = [];
                for (const p of observedPage(proposals, 20)) {
                  authoredRecord(PROPOSAL, p, p.id, id, current.id);
                  const final = await read(() => repository.get(PROPOSAL, p.id));
                  authoredRecord(PROPOSAL, final, p.id, id, current.id);
                  if (digest(final) !== digest(p))
                    throw new DecisionError('CONFLICT', 'Negotiation changed.');
                  const outstanding = outstandingTargets.get(p.id)?.has(p.targetId) ?? false;
                  if (outstanding && !['proposed', 'accepted'].includes(p.state))
                    throw new Error('Outstanding proposal state unavailable');
                  let stale =
                    p.caseGeneration !== current.consentGeneration ||
                    (p.kind === 'commitment' &&
                      !current.commitmentRefs.some((r) => r.commitmentId === p.targetId));
                  if (
                    p.kind === 'commitment' &&
                    ['proposed', 'accepted'].includes(p.state) &&
                    outstandingIds.has(p.id)
                  ) {
                    const target = await read(() => commitments.getCommitment(tenant, p.targetId));
                    stale ||=
                      !target || target.decisionId !== id || target.version !== p.targetVersion;
                    if (stale) health.reasons.push('stale-negotiation-bindings');
                  }
                  proposalSummaries.push({
                    id: p.id,
                    version: p.version,
                    state: p.state,
                    stale,
                    outstanding,
                  });
                }
                for (const ref of current.outstandingProposals ?? []) {
                  if (proposalSummaries.some((p) => p.id === ref.proposalId)) continue;
                  const proposal = await read(() => repository.get(PROPOSAL, ref.proposalId));
                  authoredRecord(PROPOSAL, proposal, ref.proposalId, id, current.id);
                  if (
                    proposal.targetId !== ref.targetId ||
                    !['proposed', 'accepted'].includes(proposal.state)
                  )
                    throw new Error('Outstanding proposal binding unavailable');
                  proposalSummaries.push({
                    id: proposal.id,
                    version: proposal.version,
                    state: proposal.state,
                    stale: proposal.caseGeneration !== current.consentGeneration,
                    outstanding: true,
                  });
                }
                const final = await read(() => repository.get(CASE, current.id));
                authoredRecord(CASE, final, current.id, id);
                if (digest(final) !== digest(current))
                  throw new DecisionError('CONFLICT', 'Case changed.');
                summaries.push({
                  id: current.id,
                  decisionId: id,
                  version: current.version,
                  state: current.state,
                  health,
                  proposals: proposalSummaries,
                  coverage: 'bounded-observed-page',
                });
              }
              const children = await read(() =>
                commitments.listCommitments(tenant, id, { limit: 5 }),
              );
              const childSummaries = [];
              for (const child of children.values) {
                if (!committed(child, 'commitment') || child.decisionId !== id) continue;
                const final = await read(() => commitments.getCommitment(tenant, child.id));
                if (
                  !committed(final, 'commitment') ||
                  final.id !== child.id ||
                  final.decisionId !== id ||
                  digest(final) !== digest(child)
                )
                  throw new DecisionError('CONFLICT', 'Commitment changed.');
                const childHistory = await read(() =>
                  commitments.listAudit(tenant, child.id, { limit: 20 }),
                );
                let childEvidence = false;
                for (const event of childHistory.values) {
                  if (
                    !committed(event, 'audit') ||
                    event.commitmentId !== child.id ||
                    event.decisionId !== id
                  )
                    continue;
                  if (event.commitmentVersion === child.version) childEvidence = true;
                  indicators.push({
                    kind: 'commitment-change',
                    id: event.id,
                    commitmentId: child.id,
                    classification:
                      event.action === 'commitment.updated' ? 'material' : 'lifecycle',
                    action: event.action,
                  });
                }
                if (!childEvidence) historicalGap = true;
                childSummaries.push({
                  id: child.id,
                  decisionId: id,
                  version: child.version,
                  status: child.status,
                  overdue: Boolean(
                    child.dueDate &&
                    !['fulfilled', 'cancelled'].includes(child.status) &&
                    child.dueDate < now().slice(0, 10),
                  ),
                });
              }
              const finalLinks = await read(() =>
                decisions.listWorkLinks(tenant, { decisionId: id, status: 'active', limit: 20 }),
              );
              activeAssociations(finalLinks, id);
              const associationBinding = (p) =>
                digest(p.values.map((v) => [v.id, v.version, v.status, v.jiraIssueId]).sort());
              if (
                associationBinding(finalLinks) !== associationBinding(links) ||
                digest(await read(() => decisions.getDecision(tenant, id))) !== digest(parent) ||
                digest((await read(() => repository.dependencyConsistency(tenant))) ?? null) !==
                  digest(fence ?? null)
              )
                throw new DecisionError(
                  'CONFLICT',
                  'Monitoring evidence changed. Reassess explicitly.',
                );
              const observedAt = now();
              const result = {
                contractVersion: 1,
                decisionId: id,
                decisionVersion: version,
                observedAt,
                generation: digest([
                  tenant,
                  actor,
                  id,
                  version,
                  input.changeId,
                  associationBinding(links),
                  fence,
                  summaries,
                  childSummaries,
                  observedAt,
                ]),
                indicators,
                cases: summaries,
                commitments: childSummaries,
                historicalCoverage: historicalGap ? 'historical-gap' : 'bounded-verified-history',
                coverage: 'bounded-observation',
                complete: false,
                limitations: [
                  'no-global-metrics',
                  'no-deletion-inference',
                  'no-provider-refresh',
                  ...(!fence ? ['consistency-not-initialized'] : []),
                  'historical-pages-not-exhaustive',
                  'individual-version-bound-observations-not-installation-snapshot',
                ],
              };
              if (bytes(result) > 524288) throw new Error('Monitoring response budget');
              return result;
            } finally {
              onLedger({ ...ledger });
            }
          },
          { operationId: 'monitoring.getDecisionMonitoring' },
        );
      },
    },
    admission,
  );
}
