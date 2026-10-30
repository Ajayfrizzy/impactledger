import { Filter, FilterConditions, Sort, kvs } from '@forge/kvs';

import { DecisionError, withInternalStage } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

export const DECISION_ENTITY = 'impactledger-decision';
export const AUDIT_ENTITY = 'impactledger-audit-event';
export const MUTATION_ENTITY = 'impactledger-mutation';
export const WORK_LINK_ENTITY = 'impactledger-work-link';

function clone(value) {
  return structuredClone(value);
}

function entityValue(result, key) {
  if (result === undefined) return undefined;
  const value = clone(
    typeof result === 'object' && result !== null && Object.hasOwn(result, 'value')
      ? result.value
      : result,
  );
  return { ...value, id: key };
}

function queryEntityValue(result) {
  return entityValue(result, result.key);
}

function storedEntityValue(record) {
  const value = clone(record);
  // The Custom Entity key is the record identifier. `id` is intentionally not
  // declared as a duplicated schema attribute, so it must not be written in
  // the entity value. Reads reconstruct it from the trusted storage key.
  delete value.id;
  return value;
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
    return withInternalStage('storage.receipt.read', async () =>
      entityValue(await this.storage.entity(MUTATION_ENTITY).get(id), id),
    );
  }

  async listMutations(_installationKey, filters) {
    let query = this.storage
      .entity(MUTATION_ENTITY)
      .query()
      .index('by-decision-state-created', {
        partition: [filters.decisionId, filters.state],
      })
      .sort(Sort.DESC)
      .limit(filters.limit);
    if (filters.cursor) query = query.cursor(filters.cursor);
    const page = await query.getMany();
    return {
      values: page.results.map(queryEntityValue),
      nextCursor: page.nextCursor,
    };
  }

  async createDecisionWithAudit(_installationKey, decision, auditEvent, mutation) {
    const existing = await this.#reserveMutation(mutation);
    if (existing?.state === 'completed') {
      return { decision: clone(existing.resultDecision), duplicate: true };
    }

    try {
      await this.storage
        .transact()
        .set(decision.id, storedEntityValue(decision), { entityName: DECISION_ENTITY })
        .set(auditEvent.id, storedEntityValue(auditEvent), { entityName: AUDIT_ENTITY })
        .set(
          mutation.id,
          storedEntityValue(this.#completedMutation(mutation, decision, auditEvent.occurredAt)),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        )
        .execute();
      return { decision: clone(decision), duplicate: false };
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return { decision: clone(completed.resultDecision), duplicate: true };
      throw await withInternalStage('storage.decision.create.transaction', async () => {
        throw error;
      });
    }
  }

  async getDecision(_installationKey, id) {
    return entityValue(await this.storage.entity(DECISION_ENTITY).get(id), id);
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
      values: page.results.map(queryEntityValue),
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
        .set(decision.id, storedEntityValue(decision), {
          entityName: DECISION_ENTITY,
          conditions: versionCondition,
        })
        .set(auditEvent.id, storedEntityValue(auditEvent), { entityName: AUDIT_ENTITY })
        .set(
          mutation.id,
          storedEntityValue(this.#completedMutation(mutation, decision, auditEvent.occurredAt)),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        )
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
      values: page.results.map(queryEntityValue),
      nextCursor: page.nextCursor,
    };
  }

  async createWorkLinkWithAudit(
    _installationKey,
    workLink,
    auditEvent,
    mutation,
    parentDecisionGuard,
  ) {
    const existingMutation = await this.#reserveMutation(mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }

    const reservation = await this.#reserveWorkLink(workLink, mutation);
    if (this.#isEquivalentCommittedLink(reservation, mutation)) {
      const recovered = await this.#completeEquivalentWorkLinkMutation(
        reservation,
        mutation,
        auditEvent.occurredAt,
        parentDecisionGuard,
      );
      return { workLink: clone(recovered.resultWorkLink), duplicate: true };
    }
    const owningMutation =
      reservation.reservationMutationId === mutation.id
        ? mutation
        : await this.#requireEquivalentReservedMutation(reservation, mutation);
    const committedLink = {
      ...clone(workLink),
      creationFingerprint: mutation.fingerprint,
      creationActorAccountId: mutation.actorAccountId,
    };
    try {
      let transaction = this.storage
        .transact()
        .check(parentDecisionGuard.decisionId, {
          entityName: DECISION_ENTITY,
          conditions: this.#activeDecisionCondition(parentDecisionGuard),
        })
        .set(workLink.id, storedEntityValue(committedLink), {
          entityName: WORK_LINK_ENTITY,
          conditions: this.#workLinkReservationCondition(mutation),
        })
        .set(auditEvent.id, storedEntityValue(auditEvent), { entityName: AUDIT_ENTITY })
        .set(
          owningMutation.id,
          storedEntityValue(
            this.#completedWorkLinkMutation(owningMutation, committedLink, auditEvent.occurredAt),
          ),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(owningMutation),
          },
        );
      if (owningMutation.id !== mutation.id) {
        transaction = transaction.set(
          mutation.id,
          storedEntityValue(
            this.#completedWorkLinkMutation(mutation, committedLink, auditEvent.occurredAt),
          ),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        );
      }
      await transaction.execute();
      return { workLink: clone(committedLink), duplicate: owningMutation.id !== mutation.id };
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return { workLink: clone(completed.resultWorkLink), duplicate: true };
      await this.#assertCurrentDecisionGuard(parentDecisionGuard);
      const current = await this.getWorkLink(undefined, workLink.id);
      if (this.#isEquivalentCommittedLink(current, mutation)) {
        const recovered = await this.#completeEquivalentWorkLinkMutation(
          current,
          mutation,
          auditEvent.occurredAt,
          parentDecisionGuard,
        );
        return { workLink: clone(recovered.resultWorkLink), duplicate: true };
      }
      if (current?.status === 'active') {
        throw new DecisionError(
          'WORK_LINK_ALREADY_EXISTS',
          'This Jira work item is already linked to the decision.',
        );
      }
      throw error;
    }
  }

  async getWorkLink(_installationKey, id) {
    return entityValue(await this.storage.entity(WORK_LINK_ENTITY).get(id), id);
  }

  async listWorkLinks(_installationKey, filters) {
    let query = this.storage
      .entity(WORK_LINK_ENTITY)
      .query()
      .index('by-decision-status-updated', {
        partition: [filters.decisionId, filters.status],
      })
      .sort(Sort.DESC)
      .limit(filters.limit);
    if (filters.cursor) query = query.cursor(filters.cursor);
    const page = await query.getMany();
    return {
      values: page.results.map(queryEntityValue),
      nextCursor: page.nextCursor,
    };
  }

  async updateWorkLinkWithAudit(
    _installationKey,
    workLink,
    auditEvent,
    expectedVersion,
    mutation,
    parentDecisionGuard,
  ) {
    const existingMutation = await this.#reserveMutation(mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }

    const expectedStatus = workLink.status === 'removed' ? 'active' : 'removed';
    const linkCondition = new this.FilterClass()
      .and('version', this.conditions.equalTo(expectedVersion))
      .and('status', this.conditions.equalTo(expectedStatus));
    try {
      await this.storage
        .transact()
        .check(parentDecisionGuard.decisionId, {
          entityName: DECISION_ENTITY,
          conditions: this.#activeDecisionCondition(parentDecisionGuard),
        })
        .set(workLink.id, storedEntityValue(workLink), {
          entityName: WORK_LINK_ENTITY,
          conditions: linkCondition,
        })
        .set(auditEvent.id, storedEntityValue(auditEvent), { entityName: AUDIT_ENTITY })
        .set(
          mutation.id,
          storedEntityValue(
            this.#completedWorkLinkMutation(mutation, workLink, auditEvent.occurredAt),
          ),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        )
        .execute();
      return { workLink: clone(workLink), duplicate: false };
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return { workLink: clone(completed.resultWorkLink), duplicate: true };
      await this.#assertCurrentDecisionGuard(parentDecisionGuard);
      const current = await this.getWorkLink(undefined, workLink.id);
      if (!current || current.status === 'reserved') {
        throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link not found.');
      }
      if (current.version !== expectedVersion || current.status !== expectedStatus) {
        throw new DecisionError(
          'CONFLICT',
          'This work link changed. Reload it before trying again.',
        );
      }
      throw error;
    }
  }

  async #reserveMutation(mutation) {
    try {
      await this.storage
        .entity(MUTATION_ENTITY)
        .set(mutation.id, storedEntityValue(mutation), { keyPolicy: 'FAIL_IF_EXISTS' });
      return undefined;
    } catch (error) {
      const existing = await this.getMutation(undefined, mutation.id);
      if (!existing) {
        return withInternalStage('storage.mutation.reserve', async () => {
          throw error;
        });
      }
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

  async #reserveWorkLink(workLink, mutation) {
    const reservation = {
      ...clone(workLink),
      status: 'reserved',
      reservationMutationId: mutation.id,
      reservationFingerprint: mutation.fingerprint,
      reservationActorAccountId: mutation.actorAccountId,
      reservationVersion: 1,
    };
    try {
      await this.storage.entity(WORK_LINK_ENTITY).set(workLink.id, storedEntityValue(reservation), {
        keyPolicy: 'FAIL_IF_EXISTS',
      });
      return reservation;
    } catch (error) {
      const existing = await this.getWorkLink(undefined, workLink.id);
      if (!existing) throw error;
      if (this.#isEquivalentCommittedLink(existing, mutation)) {
        return existing;
      }
      if (existing.status === 'active') {
        throw new DecisionError(
          'WORK_LINK_ALREADY_EXISTS',
          'This Jira work item is already linked to the decision.',
        );
      }
      if (
        existing.status !== 'reserved' ||
        existing.reservationFingerprint !== mutation.fingerprint ||
        existing.reservationActorAccountId !== mutation.actorAccountId
      ) {
        throw new DecisionError(
          'WORK_LINK_CREATION_IN_PROGRESS',
          'This Jira work item is currently being linked. Reload and try again.',
        );
      }
      return existing;
    }
  }

  async #requireEquivalentReservedMutation(reservation, mutation) {
    const owningMutation = await this.getMutation(undefined, reservation.reservationMutationId);
    if (!owningMutation || owningMutation.state !== 'reserved') {
      throw new DecisionError(
        'WORK_LINK_CREATION_IN_PROGRESS',
        'This Jira work item is currently being linked. Reload and try again.',
      );
    }
    assertMatchingMutation(owningMutation, {
      ...mutation,
      id: owningMutation.id,
    });
    return owningMutation;
  }

  #isEquivalentCommittedLink(link, mutation) {
    return (
      link?.status === 'active' &&
      link.creationFingerprint === mutation.fingerprint &&
      link.creationActorAccountId === mutation.actorAccountId
    );
  }

  async #completeEquivalentWorkLinkMutation(workLink, mutation, completedAt, parentDecisionGuard) {
    const condition = new this.FilterClass()
      .and('status', this.conditions.equalTo('active'))
      .and('version', this.conditions.equalTo(workLink.version))
      .and('creationFingerprint', this.conditions.equalTo(mutation.fingerprint))
      .and('creationActorAccountId', this.conditions.equalTo(mutation.actorAccountId));
    try {
      await this.storage
        .transact()
        .check(parentDecisionGuard.decisionId, {
          entityName: DECISION_ENTITY,
          conditions: this.#activeDecisionCondition(parentDecisionGuard),
        })
        .check(workLink.id, { entityName: WORK_LINK_ENTITY, conditions: condition })
        .set(
          mutation.id,
          storedEntityValue(this.#completedWorkLinkMutation(mutation, workLink, completedAt)),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        )
        .execute();
    } catch (error) {
      const completed = await this.#recoverCompletedMutation(mutation);
      if (completed) return completed;
      await this.#assertCurrentDecisionGuard(parentDecisionGuard);
      throw error;
    }
    return this.getMutation(undefined, mutation.id);
  }

  #reservationCondition(mutation) {
    return new this.FilterClass()
      .and('state', this.conditions.equalTo('reserved'))
      .and('fingerprint', this.conditions.equalTo(mutation.fingerprint));
  }

  #workLinkReservationCondition(mutation) {
    return new this.FilterClass()
      .and('status', this.conditions.equalTo('reserved'))
      .and('reservationFingerprint', this.conditions.equalTo(mutation.fingerprint))
      .and('reservationActorAccountId', this.conditions.equalTo(mutation.actorAccountId));
  }

  #activeDecisionCondition({ expectedVersion }) {
    // `check` makes the parent an atomic participant without rewriting it.
    // The version orders this mutation against every decision mutation, while
    // notExists supports both legacy records and cancelled deletion requests.
    return new this.FilterClass()
      .and('version', this.conditions.equalTo(expectedVersion))
      .and('deletionState', this.conditions.notExists());
  }

  async #assertCurrentDecisionGuard({ decisionId, expectedVersion }) {
    const current = await this.getDecision(undefined, decisionId);
    if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
    if (current.deletionState === 'requested') {
      throw new DecisionError(
        'DELETION_PENDING',
        'This decision is frozen while its deletion request is under review.',
      );
    }
    if (current.version !== expectedVersion) {
      throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
    }
  }

  #completedMutation(mutation, decision, completedAt) {
    return {
      ...clone(mutation),
      state: 'completed',
      completedAt,
      resultDecision: clone(decision),
    };
  }

  #completedWorkLinkMutation(mutation, workLink, completedAt) {
    return {
      ...clone(mutation),
      state: 'completed',
      completedAt,
      resultWorkLink: clone(workLink),
    };
  }
}
