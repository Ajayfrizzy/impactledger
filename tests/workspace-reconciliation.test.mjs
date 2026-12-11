import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { reconcileWorkspace } from '../tools/private-recovery/workspace-reconciliation.mjs';
import { RECEIPT, AUDIT } from '../src/cases/schema.mjs';
import { WORKSPACE } from '../src/dependencies/records.mjs';
test('classifies original service records and rejects incomplete evidence and conflicting ownership', async () => {
  const h = await dependencyHarness();
  const ws = await h.newWorkspace();
  const receipts = h.storage.entities.get(RECEIPT);
  const [key, receipt] = [...receipts].find(([, r]) => r.operation === 'dependency.create');
  const args = {
    decisionId: receipt.decisionId,
    actor: receipt.actorAccountId,
    installationId: 'installation-a',
    from: receipt.createdAt,
    until: receipt.createdAt,
    query: async (entity, [, state]) =>
      entity === AUDIT
        ? {
            results: [...h.storage.entities.get(AUDIT)]
              .filter(([, v]) => v.action === 'dependency.create')
              .map(([key, value]) => ({ key, value })),
          }
        : {
            results: receipt.state === state ? [{ key, value: receipt }] : [],
          },
    get: async (entity, id) => h.storage.entities.get(entity).get(id),
  };
  assert.equal(await reconcileWorkspace(args), 'completed-with-workspace-and-audit');
  assert.equal(
    await reconcileWorkspace({ ...args, installationId: 'other' }),
    'ambiguous-or-conflicting',
  );
  assert.equal(
    await reconcileWorkspace({ ...args, query: async () => ({ results: [], nextCursor: 'more' }) }),
    'ambiguous-or-conflicting',
  );
  assert.equal(
    await reconcileWorkspace({ ...args, query: async () => ({ results: [] }) }),
    'no-durable-mutation-established',
  );
  receipt.state = 'reserved';
  delete receipt.result;
  delete receipt.completedAt;
  assert.equal(await reconcileWorkspace(args), 'ambiguous-or-conflicting');
  h.storage.entities.get(WORKSPACE).delete(ws.id);
  h.storage.entities.get(AUDIT).clear();
  assert.equal(await reconcileWorkspace(args), 'reserved-or-incomplete');
});

test('a lost creation acknowledgement replays the original fingerprint after a parent change without another write', async () => {
  const h = await dependencyHarness();
  const payload = {
    decisionId: h.parent.id,
    expectedDecisionVersion: 1,
    title: 'Recovery proof',
    description: 'Synthetic journal',
    clientRequestId: h.uuid(),
  };
  const first = await h.dependencies.createDependencyWorkspace(h.request(payload));
  assert.equal(first.ok, true);
  const sizes = () => [RECEIPT, WORKSPACE, AUDIT].map((e) => h.storage.entities.get(e).size);
  const after = sizes();
  h.storage.entities.get('impactledger-decision').get(h.parent.id).version++;
  const replay = await h.dependencies.createDependencyWorkspace(
    h.request(structuredClone(payload)),
  );
  assert.equal(replay.data.duplicate, true);
  assert.equal(replay.data.historical, true);
  assert.equal(replay.data.workspace.id, first.data.workspace.id);
  assert.equal(
    (
      await h.dependencies.createDependencyWorkspace(
        h.request({ ...payload, expectedDecisionVersion: 2 }),
      )
    ).error.code,
    'IDEMPOTENCY_CONFLICT',
  );
  assert.deepEqual(sizes(), after);
  const scope = async (request) =>
    (await h.decisionService.getDecision(request)).data.workspaceRecoveryScope;
  const owner = h.request({ decisionId: h.parent.id }),
    other = h.request({ decisionId: h.parent.id }, 'someone-else');
  assert.match(await scope(owner), /^[0-9a-f]{64}$/);
  assert.notEqual(await scope(owner), await scope(other));
  assert.notEqual(
    await scope(owner),
    await scope({ ...owner, context: { ...owner.context, installationId: 'other-installation' } }),
  );
});
