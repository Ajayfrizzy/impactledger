// Forge supplies the installation namespace; local implementations must model the same isolation.
// Creation includes its participant, one event and receipt completion in the parent-guarded transaction.
export class CommitmentRepository {
  // Pure preflight must validate the complete transaction before reserving a receipt.
  prepareCreate() {
    throw new Error('prepareCreate not implemented');
  }
  async getCommitment() {
    throw new Error('getCommitment not implemented');
  }
  async getParticipant() {
    throw new Error('getParticipant not implemented');
  }
  async getReceipt() {
    throw new Error('getReceipt not implemented');
  }
  async reserveReceipt() {
    throw new Error('reserveReceipt not implemented');
  }
  async claimTargets() {
    throw new Error('claimTargets not implemented');
  }
  async createWithAudit() {
    throw new Error('createWithAudit not implemented');
  }
  async listCommitments() {
    throw new Error('listCommitments not implemented');
  }
  async listMyCommitments() {
    throw new Error('listMyCommitments not implemented');
  }
  async listAudit() {
    throw new Error('listAudit not implemented');
  }
  async listParticipants() {
    throw new Error('listParticipants not implemented');
  }
}
