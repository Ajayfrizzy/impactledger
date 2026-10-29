import { invoke } from '@forge/bridge';

import { DecisionApiError } from '../decisions/api';
import type { ResolverResult } from '../decisions/types';
import type { DecisionDataExport } from './types';

export async function exportDecisionData(decisionId: string): Promise<DecisionDataExport> {
  const result = await invoke<ResolverResult<DecisionDataExport>>('exportDecisionData', {
    decisionId,
  });
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new DecisionApiError({
      code: 'INVALID_RESPONSE',
      message: 'ImpactLedger received an unexpected export response.',
    });
  }
  if (!result.ok) throw new DecisionApiError(result.error);
  return result.data;
}
