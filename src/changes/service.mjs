import { scopeStorage } from '../admission/scoped-storage.mjs';
import { Filter, FilterConditions as C, Sort, kvs } from '@forge/kvs';
import { protectDependencies, protectService } from '../admission/boundary.mjs';
import { trustedContext, payload } from '../decisions/service.mjs';
import {
  decisionId,
  rejectUnknownFields,
  expectedVersion,
  cursor,
} from '../decisions/validation.mjs';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import {
  CHANGE_ENTITY,
  validCommitted,
  validatedAudit,
  publicChange,
  digest,
  bytes,
} from './records.mjs';
export class ForgeChangeRepository {
  constructor({ storage = kvs } = {}) {
    this.storage = scopeStorage(storage);
  }
  async page(_tenant, id, token) {
    let query = this.storage
      .entity(CHANGE_ENTITY)
      .query()
      .index('by-decision-version', { partition: [id] })
      .sort(Sort.DESC)
      .limit(20)
      .filters(new Filter().and('state', C.equalTo('committed')));
    if (token) query = query.cursor(token);
    const p = await query.getMany();
    if (!p || !Array.isArray(p.results) || p.results.length > 20)
      throw new Error('Invalid history page');
    if (token && p.nextCursor === token) throw new Error('History cursor did not progress');
    return {
      values: p.results.map((v) => {
        if (
          !v ||
          typeof v.key !== 'string' ||
          !v.value ||
          typeof v.value !== 'object' ||
          Array.isArray(v.value)
        )
          throw new Error('Invalid wrapper');
        return { ...v.value, id: v.key };
      }),
      ...(p.nextCursor ? { nextCursor: cursor(p.nextCursor) } : {}),
      hasMore: Boolean(p.nextCursor),
    };
  }
  async get(_tenant, id) {
    return this.storage.entity(CHANGE_ENTITY).get(id);
  }
  async audit(_tenant, id) {
    return this.storage.entity('impactledger-audit-event').get(id);
  }
}
export function createChangeService({ admission, repository, decisions }) {
  [repository, decisions] = protectDependencies('changes', admission, [repository, decisions]);
  const run = (request, comparison) =>
    toResolverResult(
      async () => {
        const { installationKey: tenant } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(
          input,
          comparison
            ? ['decisionId', 'fromVersion', 'toVersion', 'changeId']
            : ['decisionId', 'cursor'],
        );
        const id = decisionId(input.decisionId);
        const parent = await decisions.getDecision(tenant, id);
        if (!parent) throw new DecisionError('NOT_FOUND', 'Decision not found.');
        let records = [];
        let page;
        if (!comparison || !input.changeId) {
          page = await repository.page(tenant, id, comparison ? undefined : cursor(input.cursor));
          const seen = new Map();
          const versions = new Map();
          for (const v of page.values) {
            const { id: key, ...raw } = v;
            if (raw.state !== 'committed') continue;
            if (!validCommitted(raw, key) || raw.decisionId !== id)
              throw new Error('Invalid committed history');
            if (seen.has(key) && digest(seen.get(key)) !== digest(v))
              throw new Error('Conflicting history');
            if (versions.has(raw.toVersion) && versions.get(raw.toVersion) !== key)
              throw new Error('Conflicting versions');
            seen.set(key, v);
            versions.set(raw.toVersion, key);
          }
          records = [...seen.values()];
        }
        if (!comparison)
          return {
            values: records.map((v) => publicChange(v, v.id)),
            coverage: 'bounded-observation',
            hasMore: page.hasMore,
            complete: false,
            ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
          };
        const from = input.fromVersion === 0 ? 0 : expectedVersion(input.fromVersion);
        const to = expectedVersion(input.toVersion);
        if (from >= to)
          throw new DecisionError('VALIDATION_ERROR', 'Choose increasing decision versions.');
        let observed = records.find((v) => v.fromVersion === from && v.toVersion === to);
        if (input.changeId !== undefined) {
          if (
            typeof input.changeId !== 'string' ||
            !/^decisionchange_[a-f0-9]{32}$/.test(input.changeId)
          )
            throw new DecisionError('VALIDATION_ERROR', 'Invalid change reference.');
          const raw = await repository.get(tenant, input.changeId);
          if (raw) {
            if (
              !validCommitted(raw, input.changeId) ||
              raw.decisionId !== id ||
              raw.fromVersion !== from ||
              raw.toVersion !== to
            )
              throw new Error('Invalid change binding');
            observed = { ...raw, id: input.changeId };
          }
        }
        if (!observed)
          return {
            comparison: null,
            historyAvailable: false,
            coverage: 'bounded-observation',
            reason: 'history-unavailable',
            reassessmentNeeded: false,
          };
        const direct = await repository.get(tenant, observed.id);
        if (
          !direct ||
          digest(direct) !==
            digest(Object.fromEntries(Object.entries(observed).filter(([k]) => k !== 'id')))
        )
          throw new DecisionError('CONFLICT', 'Change evidence changed. Reload history.');
        const audit = await repository.audit(tenant, direct.auditId);
        if (
          !audit ||
          audit.decisionId !== id ||
          digest({
            auditId: direct.auditId,
            changes: validatedAudit(direct, audit),
            actor: audit.actorAccountId,
            version: audit.decisionVersion,
          }) !== direct.evidenceDigest
        )
          throw new DecisionError('CONFLICT', 'Historical evidence could not be verified.');
        const data = {
          comparison: {
            ...publicChange(direct, observed.id),
            changes: validatedAudit(direct, audit),
          },
          historyAvailable: true,
          coverage: 'bounded-observation',
        };
        if (direct.baseline)
          data.comparison.changes = Object.fromEntries(
            Object.entries(direct.baseline)
              .filter(([k]) => !['id', 'version'].includes(k))
              .map(([k, v]) => [k, { from: '(unset)', to: v }]),
          );
        if (direct.successor)
          data.comparison.changes = Object.fromEntries(
            ['title', 'description', 'rationale', 'projectKey', 'status']
              .filter((k) => direct.predecessor[k] !== direct.successor[k])
              .map((k) => [
                k,
                { from: direct.predecessor[k] ?? '(unset)', to: direct.successor[k] ?? '(unset)' },
              ]),
          );
        if (bytes({ ok: true, data }) > 256 * 1024)
          throw new DecisionError(
            'EXPORT_TOO_LARGE',
            'Comparison exceeds its safe response budget.',
          );
        return data;
      },
      { operationId: comparison ? 'change.compare' : 'change.list' },
    );
  return protectService(
    'changes',
    { listDecisionChanges: (r) => run(r, false), compareDecisionChange: (r) => run(r, true) },
    admission,
  );
}

// Local namespace adapter; production Forge storage namespace is selected by installation binding.
export class LocalChangeRepository {
  constructor(decisions) {
    this.decisions = decisions;
  }
  page(tenant, id, token) {
    return this.decisions.changePage(tenant, id, token);
  }
  get(tenant, id) {
    return this.decisions.getChange(tenant, id);
  }
  audit(tenant, id) {
    return this.decisions.getAudit(tenant, id);
  }
}
