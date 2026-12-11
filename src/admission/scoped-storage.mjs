import { meteredSdkRead, sdkUsage } from './resource-window.mjs';
import { Buffer } from 'node:buffer';
import {
  currentScope,
  assertScope,
  assertKey,
  charge,
  metric,
  assertWrite,
  phase,
} from './request-scope.mjs';
import { CONTROL, controlKey, businessFence, canonical, hash, fail } from './hosted-records.mjs';
import { assertChangeRecordSize } from '../changes/records.mjs';
const wrapped = new WeakSet();
function boundUnscopedTransaction(target) {
  const proxy = new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object);
      if (typeof value !== 'function') return value;
      return (...args) => {
        if (key === 'set') assertChangeRecordSize(args[2]?.entityName, args[1]);
        const result = Reflect.apply(value, object, args);
        return result === object ? proxy : result;
      };
    },
  });
  return proxy;
}
export function transactionWire(operations) {
  const condition = (f) => (f ? { [f.operator()]: f.filters() } : undefined);
  const project = (o) => ({
    key: o.key,
    ...(o.kind === 'set' ? { value: o.value } : {}),
    entityName: o.entity.entityName,
    conditions: condition(o.entity.conditions),
  });
  const sets = operations.filter((o) => o.kind === 'set').map(project),
    checks = operations.filter((o) => o.kind === 'check').map(project);
  return {
    set: sets.length ? sets : undefined,
    delete: undefined,
    check: checks.length ? checks : undefined,
  };
}
export function scopeStorage(raw) {
  if (wrapped.has(raw)) return raw;
  const facade = {
    entity(entity) {
      const target = raw.entity(entity);
      return {
        get: phase(async (key) => {
          if (!currentScope()) return target.get(key);
          const { capability: c } = assertScope();
          assertKey(entity, key);
          const v = c.observation?.has(entity, key)
            ? c.observation.replay(entity, key)
            : await (async () => {
                c.observation?.beforeRead(entity, key);
                const value = await c.check({ entityName: entity, key });
                return value;
              })();
          metric('businessReads');
          charge('business');
          charge('business', v === undefined ? 1024 : Buffer.byteLength(canonical(v)), 0);
          const approved = c.dynamic ? c.dynamic.afterGet(entity, key, v) : v;
          c.observation?.record(entity, key, approved);
          return approved;
        }),
        set: phase(async (key, value, options) => {
          assertChangeRecordSize(entity, value);
          if (!currentScope()) return target.set(key, value, options);
          const { capability: c } = assertScope();
          assertKey(entity, key, { write: value });
          assertWrite();
          if (options?.keyPolicy !== 'FAIL_IF_EXISTS') fail();
          await c.check();
          metric('businessClaims');
          charge('business', Buffer.byteLength(canonical(value)));
          sdkUsage(c.meter, 'write', { entityName: entity, key, value, options });
          try {
            const result = await target.set(key, value, options);
            return result;
          } catch (error) {
            metric('businessReads');
            charge('business');
            const actual = await meteredSdkRead(
              c.meter,
              { entityName: entity, key },
              () => target.get(key),
              (value) => (value === undefined ? 1 : 0),
            );
            charge(
              'business',
              actual === undefined ? 1024 : Buffer.byteLength(canonical(actual)),
              0,
            );
            // With no delete/takeover path, a positively present actual key makes any still-pending
            // FAIL_IF_EXISTS claim unable to write later. Domain code still classifies ownership.
            if (actual === undefined) c.uncertain = true;
            throw error;
          }
        }),
        query() {
          const owner = currentScope()?.capability;
          let target = raw.entity(entity).query(),
            index,
            partition,
            limit,
            cursorValue,
            filters;
          const chain = new Proxy(
            {},
            {
              get(_object, key) {
                const value = Reflect.get(target, key, target);
                if (typeof value !== 'function') return value;
                return (...args) => {
                  const object = target;
                  if (owner && (!currentScope() || assertScope().capability !== owner)) fail();
                  if (currentScope() && !owner) fail();
                  if (key === 'getMany' && currentScope())
                    return phase(async () => {
                      const { capability: c } = assertScope();
                      if (
                        !Number.isInteger(limit) ||
                        limit < 1 ||
                        limit > 100 ||
                        (!c.dynamic &&
                          !c.scope.queries.includes(canonical([entity, index, partition ?? null])))
                      )
                        fail();
                      const plan = c.dynamic?.query(entity, index, partition, limit);
                      if (cursorValue && c.dynamic)
                        target = target.cursor(
                          c.dynamic.cursor(cursorValue, { ...plan, filters }, true),
                        );
                      await c.check();
                      metric('businessQueries');
                      charge('business');
                      const result = await meteredSdkRead(
                        c.meter,
                        { entityName: entity, index, partition, limit },
                        () => Reflect.apply(Reflect.get(target, 'getMany', target), target, args),
                      );
                      c.observation?.query(
                        [entity, index, partition ?? null, limit, filters ?? null],
                        result,
                        async () => {
                          await c.check();
                          return meteredSdkRead(
                            c.meter,
                            { entityName: entity, index, partition, limit },
                            () =>
                              Reflect.apply(Reflect.get(target, 'getMany', target), target, args),
                          );
                        },
                      );
                      if (
                        !result ||
                        !Array.isArray(result.results) ||
                        result.results.length > limit
                      )
                        fail();
                      metric('businessRawRows', result.results.length);
                      // Reject unknown rows before exposing even an opaque continuation cursor.
                      if (
                        !c.dynamic &&
                        result.results.some((row) => !c.scope.keys[entity]?.includes(row.key))
                      )
                        fail();
                      const approvedRows = [];
                      const verifiedParents = new Set();
                      for (const row of result.results) {
                        if (
                          c.dynamic
                            ? !c.dynamic.queryRow(plan, row)
                            : !c.scope.keys[entity]?.includes(row.key)
                        )
                          continue;
                        if (c.dynamic) {
                          const parents = row.value.decisionId
                            ? [row.value.decisionId]
                            : entity === 'impactledger-dependency-workspace'
                              ? row.value.nodes.map((n) => n.decisionId)
                              : [];
                          let valid = true;
                          for (const parent of new Set(parents)) {
                            if (verifiedParents.has(parent)) continue;
                            const value = await c.check({
                              entityName: 'impactledger-decision',
                              key: parent,
                            });
                            if (value === undefined) {
                              valid = false;
                              break;
                            }
                            c.dynamic.afterGet('impactledger-decision', parent, value);
                            verifiedParents.add(parent);
                          }
                          if (!valid) continue;
                        }
                        approvedRows.push(row);
                      }
                      charge('business', Math.max(1024, Buffer.byteLength(canonical(result))), 0);
                      return {
                        ...result,
                        ...(result.nextCursor && c.dynamic
                          ? {
                              nextCursor: c.dynamic.cursor(result.nextCursor, { ...plan, filters }),
                            }
                          : {}),
                        results: approvedRows,
                      };
                    })();
                  if (key === 'cursor' && currentScope()?.capability.dynamic) {
                    cursorValue = args[0];
                    return chain;
                  }
                  if (key === 'filters' && currentScope()?.capability.dynamic)
                    filters = { [args[0].operator()]: args[0].filters() };
                  if (key === 'index') {
                    index = args[0];
                    partition = args[1]?.partition;
                  }
                  if (key === 'limit') limit = args[0];
                  const result = Reflect.apply(value, object, args);
                  if (
                    result &&
                    typeof result === 'object' &&
                    typeof result.getMany === 'function'
                  ) {
                    target = result;
                    return chain;
                  }
                  return result;
                };
              },
            },
          );
          return chain;
        },
      };
    },
    transact() {
      if (!currentScope()) return boundUnscopedTransaction(raw.transact());
      assertWrite();
      const { capability: c } = assertScope(),
        operations = [];
      const builder = {
        set(key, value, entity) {
          assertChangeRecordSize(entity?.entityName, value);
          if (assertScope().capability !== c) fail();
          assertKey(entity?.entityName, key, { write: value });
          operations.push({ kind: 'set', key, value, entity });
          return builder;
        },
        check(key, entity) {
          if (assertScope().capability !== c) fail();
          assertKey(entity?.entityName, key);
          operations.push({ kind: 'check', key, entity });
          return builder;
        },
        execute: phase(async () => {
          if (assertScope().capability !== c) fail();
          assertWrite();
          if (c.uncertain) fail();
          await c.check();
          const all = [
            ...operations,
            {
              kind: 'check',
              key: controlKey(c.identity.binding),
              entity: { entityName: CONTROL, conditions: businessFence(c.control) },
            },
          ];
          const keys = all.map((o) => `${o.entity.entityName}:${o.key}`),
            wire = transactionWire(all),
            bytes = Buffer.byteLength(JSON.stringify(wire));
          if (
            !operations.length ||
            keys.length > 25 ||
            new Set(keys).size !== keys.length ||
            bytes > 524288
          )
            fail();
          metric('businessTransactions');
          metric('businessTransactionSets', operations.filter((o) => o.kind === 'set').length);
          metric('businessTransactionChecks', all.filter((o) => o.kind === 'check').length);
          charge('business', bytes, all.length + 1);
          c.transactions ??= [];
          c.transactions.push({
            keys: all.length,
            bytes,
            entities: all.map((o) => o.entity.entityName),
            fenceConditionDigest: hash(wire.check.at(-1).conditions),
            fenceFields: [
              'schemaVersion',
              'binding',
              'release',
              'configurationDigest',
              'authority',
              'generation',
              'state',
            ],
          });
          const tx = raw.transact();
          for (const o of all)
            if (o.kind === 'set') tx.set(o.key, o.value, o.entity);
            else tx.check(o.key, o.entity);
          sdkUsage(c.meter, 'write', wire);
          try {
            const result = await tx.execute();
            return result;
          } catch (error) {
            c.uncertain = true;
            const sets = operations.filter((o) => o.kind === 'set');
            let recovered = sets.length > 0;
            for (const o of sets) {
              metric('businessReads');
              charge('business');
              const actual = await meteredSdkRead(
                c.meter,
                { entityName: o.entity.entityName, key: o.key },
                () => raw.entity(o.entity.entityName).get(o.key),
                (value) => (value === undefined ? 1 : 0),
              );
              charge(
                'business',
                actual === undefined ? 1024 : Buffer.byteLength(canonical(actual)),
                0,
              );
              if (canonical(actual) !== canonical(o.value)) recovered = false;
            }
            if (recovered) c.uncertain = false;
            throw error;
          }
        }),
      };
      return builder;
    },
  };
  wrapped.add(facade);
  return facade;
}
