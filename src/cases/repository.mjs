import { scopeStorage } from '../admission/scoped-storage.mjs';
import { committedDecision } from '../decisions/ownership.mjs';
import { readConsistency, consistencyOperation } from '../dependencies/consistency.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import { cursor as validateCursor } from '../decisions/validation.mjs';
import { kvs, Filter, FilterConditions as C, Sort } from '@forge/kvs';
import { CASE, AUDIT, RECEIPT, MEMBERSHIP } from './schema.mjs';
import { bytes, owned, marker, validRecord, fail } from './records.mjs';
const stored = (value) => {
  const v = structuredClone(value);
  delete v.id;
  return v;
};
const eq = C.equalTo;
export function ownership(v, state = 'committed') {
  return new Filter()
    .and('creationState', eq(state))
    .and('creationToken', eq(v.creationToken))
    .and('creationReceiptId', eq(v.creationReceiptId))
    .and('creationFingerprint', eq(v.creationFingerprint));
}
export function guarded(entity, key, value, conditions) {
  return {
    entityName: entity,
    key,
    ...(value === undefined ? {} : { value: stored(value) }),
    conditions,
  };
}
export class ForgeCaseRepository {
  constructor({ storage = kvs, onTransaction = () => {} } = {}) {
    this.storage = scopeStorage(storage);
    this.onTransaction = onTransaction;
  }
  async dependencyObservation(workspaceId, options) {
    const { ForgeDependencyRepository } = await import('../dependencies/repository.mjs');
    const { observeWorkspace } = await import('../dependencies/service.mjs');
    const { WORKSPACE } = await import('../dependencies/records.mjs');
    const { hash } = await import('./records.mjs');
    const repository = new ForgeDependencyRepository({ storage: this.storage });
    const workspace = await options.read(() => repository.get(WORKSPACE, workspaceId));
    if (!workspace || workspace.installationBinding !== hash(options.tenant)) fail();
    return observeWorkspace({ workspace, repository, ...options });
  }
  async dependencyConsistency(tenant) {
    return readConsistency(this.storage, tenant);
  }
  async dependencyConsistencyWrite(tenant) {
    const record = await this.dependencyConsistency(tenant);
    return record ? consistencyOperation(tenant, record, true) : undefined;
  }
  async raw(entity, key) {
    const value = await this.storage.entity(entity).get(key);
    return entity === 'impactledger-decision' ? committedDecision(value) : value;
  }
  async get(entity, key) {
    const value = await this.raw(entity, key);
    return validRecord(entity, value, key) ? { ...value, id: key } : undefined;
  }
  async claimLegacyReceipt(key, value) {
    await this.storage
      .entity('impactledger-commitment-mutation')
      .set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
  }
  async claimReceipt(r) {
    await this.storage.entity(RECEIPT).set(r.id, stored(r), { keyPolicy: 'FAIL_IF_EXISTS' });
  }
  async claim(entity, key, r, existing) {
    if (existing !== undefined) {
      if (!owned(existing, r)) fail();
      return;
    }
    await this.storage.entity(entity).set(key, marker(r), { keyPolicy: 'FAIL_IF_EXISTS' });
  }
  async page(entity, parent, cursor, limit = 20) {
    const isAudit = entity === AUDIT;
    let query = this.storage
      .entity(entity)
      .query()
      .index(
        isAudit
          ? 'by-aggregate-time'
          : entity === PROPOSAL
            ? 'by-case-created'
            : 'by-decision-updated',
        { partition: [parent] },
      )
      .sort(Sort.DESC)
      .limit(limit)
      .filters(new Filter().and('creationState', eq('committed')));
    if (cursor) query = query.cursor(cursor);
    const p = await query.getMany();
    if (
      !p ||
      !Array.isArray(p.results) ||
      p.results.length > limit ||
      (cursor && cursor === p.nextCursor)
    )
      fail();
    validateCursor(p.nextCursor);
    return {
      values: p.results
        .filter((v) => validRecord(entity, v.value, v.key))
        .map((v) => ({ ...v.value, id: v.key })),
      ...(p.nextCursor ? { nextCursor: p.nextCursor } : {}),
      coverage: 'bounded-observed-page',
      complete: false,
    };
  }
  prepare(operations) {
    const keys = operations.map((o) => `${o.entityName}:${o.key}`);
    if (operations.length > 25 || new Set(keys).size !== keys.length) fail();
    const wire = { set: [], check: [] };
    for (const op of operations) {
      if (
        Object.hasOwn(op, 'value') &&
        [CASE, AUDIT, RECEIPT, MEMBERSHIP, PROPOSAL].includes(op.entityName) &&
        !validRecord(op.entityName, op.value, op.key)
      )
        fail();
      const { conditions, ...rest } = op;
      wire[Object.hasOwn(op, 'value') ? 'set' : 'check'].push({
        ...rest,
        conditions: { [conditions.operator()]: conditions.filters() },
      });
    }
    if (bytes(wire) > 524288) fail();
    return wire;
  }
  async execute(operations) {
    const wire = this.prepare(operations);
    const tx = this.storage.transact();
    for (const { key, entityName, value, conditions } of operations) {
      if (value === undefined) tx.check(key, { entityName, conditions });
      else tx.set(key, value, { entityName, conditions });
    }
    this.onTransaction({
      operations: operations.length,
      bytes: bytes(wire),
      keys: operations.map((o) => ({
        entity: o.entityName,
        key: o.key,
        operation: Object.hasOwn(o, 'value') ? 'set' : 'check',
      })),
    });
    await tx.execute();
  }
}
