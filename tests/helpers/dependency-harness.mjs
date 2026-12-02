import { caseHarness, ok } from './case-harness.mjs';
import { DEPENDENCY_ENTITIES, WORKSPACE } from '../../src/dependencies/records.mjs';
import { ForgeDependencyRepository } from '../../src/dependencies/repository.mjs';
import { createDependencyService } from '../../src/dependencies/service.mjs';
export async function dependencyHarness(options) {
  const h = await caseHarness(options);
  for (const e of DEPENDENCY_ENTITIES) h.storage.entities.set(e.name, new Map());
  const transactions = [],
    ledgers = [];
  const repository = new ForgeDependencyRepository({
    storage: h.storage,
    onTransaction: (v) => transactions.push(v),
  });
  const dependencies = createDependencyService({
    admission: h.admission,
    repository,
    decisions: h.decisions,
    now: h.now,
    onLedger: (v) => ledgers.push(v),
  });
  const workspace = (id) => ({ ...h.storage.entities.get(WORKSPACE).get(id), id });
  const create = async (title) =>
    ok(
      await dependencies.createDependencyWorkspace(
        h.request({
          decisionId: h.parent.id,
          expectedDecisionVersion: 1,
          clientRequestId: h.uuid(),
          title: title ?? 'Migration dependency workspace',
          description: 'Authored coordinated migration',
        }),
      ),
    ).workspace;
  const base = (w, extra = {}, actor = 'manager') =>
    h.request(
      {
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        workspaceId: w.id,
        expectedVersion: workspace(w.id).version,
        clientRequestId: h.uuid(),
        ...extra,
      },
      actor,
    );
  const enroll = (w, c) =>
    dependencies.enrollDependencyCommitment(
      base(w, { commitmentId: c.id, expectedCommitmentVersion: h.child(c.id).version }),
    );
  const act = (w, action, extra = {}, actor = 'manager') => {
    const e = extra.edgeId
      ? h.storage.entities.get('impactledger-dependency-edge').get(extra.edgeId)
      : undefined;
    const ids = [e?.prerequisiteId ?? extra.prerequisiteId, e?.dependentId ?? extra.dependentId];
    const parentIds = ids
      .filter(Boolean)
      .map((id) => h.child(id)?.decisionId)
      .filter(Boolean);
    const parents = Object.fromEntries(
      parentIds.map((id) => [id, h.storage.entities.get('impactledger-decision').get(id).version]),
    );
    return dependencies.mutateDependencyEdge(
      base(w, { action, parentVersions: parents, ...extra }, actor),
    );
  };
  const propose = async (w, a, b) => {
    const before = [...h.storage.entities.get('impactledger-dependency-edge').keys()];
    ok(
      await act(w, 'propose', {
        prerequisiteId: a.id,
        dependentId: b.id,
        rationale: 'Prerequisite verification must precede dependent completion',
      }),
    );
    const id = [...h.storage.entities.get('impactledger-dependency-edge').keys()].find(
      (k) => !before.includes(k),
    );
    return () => ({ ...h.storage.entities.get('impactledger-dependency-edge').get(id), id });
  };
  const activate = async (w, a, b) => {
    const edge = await propose(w, a, b);
    ok(await act(w, 'approve', { edgeId: edge().id, expectedEdgeVersion: edge().version }));
    ok(await act(w, 'activate', { edgeId: edge().id, expectedEdgeVersion: edge().version }));
    return edge;
  };
  return {
    ...h,
    dependencies,
    dependencyRepository: repository,
    workspace,
    newWorkspace: create,
    base,
    enroll,
    edgeAct: act,
    propose,
    activate,
    dependencyTransactions: transactions,
    dependencyLedgers: ledgers,
  };
}
