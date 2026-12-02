import { scopeStorage } from '../admission/scoped-storage.mjs';
import { kvs, Sort } from '@forge/kvs';
import { pageLimit, cursor } from '../decisions/validation.mjs';
import { domain, exact } from '../cases/records.mjs';
import { WORKSPACE, MEMBER, EDGE } from './records.mjs';
// Internal administrator inventory candidates only; intentionally no committed filter or resolver.
export class ForgeDependencyInventory {
  constructor({ storage = kvs } = {}) {
    this.storage = scopeStorage(storage);
  }
  async page(entity, index, partition, options = {}) {
    exact(options, ['limit', 'cursor'], []);
    const limit = pageLimit(options.limit ?? 20),
      token = cursor(options.cursor);
    let q = this.storage
      .entity(entity)
      .query()
      .index(index, partition ? { partition } : undefined)
      .sort(Sort.DESC)
      .limit(limit);
    if (token) q = q.cursor(token);
    const p = await q.getMany();
    if (!p || !Array.isArray(p.results) || p.results.length > limit)
      throw new Error('Dependency inventory unavailable');
    cursor(p.nextCursor);
    return { values: p.results, ...(p.nextCursor ? { nextCursor: p.nextCursor } : {}) };
  }
  listWorkspaceCandidates(_installation, options) {
    return this.page(WORKSPACE, 'by-updated', undefined, options);
  }
  listMembershipCandidates(_installation, workspaceId, options) {
    domain(workspaceId, 'dependencyworkspace');
    return this.page(MEMBER, 'by-workspace-created', [workspaceId], options);
  }
  listEdgeCandidates(_installation, workspaceId, options) {
    domain(workspaceId, 'dependencyworkspace');
    return this.page(EDGE, 'by-workspace-created', [workspaceId], options);
  }
  listDecisionEdgeCandidates(_installation, decisionId, options) {
    domain(decisionId, 'decision');
    return this.page(EDGE, 'by-decision-created', [decisionId], options);
  }
}
