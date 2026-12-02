import { readConsistency } from '../dependencies/consistency.mjs';
import { enrollmentGuard, preserveEnrollment } from '../dependencies/metadata.mjs';
import { mergeOperations } from '../dependencies/enforcement.mjs';
import { bytes } from '../changes/records.mjs';
import { Filter, FilterConditions } from '@forge/kvs';
import { ForgeCommitmentRepository } from './forge-repository.mjs';
import { COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY, MUTATION_ENTITY } from './schema.mjs';
import { creationMarkers, ownedReservation, committed } from './storage-shapes.mjs';
import { enforceBudget } from './validation.mjs';
import { DecisionError } from '../decisions/errors.mjs';
const stored = (record) => {
  const value = structuredClone(record);
  delete value.id;
  return value;
};
const eq = FilterConditions.equalTo;
function owned(record, state) {
  let filter = new Filter().and('creationState', eq(state));
  for (const field of ['creationToken', 'creationReceiptId', 'creationFingerprint'])
    filter = filter.and(field, eq(record[field]));
  return filter;
}
function current(record, kind) {
  let filter = owned(record, 'committed')
    .and('version', eq(record.version))
    .and('decisionId', eq(record.decisionId));
  if (kind === 'participant')
    filter = filter
      .and('consentCycle', eq(record.consentCycle))
      .and('state', eq(record.state))
      .and('accountId', eq(record.accountId))
      .and('role', eq(record.role))
      .and('commitmentId', eq(record.commitmentId));
  if (kind === 'commitment') filter = enrollmentGuard(filter, record);
  return filter;
}
export class ForgeCommitmentLifecycleRepository extends ForgeCommitmentRepository {
  async dependencyConsistency(tenant) {
    return readConsistency(this.storage, tenant);
  }
  async getRawStorage(entity, key) {
    return this.storage.entity(entity).get(key);
  }
  async getRawParticipant(_installation, id) {
    return this.storage.entity(PARTICIPANT_ENTITY).get(id);
  }
  async getRawAudit(_installation, id) {
    return this.storage.entity(AUDIT_ENTITY).get(id);
  }
  prepareMutation({ parent, plan, receipt }) {
    const { current: before, next, event, participants, link } = plan;
    preserveEnrollment(before, next);
    if (!committed(next, 'commitment') || !committed(event, 'audit'))
      throw new Error('Invalid final mutation shape');
    enforceBudget(next, 'commitment');
    enforceBudget(event, 'audit');
    enforceBudget(receipt, 'receipt');
    enforceBudget(creationMarkers(receipt), 'reservation');
    let operations = [
      {
        key: parent.id,
        entityName: 'impactledger-decision',
        conditions: new Filter()
          .and('version', eq(parent.version))
          .and('status', eq(parent.status))
          .and('deletionState', FilterConditions.notExists()),
      },
      {
        key: next.id,
        entityName: COMMITMENT_ENTITY,
        value: stored(next),
        conditions: current(before, 'commitment'),
      },
      {
        key: event.id,
        entityName: AUDIT_ENTITY,
        value: stored(event),
        conditions: owned(creationMarkers(receipt), 'reserved'),
      },
      {
        key: receipt.id,
        entityName: MUTATION_ENTITY,
        value: stored(receipt),
        conditions: new Filter()
          .and('state', eq('reserved'))
          .and('creationToken', eq(receipt.creationToken))
          .and('fingerprint', eq(receipt.fingerprint))
          .and('actorAccountId', eq(receipt.actorAccountId))
          .and('operation', eq(receipt.operation))
          .and('decisionId', eq(receipt.decisionId))
          .and('commitmentId', eq(receipt.commitmentId))
          .and('expectedVersion', eq(receipt.expectedVersion))
          .and('parentDecisionVersion', eq(receipt.parentDecisionVersion)),
      },
    ];
    for (const p of participants) {
      if (p.next) {
        if (!committed(p.next, 'participant')) throw new Error('Invalid participant shape');
        enforceBudget(p.next, 'participant');
      }
      const condition = p.before
        ? current(p.before, 'participant')
        : owned(creationMarkers(receipt), 'reserved');
      operations.push({
        key: p.id,
        entityName: PARTICIPANT_ENTITY,
        conditions: condition,
        ...(p.next ? { value: stored(p.next) } : {}),
      });
    }
    if (link)
      operations.push({
        key: link.id,
        entityName: 'impactledger-work-link',
        conditions: new Filter()
          .and('decisionId', eq(parent.id))
          .and('status', eq('active'))
          .and('version', eq(link.version)),
      });
    operations = mergeOperations([
      ...operations,
      ...(plan.dependencyChecks ?? []),
      ...(plan.consistencyWrite ? [plan.consistencyWrite] : []),
    ]);
    if (
      operations.length > (plan.dependencyExpanded ? 25 : plan.consistencyWrite ? 8 : 7) ||
      new Set(operations.map((op) => op.key)).size !== operations.length
    )
      throw new Error('Mutation resource budget exceeded');
    const wire = { set: [], check: [] };
    for (const { conditions, ...operation } of operations)
      wire[Object.hasOwn(operation, 'value') ? 'set' : 'check'].push({
        ...operation,
        conditions: { [conditions.operator()]: conditions.filters() },
      });
    if (plan.dependencyExpanded) {
      if (bytes(wire) > 524288) throw new Error('Dependency transaction budget');
    } else enforceBudget(wire, 'transaction');
    return operations;
  }
  async claimMutation(_installation, { plan, receipt }, recover, readAudit) {
    const marker = creationMarkers(receipt);
    enforceBudget(marker, 'reservation');
    const targets = plan.participants
      .filter((p) => !p.before && p.next)
      .map((p) => ({ entity: PARTICIPANT_ENTITY, id: p.id, raw: p.raw }));
    if (recover) {
      const raw = await readAudit(plan.event.id);
      if (raw !== undefined && !ownedReservation(raw, receipt))
        throw new DecisionError('CONFLICT', 'Creation cannot continue. Reload or contact support.');
      targets.push({ entity: AUDIT_ENTITY, id: plan.event.id, raw });
    } else targets.push({ entity: AUDIT_ENTITY, id: plan.event.id });
    for (const target of targets) {
      if (target.raw !== undefined) {
        if (!ownedReservation(target.raw, receipt))
          throw new DecisionError(
            'CONFLICT',
            'Creation cannot continue. Reload or contact support.',
          );
        continue;
      }
      try {
        await this.storage
          .entity(target.entity)
          .set(target.id, marker, { keyPolicy: 'FAIL_IF_EXISTS' });
      } catch {
        throw new DecisionError('CONFLICT', 'Creation cannot continue. Reload or contact support.');
      }
    }
  }
  async mutateWithAudit(_installation, bundle) {
    const operations = this.prepareMutation(bundle);
    const tx = this.storage.transact();
    for (const op of operations) {
      const entity = { entityName: op.entityName, conditions: op.conditions };
      if (Object.hasOwn(op, 'value')) tx.set(op.key, op.value, entity);
      else tx.check(op.key, entity);
    }
    await tx.execute();
  }
}
