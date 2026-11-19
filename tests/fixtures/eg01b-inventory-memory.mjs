import { localAdmission } from '../helpers/local-admission.mjs';
import { performance } from 'node:perf_hooks';
// Local synthetic transport only; no Forge/Jira call. Run in a fresh constrained Node process.
import { Buffer } from 'node:buffer';
import { commitmentHarness, PARENT_ID } from '../helpers/commitment-harness.mjs';
import { createLifecyclePlanner } from '../../src/lifecycle/planner.mjs';
import { ForgeCommitmentInventory } from '../../src/lifecycle/forge-commitment-inventory.mjs';
import {
  COMMITMENT_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
  PARTICIPANT_ENTITY,
} from '../../src/commitments/schema.mjs';
import { committed, validReceipt } from '../../src/commitments/storage-shapes.mjs';

const mode = process.argv[2] ?? 'valid';
const limit = 50;
const time = '2026-11-18T09:00:00.000Z';
const ID = (prefix, n) => `${prefix}_${n.toString(16).padStart(32, '0')}`;
const source = commitmentHarness();
const created = await source.service.createDecisionCommitment(source.request());
if (!created.ok) throw Error('Synthetic setup failed');
const child = source.storage.entities.get(COMMITMENT_ENTITY).get(created.data.commitment.id);
const participant = [...source.storage.entities.get(PARTICIPANT_ENTITY).values()][0];
const event = [...source.storage.entities.get(AUDIT_ENTITY).values()][0];
const receipt = [...source.storage.entities.get(MUTATION_ENTITY).values()][0];
const parent = {
  ...source.parent,
  version: 2,
  createdAt: time,
  updatedAt: time,
  deletionState: 'requested',
  deletionRequestedAt: time,
  deletionRequestedByAccountId: 'manager',
};
const heavy = '漢';
const largestChild = {
  ...child,
  title: heavy.repeat(200),
  description: heavy.repeat(4000),
  status: 'cancelled',
  cancellationDisposition: 'unverified-closure',
  completionNote: heavy.repeat(2000),
  lastReason: heavy.repeat(1000),
  dueDate: '9999-12-31',
  submittedByAccountId: 'm'.repeat(128),
  submittedAt: time,
  assigneeAccountId: 'a'.repeat(128),
  createdByAccountId: 'c'.repeat(128),
};
const largestParticipant = {
  ...participant,
  accountId: 'a'.repeat(128),
  confirmedByAccountId: 'c'.repeat(128),
};
const largestEvent = {
  ...event,
  changes: {
    description: { from: heavy.repeat(4000), to: heavy.repeat(4000) },
    completionNote: { from: heavy.repeat(2000), to: 'unset' },
    lastReason: { from: heavy.repeat(1000), to: heavy.repeat(1000) },
    title: { from: heavy.repeat(200), to: heavy.repeat(200) },
  },
};
let pages = 0;
let materializedBytes = 0;
let calls = 0;
let checked = 0;
let peakHeap = process.memoryUsage().heapUsed;
const sample = () => {
  peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
};
function newRecord(entity, n, partition) {
  const commitmentId = ID('commitment', 1);
  if (entity === COMMITMENT_ENTITY) return [ID('commitment', n), { ...largestChild }];
  if (entity === PARTICIPANT_ENTITY)
    return [ID('commitmentparticipant', n), { ...largestParticipant, commitmentId: partition[0] }];
  if (entity === AUDIT_ENTITY) return [ID('commitmentaudit', n), { ...largestEvent, commitmentId }];
  const value = {
    ...receipt,
    commitmentId,
    operation: 'commitment.act',
    expectedVersion: 1,
    resultParticipation: {},
    state: partition[1],
  };
  if (value.state === 'reserved') {
    delete value.completedAt;
    delete value.resultCommitment;
  } else {
    const result = { ...largestChild, id: commitmentId };
    for (const key of Object.keys(result)) if (key.startsWith('creation')) delete result[key];
    value.resultCommitment = result;
  }
  return [ID('commitmentmutation', n), value];
}
const candidateStorage = {
  entity(entity) {
    return {
      query() {
        let partition;
        let requested = 25;
        const builder = {
          index(_name, options) {
            partition = options.partition;
            return builder;
          },
          sort() {
            return builder;
          },
          limit(value) {
            requested = value;
            return builder;
          },
          async getMany() {
            calls++;
            pages++;
            const results = [];
            for (let n = 1; n <= requested; n++) {
              const [key, value] = newRecord(entity, n, partition);
              if (mode === 'valid') {
                const valid =
                  entity === MUTATION_ENTITY
                    ? validReceipt({ ...value, id: key })
                    : committed(
                        { ...value, id: key },
                        entity === COMMITMENT_ENTITY
                          ? 'commitment'
                          : entity === AUDIT_ENTITY
                            ? 'audit'
                            : 'participant',
                      );
                if (!valid) throw Error('Invalid maximum-text fixture');
                checked++;
              } else {
                // Simulate schema-typed but app-malformed values, including very large provider materialization.
                const bytes =
                  mode === 'caps'
                    ? {
                        [COMMITMENT_ENTITY]: 32768,
                        [AUDIT_ENTITY]: 49152,
                        [MUTATION_ENTITY]: 49152,
                        [PARTICIPANT_ENTITY]: 8192,
                      }[entity]
                    : 240 * 1024;
                if (entity === COMMITMENT_ENTITY) {
                  value.description = 'PRIVATE_' + 'x'.repeat(bytes);
                  delete value.version;
                } else if (entity === AUDIT_ENTITY)
                  value.changes = { invalid: 'PRIVATE_' + 'x'.repeat(bytes) };
                else if (entity === PARTICIPANT_ENTITY)
                  value.accountId = 'PRIVATE_' + 'x'.repeat(bytes);
                else value.resultParticipation = { invalid: 'PRIVATE_' + 'x'.repeat(bytes) };
              }
              results.push({ key, value });
            }
            // Include serialization and fresh parsed transport allocation in the measured peak, not just projections.
            const serialized = JSON.stringify({ results });
            materializedBytes += Buffer.byteLength(serialized);
            sample();
            const parsed = JSON.parse(serialized);
            sample();
            return parsed;
          },
        };
        return builder;
      },
    };
  },
};
const inventory = new ForgeCommitmentInventory({ storage: candidateStorage });
function legacyPage(category, options) {
  calls++;
  pages++;
  const values = [];
  for (let n = 1; n <= options.limit; n++) {
    const isAudit = category === 'audit';
    const isLink = category === 'link';
    const value = {
      id: ID(isAudit ? 'audit' : isLink ? 'worklink' : 'mutation', n),
      decisionId: PARENT_ID,
      createdAt: time,
      updatedAt: time,
      version: 1,
      ...(isAudit
        ? { action: 'decision.updated', occurredAt: time }
        : isLink
          ? { status: options.status }
          : {
              operation: 'decision.update',
              state: options.state,
              ...(options.state === 'completed' ? { completedAt: time } : {}),
            }),
    };
    value[isAudit ? 'changes' : 'resultDecision'] = {
      private: mode === 'valid' ? heavy.repeat(15000) : 'PRIVATE_' + 'x'.repeat(240 * 1024),
    };
    values.push(value);
  }
  const serialized = JSON.stringify({ values });
  materializedBytes += Buffer.byteLength(serialized);
  sample();
  const parsed = JSON.parse(serialized);
  sample();
  return parsed;
}
const repository = {
  async getDecision() {
    calls++;
    return { ...parent };
  },
  async listAuditEvents(_i, _id, options) {
    return legacyPage('audit', options);
  },
  async listWorkLinks(_i, options) {
    return legacyPage('link', options);
  },
  async listMutations(_i, options) {
    return legacyPage('mutation', options);
  },
};
// The malformed case still needs 3 known committed children to exercise the maximum participant pages.
const realList = inventory.listDecisionCommitmentCandidates.bind(inventory);
if (mode !== 'valid')
  inventory.listDecisionCommitmentCandidates = async (...args) => {
    const page = await realList(...args);
    for (let n = 0; n < 3; n++)
      page.values[n] = { key: ID('commitment', n + 1), value: { ...largestChild } };
    return page;
  };
const start = process.memoryUsage();
sample();
const began = performance.now();
const plan = await createLifecyclePlanner({
  admission: localAdmission(),
  repository,
  commitmentInventory: inventory,
  installationAuthorizer: { async requireInstallationAdmin() {} },
  now: () => time,
}).planDecisionDeletion({
  installationKey: 'synthetic-only',
  actorAccountId: 'trusted-test-admin',
  targetDecisionId: PARENT_ID,
  limit,
});
sample();
const resultBytes = Buffer.byteLength(JSON.stringify({ ok: true, data: plan }));
sample();
if (
  calls !== 14 ||
  pages !== 12 ||
  plan.limits.rawRows !== 600 ||
  resultBytes > 262144 ||
  plan.safeToDelete !== false
)
  throw Error('Resource verification failed');
console.log(
  JSON.stringify({
    mode,
    calls,
    pages,
    rows: plan.limits.rawRows,
    validatedRows: checked,
    materializedBytes,
    resultBytes,
    elapsedMs: Math.round(performance.now() - began),
    startRssBytes: start.rss,
    endRssBytes: process.memoryUsage().rss,
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
    sampledPeakHeapBytes: peakHeap,
    heapLimitSettingMiB: 128,
    limitations: plan.limitations,
  }),
);
