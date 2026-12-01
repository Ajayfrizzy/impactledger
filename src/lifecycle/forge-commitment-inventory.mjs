import { scopeStorage } from '../admission/scoped-storage.mjs';
import { PROPOSAL } from '../negotiation/schema.mjs';
import {
  CASE,
  AUDIT as CASE_AUDIT,
  RECEIPT as CASE_RECEIPT,
  MEMBERSHIP,
} from '../cases/schema.mjs';
import { kvs, Sort } from '@forge/kvs';
import { decisionId, pageLimit, cursor } from '../decisions/validation.mjs';
import { commitmentId } from '../commitments/validation.mjs';
import {
  COMMITMENT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  PARTICIPANT_ENTITY,
} from '../commitments/schema.mjs';
import { inventoryFailure, object } from './inventory-validation.mjs';

// Internal administrative candidate surface only. Never use public committed-only filters here.
export class ForgeCommitmentInventory {
  constructor({ storage = kvs } = {}) {
    this.storage = scopeStorage(storage);
  }
  async page(entity, index, partition, options) {
    try {
      if (
        options !== undefined &&
        (!object(options) || Object.keys(options).some((k) => !['limit', 'cursor'].includes(k)))
      )
        throw inventoryFailure();
      const limit = pageLimit(options?.limit === undefined ? 25 : options.limit);
      const token = cursor(options?.cursor);
      let query = this.storage
        .entity(entity)
        .query()
        .index(index, { partition })
        .sort(Sort.DESC)
        .limit(limit);
      if (token !== undefined) query = query.cursor(token);
      const page = await query.getMany();
      if (!page || !Array.isArray(page.results) || page.results.length > limit)
        throw inventoryFailure();
      cursor(page.nextCursor);
      return {
        values: page.results,
        ...(page.nextCursor !== undefined ? { nextCursor: page.nextCursor } : {}),
      };
    } catch {
      throw inventoryFailure();
    }
  }
  listDecisionCommitmentCandidates(_installation, id, options) {
    return this.page(COMMITMENT_ENTITY, 'by-decision-updated', [decisionId(id)], options);
  }
  listDecisionCommitmentAuditCandidates(_installation, id, options) {
    return this.page(AUDIT_ENTITY, 'by-decision-time', [decisionId(id)], options);
  }
  listDecisionCommitmentReceiptCandidates(_installation, id, state, options) {
    if (!['reserved', 'completed'].includes(state)) throw inventoryFailure();
    return this.page(
      MUTATION_ENTITY,
      'by-decision-state-created',
      [decisionId(id), state],
      options,
    );
  }
  listCommitmentParticipantCandidates(_installation, id, options) {
    return this.page(PARTICIPANT_ENTITY, 'by-commitment-updated', [commitmentId(id)], options);
  }
  listDecisionCaseCandidates(_installation, id, options) {
    return this.page(CASE, 'by-decision-updated', [decisionId(id)], options);
  }
  listDecisionCaseAuditCandidates(_installation, id, options) {
    return this.page(CASE_AUDIT, 'by-decision-time', [decisionId(id)], options);
  }
  listDecisionCaseReceiptCandidates(_installation, id, state, options) {
    if (!['reserved', 'completed'].includes(state)) throw inventoryFailure();
    return this.page(CASE_RECEIPT, 'by-decision-state-created', [decisionId(id), state], options);
  }
  listDecisionCaseMembershipCandidates(_installation, id, options) {
    return this.page(MEMBERSHIP, 'by-decision-created', [decisionId(id)], options);
  }
  listDecisionProposalCandidates(_installation, id, options) {
    return this.page(PROPOSAL, 'by-decision-created', [decisionId(id)], options);
  }
}
