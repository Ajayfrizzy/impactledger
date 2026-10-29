import { invoke } from '@forge/bridge';

import type {
  AuditPage,
  DecisionDetail,
  DecisionFilters,
  DecisionPage,
  DecisionStatus,
  MutationResult,
  ResolverError,
  ResolverResult,
} from './types';

export class DecisionApiError extends Error {
  code: string;
  fieldErrors?: Record<string, string>;

  constructor(error: ResolverError) {
    super(error.message);
    this.name = 'DecisionApiError';
    this.code = error.code;
    this.fieldErrors = error.fieldErrors;
  }
}

async function call<T>(resolver: string, payload: Record<string, unknown>): Promise<T> {
  const result = await invoke<ResolverResult<T>>(resolver, payload);
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new DecisionApiError({
      code: 'INVALID_RESPONSE',
      message: 'ImpactLedger received an unexpected service response.',
    });
  }
  if (!result.ok) {
    throw new DecisionApiError(result.error);
  }
  return result.data;
}

export const decisionApi = {
  list(filters: DecisionFilters, cursor?: string) {
    return call<DecisionPage>('listDecisions', {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.projectKey ? { projectKey: filters.projectKey } : {}),
      ...(filters.ownedByMe ? { ownedByMe: true } : {}),
      ...(cursor ? { cursor } : {}),
      limit: 20,
    });
  },

  get(decisionId: string) {
    return call<DecisionDetail>('getDecision', { decisionId });
  },

  audit(decisionId: string, cursor: string) {
    return call<AuditPage>('listDecisionAudit', { decisionId, cursor, limit: 50 });
  },

  create(input: {
    title: string;
    description: string;
    rationale: string;
    projectKey?: string;
    clientRequestId: string;
  }) {
    return call<MutationResult>('createDecision', input);
  },

  update(input: {
    decisionId: string;
    expectedVersion: number;
    patch: {
      title?: string;
      description?: string;
      rationale?: string;
      projectKey?: string;
    };
    clientRequestId: string;
  }) {
    return call<MutationResult>('updateDecision', input);
  },

  transition(input: {
    decisionId: string;
    expectedVersion: number;
    status: DecisionStatus;
    successorDecisionId?: string;
    clientRequestId: string;
  }) {
    return call<MutationResult>('transitionDecision', input);
  },

  requestDeletion(input: { decisionId: string; expectedVersion: number; clientRequestId: string }) {
    return call<MutationResult>('requestDecisionDeletion', input);
  },

  cancelDeletion(input: { decisionId: string; expectedVersion: number; clientRequestId: string }) {
    return call<MutationResult>('cancelDecisionDeletion', input);
  },
};
