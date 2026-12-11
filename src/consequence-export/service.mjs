import { protectDependencies, protectService } from '../admission/boundary.mjs';
import { trustedContext, payload } from '../decisions/service.mjs';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import { CASE, AUDIT } from '../cases/schema.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { validRecord, id as m3id, hash } from '../cases/records.mjs';
import { COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import {
  CHANGE_ENTITY,
  validCommitted,
  validatedAudit,
  digest,
  bytes,
} from '../changes/records.mjs';
import {
  CONSISTENCY,
  consistencyIdentity,
  validateConsistency,
} from '../dependencies/consistency.mjs';
import { WORKSPACE, MEMBER, EDGE, memberId, validDependency } from '../dependencies/records.mjs';
import { exact, domain, decision, rawPage } from '../consequences/validation.mjs';
import { pick, ROOT, caseProjection, proposal, audit, bound } from './projection.mjs';
const auth = (p, actor) => {
  if (p.ownerAccountId !== actor && p.createdByAccountId !== actor)
    throw new DecisionError(
      'FORBIDDEN',
      'Only the decision owner or original creator can export consequences.',
    );
};
export function createConsequenceExportService({
  admission,
  repository,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [repository] = protectDependencies('consequenceExport', admission, [repository]);
  return protectService(
    'consequenceExport',
    {
      exportDecisionConsequences(request) {
        return toResolverResult(
          async () => {
            const { installationKey: tenant, actorAccountId: actor } = trustedContext(request),
              input = payload(request);
            exact(input, ['decisionId']);
            domain(input.decisionId, 'decision');
            const id = input.decisionId,
              ledger = {
                directReads: 0,
                queries: 0,
                rawRows: 0,
                directRows: 0,
                writes: 0,
                providerCalls: 0,
              },
              deadline = Date.now() + 20000;
            const get = async (entity, key) => {
              if (++ledger.directReads > 134 || Date.now() > deadline)
                throw new Error('Consequence export budget');
              const value = await repository.get(entity, key);
              if (Date.now() > deadline) throw new Error('Consequence export deadline');
              if (value !== undefined) ledger.directRows++;
              return value;
            };
            const cache = new Map(),
              cached = (entity, key) => {
                const k = entity + ':' + key;
                if (!cache.has(k)) cache.set(k, get(entity, key));
                return cache.get(k);
              };
            const page = async (entity, index) => {
              if (Date.now() > deadline) throw new Error('Consequence export deadline');
              if (++ledger.queries > 4) throw new Error('Export query budget');
              const p = await repository.page({ entity, index, partition: [id] });
              if (Date.now() > deadline) throw new Error('Consequence export deadline');
              return { rows: rawPage(p, ledger), hasMore: Boolean(p.nextCursor) };
            };
            try {
              const initial = decision(await get('impactledger-decision', id), id);
              auth(initial, actor);
              const rawFence = await get(CONSISTENCY, consistencyIdentity(tenant).key),
                fence = rawFence === undefined ? undefined : validateConsistency(rawFence, tenant);
              const data = {
                schemaVersion: 'impactledger.consequence-export.v1',
                generatedAt: now(),
                requestedByAccountId: actor,
                decision: pick(initial, ROOT),
                changes: [],
                cases: [],
                proposals: [],
                auditHistory: [],
                workspaces: [],
                dependencies: [],
                externalReferences: [],
                completeness: {
                  complete: false,
                  coverage: 'bounded-authored-observation',
                  snapshotConsistency: 'non-transactional',
                  payloadLimited: false,
                  categories: {},
                  limitations: [
                    'eventually-consistent-indexes',
                    'sampled-cases-and-workspaces',
                    'protected-evidence-excluded',
                    'current-health-excluded',
                    'not-a-complete-backup',
                    'external-references-not-fetched',
                    'cross-decision-dependencies-excluded',
                  ],
                },
              };
              const category = (name, coverage = 'bounded-page', hasMore = false) =>
                (data.completeness.categories[name] = {
                  coverage,
                  hasMore,
                  returned: 0,
                  payloadLimited: false,
                });
              category('decision', 'selected-records');
              const changePage = await page(CHANGE_ENTITY, 'by-decision-version');
              category('changes', 'bounded-page', changePage.hasMore);
              for (const { key, value: r } of changePage.rows) {
                if (
                  !validCommitted(r, key) ||
                  r.decisionId !== id ||
                  r.toVersion > initial.version
                ) {
                  data.completeness.categories.changes.coverage = 'unavailable';
                  continue;
                }
                const a = await get('impactledger-audit-event', r.auditId);
                try {
                  const delta = validatedAudit(r, a);
                  if (
                    digest({
                      auditId: r.auditId,
                      changes: delta,
                      actor: a.actorAccountId,
                      version: a.decisionVersion,
                    }) !== r.evidenceDigest
                  )
                    throw new Error('Invalid history');
                  data.changes.push({
                    ...pick({ ...r, id: key }, [
                      'id',
                      'decisionId',
                      'kind',
                      'fromVersion',
                      'toVersion',
                      'actorAccountId',
                      'occurredAt',
                    ]),
                    changes: structuredClone(delta),
                  });
                } catch {
                  data.completeness.categories.changes.coverage = 'unavailable';
                }
              }
              const casePage = await page(CASE, 'by-decision-updated');
              category('cases', 'bounded-page', casePage.hasMore);
              const selected = casePage.rows
                .filter(({ key, value: r }) => validRecord(CASE, r, key) && r.decisionId === id)
                .sort(
                  (a, b) =>
                    b.value.updatedAt.localeCompare(a.value.updatedAt) ||
                    a.key.localeCompare(b.key),
                )
                .slice(0, 3);
              if (casePage.rows.length > selected.length)
                data.completeness.categories.cases.hasMore = true;
              for (const row of selected) {
                const direct = await get(CASE, row.key);
                if (!validRecord(CASE, direct, row.key) || digest(direct) !== digest(row.value))
                  throw new DecisionError('CONFLICT', 'Case changed during export.');
                if (
                  direct.closureHistory.some((h) =>
                    h.commitments.some(
                      (c) => !direct.commitmentRefs.some((r) => r.commitmentId === c.commitmentId),
                    ),
                  )
                )
                  throw new Error('Invalid historical case binding');
                data.cases.push(caseProjection(direct, row.key));
              }
              const included = new Set(data.cases.map((c) => c.id));
              const proposalPage = await page(PROPOSAL, 'by-decision-created');
              category('proposals', 'bounded-page', proposalPage.hasMore);
              const selectedProposals = proposalPage.rows.filter(
                ({ key, value: r }) =>
                  validRecord(PROPOSAL, r, key) && r.decisionId === id && included.has(r.caseId),
              );
              if (proposalPage.rows.length > selectedProposals.length)
                data.completeness.categories.proposals.hasMore = true;
              for (const row of selectedProposals)
                data.proposals.push(proposal(row.value, row.key));
              const auditPage = await page(AUDIT, 'by-decision-time');
              category('auditHistory', 'bounded-page', auditPage.hasMore);
              for (const { key, value: r } of auditPage.rows)
                if (
                  validRecord(AUDIT, r, key) &&
                  r.decisionId === id &&
                  included.has(r.aggregateId) &&
                  key === m3id('m3audit', [r.aggregateId, r.creationReceiptId])
                )
                  data.auditHistory.push(audit(r, key));
              if (auditPage.rows.length > data.auditHistory.length)
                data.completeness.categories.auditHistory.hasMore = true;
              category('workspaces', 'selected-records');
              category('dependencies', fence ? 'selected-records' : 'unavailable');
              category('externalReferences', 'selected-records');
              if (fence) {
                const anchors = new Set(),
                  workspaceIds = new Set();
                for (const c of data.cases)
                  for (const ref of c.commitmentRefs) {
                    const child = await cached(COMMITMENT_ENTITY, ref.commitmentId);
                    if (
                      !committed({ ...child, id: ref.commitmentId }, 'commitment') ||
                      child.decisionId !== id
                    )
                      throw new Error('Linked commitment unavailable');
                    if (child.dependencyWorkspaceId) {
                      const membership = await cached(MEMBER, memberId(tenant, ref.commitmentId));
                      if (
                        !validDependency(MEMBER, membership, memberId(tenant, ref.commitmentId)) ||
                        membership.installationBinding !== hash(tenant) ||
                        membership.workspaceId !== child.dependencyWorkspaceId ||
                        membership.commitmentId !== ref.commitmentId ||
                        membership.decisionId !== id
                      )
                        throw new Error('Dependency anchor unavailable');
                      anchors.add(ref.commitmentId);
                      workspaceIds.add(child.dependencyWorkspaceId);
                    }
                  }
                const selectedIds = [...workspaceIds].sort().slice(0, 3);
                for (const wid of selectedIds) {
                  const w = await get(WORKSPACE, wid);
                  if (!validDependency(WORKSPACE, w, wid) || w.installationBinding !== hash(tenant))
                    throw new Error('Dependency workspace unavailable');
                  const parentNodes = new Set(
                    w.nodes.filter((n) => n.decisionId === id).map((n) => n.commitmentId),
                  );
                  const relevant = w.edges
                    .filter(
                      (e) =>
                        [e.prerequisiteId, e.dependentId].some((key) => anchors.has(key)) &&
                        [e.prerequisiteId, e.dependentId].every((key) => parentNodes.has(key)),
                    )
                    .sort((a, b) => a.edgeId.localeCompare(b.edgeId));
                  if (relevant.length > 4) data.completeness.categories.dependencies.hasMore = true;
                  for (const e of relevant.slice(0, 4)) {
                    for (const endpoint of [e.prerequisiteId, e.dependentId]) {
                      const c = await cached(COMMITMENT_ENTITY, endpoint),
                        key = memberId(tenant, endpoint),
                        m = await cached(MEMBER, key);
                      if (
                        !committed({ ...c, id: endpoint }, 'commitment') ||
                        c.decisionId !== id ||
                        c.dependencyWorkspaceId !== wid ||
                        !validDependency(MEMBER, m, key) ||
                        m.installationBinding !== hash(tenant) ||
                        m.workspaceId !== wid ||
                        m.commitmentId !== endpoint ||
                        m.decisionId !== id
                      )
                        throw new Error('Dependency endpoint unavailable');
                    }
                    const edge = await get(EDGE, e.edgeId);
                    if (
                      !validDependency(EDGE, edge, e.edgeId) ||
                      edge.installationBinding !== hash(tenant) ||
                      edge.workspaceId !== wid ||
                      edge.state !== 'active' ||
                      edge.prerequisiteId !== e.prerequisiteId ||
                      edge.dependentId !== e.dependentId ||
                      edge.prerequisiteDecisionId !== id ||
                      edge.dependentDecisionId !== id
                    )
                      throw new Error('Dependency edge unavailable');
                    data.dependencies.push({
                      ...pick({ ...edge, id: e.edgeId }, [
                        'id',
                        'workspaceId',
                        'prerequisiteId',
                        'dependentId',
                        'version',
                        'rationale',
                        'approvals',
                      ]),
                      workspaceVersion: w.version,
                    });
                  }
                  data.workspaces.push({
                    id: wid,
                    version: w.version,
                    coverage: 'selected-decision-relationships',
                  });
                  if (digest(await get(WORKSPACE, wid)) !== digest(w))
                    throw new DecisionError('CONFLICT', 'Dependency workspace changed.');
                }
                if (workspaceIds.size > selectedIds.length)
                  data.completeness.categories.workspaces.hasMore = true;
              }
              for (const row of selectedProposals) {
                const final = await get(PROPOSAL, row.key);
                if (!validRecord(PROPOSAL, final, row.key) || digest(final) !== digest(row.value))
                  throw new DecisionError('CONFLICT', 'Proposal changed during export.');
              }
              for (const row of selected) {
                if (digest(await get(CASE, row.key)) !== digest(row.value))
                  throw new DecisionError('CONFLICT', 'Case changed during export.');
              }
              const finalFence = await get(CONSISTENCY, consistencyIdentity(tenant).key);
              if (digest(finalFence ?? null) !== digest(fence ?? null))
                throw new DecisionError('CONFLICT', 'Dependency authority changed.');
              const final = decision(await get('impactledger-decision', id), id);
              auth(final, actor);
              if (digest(final) !== digest(initial))
                throw new DecisionError('CONFLICT', 'Decision changed during export.');
              data.changes.sort((a, b) => b.toVersion - a.toVersion || a.id.localeCompare(b.id));
              data.proposals.sort(
                (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
              );
              data.auditHistory.sort(
                (a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id),
              );
              bound(data, bytes);
              ledger.responseBytes = bytes({ ok: true, data });
              return data;
            } finally {
              onLedger({ ...ledger, totalRawRows: ledger.rawRows + ledger.directRows });
            }
          },
          { operationId: 'consequenceExport.exportDecisionConsequences' },
        );
      },
    },
    admission,
  );
}
