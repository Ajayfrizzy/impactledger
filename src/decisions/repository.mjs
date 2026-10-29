import { DecisionError } from './errors.mjs';
import { DecisionRepository } from './repository-contract.mjs';

export class StorageUnavailableRepository extends DecisionRepository {
  constructor() {
    super();
  }
  async createDecisionWithAudit() {
    this.#unavailable();
  }

  async getDecision() {
    this.#unavailable();
  }

  async listDecisions() {
    this.#unavailable();
  }

  async getMutation() {
    this.#unavailable();
  }

  async updateDecisionWithAudit() {
    this.#unavailable();
  }

  async listAuditEvents() {
    this.#unavailable();
  }

  async createWorkLinkWithAudit() {
    this.#unavailable();
  }

  async getWorkLink() {
    this.#unavailable();
  }

  async listWorkLinks() {
    this.#unavailable();
  }

  async updateWorkLinkWithAudit() {
    this.#unavailable();
  }

  #unavailable() {
    throw new DecisionError(
      'STORAGE_UNAVAILABLE',
      'Decision storage is not enabled while the zero-cost billing gate is unresolved.',
    );
  }
}
