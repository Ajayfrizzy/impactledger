import { Filter, FilterConditions, Sort, kvs } from '@forge/kvs';

import { DecisionError } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

export const DECISION_ENTITY = 'impactledger-decision';
export const AUDIT_ENTITY = 'impactledger-audit-event';
export const MUTATION_ENTITY = 'impactledger-mutation';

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

function assertMatchingMutation(existing, mutation) {
  if (
    existing.fingerprint !== mutation.fingerprint ||
    existing.actorAccountId !== mutation.actorAccountId ||
    existing.operation !== mutation.operation ||
    existing.decisionId !== mutation.decisionId
  ) {
    throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
  }
}

/**
 * Forge adapter. Forge namespaces all operations by app installation, so the
 * installation key used by local tests is intentionally ignored here.
 */
export class ForgeDecisionRepository extends DecisionRepository {
  constructor({ storage = kvs, FilterClass = Filter, conditions = FilterConditions } = {}) {
    super();
    this.storage = storage;
    this.FilterClass = FilterClass;
    this.conditions = conditions;
  }

  async getMutation(_installationKey, id) {
    return entityValue(await this.storage.entity(MUTATION_ENTITY).get(id));
  }

  async createDecisionWithAudit(_installationKey, decision, auditEvent, mutation) {
    const existing = await this.#reserveMutation(mutation);
    if (existing?.state === 'completed') {
      return { decision: clone(existing.resultDecision), duplicate: true };
    }

    try {
      await this.storage
        .transact()
        .set(decision.id, clone(decision), { entityName: DECISION_ENTITY })
        .set(auditEvent.id, clone(auditEvent), { entityName: AUDIT_ENTITY })
        .set(mutation.id, this.#completedMutation(mutation, decision, auditEvent.occurredAt), {
          entityName: MUTATION_ENTITY,
          conditions: this.#reservationCondition(mutation),
        })
        .execute();
      return { decision: clone(decision), duplicate: false };
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return { decision: clone(completed.resultDecision), duplicate: true };
      throw error;
    }
  }

  async getDecision(_installationKey, id) {
    return entityValue(await this.storage.entity(DECISION_ENTITY).get(id));
  }

  async listDecisions(_installationKey, filters) {
    const indexed = filters.status
      ? { name: 'by-status-updated', partition: [filters.status], consumed: ['status'] }
      : filters.projectKey
        ? { name: 'by-project-updated', partition: [filters.projectKey], consumed: ['projectKey'] }
        : filters.ownerAccountId
          ? {
              name: 'by-owner-updated',
              partition: [filters.ownerAccountId],
              consumed: ['ownerAccountId'],
            }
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

  async updateDecisionWithAudit(_installationKey, decision, auditEvent, expectedVersion, mutation) {
    const existing = await this.#reserveMutation(mutation);
    if (existing?.state === 'completed') {
      return { decision: clone(existing.resultDecision), duplicate: true };
    }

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
        .set(mutation.id, this.#completedMutation(mutation, decision, auditEvent.occurredAt), {
          entityName: MUTATION_ENTITY,
          conditions: this.#reservationCondition(mutation),
        })
        .execute();
      return { decision: clone(decision), duplicate: false };
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return { decision: clone(completed.resultDecision), duplicate: true };
      const current = await this.getDecision(undefined, decision.id);
      if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
      if (current.version !== expectedVersion) {
        throw new DecisionError(
          'CONFLICT',
          'This decision changed. Reload it before trying again.',
        );
      }
      throw error;
    }
  }

  async listAuditEvents(_installationKey, decisionId, { cursor, limit = 50 } = {}) {
    let query = this.storage
      .entity(AUDIT_ENTITY)
      .query()
      .index('by-decision-time', { partition: [decisionId] })
      .sort(Sort.DESC)
      .limit(limit);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    return {
      values: page.results.map((result) => clone(result.value)),
      nextCursor: page.nextCursor,
    };
  }

  async #reserveMutation(mutation) {
    try {
      await this.storage.entity(MUTATION_ENTITY).set(mutation.id, clone(mutation), {
        keyPolicy: 'FAIL_IF_EXISTS',
      });
      return undefined;
    } catch (error) {
      const existing = await this.getMutation(undefined, mutation.id);
      if (!existing) throw error;
      assertMatchingMutation(existing, mutation);
      return existing;
    }
  }

  async #recoverCompletedMutation(mutation) {
    const existing = await this.getMutation(undefined, mutation.id);
    if (!existing) return undefined;
    assertMatchingMutation(existing, mutation);
    return existing.state === 'completed' ? existing : undefined;
  }

  #reservationCondition(mutation) {
    return new this.FilterClass()
      .and('state', this.conditions.equalTo('reserved'))
      .and('fingerprint', this.conditions.equalTo(mutation.fingerprint));
  }

  #completedMutation(mutation, decision, completedAt) {
    return {
      ...clone(mutation),
      state: 'completed',
      completedAt,
      resultDecision: clone(decision),
    };
  }
}
