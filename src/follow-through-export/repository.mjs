import { kvs, Sort } from '@forge/kvs';
import { ForgeCommitmentRepository } from '../commitments/forge-repository.mjs';
import { COMMITMENT_ENTITY, AUDIT_ENTITY, PARTICIPANT_ENTITY } from '../commitments/schema.mjs';

// One SDK operation per method. Never hydrate, fill filtered pages or follow cursors.
export class ForgeFollowThroughRepository extends ForgeCommitmentRepository {
  constructor({ storage = kvs } = {}) {
    super({ storage });
  }
  async exportPage(_installation, kind, id) {
    const [entity, index, limit] = {
      commitment: [COMMITMENT_ENTITY, 'by-decision-updated', 50],
      audit: [AUDIT_ENTITY, 'by-commitment-time', 50],
      participant: [PARTICIPANT_ENTITY, 'by-commitment-updated', 1],
    }[kind];
    const page = await this.storage
      .entity(entity)
      .query()
      .index(index, { partition: [id] })
      .sort(Sort.DESC)
      .limit(limit)
      .getMany();
    if (
      !page ||
      !Array.isArray(page.results) ||
      page.results.length > limit ||
      (page.nextCursor !== undefined && typeof page.nextCursor !== 'string')
    )
      throw new Error('Invalid export page');
    return {
      values: page.results.map((row) => {
        if (
          !row ||
          typeof row !== 'object' ||
          Array.isArray(row) ||
          typeof row.key !== 'string' ||
          !Object.hasOwn(row, 'value')
        )
          throw new Error('Invalid SDK wrapper');
        const value = row.value;
        return value && typeof value === 'object' && !Array.isArray(value)
          ? { ...value, id: row.key }
          : undefined;
      }),
      rawRowCount: page.results.length,
      hasMore: Boolean(page.nextCursor),
    };
  }
}
