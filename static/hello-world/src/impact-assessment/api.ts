import { invoke } from '@forge/bridge';

import { DecisionApiError } from '../decisions/api';
import type { ResolverResult } from '../decisions/types';
import type { ImpactAssessment } from './types';

export async function generateImpactAssessment(decisionId: string) {
  const result = await invoke<ResolverResult<ImpactAssessment>>(
    'generateDecisionImpactAssessment',
    { decisionId },
  );
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new DecisionApiError({
      code: 'INVALID_RESPONSE',
      message: 'ImpactLedger received an unexpected assessment response.',
    });
  }
  if (!result.ok) throw new DecisionApiError(result.error);
  return result.data;
}
