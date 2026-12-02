import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localAdmission } from './helpers/local-admission.mjs';
import { createFollowThroughExportService } from '../src/follow-through-export/service.mjs';
const id = 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const request = {
  payload: { decisionId: id },
  context: { accountId: 'owner', installationId: 'site' },
};
const parent = {
  id,
  ownerAccountId: 'owner',
  createdByAccountId: 'creator',
  title: 'Test',
  version: 1,
  status: 'draft',
};
function fixture({
  page = { values: [], rawRowCount: 0, hasMore: false },
  final = parent,
  admission = localAdmission(),
} = {}) {
  const calls = [];
  return {
    calls,
    service: createFollowThroughExportService({
      admission,
      decisions: {
        async getDecision(tenant, key) {
          calls.push(['get', tenant, key]);
          return calls.length === 1 ? parent : final;
        },
      },
      repository: {
        async exportPage(...args) {
          calls.push(['page', ...args]);
          return page;
        },
      },
    }),
  };
}
test('empty bounded export: exactly two direct reads and one query; no cursor traversal', async () => {
  const { calls, service } = fixture({ page: { values: [], rawRowCount: 0, hasMore: true } });
  const result = await service.exportDecisionFollowThrough(request);
  assert.equal(result.ok, true);
  assert.equal(result.data.completeness.complete, false);
  assert.equal(calls.length, 3);
  assert.ok(result.data.completeness.limitations.includes('page-remains'));
});
test('production blocked before dependency access', async () => {
  const { calls, service } = fixture({ admission: undefined });
  // Explicit production construction, without fixture admission.
  const production = createFollowThroughExportService({
    repository: new Proxy(
      {},
      {
        get() {
          throw new Error('access');
        },
      },
    ),
    decisions: {
      getDecision() {
        calls.push('forbidden');
      },
    },
  });
  assert.equal((await production.exportDecisionFollowThrough(request)).ok, false);
  assert.equal(calls.length, 0);
  assert.ok(service);
});
test('final authorization loss, disappearance and parent drift discard document', async () => {
  for (const [final, code] of [
    [{ ...parent, ownerAccountId: 'other', createdByAccountId: 'other' }, 'FORBIDDEN'],
    [undefined, 'NOT_FOUND'],
    [{ ...parent, version: 2 }, 'EXPORT_CHANGED'],
  ]) {
    const f = fixture({ final: final ?? null });
    const result = await f.service.exportDecisionFollowThrough(request);
    assert.equal(result.error.code, code);
  }
});
test('malformed operation metadata fails safely', async () => {
  const f = fixture({ page: { values: [], rawRowCount: 999, hasMore: false } });
  assert.equal((await f.service.exportDecisionFollowThrough(request)).ok, false);
});
test('property order does not produce drift; irreducible UTF-8 root fails', async () => {
  const reordered = Object.fromEntries(Object.entries(parent).reverse());
  assert.equal(
    (await fixture({ final: reordered }).service.exportDecisionFollowThrough(request)).ok,
    true,
  );
  const huge = { ...parent, title: '😀'.repeat(150000) };
  const service = createFollowThroughExportService({
    admission: localAdmission(),
    decisions: { getDecision: async () => huge },
    repository: { exportPage: async () => ({ values: [], rawRowCount: 0, hasMore: false }) },
  });
  assert.equal((await service.exportDecisionFollowThrough(request)).error.code, 'EXPORT_TOO_LARGE');
});

test('real committed positive projections use bounded SDK reads and redact ownership', async () => {
  const { commitmentHarness } = await import('./helpers/commitment-harness.mjs');
  const { ForgeFollowThroughRepository } =
    await import('../src/follow-through-export/repository.mjs');
  const h = commitmentHarness();
  assert.equal((await h.service.createDecisionCommitment(h.request())).ok, true);
  const service = createFollowThroughExportService({
    admission: localAdmission(),
    repository: new ForgeFollowThroughRepository({ storage: h.storage }),
    decisions: h.decisions,
  });
  const result = await service.exportDecisionFollowThrough({
    context: h.request().context,
    payload: { decisionId: id },
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.commitments.length, 1);
  assert.equal(result.data.participants.length, 1);
  assert.equal(result.data.auditHistory.length, 1);
  assert.equal(JSON.stringify(result).includes('creationToken'), false);
});

test('child and participant final drift fail and payload identity claims are rejected', async () => {
  const { commitmentHarness } = await import('./helpers/commitment-harness.mjs');
  const { ForgeFollowThroughRepository } =
    await import('../src/follow-through-export/repository.mjs');
  for (const kind of ['child', 'participant']) {
    const h = commitmentHarness();
    await h.service.createDecisionCommitment(h.request());
    const repository = new ForgeFollowThroughRepository({ storage: h.storage });
    let reads = 0;
    const method = kind === 'child' ? 'getCommitment' : 'getParticipant';
    const original = repository[method].bind(repository);
    repository[method] = async (...args) => {
      const value = await original(...args);
      reads++;
      return kind === 'participant' || reads === 2
        ? { ...value, version: value.version + 1 }
        : value;
    };
    const service = createFollowThroughExportService({
      admission: localAdmission(),
      repository,
      decisions: h.decisions,
    });
    const req = { context: h.request().context, payload: { decisionId: id } };
    assert.equal((await service.exportDecisionFollowThrough(req)).error.code, 'EXPORT_CHANGED');
    assert.equal(
      (
        await service.exportDecisionFollowThrough({
          ...req,
          payload: { decisionId: id, actorAccountId: 'manager' },
        })
      ).error.code,
      'VALIDATION_ERROR',
    );
  }
});

test('full SDK allocation: 18 operations, 203 raw rows, no cursor traversal or writes', async () => {
  const { commitmentHarness } = await import('./helpers/commitment-harness.mjs');
  const { ForgeFollowThroughRepository } =
    await import('../src/follow-through-export/repository.mjs');
  const { COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY } =
    await import('../src/commitments/schema.mjs');
  const { DECISION_ENTITY } = await import('../src/decisions/forge-repository.mjs');
  const h = commitmentHarness();
  await h.service.createDecisionCommitment(h.request());
  const child = [...h.storage.entities.get(COMMITMENT_ENTITY).values()][0];
  const participant = [...h.storage.entities.get(PARTICIPANT_ENTITY).values()][0];
  const audit = [...h.storage.entities.get(AUDIT_ENTITY).values()][0];
  const children = Array.from({ length: 50 }, (_, i) => ({
    key: `commitment_${(i + 1).toString(16).padStart(32, '0')}`,
    value: { ...child },
  }));
  const counts = {
    get: 0,
    getMany: 0,
    rawRows: 0,
    writes: 0,
    transactions: 0,
    jira: 0,
    cursors: 0,
  };
  const storage = {
    entity(entity) {
      return {
        async get(key) {
          counts.get++;
          if (entity === DECISION_ENTITY) return h.storage.entities.get(entity).get(key);
          if (entity === COMMITMENT_ENTITY) return children.find((x) => x.key === key)?.value;
          return {
            ...participant,
            commitmentId: key.replace('commitmentparticipant_', 'commitment_'),
          };
        },
        query() {
          let partition;
          let limit;
          return {
            index(_name, options) {
              partition = options.partition[0];
              return this;
            },
            sort() {
              return this;
            },
            limit(n) {
              limit = n;
              return this;
            },
            cursor() {
              counts.cursors++;
              throw new Error('cursor');
            },
            async getMany() {
              counts.getMany++;
              let results;
              if (entity === COMMITMENT_ENTITY) results = children;
              else if (entity === PARTICIPANT_ENTITY)
                results = [
                  {
                    key: partition.replace('commitment_', 'commitmentparticipant_'),
                    value: { ...participant, commitmentId: partition },
                  },
                ];
              else
                results = Array.from({ length: 50 }, (_, i) => ({
                  key: `commitmentaudit_${(Number.parseInt(partition.slice(-4), 16) * 100 + i).toString(16).padStart(32, '0')}`,
                  value: { ...audit, commitmentId: partition },
                }));
              results = results.slice(0, limit);
              counts.rawRows += results.length;
              return { results, nextCursor: 'never-follow' };
            },
          };
        },
      };
    },
  };
  const { ForgeDecisionRepository } = await import('../src/decisions/forge-repository.mjs');
  const service = createFollowThroughExportService({
    admission: localAdmission(),
    repository: new ForgeFollowThroughRepository({ storage }),
    decisions: new ForgeDecisionRepository({ storage }),
  });
  const result = await service.exportDecisionFollowThrough({
    context: h.request().context,
    payload: { decisionId: id },
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(counts.get, 11);
  assert.equal(counts.getMany, 7);
  assert.equal(counts.rawRows, 203);
  assert.equal(counts.cursors, 0);
  assert.equal(result.data.commitments.length, 3);
  assert.equal(result.data.participants.length, 3);
  assert.equal(result.data.auditHistory.length, 150);
  console.log(
    'SDK fixture measurements',
    JSON.stringify({
      ...counts,
      operations: counts.get + counts.getMany,
      bytes: Buffer.byteLength(JSON.stringify(result)),
    }),
  );
});

test('distinct local installation namespaces route reads; unauthorized reader denied', async () => {
  const calls = [];
  const decisions = {
    async getDecision(tenant, key) {
      calls.push(tenant);
      return tenant === 'installation-b'
        ? { ...parent, id: key, title: 'B' }
        : { ...parent, id: key, title: 'A' };
    },
  };
  const service = createFollowThroughExportService({
    admission: localAdmission(),
    decisions,
    repository: {
      async exportPage() {
        return { values: [], rawRowCount: 0, hasMore: false };
      },
    },
  });
  for (const tenant of ['installation-a', 'installation-b']) {
    const r = await service.exportDecisionFollowThrough({
      ...request,
      context: { accountId: 'owner', installationId: tenant },
    });
    assert.equal(r.ok, true);
    assert.equal(r.data.decision.title, tenant === 'installation-b' ? 'B' : 'A');
  }
  assert.ok(calls.includes('installation-a') && calls.includes('installation-b'));
  assert.equal(
    (
      await service.exportDecisionFollowThrough({
        ...request,
        context: { accountId: 'reader', installationId: 'installation-a' },
      })
    ).error.code,
    'FORBIDDEN',
  );
});
