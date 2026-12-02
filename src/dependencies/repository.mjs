import { Filter, FilterConditions as C, Sort } from '@forge/kvs';
import { ForgeCaseRepository } from '../cases/repository.mjs';
import { WORKSPACE, EDGE, DEPENDENCY_ENTITIES, validDependency } from './records.mjs';
import { fail } from '../cases/records.mjs';
import { cursor } from '../decisions/validation.mjs';
export class ForgeDependencyRepository extends ForgeCaseRepository {
  async get(entity, key) {
    if (!DEPENDENCY_ENTITIES.some((e) => e.name === entity)) return super.get(entity, key);
    const raw = await this.raw(entity, key);
    return validDependency(entity, raw, key) ? { ...raw, id: key } : undefined;
  }
  prepare(operations) {
    for (const o of operations)
      if (
        Object.hasOwn(o, 'value') &&
        DEPENDENCY_ENTITIES.some((e) => e.name === o.entityName) &&
        !validDependency(o.entityName, o.value, o.key)
      )
        fail();
    return super.prepare(operations);
  }
  async pageDependencies(entity, partition, token) {
    let q = this.storage
      .entity(entity)
      .query()
      .index(
        entity === WORKSPACE ? 'by-updated' : 'by-workspace-created',
        entity === WORKSPACE ? undefined : { partition: [partition] },
      )
      .sort(Sort.DESC)
      .limit(20)
      .filters(new Filter().and('creationState', C.equalTo('committed')));
    if (token) q = q.cursor(cursor(token));
    const p = await q.getMany();
    if (
      !p ||
      !Array.isArray(p.results) ||
      p.results.length > 20 ||
      (token && p.nextCursor === token)
    )
      fail();
    cursor(p.nextCursor);
    return {
      values: p.results
        .filter((v) => validDependency(entity, v.value, v.key))
        .map((v) => ({ ...v.value, id: v.key })),
      ...(p.nextCursor ? { nextCursor: p.nextCursor } : {}),
      complete: false,
      coverage: 'bounded-observed-page',
    };
  }
  async edgeHistory(workspace, token) {
    return this.pageDependencies(EDGE, workspace, token);
  }
}
