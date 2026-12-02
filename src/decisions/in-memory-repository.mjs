import { randomBytes } from 'node:crypto';
import { makeChange, changeKey } from '../changes/records.mjs';
import { DecisionError } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

function clone(value) {
  return structuredClone(value);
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

export class InMemoryDecisionRepository extends DecisionRepository {
  #installations = new Map();
  failNextOperation = false;
  failNextTransaction = false;
  interruptAfterMutationReservation = false;
  interruptAfterWorkLinkReservation = false;
  beforeWorkLinkTransaction = undefined;

  constructor() {
    super();
  }

  #store(installationKey) {
    if (!this.#installations.has(installationKey)) {
      this.#installations.set(installationKey, {
        decisions: new Map(),
        changes: new Map(),
        workLinks: new Map(),
        auditEvents: new Map(),
        mutations: new Map(),
      });
    }
    return this.#installations.get(installationKey);
  }

  #checkFailure() {
    if (this.failNextOperation) {
      this.failNextOperation = false;
      throw new Error('Simulated storage failure');
    }
  }

  #reserve(store, mutation) {
    const existing = store.mutations.get(mutation.id);
    if (existing) {
      assertMatchingMutation(existing, mutation);
      return existing;
    }
    store.mutations.set(mutation.id, clone(mutation));
    if (this.interruptAfterMutationReservation) {
      this.interruptAfterMutationReservation = false;
      throw new Error('Simulated interruption after mutation reservation');
    }
    return undefined;
  }

  #complete(store, decision, auditEvent, mutation, successor) {
    if (this.failNextTransaction) {
      this.failNextTransaction = false;
      throw new Error('Simulated transaction failure');
    }
    const reservation = store.mutations.get(mutation.id);
    assertMatchingMutation(reservation, mutation);
    if (reservation.state !== 'reserved') return reservation;

    const change = makeChange(decision, auditEvent, mutation, decision.version - 1, successor);
    store.changes.set(changeKey(mutation.id), {
      ...change,
      state: 'committed',
      token: randomBytes(32).toString('hex'),
    });
    store.decisions.set(decision.id, clone(decision));
    store.auditEvents.set(auditEvent.id, clone(auditEvent));
    const completed = {
      ...clone(mutation),
      state: 'completed',
      changeEvidenceVersion: 1,
      completedAt: auditEvent.occurredAt,
      resultDecision: clone(decision),
    };
    store.mutations.set(mutation.id, completed);
    return completed;
  }

  async changePage(tenant, id, token) {
    const offset = token ? Number(token.replace('change_', '')) : 0;
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid cursor');
    const all = [...this.#store(tenant).changes.entries()]
      .filter(([, v]) => v.decisionId === id && v.state === 'committed')
      .sort((a, b) => b[1].toVersion - a[1].toVersion || a[0].localeCompare(b[0]));
    const values = all.slice(offset, offset + 20).map(([key, v]) => ({ ...clone(v), id: key }));
    return {
      values,
      hasMore: offset + 20 < all.length,
      ...(offset + 20 < all.length ? { nextCursor: `change_${offset + 20}` } : {}),
    };
  }
  async getChange(tenant, id) {
    return clone(this.#store(tenant).changes.get(id));
  }
  async getAudit(tenant, id) {
    const value = this.#store(tenant).auditEvents.get(id);
    if (!value) return undefined;
    const result = clone(value);
    delete result.id;
    return result;
  }
  async #completeWorkLink(store, workLink, auditEvent, mutation, parentDecisionGuard) {
    if (this.failNextTransaction) {
      this.failNextTransaction = false;
      throw new Error('Simulated transaction failure');
    }
    const pendingHook = this.#runWorkLinkTransactionHook();
    if (pendingHook) await pendingHook;
    const reservation = store.mutations.get(mutation.id);
    assertMatchingMutation(reservation, mutation);
    if (reservation.state !== 'reserved') return reservation;

    this.#assertActiveParentDecision(store, parentDecisionGuard);

    store.workLinks.set(workLink.id, clone(workLink));
    store.auditEvents.set(auditEvent.id, clone(auditEvent));
    const completed = {
      ...clone(mutation),
      state: 'completed',
      completedAt: auditEvent.occurredAt,
      resultWorkLink: clone(workLink),
    };
    store.mutations.set(mutation.id, completed);
    return completed;
  }

  #runWorkLinkTransactionHook() {
    if (!this.beforeWorkLinkTransaction) return;
    const hook = this.beforeWorkLinkTransaction;
    this.beforeWorkLinkTransaction = undefined;
    return hook();
  }

  #assertActiveParentDecision(store, parentDecisionGuard) {
    const parentDecision = store.decisions.get(parentDecisionGuard.decisionId);
    if (!parentDecision) throw new DecisionError('NOT_FOUND', 'Decision not found.');
    if (parentDecision.deletionState === 'requested') {
      throw new DecisionError(
        'DELETION_PENDING',
        'This decision is frozen while its deletion request is under review.',
      );
    }
    if (parentDecision.version !== parentDecisionGuard.expectedVersion) {
      throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
    }
  }

  async getMutation(installationKey, id) {
    this.#checkFailure();
    const mutation = this.#store(installationKey).mutations.get(id);
    return mutation ? clone(mutation) : undefined;
  }

  async listMutations(installationKey, filters) {
    this.#checkFailure();
    const offset = filters.cursor ? Number(filters.cursor.slice('cursor_'.length)) : 0;
    const matching = [...this.#store(installationKey).mutations.values()]
      .filter((mutation) => mutation.decisionId === filters.decisionId)
      .filter((mutation) => mutation.state === filters.state)
      .sort(
        (left, right) =>
          right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id),
      );
    const values = matching.slice(offset, offset + filters.limit).map(clone);
    const nextOffset = offset + values.length;
    return {
      values,
      nextCursor: nextOffset < matching.length ? `cursor_${nextOffset}` : undefined,
    };
  }

  async createDecisionWithAudit(installationKey, decision, auditEvent, mutation) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const existing = this.#reserve(store, mutation);
    if (existing?.state === 'completed') {
      return { decision: clone(existing.resultDecision), duplicate: true };
    }
    const completed = this.#complete(store, decision, auditEvent, mutation);
    return { decision: clone(completed.resultDecision), duplicate: false };
  }

  async getDecision(installationKey, id) {
    this.#checkFailure();
    const decision = this.#store(installationKey).decisions.get(id);
    return decision ? clone(decision) : undefined;
  }

  async listDecisions(installationKey, filters) {
    this.#checkFailure();
    const offset = filters.cursor ? Number(filters.cursor.slice('cursor_'.length)) : 0;
    const matching = [...this.#store(installationKey).decisions.values()]
      .filter((decision) => !filters.status || decision.status === filters.status)
      .filter((decision) => !filters.projectKey || decision.projectKey === filters.projectKey)
      .filter(
        (decision) => !filters.ownerAccountId || decision.ownerAccountId === filters.ownerAccountId,
      )
      .sort(
        (left, right) =>
          right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id),
      );
    const values = matching.slice(offset, offset + filters.limit).map(clone);
    const nextOffset = offset + values.length;
    return {
      values,
      nextCursor: nextOffset < matching.length ? `cursor_${nextOffset}` : undefined,
    };
  }

  async updateDecisionWithAudit(
    installationKey,
    decision,
    auditEvent,
    expectedVersion,
    mutation,
    successor,
  ) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const existing = this.#reserve(store, mutation);
    if (existing?.state === 'completed') {
      return { decision: clone(existing.resultDecision), duplicate: true };
    }
    const current = store.decisions.get(decision.id);
    if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
    if (current.version !== expectedVersion) {
      throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
    }
    const completed = this.#complete(store, decision, auditEvent, mutation, successor);
    return { decision: clone(completed.resultDecision), duplicate: false };
  }

  async listAuditEvents(installationKey, decisionId, { cursor, limit = 50 } = {}) {
    this.#checkFailure();
    const offset = cursor ? Number(cursor.slice('cursor_'.length)) : 0;
    const matching = [...this.#store(installationKey).auditEvents.values()]
      .filter((event) => event.decisionId === decisionId)
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
    const values = matching.slice(offset, offset + limit).map(clone);
    const nextOffset = offset + values.length;
    return {
      values,
      nextCursor: nextOffset < matching.length ? `cursor_${nextOffset}` : undefined,
    };
  }

  async createWorkLinkWithAudit(
    installationKey,
    workLink,
    auditEvent,
    mutation,
    parentDecisionGuard,
  ) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const existingMutation = this.#reserve(store, mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }

    const existingLink = store.workLinks.get(workLink.id);
    if (existingLink?.status === 'active') {
      if (
        existingLink.creationFingerprint === mutation.fingerprint &&
        existingLink.creationActorAccountId === mutation.actorAccountId
      ) {
        const pendingHook = this.#runWorkLinkTransactionHook();
        if (pendingHook) await pendingHook;
        this.#assertActiveParentDecision(store, parentDecisionGuard);
        const completed = {
          ...clone(mutation),
          state: 'completed',
          completedAt: auditEvent.occurredAt,
          resultWorkLink: clone(existingLink),
        };
        store.mutations.set(mutation.id, completed);
        return { workLink: clone(existingLink), duplicate: true };
      }
      throw new DecisionError(
        'WORK_LINK_ALREADY_EXISTS',
        'This Jira work item is already linked to the decision.',
      );
    }
    if (existingLink?.status === 'reserved') {
      if (
        existingLink.reservationFingerprint !== mutation.fingerprint ||
        existingLink.reservationActorAccountId !== mutation.actorAccountId
      ) {
        throw new DecisionError(
          'WORK_LINK_CREATION_IN_PROGRESS',
          'This Jira work item is currently being linked. Reload and try again.',
        );
      }
    } else if (existingLink) {
      throw new DecisionError('CONFLICT', 'This work link changed. Reload it before trying again.');
    } else {
      store.workLinks.set(workLink.id, {
        ...clone(workLink),
        status: 'reserved',
        reservationMutationId: mutation.id,
        reservationFingerprint: mutation.fingerprint,
        reservationActorAccountId: mutation.actorAccountId,
        reservationVersion: 1,
      });
    }

    if (this.interruptAfterWorkLinkReservation) {
      this.interruptAfterWorkLinkReservation = false;
      throw new Error('Simulated interruption after work-link reservation');
    }

    const committedLink = {
      ...clone(workLink),
      creationFingerprint: mutation.fingerprint,
      creationActorAccountId: mutation.actorAccountId,
    };
    const ownerMutationId = existingLink?.reservationMutationId ?? mutation.id;
    const ownerMutation = store.mutations.get(ownerMutationId);
    if (!ownerMutation || ownerMutation.state !== 'reserved') {
      throw new DecisionError(
        'WORK_LINK_CREATION_IN_PROGRESS',
        'This Jira work item is currently being linked. Reload and try again.',
      );
    }
    assertMatchingMutation(ownerMutation, { ...mutation, id: ownerMutation.id });

    const completed = await this.#completeWorkLink(
      store,
      committedLink,
      auditEvent,
      mutation,
      parentDecisionGuard,
    );
    if (ownerMutationId !== mutation.id) {
      store.mutations.set(ownerMutationId, {
        ...clone(ownerMutation),
        state: 'completed',
        completedAt: auditEvent.occurredAt,
        resultWorkLink: clone(committedLink),
      });
    }
    return {
      workLink: clone(completed.resultWorkLink),
      duplicate: ownerMutationId !== mutation.id,
    };
  }

  async getWorkLink(installationKey, id) {
    this.#checkFailure();
    const link = this.#store(installationKey).workLinks.get(id);
    return link ? clone(link) : undefined;
  }

  async listWorkLinks(installationKey, filters) {
    this.#checkFailure();
    const offset = filters.cursor ? Number(filters.cursor.slice('cursor_'.length)) : 0;
    const matching = [...this.#store(installationKey).workLinks.values()]
      .filter((link) => link.decisionId === filters.decisionId)
      .filter((link) => link.status === filters.status)
      .sort(
        (left, right) =>
          right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id),
      );
    const values = matching.slice(offset, offset + filters.limit).map(clone);
    const nextOffset = offset + values.length;
    return {
      values,
      nextCursor: nextOffset < matching.length ? `cursor_${nextOffset}` : undefined,
    };
  }

  async updateWorkLinkWithAudit(
    installationKey,
    workLink,
    auditEvent,
    expectedVersion,
    mutation,
    parentDecisionGuard,
  ) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const existingMutation = this.#reserve(store, mutation);
    if (existingMutation?.state === 'completed') {
      return { workLink: clone(existingMutation.resultWorkLink), duplicate: true };
    }
    const current = store.workLinks.get(workLink.id);
    if (!current || current.status === 'reserved') {
      throw new DecisionError('WORK_LINK_NOT_FOUND', 'Decision work link not found.');
    }
    if (current.version !== expectedVersion) {
      throw new DecisionError('CONFLICT', 'This work link changed. Reload it before trying again.');
    }
    const completed = await this.#completeWorkLink(
      store,
      workLink,
      auditEvent,
      mutation,
      parentDecisionGuard,
    );
    return { workLink: clone(completed.resultWorkLink), duplicate: false };
  }
}
