import { FakeStorage } from './fake-storage.mjs';
import { ForgeDependencyRepository } from '../../src/dependencies/repository.mjs';
import { ForgeDecisionRepository } from '../../src/decisions/forge-repository.mjs';
import { ForgeChangeRepository } from '../../src/changes/service.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { createMonitoringService } from '../../src/monitoring/service.mjs';
import assert from 'node:assert/strict';
import { judgingHarness } from './judging-admission.mjs';
import { instrumentStorageResources } from './storage-resource-ledger.mjs';
export async function exerciseJudgingObservation(h, request, action, overlap = false) {
  const storage = new FakeStorage();
  storage.entities = structuredClone(
    new Map(
      [...h.storage.entities].filter(
        ([n]) => !['impactledger-admission-control', 'impactledger-admission-lease'].includes(n),
      ),
    ),
  );
  const monitoring = createMonitoringService({
    decisions: new ForgeDecisionRepository({ storage }),
    changes: new ForgeChangeRepository({ storage }),
    repository: new ForgeDependencyRepository({ storage }),
    commitments: new ForgeCommitmentRepository({ storage }),
    now: h.now,
  });
  action = monitoring.getDecisionMonitoring;
  const judge = judgingHarness({ storage });
  await judge.bootstrapJudging();
  judge.tick(120000);
  const physical = instrumentStorageResources(storage),
    pages = [];
  const cursors = [undefined, undefined];
  let continuation, result;
  for (let page = 0; page < 32; page++) {
    const before = structuredClone(physical);
    const results = await Promise.all(
      Array.from({ length: overlap ? 2 : 1 }, async (_, n) =>
        judge.invoke(
          'getDecisionMonitoring',
          {
            ...request.payload,
            ...((overlap ? cursors[n] : continuation)
              ? { continuation: overlap ? cursors[n] : continuation }
              : {}),
          },
          (r) => action({ ...r, context: { ...request.context, ...r.context } }),
          request.context.accountId,
        ),
      ),
    );
    for (const [n, response] of results.entries()) {
      assert.equal(response.ok, true, JSON.stringify(response));
      cursors[n] = response.data.observation.continuation;
    }
    result = results[0];
    assert.equal(result.ok, true, JSON.stringify({ result, ledger: judge.ledger.at(-1) }));
    pages.push({
      page: page + 1,
      progress: result.data.observation,
      ...(overlap ? { overlappingProgress: results.map((v) => v.data.observation) } : {}),
      physical: Object.fromEntries(
        Object.entries(physical).map(([k, v]) => [k, k === 'maxInFlight' ? v : v - before[k]]),
      ),
      resources: judge.ledger.findLast((v) => v.event === 'admitted-invocation').usage,
    });
    if (result.data.observation.status === 'complete') break;
    assert.equal(result.data.coverage, 'incomplete-observation');
    assert.equal(result.data.cases, undefined);
    continuation = result.data.observation.continuation;
    // Explicit simulated user action in the next resource window;not automatic runtime polling.
    judge.tick(overlap ? 120000 : 60000);
  }
  assert.equal(result.data.observation.status, 'complete');
  assert.ok(pages.every((v) => v.physical.requests < (overlap ? 2048 : 1024)));
  return {
    overlappingObservations: overlap ? 2 : 1,
    scope:
      'Actual maximum local authored fixture under synthetic JUDGING,not unrestricted local admission;no hosted timing claim',
    pages,
    physical,
    result: result.data,
  };
}
