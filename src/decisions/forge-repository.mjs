import { scopeStorage } from '../admission/scoped-storage.mjs';
import { randomBytes } from 'node:crypto';
import { digest } from '../changes/records.mjs';
import {
  committedValue,
  committedDecision,
  committedAudit,
  auditIdentity,
  reservation,
  claimActual,
  ownedCondition,
  validAuditIdentity,
} from './ownership.mjs';
import { readConsistency, consistencyOperation } from '../dependencies/consistency.mjs';
import { CHANGE_ENTITY, changeKey, validCommitted, validatedAudit } from '../changes/records.mjs';
import { finalizeChange } from '../changes/atomic.mjs';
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
async function executeWithConsistency(storage, tenant, transaction) {
  const revision = await readConsistency(storage, tenant);
  if (revision) {
    const op = consistencyOperation(tenant, revision, true);
    transaction.set(op.key, op.value, { entityName: op.entityName, conditions: op.conditions });
  }
  await transaction.execute();
}

export class ForgeDecisionRepository extends DecisionRepository {
  constructor({ storage = kvs, FilterClass = Filter, conditions = FilterConditions } = {}) {
    super();
    this.storage = scopeStorage(storage);
    this.FilterClass = FilterClass;
    this.conditions = conditions;
  }

  async dependencyConsistency(tenant) {
    return readConsistency(this.storage, tenant);
  }
  async getMutation(_installationKey, id) {
    return withInternalStage('storage.receipt.read', async () => {
      const receipt = entityValue(await this.storage.entity(MUTATION_ENTITY).get(id), id);
      if (receipt?.state === 'completed' && receipt.auditIdentityVersion === 2) {
        const action =
          receipt.operation === 'decision.work-link.remove'
            ? 'decision.work-link.removed'
            : 'decision.work-link.created';
        const key = auditIdentity(id, action),
          audit = await this.storage.entity(AUDIT_ENTITY).get(key);
        const link = receipt.resultWorkLink;
        if (
          !validAuditIdentity(audit, key) ||
          audit.creationToken !== receipt.creationToken ||
          audit.creationReceiptId !== id ||
          audit.workLinkId !== link?.id ||
          audit.workLinkVersion !== link.version ||
          audit.actorAccountId !== receipt.actorAccountId ||
          audit.decisionId !== receipt.decisionId ||
          audit.action !== action
        )
          throw new DecisionError(
            'IDEMPOTENCY_CONFLICT',
            'Historical audit ownership is inconsistent.',
          );
        const stableLink = { ...link };
        delete stableLink.createdAt;
        delete stableLink.updatedAt;
        const fingerprint = digest({
          event: { ...committedValue(audit), id: key, occurredAt: undefined },
          link: stableLink,
          fingerprint: receipt.fingerprint,
          actor: receipt.actorAccountId,
          operation: receipt.operation,
        });
        if (audit.creationFingerprint !== fingerprint)
          throw new DecisionError(
            'IDEMPOTENCY_CONFLICT',
            'Historical audit intent is inconsistent.',
          );
      }
      return receipt;
    });
  }

  async verifyChangeReplay(_tenant, mutation, receipt) {
    const value = await this.storage.entity(CHANGE_ENTITY).get(changeKey(mutation.id));
    if (
      receipt.changeEvidenceVersion !== undefined &&
      ![1, 2].includes(receipt.changeEvidenceVersion)
    )
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'Unsupported change evidence marker.');
    if ([1, 2].includes(receipt.changeEvidenceVersion) && !value)
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'Historical change evidence is missing.');
    if (
      value &&
      (!validCommitted(value) ||
        value.mutationId !== mutation.id ||
        value.fingerprint !== mutation.fingerprint ||
        value.actorAccountId !== mutation.actorAccountId ||
        value.operation !== mutation.operation ||
        value.decisionId !== mutation.decisionId ||
        value.toVersion !== receipt.resultDecision.version)
    )
      throw new DecisionError(
        'IDEMPOTENCY_CONFLICT',
        'Historical change evidence is inconsistent.',
      );
    if (receipt.changeEvidenceVersion === 2 && value) {
      if (typeof receipt.creationToken !== 'string' || receipt.creationToken !== value.token)
        throw new DecisionError(
          'IDEMPOTENCY_CONFLICT',
          'Historical receipt ownership is inconsistent.',
        );
      const audit = await this.storage.entity(AUDIT_ENTITY).get(value.auditId);
      validatedAudit(value, audit);
      if (
        audit?.creationToken !== value.token ||
        audit.creationReceiptId !== mutation.id ||
        audit.creationFingerprint !== value.intentDigest
      )
        throw new DecisionError('IDEMPOTENCY_CONFLICT', 'Historical ownership is inconsistent.');
    }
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
    return finalizeChange({
      storage: this.storage,
      tenant: _installationKey,
      decision,
      event: auditEvent,
      mutation,
      expectedVersion: 0,
      reserve: (m) => this.#reserveMutation(m),
      completed: (m, d, t) => this.#completedMutation(m, d, t),
    });
  }

  async getDecision(_installationKey, id) {
    return entityValue(committedDecision(await this.storage.entity(DECISION_ENTITY).get(id)), id);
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

    const page = await withInternalStage('storage.decision.register.query', () => query.getMany());
    return {
      values: page.results.flatMap((row) => {
        const value = committedDecision(row.value);
        return value ? [{ ...value, id: row.key }] : [];
      }),
      nextCursor: page.nextCursor,
    };
  }

  async updateDecisionWithAudit(
    _installationKey,
    decision,
    auditEvent,
    expectedVersion,
    mutation,
    successor,
  ) {
    return finalizeChange({
      storage: this.storage,
      tenant: _installationKey,
      decision,
      event: auditEvent,
      mutation,
      expectedVersion,
      successor,
      reserve: (m) => this.#reserveMutation(m),
      completed: (m, d, t) => this.#completedMutation(m, d, t),
    });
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
      values: page.results.flatMap((row) => {
        const value = committedAudit(row.value);
        return value ? [{ ...value, id: row.key }] : [];
      }),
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
    mutation = {
      ...mutation,
      auditIdentityVersion: 2,
      creationToken: randomBytes(32).toString('hex'),
    };
    const existingMutation = await this.#reserveMutation(mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }
    if (existingMutation) {
      this.#validateAuditReceipt(existingMutation, mutation);
      mutation = existingMutation;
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
      createdAt: owningMutation.createdAt,
      updatedAt: owningMutation.createdAt,
      creationFingerprint: mutation.fingerprint,
      creationActorAccountId: mutation.actorAccountId,
    };
    try {
      const auditOwner = await this.#claimAudit(auditEvent, owningMutation, committedLink);
      auditEvent = auditOwner.event;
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
        .set(
          auditEvent.id,
          { ...storedEntityValue(auditEvent), ...auditOwner.marker, creationState: 'committed' },
          { entityName: AUDIT_ENTITY, conditions: ownedCondition(auditOwner.marker) },
        )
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
            this.#completedWorkLinkMutation(mutation, committedLink, auditEvent.occurredAt, true),
          ),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        );
      }
      await executeWithConsistency(this.storage, _installationKey, transaction);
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
    mutation = {
      ...mutation,
      auditIdentityVersion: 2,
      creationToken: randomBytes(32).toString('hex'),
    };
    const existingMutation = await this.#reserveMutation(mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }
    if (existingMutation) {
      this.#validateAuditReceipt(existingMutation, mutation);
      mutation = existingMutation;
    }

    const expectedStatus = workLink.status === 'removed' ? 'active' : 'removed';
    const linkCondition = new this.FilterClass()
      .and('version', this.conditions.equalTo(expectedVersion))
      .and('status', this.conditions.equalTo(expectedStatus));
    try {
      const auditOwner = await this.#claimAudit(auditEvent, existingMutation ?? mutation, workLink);
      auditEvent = auditOwner.event;
      const transaction = this.storage
        .transact()
        .check(parentDecisionGuard.decisionId, {
          entityName: DECISION_ENTITY,
          conditions: this.#activeDecisionCondition(parentDecisionGuard),
        })
        .set(workLink.id, storedEntityValue(workLink), {
          entityName: WORK_LINK_ENTITY,
          conditions: linkCondition,
        })
        .set(
          auditEvent.id,
          { ...storedEntityValue(auditEvent), ...auditOwner.marker, creationState: 'committed' },
          { entityName: AUDIT_ENTITY, conditions: ownedCondition(auditOwner.marker) },
        )
        .set(
          mutation.id,
          storedEntityValue(
            this.#completedWorkLinkMutation(mutation, workLink, auditEvent.occurredAt),
          ),
          {
            entityName: MUTATION_ENTITY,
            conditions: this.#reservationCondition(mutation),
          },
        );
      await executeWithConsistency(this.storage, _installationKey, transaction);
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

  #validateAuditReceipt(actual, expected) {
    const keys = [
      'id',
      'fingerprint',
      'actorAccountId',
      'operation',
      'decisionId',
      'state',
      'createdAt',
      'auditIdentityVersion',
      'creationToken',
    ];
    if (
      actual.state !== 'reserved' ||
      actual.auditIdentityVersion !== 2 ||
      typeof actual.creationToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(actual.creationToken) ||
      Object.keys(actual).sort().join() !== keys.sort().join() ||
      !Number.isFinite(Date.parse(actual.createdAt)) ||
      new Date(actual.createdAt).toISOString() !== actual.createdAt
    )
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This interrupted audit requires review.');
    assertMatchingMutation(actual, expected);
  }

  async #claimAudit(event, mutation, link) {
    const normalized = {
      ...event,
      id: auditIdentity(mutation.id, event.action),
      occurredAt: mutation.createdAt,
    };
    const stableLink = { ...link };
    delete stableLink.createdAt;
    delete stableLink.updatedAt;
    const fingerprint = digest({
      event: { ...normalized, occurredAt: undefined },
      link: stableLink,
      fingerprint: mutation.fingerprint,
      actor: mutation.actorAccountId,
      operation: mutation.operation,
    });
    this.#validateAuditReceipt(mutation, mutation);
    const marker = reservation(mutation, fingerprint, mutation.creationToken);
    // A committed or malformed value can never be treated as a fresh creation target.
    await claimActual(this.storage, AUDIT_ENTITY, normalized.id, marker);
    return { event: normalized, marker };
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
    this.#validateAuditReceipt(owningMutation, { ...mutation, id: owningMutation.id });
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
          storedEntityValue(this.#completedWorkLinkMutation(mutation, workLink, completedAt, true)),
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
    let filter = new this.FilterClass()
      .and('state', this.conditions.equalTo('reserved'))
      .and('fingerprint', this.conditions.equalTo(mutation.fingerprint))
      .and('actorAccountId', this.conditions.equalTo(mutation.actorAccountId))
      .and('operation', this.conditions.equalTo(mutation.operation))
      .and('decisionId', this.conditions.equalTo(mutation.decisionId));
    if (mutation.auditIdentityVersion === 2)
      filter = filter
        .and('auditIdentityVersion', this.conditions.equalTo(2))
        .and('creationToken', this.conditions.equalTo(mutation.creationToken));
    return filter;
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

  #completedWorkLinkMutation(mutation, workLink, completedAt, receiptOnly = false) {
    return {
      ...clone(mutation),
      state: 'completed',
      completedAt,
      resultWorkLink: clone(workLink),
      ...(receiptOnly && mutation.auditIdentityVersion === 2 ? { auditIdentityVersion: 0 } : {}),
    };
  }
}
