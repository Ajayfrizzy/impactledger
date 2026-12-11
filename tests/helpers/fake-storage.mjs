import {
  AUDIT_ENTITY,
  DECISION_ENTITY,
  MUTATION_ENTITY,
  WORK_LINK_ENTITY,
} from '../../src/decisions/forge-repository.mjs';
import { faultPlan } from './fault-plan.mjs';
import { readFileSync } from 'node:fs';

// Only declared string attributes are constrained; strings inside JSON values are not attributes.
const stringAttributes = new Map();
let schemaEntity, schemaAttribute;
for (const line of readFileSync(new URL('../../manifest.yml', import.meta.url), 'utf8').split(
  '\n',
)) {
  const entity = line.match(/^ {6}- name: (impactledger-[\w-]+)$/);
  if (entity) {
    schemaEntity = entity[1];
    stringAttributes.set(schemaEntity, new Set());
  }
  const attribute = line.match(/^ {10}([A-Za-z][\w]*):$/);
  if (attribute) schemaAttribute = attribute[1];
  if (line === '            type: string' && schemaEntity && schemaAttribute)
    stringAttributes.get(schemaEntity).add(schemaAttribute);
}

const INDEX_FIELDS = {
  'by-workspace-created': 'workspaceId',
  'by-case-created': 'caseId',
  'by-aggregate-time': 'aggregateId',
  'by-decision-created': 'decisionId',
  'by-decision-version': 'decisionId',
  'by-decision-updated': 'decisionId',
  'by-assignee-updated': 'assigneeAccountId',
  'by-commitment-time': 'commitmentId',
  'by-commitment-updated': 'commitmentId',
  'by-status-updated': 'status',
  'by-project-updated': 'projectKey',
  'by-owner-updated': 'ownerAccountId',
  'by-decision-time': 'decisionId',
  'by-decision-status-updated': ['decisionId', 'status'],
  'by-decision-state-created': ['decisionId', 'state'],
};

export class FakeStorage {
  constructor({ rejectUndeclaredId = false, enforceStringAttributes = false } = {}) {
    this.entities = new Map([
      ['impactledger-dependency-consistency', new Map()],
      ['impactledger-decision-change', new Map()],
      [DECISION_ENTITY, new Map()],
      [AUDIT_ENTITY, new Map()],
      [MUTATION_ENTITY, new Map()],
      [WORK_LINK_ENTITY, new Map()],
    ]);
    this.faults = faultPlan();
    this.failTransaction = false;
    this.lastQuery = undefined;
    this.transactionBarrierSize = 0;
    this.transactionWaiters = [];
    this.beforeTransactionExecute = undefined;
    this.rejectUndeclaredId = rejectUndeclaredId;
    this.enforceStringAttributes = enforceStringAttributes;
  }

  // SDK-shaped local batch: members complete independently and do not form a snapshot.
  async batchGet(items) {
    const successfulKeys = [],
      failedKeys = [];
    for (const item of items) {
      try {
        const value = await this.entity(item.entityName).get(item.key);
        if (value === undefined)
          failedKeys.push({ ...item, error: { code: 'KEY_NOT_FOUND', message: 'Missing' } });
        else successfulKeys.push({ ...item, value });
      } catch (error) {
        failedKeys.push({
          ...item,
          error: { code: error.code ?? 'UNKNOWN', message: 'Local read failed' },
        });
      }
    }
    return { successfulKeys, failedKeys };
  }

  validateEntityValue(value, entityName) {
    if (this.rejectUndeclaredId && Object.hasOwn(value, 'id')) {
      const error = new Error('schema validation rejected sensitive fixture content');
      error.code = 'INVALID_ENTITY_VALUE';
      throw error;
    }
    if (this.enforceStringAttributes)
      for (const key of stringAttributes.get(entityName) ?? [])
        if (Object.hasOwn(value, key) && (typeof value[key] !== 'string' || !value[key].trim())) {
          const error = new Error('Invalid custom entity string attribute');
          error.code = 'INVALID_ENTITY_VALUE';
          throw error;
        }
  }

  entity(name) {
    const values = this.entities.get(name);
    return {
      get: async (key) => {
        await this.faults.hit('read', { entity: name, key });
        return structuredClone(values.get(key));
      },
      set: async (key, value, options = {}) => {
        await this.faults.hit('reservation.before', { entity: name, key, value });
        this.validateEntityValue(value, name);
        if (options.keyPolicy === 'FAIL_IF_EXISTS' && values.has(key)) {
          throw new Error('key exists');
        }
        values.set(key, structuredClone(value));
        await this.faults.hit('reservation.after', { entity: name, key, value });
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
              const context = { entity: name, ...state };
              await this.faults.hit('page', context);
              let entries = [...values.entries()];
              const partitionFields = INDEX_FIELDS[state.index];
              if (partitionFields && state.options?.partition) {
                const fields = Array.isArray(partitionFields) ? partitionFields : [partitionFields];
                entries = entries.filter(([, value]) =>
                  fields.every((field, index) => value[field] === state.options.partition[index]),
                );
              }
              if (state.index === 'by-due-date')
                entries = entries.filter(([, value]) => typeof value.dueDate === 'string');
              const sortField =
                state.index === 'by-decision-version'
                  ? 'toVersion'
                  : state.index === 'by-due-date'
                    ? 'dueDate'
                    : ['by-decision-time', 'by-commitment-time', 'by-aggregate-time'].includes(
                          state.index,
                        )
                      ? 'occurredAt'
                      : [
                            'by-decision-state-created',
                            'by-decision-created',
                            'by-case-created',
                          ].includes(state.index)
                        ? 'createdAt'
                        : 'updatedAt';
              entries.sort((left, right) => {
                const compared =
                  typeof left[1][sortField] === 'number' && typeof right[1][sortField] === 'number'
                    ? left[1][sortField] - right[1][sortField]
                    : String(left[1][sortField]).localeCompare(String(right[1][sortField]));
                return state.direction === 'DESC' ? -compared : compared;
              });
              const offset = state.cursor?.startsWith('cursor_')
                ? Number(state.cursor.slice('cursor_'.length))
                : 0;
              // Forge in-memory filters run after the page bound, so empty pages can continue.
              const rawPage = entries.slice(offset, offset + state.limit);
              const nextOffset = offset + rawPage.length;
              const page = rawPage.filter(([, value]) =>
                (state.filters?.filters?.() ?? []).every(
                  (condition) => value[condition.property] === condition.values[0],
                ),
              );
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
      set: (key, value, entity, options) => {
        operations.push({ key, value: structuredClone(value), entity, options });
        return builder;
      },
      check: (key, entity) => {
        operations.push({ key, entity, checkOnly: true });
        return builder;
      },
      execute: async () => {
        await this.faults.hit('transaction.before', { operations });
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
        if (new Set(operations.map((operation) => operation.key)).size !== operations.length)
          throw new Error('duplicate transaction key');
        for (const operation of operations) {
          if (!operation.checkOnly)
            this.validateEntityValue(operation.value, operation.entity.entityName);
        }
        for (const operation of operations) await this.faults.hit('condition', { operation });
        await this.faults.hit('transaction.commit', { operations });
        // Condition validation and writes are one synchronous atomic region.
        for (const operation of operations) {
          const current = this.entities.get(operation.entity.entityName).get(operation.key);
          if (operation.options?.keyPolicy === 'FAIL_IF_EXISTS' && current !== undefined)
            throw new Error('key exists');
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
        // All faults and conditions run before the atomic write loop. Never inject between writes.
        for (const operation of operations) {
          if (!operation.checkOnly) {
            this.entities.get(operation.entity.entityName).set(operation.key, operation.value);
          }
        }
        // A rejected acknowledgement can leave a fully committed transaction, never a partial one.
        await this.faults.hit('transaction.after', { operations });
      },
    };
    return builder;
  }
}
