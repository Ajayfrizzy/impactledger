import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  AUDIT_ENTITY,
  DECISION_ENTITY,
  ForgeDecisionRepository,
} from '../src/decisions/forge-repository.mjs';

function decision(overrides = {}) {
  return {
    id: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    title: 'Durable record',
    description: 'Description',
    rationale: 'Rationale',
    status: 'draft',
    ownerAccountId: 'owner',
    createdByAccountId: 'owner',
    version: 1,
    createdAt: '2026-10-28T12:00:00.000Z',
    updatedAt: '2026-10-28T12:00:00.000Z',
    lastRequestId: '11111111-1111-4111-8111-111111111111',
    lastRequestFingerprint: 'fingerprint-one',
    ...overrides,
  };
}

function audit(record, overrides = {}) {
  return {
    id: `audit_${record.version}`,
    decisionId: record.id,
    action: 'decision.updated',
    actorAccountId: 'owner',
    occurredAt: record.updatedAt,
    decisionVersion: record.version,
    changes: {},
    ...overrides,
  };
}

class FakeStorage {
  constructor() {
    this.entities = new Map([
      [DECISION_ENTITY, new Map()],
      [AUDIT_ENTITY, new Map()],
    ]);
    this.failTransaction = false;
    this.lastQuery = undefined;
  }

  entity(name) {
    const values = this.entities.get(name);
    return {
      get: async (key) => structuredClone(values.get(key)),
      query: () => ({
        index: (index, options) => {
          const state = { index, options, filters: undefined, cursor: undefined, limit: undefined };
          this.lastQuery = state;
          const builder = {
            sort: () => builder,
            limit: (limit) => { state.limit = limit; return builder; },
            filters: (filters) => { state.filters = filters; return builder; },
            cursor: (cursor) => { state.cursor = cursor; return builder; },
            getMany: async () => ({
              results: [...values.entries()].map(([key, value]) => ({ key, value: structuredClone(value) })),
              nextCursor: 'next-page',
            }),
          };
          return builder;
        },
      }),
    };
  }

  transact() {
    const operations = [];
    const builder = {
      set: (key, value, entity) => {
        operations.push({ key, value: structuredClone(value), entity });
        return builder;
      },
      execute: async () => {
        if (this.failTransaction) throw new Error('transaction failed');
        for (const operation of operations) {
          const values = this.entities.get(operation.entity.entityName);
          const current = values.get(operation.key);
          const condition = operation.entity.conditions?.filters?.()[0];
          if (condition && current?.[condition.property] !== condition.values[0]) {
            throw new Error('condition failed');
          }
        }
        for (const operation of operations) {
          this.entities.get(operation.entity.entityName).set(operation.key, operation.value);
        }
      },
    };
    return builder;
  }
}

describe('Forge decision repository', () => {
  test('serializes a decision and audit event in one transaction', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    const event = audit(record, { action: 'decision.created' });

    const result = await repository.createDecisionWithAudit('ignored-installation', record, event);
    record.title = 'caller mutation';

    assert.equal(result.duplicate, false);
    assert.equal(storage.entities.get(DECISION_ENTITY).get(result.decision.id).title, 'Durable record');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('recovers a duplicate create after a failed transaction response', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    storage.entities.get(DECISION_ENTITY).set(record.id, record);
    storage.failTransaction = true;

    const result = await repository.createDecisionWithAudit('ignored', record, audit(record));

    assert.equal(result.duplicate, true);
    assert.equal(result.decision.lastRequestId, record.lastRequestId);
  });

  test('rejects reuse of an idempotency key with different content', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    storage.entities.get(DECISION_ENTITY).set(record.id, record);

    await assert.rejects(
      repository.createDecisionWithAudit(
        'ignored',
        decision({ title: 'Different', lastRequestFingerprint: 'fingerprint-two' }),
        audit(record),
      ),
      (error) => error.code === 'IDEMPOTENCY_CONFLICT',
    );
  });

  test('rolls back failed transactions and exposes storage errors', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    storage.failTransaction = true;

    await assert.rejects(
      repository.createDecisionWithAudit('ignored', record, audit(record)),
      /transaction failed/,
    );
    assert.equal(storage.entities.get(DECISION_ENTITY).size, 0);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 0);
  });

  test('enforces optimistic concurrency and recovers duplicate updates', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const current = decision();
    storage.entities.get(DECISION_ENTITY).set(current.id, current);
    const updated = decision({
      title: 'Updated',
      version: 2,
      lastRequestId: '22222222-2222-4222-8222-222222222222',
      lastRequestFingerprint: 'fingerprint-two',
    });

    const saved = await repository.updateDecisionWithAudit(
      'ignored', updated, audit(updated), 1, updated.lastRequestId,
    );
    const duplicate = await repository.updateDecisionWithAudit(
      'ignored', updated, audit(updated), 1, updated.lastRequestId,
    );
    const stale = decision({
      version: 3,
      lastRequestId: '33333333-3333-4333-8333-333333333333',
      lastRequestFingerprint: 'fingerprint-three',
    });

    assert.equal(saved.duplicate, false);
    assert.equal(duplicate.duplicate, true);
    await assert.rejects(
      repository.updateDecisionWithAudit('ignored', stale, audit(stale), 1, stale.lastRequestId),
      (error) => error.code === 'CONFLICT',
    );
  });

  test('selects indexed filters and preserves the opaque Forge cursor', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    storage.entities.get(DECISION_ENTITY).set(decision().id, decision());

    const page = await repository.listDecisions('ignored', {
      status: 'draft',
      projectKey: 'IMP',
      ownerAccountId: 'owner',
      cursor: 'opaque-cursor',
      limit: 20,
    });

    assert.equal(storage.lastQuery.index, 'by-status-updated');
    assert.deepEqual(storage.lastQuery.options.partition, ['draft']);
    assert.equal(storage.lastQuery.filters.filters().length, 2);
    assert.equal(storage.lastQuery.cursor, 'opaque-cursor');
    assert.equal(page.nextCursor, 'next-page');
    assert.equal(page.values.length, 1);
  });

  test('queries the append-only audit stream by decision and time', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    storage.entities.get(AUDIT_ENTITY).set('audit_1', audit(record));

    const events = await repository.listAuditEvents('ignored', record.id);

    assert.equal(storage.lastQuery.index, 'by-decision-time');
    assert.deepEqual(storage.lastQuery.options.partition, [record.id]);
    assert.equal(events.length, 1);
  });
});
