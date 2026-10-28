import { Filter, FilterConditions, Sort, kvs } from '@forge/kvs';

import { DecisionError } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

export const DECISION_ENTITY = 'impactledger-decision';
export const AUDIT_ENTITY = 'impactledger-audit-event';

function clone(value) {
  return structuredClone(value);
}

function entityValue(result) {
  if (result === undefined) return undefined;
  return clone(
    typeof result === 'object' && result !== null && Object.hasOwn(result, 'value')
      ? result.value
      : result,
  );
}

/**
 * Production adapter for Forge Custom Entity Store.
 *
 * Forge automatically namespaces every storage operation by app installation.
 * The installationKey is deliberately accepted only to preserve the common
 * repository contract used by the isolation tests; it is never included in a
 * storage key or trusted as an application-supplied tenant selector.
 */
export class ForgeDecisionRepository extends DecisionRepository {
  constructor({ storage = kvs, FilterClass = Filter, conditions = FilterConditions } = {}) {
    super();
    this.storage = storage;
    this.FilterClass = FilterClass;
    this.conditions = conditions;
  }

  async createDecisionWithAudit(_installationKey, decision, auditEvent) {
    const existing = await this.getDecision(undefined, decision.id);
    if (existing) {
      if (existing.lastRequestFingerprint !== decision.lastRequestFingerprint) {
        throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
      }
      return { decision: existing, duplicate: true };
    }

    try {
      await this.storage
        .transact()
        .set(decision.id, clone(decision), { entityName: DECISION_ENTITY })
        .set(auditEvent.id, clone(auditEvent), { entityName: AUDIT_ENTITY })
        .execute();
      return { decision: clone(decision), duplicate: false };
    } catch (error) {
      const stored = await this.#recoverDuplicate(
        decision.id,
        decision.lastRequestId,
        decision.lastRequestFingerprint,
      );
      if (stored) return { decision: stored, duplicate: true };
      throw error;
    }
  }

  async getDecision(_installationKey, id) {
    const result = await this.storage.entity(DECISION_ENTITY).get(id);
    return entityValue(result);
  }

  async listDecisions(_installationKey, filters) {
    const indexed = filters.status
      ? { name: 'by-status-updated', partition: [filters.status], consumed: ['status'] }
      : filters.projectKey
        ? { name: 'by-project-updated', partition: [filters.projectKey], consumed: ['projectKey'] }
        : filters.ownerAccountId
          ? { name: 'by-owner-updated', partition: [filters.ownerAccountId], consumed: ['ownerAccountId'] }
          : { name: 'by-updated', consumed: [] };

    let query = this.storage
      .entity(DECISION_ENTITY)
      .query()
      .index(indexed.name, indexed.partition ? { partition: indexed.partition } : undefined)
      .sort(Sort.DESC)
      .limit(filters.limit);

    const remaining = ['status', 'projectKey', 'ownerAccountId'].filter(
      (field) => filters[field] && !indexed.consumed.includes(field),
    );
    if (remaining.length > 0) {
      let filter = new this.FilterClass().and(
        remaining[0],
        this.conditions.equalTo(filters[remaining[0]]),
      );
      for (const field of remaining.slice(1)) {
        filter = filter.and(field, this.conditions.equalTo(filters[field]));
      }
      query = query.filters(filter);
    }
    if (filters.cursor) query = query.cursor(filters.cursor);

    const page = await query.getMany();
    return {
      values: page.results.map((result) => clone(result.value)),
      nextCursor: page.nextCursor,
    };
  }

  async updateDecisionWithAudit(
    _installationKey,
    decision,
    auditEvent,
    expectedVersion,
    requestId,
  ) {
    const versionCondition = new this.FilterClass().and(
      'version',
      this.conditions.equalTo(expectedVersion),
    );
    try {
      await this.storage
        .transact()
        .set(decision.id, clone(decision), {
          entityName: DECISION_ENTITY,
          conditions: versionCondition,
        })
        .set(auditEvent.id, clone(auditEvent), { entityName: AUDIT_ENTITY })
        .execute();
      return { decision: clone(decision), duplicate: false };
    } catch (error) {
      const current = await this.getDecision(undefined, decision.id);
      if (current?.lastRequestId === requestId) {
        if (current.lastRequestFingerprint !== decision.lastRequestFingerprint) {
          throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
        }
        return { decision: current, duplicate: true };
      }
      if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
      if (current.version !== expectedVersion) {
        throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
      }
      throw error;
    }
  }

  async listAuditEvents(_installationKey, decisionId) {
    const page = await this.storage
      .entity(AUDIT_ENTITY)
      .query()
      .index('by-decision-time', { partition: [decisionId] })
      .sort(Sort.DESC)
      .limit(100)
      .getMany();
    return page.results.map((result) => clone(result.value));
  }

  async #recoverDuplicate(decisionId, requestId, requestFingerprint) {
    let current;
    try {
      current = await this.getDecision(undefined, decisionId);
    } catch {
      return undefined;
    }
    if (current?.lastRequestId !== requestId) return undefined;
    if (current.lastRequestFingerprint !== requestFingerprint) {
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
    }
    return current;
  }
}
