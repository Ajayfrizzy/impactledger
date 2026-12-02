import { protectDependencies, protectService } from '../admission/boundary.mjs';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import {
  SCHEMA_VERSION,
  LIMITS,
  exportRequest,
  authorize,
  projectRecord,
  requireStable,
  envelopeBytes,
} from './contract.mjs';
const fields = [
  'id',
  'title',
  'description',
  'rationale',
  'projectKey',
  'status',
  'ownerAccountId',
  'createdByAccountId',
  'version',
  'createdAt',
  'updatedAt',
  'supersededByDecisionId',
  'deletionState',
  'deletionRequestedAt',
  'deletionRequestedByAccountId',
];
const parentProjection = (p) => {
  const result = Object.fromEntries(
    fields.filter((k) => Object.hasOwn(p, k)).map((k) => [k, p[k]]),
  );
  for (const [key, value] of Object.entries(result)) {
    if (
      key === 'version'
        ? !Number.isInteger(value) || value < 1 || value > 2147483647
        : typeof value !== 'string'
    )
      throw new Error('Invalid parent scalar');
  }
  if (!['draft', 'proposed', 'approved', 'archived', 'superseded'].includes(result.status))
    throw new Error('Invalid parent status');
  return result;
};
const order = (field) => (a, b) =>
  String(b[field]).localeCompare(String(a[field])) || a.id.localeCompare(b.id);
export function createFollowThroughExportService({
  admission,
  repository,
  decisions,
  now = () => new Date().toISOString(),
}) {
  [repository, decisions] = protectDependencies('followThroughExport', admission, [
    repository,
    decisions,
  ]);
  return protectService(
    'followThroughExport',
    {
      exportDecisionFollowThrough(request) {
        return toResolverResult(
          async () => {
            const {
              installationKey: tenant,
              actorAccountId: actor,
              decisionId: id,
            } = exportRequest(request);
            const initial = await decisions.getDecision(tenant, id);
            authorize(initial, actor);
            if (initial.id !== id) throw new Error('Invalid parent');
            const data = {
              schemaVersion: SCHEMA_VERSION,
              generatedAt: now(),
              decision: parentProjection(initial),
              commitments: [],
              participants: [],
              auditHistory: [],
              completeness: {
                complete: false,
                coverage: 'bounded-observation',
                snapshotConsistency: 'non-transactional',
                categories: {},
                limitations: [
                  'eventually-consistent-indexes',
                  'sampled-children',
                  'maximum-three-commitments',
                  'maximum-one-participant-per-commitment',
                  'historical-consent-not-complete',
                  'audit-observation-only',
                  'no-global-completeness',
                ],
                payloadTruncated: false,
                returned: {},
              },
            };
            let operations = 1,
              rows = 0;
            const page = async (kind, key) => {
              operations++;
              const p = await repository.exportPage(tenant, kind, key);
              const limit = kind === 'participant' ? 1 : 50;
              if (
                !p ||
                !Array.isArray(p.values) ||
                !Number.isInteger(p.rawRowCount) ||
                p.rawRowCount !== p.values.length ||
                p.rawRowCount > limit ||
                p.rawRowCount < 0 ||
                typeof p.hasMore !== 'boolean'
              )
                throw new Error('Invalid page ledger');
              rows += p.rawRowCount;
              if (rows > LIMITS.rawRows || operations > LIMITS.operations)
                throw new Error('Invalid ledger');
              if (p.hasMore && !data.completeness.limitations.includes('page-remains'))
                data.completeness.limitations.push('page-remains');
              return p.values;
            };
            const candidates = await page('commitment', id);
            const seen = new Set();
            const selected = candidates
              .map((v) => projectRecord('commitment', v, id))
              .filter((v) => v && !seen.has(v.id) && seen.add(v.id))
              .slice(0, 3);
            for (const observed of selected) {
              operations++;
              const direct = projectRecord(
                'commitment',
                await repository.getCommitment(tenant, observed.id),
                id,
              );
              requireStable(observed, direct);
              data.commitments.push(direct);
              const audit = await page('audit', direct.id);
              data.auditHistory.push(
                ...audit.map((v) => projectRecord('audit', v, id, direct.id)).filter(Boolean),
              );
              const participants = await page('participant', direct.id);
              data.participants.push(
                ...participants
                  .map((v) => projectRecord('participant', v, id, direct.id))
                  .filter(Boolean),
              );
            }
            for (const child of data.commitments) {
              operations++;
              requireStable(
                child,
                projectRecord('commitment', await repository.getCommitment(tenant, child.id), id),
              );
            }
            for (const participant of data.participants) {
              operations++;
              const final = projectRecord(
                'participant',
                await repository.getParticipant(tenant, participant.id),
                id,
                participant.commitmentId,
              );
              requireStable(participant, final);
            }
            operations++;
            const final = await decisions.getDecision(tenant, id);
            authorize(final, actor);
            requireStable(data.decision, parentProjection(final));
            if (operations > LIMITS.operations || rows > LIMITS.rawRows)
              throw new Error('Invalid ledger');
            const auditIds = new Map();
            for (const event of data.auditHistory) {
              if (auditIds.has(event.id)) requireStable(auditIds.get(event.id), event);
              const child = data.commitments.find((c) => c.id === event.commitmentId);
              if (
                event.commitmentVersion > child.version ||
                event.parentDecisionVersion > final.version
              )
                throw new DecisionError(
                  'EXPORT_CHANGED',
                  'Data changed during export. Start a new export.',
                );
              auditIds.set(event.id, event);
            }
            data.auditHistory = [...auditIds.values()];
            data.commitments.sort(order('updatedAt'));
            data.participants.sort(order('updatedAt'));
            data.auditHistory.sort(order('occurredAt'));
            // Metadata is regenerated before each measurement, including after dependent removal.
            const metadata = () => {
              data.completeness.returned = Object.fromEntries(
                ['commitments', 'participants', 'auditHistory'].map((k) => [k, data[k].length]),
              );
              data.completeness.categories = Object.fromEntries(
                [
                  'decision',
                  'commitments',
                  'participants',
                  'auditHistory',
                  'historicalOutcomes',
                  'evidenceReferences',
                ].map((k) => [
                  k,
                  {
                    coverage:
                      k === 'decision'
                        ? 'observed'
                        : ['historicalOutcomes', 'evidenceReferences'].includes(k)
                          ? 'excluded'
                          : 'bounded-partial',
                    reason:
                      k === 'decision'
                        ? 'direct-revalidated'
                        : ['historicalOutcomes', 'evidenceReferences'].includes(k)
                          ? 'not-supported'
                          : data.completeness.payloadTruncated
                            ? 'payload-limit'
                            : 'bounded-sample',
                  },
                ]),
              );
            };
            metadata();
            while (envelopeBytes(data) > LIMITS.bytes) {
              data.completeness.payloadTruncated = true;
              if (!data.completeness.limitations.includes('payload-limit'))
                data.completeness.limitations.push('payload-limit');
              if (data.auditHistory.length) data.auditHistory.pop();
              else if (data.participants.length) data.participants.pop();
              else if (data.commitments.length) data.commitments.pop();
              else
                throw new DecisionError(
                  'EXPORT_TOO_LARGE',
                  'This decision is too large to export safely.',
                );
              metadata();
            }
            return data;
          },
          { operationId: 'follow-through.export' },
        );
      },
    },
    admission,
  );
}
