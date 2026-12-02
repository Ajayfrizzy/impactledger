import { initializeConsistency } from '../../src/dependencies/consistency.mjs';
import { writeFile } from 'node:fs/promises';
import { dependencyHarness } from './dependency-harness.mjs';
import { ok } from './case-harness.mjs';
const h = await dependencyHarness();
await initializeConsistency(h.storage, 'installation-a', { quiescentCutover: true });
const createRequest = h.request({
  decisionId: h.parent.id,
  expectedDecisionVersion: 1,
  clientRequestId: h.uuid(),
  title: 'Gateway cutover',
  description: 'Coordinate prerequisite review before browser migration',
});
const created = await h.dependencies.createDependencyWorkspace(createRequest),
  w = ok(created).workspace;
const a = await h.newChild(h.parent.id, 'Review gateway token issuer'),
  b = await h.newChild(h.parent.id, 'Migrate browser session');
const get = () => h.dependencies.getDependencyWorkspace(h.request({ workspaceId: w.id }));
const empty = await get();
const enrolledA = await h.enroll(w, a);
ok(enrolledA);
const oneNode = await get();
const enrolledB = await h.enroll(w, b);
ok(enrolledB);
const twoNodes = await get();
const before = new Set(h.storage.entities.get('impactledger-dependency-edge').keys());
const proposed = await h.edgeAct(w, 'propose', {
  prerequisiteId: a.id,
  dependentId: b.id,
  rationale: 'Gateway independent verification precedes browser cutover',
});
ok(proposed);
const edgeId = [...h.storage.entities.get('impactledger-dependency-edge').keys()].find(
  (k) => !before.has(k),
);
const edge = () => h.storage.entities.get('impactledger-dependency-edge').get(edgeId);
const proposedObservation = await get();
const proposalHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'edges' }),
);
const approved = await h.edgeAct(w, 'approve', { edgeId, expectedEdgeVersion: edge().version });
ok(approved);
const approvedObservation = await get();
const approvalHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'edges' }),
);
const activated = await h.edgeAct(w, 'activate', { edgeId, expectedEdgeVersion: edge().version });
ok(activated);
const active = await get();
const activeHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'edges' }),
);
const auditHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'audit' }),
);
const list = await h.dependencies.listDependencyWorkspaces(h.request({}));
const children = await h.commitments.listDecisionCommitments(
  h.request({ decisionId: h.parent.id, limit: 20 }),
);
const removalProposed = await h.edgeAct(w, 'propose-removal', {
  edgeId,
  expectedEdgeVersion: edge().version,
  reason: 'Cutover no longer requires this ordering',
});
ok(removalProposed);
const removalProposedObservation = await get();
const removalProposedHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'edges' }),
);
const removalApproved = await h.edgeAct(w, 'approve-removal', {
  edgeId,
  expectedEdgeVersion: edge().version,
});
ok(removalApproved);
const removalApprovedObservation = await get();
const removalApprovedHistory = await h.dependencies.listDependencyHistory(
  h.request({ workspaceId: w.id, kind: 'edges' }),
);
const removed = await h.edgeAct(w, 'remove', { edgeId, expectedEdgeVersion: edge().version });
ok(removed);
const removedObservation = await get();
const data = {
  proposedObservation,
  approvedObservation,
  activeHistory,
  removalProposedObservation,
  removalApprovedObservation,
  removalProposed,
  removalProposedHistory,
  removalApproved,
  removalApprovedHistory,
  removed,
  removedObservation,
  fictionalLocalFixture: true,
  decision: h.parent,
  created,
  empty,
  enrolledA,
  oneNode,
  enrolledB,
  twoNodes,
  proposed,
  proposalHistory,
  approved,
  approvalHistory,
  activated,
  active,
  auditHistory,
  list,
  children,
};
await writeFile(
  'static/hello-world/src/dependencies/dependency.fixture.json',
  JSON.stringify(data, null, 2) + '\n',
);
