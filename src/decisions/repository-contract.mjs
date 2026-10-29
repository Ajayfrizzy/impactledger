/**
 * Storage boundary for decision records and their audit trail.
 *
 * Forge and local tests use the same contract. Implementations must isolate
 * installations, atomically persist each decision mutation with its audit
 * event, and enforce optimistic concurrency in updateDecisionWithAudit.
 * Work-link writes must also evaluate their parentDecisionGuard in the same
 * transaction as link, audit, and receipt writes so a deletion freeze cannot
 * race the earlier service-level authorization read.
 */
export class DecisionRepository {
  async createDecisionWithAudit() {
    throw new Error('DecisionRepository.createDecisionWithAudit is not implemented.');
  }

  async getDecision() {
    throw new Error('DecisionRepository.getDecision is not implemented.');
  }

  async listDecisions() {
    throw new Error('DecisionRepository.listDecisions is not implemented.');
  }

  async getMutation() {
    throw new Error('DecisionRepository.getMutation is not implemented.');
  }

  async listMutations() {
    throw new Error('DecisionRepository.listMutations is not implemented.');
  }

  async updateDecisionWithAudit() {
    throw new Error('DecisionRepository.updateDecisionWithAudit is not implemented.');
  }

  async listAuditEvents() {
    throw new Error('DecisionRepository.listAuditEvents is not implemented.');
  }

  async createWorkLinkWithAudit() {
    throw new Error('DecisionRepository.createWorkLinkWithAudit is not implemented.');
  }

  async getWorkLink() {
    throw new Error('DecisionRepository.getWorkLink is not implemented.');
  }

  async listWorkLinks() {
    throw new Error('DecisionRepository.listWorkLinks is not implemented.');
  }

  async updateWorkLinkWithAudit() {
    throw new Error('DecisionRepository.updateWorkLinkWithAudit is not implemented.');
  }
}
