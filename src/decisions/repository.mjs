import { DecisionError } from './errors.mjs';

export class StorageUnavailableRepository {
  async createDecisionWithAudit() {
    this.#unavailable();
  }

  async getDecision() {
    this.#unavailable();
  }

  async listDecisions() {
    this.#unavailable();
  }

  async updateDecisionWithAudit() {
    this.#unavailable();
  }

  async listAuditEvents() {
    this.#unavailable();
  }

  #unavailable() {
    throw new DecisionError(
      'STORAGE_UNAVAILABLE',
      'Decision storage is not enabled while the zero-cost billing gate is unresolved.',
    );
  }
}
