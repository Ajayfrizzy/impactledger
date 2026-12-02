import { scopeStorage } from '../admission/scoped-storage.mjs';
import { kvs, Sort } from '@forge/kvs';
// Installation namespace is provided by Forge. Query candidates remain raw until service validation;
// no filtered-page fill or secondary health/provider hydration is hidden in this adapter.
export class ForgeConsequenceRepository {
  constructor({ storage = kvs } = {}) {
    this.storage = scopeStorage(storage);
  }
  get(entity, key) {
    return this.storage.entity(entity).get(key);
  }
  async page({ entity, index, partition, cursor, limit = 20, ascending = false }) {
    let q = this.storage
      .entity(entity)
      .query()
      .index(index, partition === undefined ? undefined : { partition })
      .sort(ascending ? Sort.ASC : Sort.DESC)
      .limit(limit);
    if (cursor) q = q.cursor(cursor);
    return q.getMany();
  }
}
