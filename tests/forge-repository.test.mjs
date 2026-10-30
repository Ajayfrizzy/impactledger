import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  AUDIT_ENTITY,
  DECISION_ENTITY,
  ForgeDecisionRepository,
  MUTATION_ENTITY,
  WORK_LINK_ENTITY,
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

function mutation(record, overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    fingerprint: 'fingerprint-one',
    actorAccountId: 'owner',
    operation: 'decision.create',
    decisionId: record.id,
    state: 'reserved',
    createdAt: record.createdAt,
    ...overrides,
  };
}

function workLink(overrides = {}) {
  return {
    id: 'worklink_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    decisionId: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    jiraIssueId: '10001',
    jiraIssueKey: 'IMP-1',
    relationshipIntent: 'implements',
    creatorAccountId: 'owner',
    status: 'active',
    version: 1,
    createdAt: '2026-10-29T12:00:00.000Z',
    updatedAt: '2026-10-29T12:00:00.000Z',
    ...overrides,
  };
}

function linkMutation(link, overrides = {}) {
  return mutation(link, {
    id: '77777777-7777-4777-8777-777777777777',
    operation: 'decision.work-link.create',
    decisionId: link.decisionId,
    ...overrides,
  });
}

function linkAudit(link, overrides = {}) {
  return audit(link, {
    id: `audit_link_${link.version}`,
    decisionId: link.decisionId,
    workLinkId: link.id,
    workLinkVersion: link.version,
    action: 'decision.work-link.created',
    ...overrides,
  });
}

function parentGuard(record = decision()) {
  return { decisionId: record.id, expectedVersion: record.version };
}

function seedParent(storage, record = decision()) {
  storage.entities.get(DECISION_ENTITY).set(record.id, structuredClone(record));
  return record;
}

const INDEX_FIELDS = {
  'by-status-updated': 'status',
  'by-project-updated': 'projectKey',
  'by-owner-updated': 'ownerAccountId',
  'by-decision-time': 'decisionId',
  'by-decision-status-updated': ['decisionId', 'status'],
  'by-decision-state-created': ['decisionId', 'state'],
};

class FakeStorage {
  constructor({ rejectUndeclaredId = false } = {}) {
    this.entities = new Map([
      [DECISION_ENTITY, new Map()],
      [AUDIT_ENTITY, new Map()],
      [MUTATION_ENTITY, new Map()],
      [WORK_LINK_ENTITY, new Map()],
    ]);
    this.failTransaction = false;
    this.lastQuery = undefined;
    this.transactionBarrierSize = 0;
    this.transactionWaiters = [];
    this.beforeTransactionExecute = undefined;
    this.rejectUndeclaredId = rejectUndeclaredId;
  }

  validateEntityValue(value) {
    if (this.rejectUndeclaredId && Object.hasOwn(value, 'id')) {
      const error = new Error('schema validation rejected sensitive fixture content');
      error.code = 'INVALID_ENTITY_VALUE';
      throw error;
    }
  }

  entity(name) {
    const values = this.entities.get(name);
    return {
      get: async (key) => structuredClone(values.get(key)),
      set: async (key, value, options = {}) => {
        this.validateEntityValue(value);
        if (options.keyPolicy === 'FAIL_IF_EXISTS' && values.has(key)) {
          throw new Error('key exists');
        }
        values.set(key, structuredClone(value));
      },
      query: () => ({
        index: (index, options) => {
          const state = {
            index,
            options,
            filters: undefined,
            cursor: undefined,
            limit: 10,
            direction: 'ASC',
          };
          this.lastQuery = state;
          const builder = {
            sort: (direction) => {
              state.direction = direction;
              return builder;
            },
            limit: (limit) => {
              state.limit = limit;
              return builder;
            },
            filters: (filters) => {
              state.filters = filters;
              return builder;
            },
            cursor: (cursor) => {
              state.cursor = cursor;
              return builder;
            },
            getMany: async () => {
              let entries = [...values.entries()];
              const partitionFields = INDEX_FIELDS[state.index];
              if (partitionFields && state.options?.partition) {
                const fields = Array.isArray(partitionFields) ? partitionFields : [partitionFields];
                entries = entries.filter(([, value]) =>
                  fields.every((field, index) => value[field] === state.options.partition[index]),
                );
              }
              for (const condition of state.filters?.filters?.() ?? []) {
                entries = entries.filter(
                  ([, value]) => value[condition.property] === condition.values[0],
                );
              }
              const sortField =
                state.index === 'by-decision-time'
                  ? 'occurredAt'
                  : state.index === 'by-decision-state-created'
                    ? 'createdAt'
                    : 'updatedAt';
              entries.sort((left, right) => {
                const compared = String(left[1][sortField]).localeCompare(
                  String(right[1][sortField]),
                );
                return state.direction === 'DESC' ? -compared : compared;
              });
              const offset = state.cursor?.startsWith('cursor_')
                ? Number(state.cursor.slice('cursor_'.length))
                : 0;
              const page = entries.slice(offset, offset + state.limit);
              const nextOffset = offset + page.length;
              return {
                results: page.map(([key, value]) => ({ key, value: structuredClone(value) })),
                nextCursor: nextOffset < entries.length ? `cursor_${nextOffset}` : undefined,
              };
            },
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
      check: (key, entity) => {
        operations.push({ key, entity, checkOnly: true });
        return builder;
      },
      execute: async () => {
        if (this.transactionBarrierSize > 0) {
          await new Promise((resolve) => {
            this.transactionWaiters.push(resolve);
            if (this.transactionWaiters.length === this.transactionBarrierSize) {
              for (const release of this.transactionWaiters) release();
              this.transactionWaiters = [];
              this.transactionBarrierSize = 0;
            }
          });
        }
        if (this.beforeTransactionExecute) {
          const hook = this.beforeTransactionExecute;
          this.beforeTransactionExecute = undefined;
          await hook();
        }
        if (this.failTransaction) {
          this.failTransaction = false;
          throw new Error('transaction failed');
        }
        for (const operation of operations) {
          if (!operation.checkOnly) this.validateEntityValue(operation.value);
        }
        for (const operation of operations) {
          const current = this.entities.get(operation.entity.entityName).get(operation.key);
          for (const condition of operation.entity.conditions?.filters?.() ?? []) {
            const matches =
              condition.condition === 'NOT_EXISTS'
                ? current?.[condition.property] === undefined
                : current?.[condition.property] === condition.values[0];
            if (!matches) {
              throw new Error('condition failed');
            }
          }
        }
        for (const operation of operations) {
          if (!operation.checkOnly) {
            this.entities.get(operation.entity.entityName).set(operation.key, operation.value);
          }
        }
      },
    };
    return builder;
  }
}

describe('Forge decision repository (simulated SDK)', () => {
  test('reserves a create key and commits decision, audit, and receipt transactionally', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    const event = audit(record, { action: 'decision.created' });

    const result = await repository.createDecisionWithAudit(
      'ignored-installation',
      record,
      event,
      mutation(record),
    );

    assert.equal(result.duplicate, false);
    assert.equal(storage.entities.get(DECISION_ENTITY).size, 1);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(mutation(record).id).state, 'completed');
    assert.equal(Object.hasOwn(storage.entities.get(DECISION_ENTITY).get(record.id), 'id'), false);
    assert.equal(Object.hasOwn(storage.entities.get(AUDIT_ENTITY).get(event.id), 'id'), false);
    assert.equal(
      Object.hasOwn(storage.entities.get(MUTATION_ENTITY).get(mutation(record).id), 'id'),
      false,
    );
    assert.equal((await repository.getDecision('ignored', record.id)).id, record.id);
  });

  test('stores schema-declared values while reconstructing domain ids from entity keys', async () => {
    const storage = new FakeStorage({ rejectUndeclaredId: true });
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    const event = audit(record, { action: 'decision.created' });
    const request = mutation(record);

    const created = await repository.createDecisionWithAudit('ignored', record, event, request);

    assert.equal(created.decision.id, record.id);
    assert.equal((await repository.getDecision('ignored', record.id)).id, record.id);
    assert.equal((await repository.getMutation('ignored', request.id)).id, request.id);
    assert.equal((await repository.listAuditEvents('ignored', record.id)).values[0].id, event.id);
  });

  test('allows only one concurrent first-create transaction to win', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    const request = mutation(record);
    storage.transactionBarrierSize = 2;

    const results = await Promise.all([
      repository.createDecisionWithAudit('ignored', record, audit(record), request),
      repository.createDecisionWithAudit('ignored', record, audit(record), request),
    ]);

    assert.equal(results.filter((result) => !result.duplicate).length, 1);
    assert.equal(results.filter((result) => result.duplicate).length, 1);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('keeps a reservation resumable when the transaction fails', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    const request = mutation(record);
    storage.failTransaction = true;

    await assert.rejects(
      repository.createDecisionWithAudit('ignored', record, audit(record), request),
      {
        name: 'InternalOperationError',
        stage: 'storage.decision.create.transaction',
      },
    );
    assert.equal(storage.entities.get(DECISION_ENTITY).size, 0);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 0);
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(request.id).state, 'reserved');

    const retried = await repository.createDecisionWithAudit(
      'ignored',
      record,
      audit(record),
      request,
    );
    assert.equal(retried.duplicate, false);
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(request.id).state, 'completed');
  });

  test('rejects reuse of a historical request ID with different content', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    await repository.createDecisionWithAudit('ignored', record, audit(record), mutation(record));

    await assert.rejects(
      repository.createDecisionWithAudit(
        'ignored',
        decision({ title: 'Different' }),
        audit(record),
        mutation(record, { fingerprint: 'fingerprint-two' }),
      ),
      (error) => error.code === 'IDEMPOTENCY_CONFLICT',
    );
  });

  test('enforces optimistic concurrency and retains an older mutation result', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const current = decision();
    storage.entities.get(DECISION_ENTITY).set(current.id, current);
    const updated = decision({ title: 'Updated', version: 2 });
    const updateMutation = mutation(updated, {
      id: '22222222-2222-4222-8222-222222222222',
      fingerprint: 'fingerprint-two',
      operation: 'decision.update',
    });

    const saved = await repository.updateDecisionWithAudit(
      'ignored',
      updated,
      audit(updated),
      1,
      updateMutation,
    );
    storage.entities.get(DECISION_ENTITY).set(current.id, decision({ version: 3, title: 'Later' }));
    const replay = await repository.updateDecisionWithAudit(
      'ignored',
      updated,
      audit(updated),
      1,
      updateMutation,
    );
    const stale = decision({ version: 4 });

    assert.equal(saved.duplicate, false);
    assert.equal(replay.duplicate, true);
    assert.equal(replay.decision.version, 2);
    await assert.rejects(
      repository.updateDecisionWithAudit(
        'ignored',
        stale,
        audit(stale),
        1,
        mutation(stale, {
          id: '33333333-3333-4333-8333-333333333333',
          fingerprint: 'fingerprint-three',
          operation: 'decision.update',
        }),
      ),
      (error) => error.code === 'CONFLICT',
    );
  });

  test('applies indexed and residual filters to simulated query results', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    storage.entities.get(DECISION_ENTITY).set('matching', decision({ projectKey: 'IMP' }));
    storage.entities.get(DECISION_ENTITY).set('wrong-project', decision({ projectKey: 'OPS' }));
    storage.entities
      .get(DECISION_ENTITY)
      .set('wrong-status', decision({ status: 'approved', projectKey: 'IMP' }));

    const page = await repository.listDecisions('ignored', {
      status: 'draft',
      projectKey: 'IMP',
      ownerAccountId: 'owner',
      limit: 20,
    });

    assert.equal(storage.lastQuery.index, 'by-status-updated');
    assert.deepEqual(storage.lastQuery.options.partition, ['draft']);
    assert.equal(storage.lastQuery.filters.filters().length, 2);
    assert.deepEqual(
      page.values.map((value) => value.projectKey),
      ['IMP'],
    );
  });

  test('retrieves audit histories longer than 100 through opaque cursors', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    for (let version = 1; version <= 105; version += 1) {
      storage.entities.get(AUDIT_ENTITY).set(
        `audit_${version}`,
        audit(record, {
          id: `audit_${version}`,
          occurredAt: new Date(Date.UTC(2026, 9, 28, 12, 0, version)).toISOString(),
          decisionVersion: version,
        }),
      );
    }

    const first = await repository.listAuditEvents('ignored', record.id, { limit: 50 });
    const second = await repository.listAuditEvents('ignored', record.id, {
      cursor: first.nextCursor,
      limit: 50,
    });
    const third = await repository.listAuditEvents('ignored', record.id, {
      cursor: second.nextCursor,
      limit: 50,
    });

    assert.equal(first.values.length, 50);
    assert.equal(first.nextCursor, 'cursor_50');
    assert.equal(second.values.length, 50);
    assert.equal(second.nextCursor, 'cursor_100');
    assert.equal(third.values.length, 5);
    assert.equal(third.nextCursor, undefined);
    assert.equal(storage.lastQuery.cursor, 'cursor_100');
  });

  test('atomically commits a reserved work link, audit event, and durable receipt', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const request = linkMutation(link);
    const parent = seedParent(storage);

    const result = await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      request,
      parentGuard(parent),
    );

    assert.equal(result.duplicate, false);
    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(link.id).status, 'active');
    assert.equal(storage.entities.get(AUDIT_ENTITY).has(linkAudit(link).id), true);
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(request.id).state, 'completed');
  });

  test('fails a work-link create atomically when the parent freezes before commit', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const request = linkMutation(link);
    const parent = seedParent(storage);
    storage.beforeTransactionExecute = () => {
      storage.entities
        .get(DECISION_ENTITY)
        .set(parent.id, decision({ version: 2, deletionState: 'requested' }));
    };

    await assert.rejects(
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        request,
        parentGuard(parent),
      ),
      (error) => error.code === 'DELETION_PENDING',
    );

    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(link.id).status, 'reserved');
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(request.id).state, 'reserved');
    assert.equal(storage.entities.get(AUDIT_ENTITY).has(linkAudit(link).id), false);
  });

  test('fails a work-link update atomically when the parent freezes before commit', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const parent = seedParent(storage);
    const active = workLink();
    const removed = workLink({ status: 'removed', version: 2 });
    const request = linkMutation(removed, {
      id: 'abababab-abab-4bab-8bab-abababababab',
      operation: 'decision.work-link.remove',
    });
    storage.entities.get(WORK_LINK_ENTITY).set(active.id, active);
    storage.beforeTransactionExecute = () => {
      storage.entities
        .get(DECISION_ENTITY)
        .set(parent.id, decision({ version: 2, deletionState: 'requested' }));
    };

    await assert.rejects(
      repository.updateWorkLinkWithAudit(
        'ignored',
        removed,
        linkAudit(removed, { action: 'decision.work-link.removed' }),
        1,
        request,
        parentGuard(parent),
      ),
      (error) => error.code === 'DELETION_PENDING',
    );

    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(active.id).status, 'active');
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(request.id).state, 'reserved');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 0);
  });

  test('allows only one concurrent transaction for the same reserved work link', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const request = linkMutation(link);
    const parent = seedParent(storage);
    storage.transactionBarrierSize = 2;

    const results = await Promise.all([
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        request,
        parentGuard(parent),
      ),
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        request,
        parentGuard(parent),
      ),
    ]);

    assert.equal(results.filter((result) => !result.duplicate).length, 1);
    assert.equal(results.filter((result) => result.duplicate).length, 1);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('leaves a failed link transaction resumable without a partial audit', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const request = linkMutation(link);
    const parent = seedParent(storage);
    storage.failTransaction = true;

    await assert.rejects(
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        request,
        parentGuard(parent),
      ),
      /transaction failed/,
    );
    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(link.id).status, 'reserved');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 0);

    const retry = await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      request,
      parentGuard(parent),
    );
    assert.equal(retry.duplicate, false);
    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(link.id).status, 'active');
  });

  test('allows a logically equivalent request to recover an abandoned link reservation', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const first = linkMutation(link);
    const parent = seedParent(storage);
    storage.failTransaction = true;
    await assert.rejects(
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        first,
        parentGuard(parent),
      ),
      /transaction failed/,
    );

    const recovery = linkMutation(link, { id: '88888888-8888-4888-8888-888888888888' });
    const result = await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      recovery,
      parentGuard(parent),
    );
    assert.equal(result.duplicate, true);
    assert.equal(storage.entities.get(WORK_LINK_ENTITY).get(link.id).status, 'active');
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(first.id).state, 'completed');
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(recovery.id).state, 'completed');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('completes an equivalent late receipt without duplicating link audit history', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const first = linkMutation(link);
    const parent = seedParent(storage);
    await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      first,
      parentGuard(parent),
    );

    const late = linkMutation(link, { id: '99999999-9999-4999-8999-999999999999' });
    const replay = await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      late,
      parentGuard(parent),
    );
    assert.equal(replay.duplicate, true);
    assert.equal(storage.entities.get(MUTATION_ENTITY).get(late.id).state, 'completed');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('replays a completed historical link receipt after the parent freezes', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const request = linkMutation(link);
    const parent = seedParent(storage);
    await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      request,
      parentGuard(parent),
    );
    storage.entities
      .get(DECISION_ENTITY)
      .set(parent.id, decision({ version: 2, deletionState: 'requested' }));

    const replay = await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      request,
      parentGuard(parent),
    );

    assert.equal(replay.duplicate, true);
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('does not complete a new equivalent receipt after the parent freezes', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const link = workLink();
    const first = linkMutation(link);
    const parent = seedParent(storage);
    await repository.createWorkLinkWithAudit(
      'ignored',
      link,
      linkAudit(link),
      first,
      parentGuard(parent),
    );
    storage.entities
      .get(DECISION_ENTITY)
      .set(parent.id, decision({ version: 2, deletionState: 'requested' }));
    const late = linkMutation(link, { id: 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd' });

    await assert.rejects(
      repository.createWorkLinkWithAudit(
        'ignored',
        link,
        linkAudit(link),
        late,
        parentGuard(parent),
      ),
      (error) => error.code === 'DELETION_PENDING',
    );

    assert.equal(storage.entities.get(MUTATION_ENTITY).get(late.id).state, 'reserved');
    assert.equal(storage.entities.get(AUDIT_ENTITY).size, 1);
  });

  test('filters and paginates work links through the compound index', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    for (let index = 1; index <= 3; index += 1) {
      const link = workLink({
        id: `worklink_${String(index).repeat(32)}`,
        jiraIssueId: String(10000 + index),
        status: index === 2 ? 'removed' : 'active',
        updatedAt: `2026-10-29T12:00:0${index}.000Z`,
      });
      storage.entities.get(WORK_LINK_ENTITY).set(link.id, link);
    }

    const first = await repository.listWorkLinks('ignored', {
      decisionId: workLink().decisionId,
      status: 'active',
      limit: 1,
    });
    const second = await repository.listWorkLinks('ignored', {
      decisionId: workLink().decisionId,
      status: 'active',
      cursor: first.nextCursor,
      limit: 1,
    });

    assert.deepEqual(storage.lastQuery.options.partition, [workLink().decisionId, 'active']);
    assert.equal(first.values.length, 1);
    assert.equal(first.nextCursor, 'cursor_1');
    assert.equal(second.values.length, 1);
    assert.equal(second.nextCursor, undefined);
  });

  test('lists bounded decision mutation receipts through the lifecycle index', async () => {
    const storage = new FakeStorage();
    const repository = new ForgeDecisionRepository({ storage });
    const record = decision();
    for (let index = 1; index <= 3; index += 1) {
      const receipt = mutation(record, {
        id: `${index}`.repeat(36),
        state: index === 2 ? 'reserved' : 'completed',
        createdAt: `2026-10-29T12:00:0${index}.000Z`,
      });
      storage.entities.get(MUTATION_ENTITY).set(receipt.id, receipt);
    }

    const page = await repository.listMutations('ignored', {
      decisionId: record.id,
      state: 'completed',
      limit: 1,
    });

    assert.deepEqual(storage.lastQuery.options.partition, [record.id, 'completed']);
    assert.equal(page.values.length, 1);
    assert.equal(page.values[0].state, 'completed');
    assert.equal(page.nextCursor, 'cursor_1');
  });
});
