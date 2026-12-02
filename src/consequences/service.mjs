import { bytes } from '../changes/records.mjs';
import { protectDependencies, protectService } from '../admission/boundary.mjs';
import { trustedContext, payload } from '../decisions/service.mjs';
import { toResolverResult } from '../decisions/errors.mjs';
import { overview } from './overview.mjs';
import { timeline } from './timeline.mjs';
import { envelope } from './validation.mjs';
export function createConsequenceService({
  admission,
  repository,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [repository] = protectDependencies('consequences', admission, [repository]);
  const run = (request, kind) =>
    toResolverResult(
      async () => {
        const { installationKey: tenant, actorAccountId: actor } = trustedContext(request);
        const input = payload(request);
        const ledger = { queries: 0, directReads: 0, rawRows: 0, writes: 0, providerCalls: 0 };
        const get = async (entity, key) => {
          if (
            ++ledger.directReads >
            (kind === 'overview'
              ? input.panel === 'negotiations'
                ? 5
                : 1
              : input.source === 'change'
                ? 21
                : input.source === 'case'
                  ? 22
                  : 2)
          )
            throw new Error('Consequence direct-read budget');
          return repository.get(entity, key);
        };
        const page = async (plan) => {
          if (++ledger.queries > 1) throw new Error('Consequence query budget');
          return repository.page(plan);
        };
        try {
          const data = envelope(
            await (kind === 'overview' ? overview : timeline)({
              input,
              tenant,
              actor,
              get,
              page,
              ledger,
              now,
            }),
          );
          ledger.responseBytes = bytes({ ok: true, data });
          return data;
        } finally {
          onLedger({ ...ledger, operation: kind });
        }
      },
      { operationId: `consequences.${kind}` },
    );
  return protectService(
    'consequences',
    {
      getConsequenceOverview: (r) => run(r, 'overview'),
      listConsequenceTimeline: (r) => run(r, 'timeline'),
    },
    admission,
  );
}
