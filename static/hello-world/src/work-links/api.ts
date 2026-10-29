import { invoke } from '@forge/bridge';

import { DecisionApiError } from '../decisions/api';
import type { ResolverResult } from '../decisions/types';
import type {
  RelationshipIntent,
  RelationshipEvidencePage,
  WorkLinkMutationResult,
  WorkLinkPage,
  WorkLinkView,
} from './types';

async function call<T>(resolver: string, payload: Record<string, unknown>): Promise<T> {
  const result = await invoke<ResolverResult<T>>(resolver, payload);
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new DecisionApiError({
      code: 'INVALID_RESPONSE',
      message: 'ImpactLedger received an unexpected service response.',
    });
  }
  if (!result.ok) throw new DecisionApiError(result.error);
  return result.data;
}

export const workLinkApi = {
  list(decisionId: string, cursor?: string) {
    return call<WorkLinkPage>('listDecisionWorkLinks', {
      decisionId,
      ...(cursor ? { cursor } : {}),
      limit: 20,
    });
  },

  get(decisionId: string, workLinkId: string) {
    return call<WorkLinkView>('getDecisionWorkLink', { decisionId, workLinkId });
  },

  create(input: {
    decisionId: string;
    jiraIssue: string;
    relationshipIntent: RelationshipIntent;
    clientRequestId: string;
  }) {
    return call<WorkLinkMutationResult>('createDecisionWorkLink', input);
  },

  remove(input: {
    decisionId: string;
    workLinkId: string;
    expectedVersion: number;
    clientRequestId: string;
  }) {
    return call<WorkLinkMutationResult>('removeDecisionWorkLink', input);
  },

  listEvidence(decisionId: string, workLinkId: string, cursor?: string) {
    return call<RelationshipEvidencePage>('listDecisionRelationshipEvidence', {
      decisionId,
      workLinkId,
      ...(cursor ? { cursor } : {}),
      limit: 10,
    });
  },
};
