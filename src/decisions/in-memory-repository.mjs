import { DecisionError } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

function clone(value) {
  return structuredClone(value);
}

export class InMemoryDecisionRepository extends DecisionRepository {
  #installations = new Map();
  failNextOperation = false;

  constructor() {
    super();
  }

  #store(installationKey) {
    if (!this.#installations.has(installationKey)) {
      this.#installations.set(installationKey, {
        decisions: new Map(),
        auditEvents: new Map(),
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

  async createDecisionWithAudit(installationKey, decision, auditEvent) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const existing = store.decisions.get(decision.id);
    if (existing) {
      if (existing.lastRequestFingerprint !== decision.lastRequestFingerprint) {
        throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
      }
      return { decision: clone(existing), duplicate: true };
    }

    store.decisions.set(decision.id, clone(decision));
    store.auditEvents.set(auditEvent.id, clone(auditEvent));
    return { decision: clone(decision), duplicate: false };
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
      .filter((decision) => !filters.ownerAccountId || decision.ownerAccountId === filters.ownerAccountId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id));
    const values = matching.slice(offset, offset + filters.limit).map(clone);
    const nextOffset = offset + values.length;

    return {
      values,
      nextCursor: nextOffset < matching.length ? `cursor_${nextOffset}` : undefined,
    };
  }

  async updateDecisionWithAudit(installationKey, decision, auditEvent, expectedVersion, requestId) {
    this.#checkFailure();
    const store = this.#store(installationKey);
    const current = store.decisions.get(decision.id);
    if (!current) {
      throw new DecisionError('NOT_FOUND', 'Decision not found.');
    }
    if (current.lastRequestId === requestId) {
      if (current.lastRequestFingerprint !== decision.lastRequestFingerprint) {
        throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
      }
      return { decision: clone(current), duplicate: true };
    }
    if (current.version !== expectedVersion) {
      throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
    }

    store.decisions.set(decision.id, clone(decision));
    store.auditEvents.set(auditEvent.id, clone(auditEvent));
    return { decision: clone(decision), duplicate: false };
  }

  async listAuditEvents(installationKey, decisionId) {
    this.#checkFailure();
    return [...this.#store(installationKey).auditEvents.values()]
      .filter((event) => event.decisionId === decisionId)
      .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
      .map(clone);
  }
}
