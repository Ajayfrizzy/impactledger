import { scopeStorage } from '../admission/scoped-storage.mjs';
import { Filter, FilterConditions, Sort, kvs } from '@forge/kvs';
import { CommitmentRepository } from './repository-contract.mjs';
import { COMMITMENT_ENTITY, AUDIT_ENTITY, MUTATION_ENTITY, PARTICIPANT_ENTITY } from './schema.mjs';
import { DecisionError } from '../decisions/errors.mjs';
import { creationMarkers, ownedReservation, committed } from './storage-shapes.mjs';
import { enforceBudget } from './validation.mjs';

function stored(record) {
  const value = structuredClone(record);
  delete value.id;
  return value;
}
function record(value, id) {
  return value === undefined ? undefined : { ...structuredClone(value), id };
}

export class ForgeCommitmentRepository extends CommitmentRepository {
  constructor({ storage = kvs } = {}) {
    super();
    this.storage = scopeStorage(storage);
  }
  async getCommitment(_installation, id) {
    const value = record(await this.storage.entity(COMMITMENT_ENTITY).get(id), id);
    return committed(value, 'commitment') ? value : undefined;
  }
  async getParticipant(_installation, id) {
    const value = record(await this.storage.entity(PARTICIPANT_ENTITY).get(id), id);
    return committed(value, 'participant') ? value : undefined;
  }
  async getReceipt(_installation, id) {
    return record(await this.storage.entity(MUTATION_ENTITY).get(id), id);
  }
  async reserveReceipt(_installation, receipt) {
    enforceBudget(stored(receipt), 'receipt');
    await this.storage
      .entity(MUTATION_ENTITY)
      .set(receipt.id, stored(receipt), { keyPolicy: 'FAIL_IF_EXISTS' });
  }
  async claimTargets(_installation, bundle, recover) {
    const marker = creationMarkers(bundle.receipt);
    enforceBudget(marker, 'reservation');
    for (const [entity, target] of [
      [COMMITMENT_ENTITY, bundle.commitment],
      [PARTICIPANT_ENTITY, bundle.participant],
      [AUDIT_ENTITY, bundle.event],
    ]) {
      if (recover) {
        const current = await this.storage.entity(entity).get(target.id);
        if (current !== undefined) {
          if (!ownedReservation(current, bundle.receipt))
            throw new DecisionError(
              'CONFLICT',
              'Creation cannot continue. Reload or contact support.',
            );
          continue;
        }
      }
      // An uncertain acknowledgement ends this invocation, even if the claim actually succeeded.
      // The next explicit equivalent request must read exact ownership before continuing.
      try {
        await this.storage.entity(entity).set(target.id, marker, { keyPolicy: 'FAIL_IF_EXISTS' });
      } catch {
        throw new DecisionError('CONFLICT', 'Creation cannot continue. Reload or contact support.');
      }
    }
  }
  prepareCreate({ commitment, participant, event, receipt, parent, link }) {
    enforceBudget(commitment, 'commitment');
    enforceBudget(participant, 'participant');
    enforceBudget(event, 'audit');
    enforceBudget(receipt, 'receipt');
    enforceBudget(creationMarkers(receipt), 'reservation');
    const eq = FilterConditions.equalTo;
    const owned = () => creationGuard(receipt);
    const operations = [
      {
        key: parent.id,
        entityName: 'impactledger-decision',
        conditions: new Filter()
          .and('version', eq(parent.version))
          .and('status', eq(parent.status))
          .and('deletionState', FilterConditions.notExists()),
      },
      {
        key: commitment.id,
        entityName: COMMITMENT_ENTITY,
        value: stored(commitment),
        conditions: owned(),
      },
      {
        key: participant.id,
        entityName: PARTICIPANT_ENTITY,
        value: stored(participant),
        conditions: owned(),
      },
      {
        key: event.id,
        entityName: AUDIT_ENTITY,
        value: stored(event),
        conditions: owned(),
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
          .and('commitmentId', eq(receipt.commitmentId)),
      },
    ];
    if (link)
      operations.push({
        key: link.id,
        entityName: 'impactledger-work-link',
        conditions: new Filter()
          .and('decisionId', eq(parent.id))
          .and('status', eq('active'))
          .and('version', eq(link.version)),
      });
    // Match the installed SDK's set/check wire envelope, including condition operators.
    const wire = { set: [], check: [] };
    for (const { conditions, ...operation } of operations) {
      wire[Object.hasOwn(operation, 'value') ? 'set' : 'check'].push({
        ...operation,
        conditions: { [conditions.operator()]: conditions.filters() },
      });
    }
    enforceBudget(wire, 'transaction');
    return operations;
  }
  async createWithAudit(_installation, bundle) {
    const operations = this.prepareCreate(bundle);
    if (operations.length > 7 || new Set(operations.map((op) => op.key)).size !== operations.length)
      throw new Error('Invalid transaction bounds');
    const tx = this.storage.transact();
    for (const op of operations) {
      const entity = { entityName: op.entityName, conditions: op.conditions };
      if (Object.hasOwn(op, 'value')) tx.set(op.key, op.value, entity);
      else tx.check(op.key, entity);
    }
    await tx.execute();
  }
  async page(entity, index, partition, { cursor, limit }) {
    let query = this.storage
      .entity(entity)
      .query()
      .index(index, { partition })
      .sort(Sort.DESC)
      .limit(limit)
      .filters(new Filter().and('creationState', FilterConditions.equalTo('committed')));
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    return {
      values: page.results
        .map(({ key, value }) => record(value, key))
        .filter((value) =>
          committed(
            value,
            entity === COMMITMENT_ENTITY
              ? 'commitment'
              : entity === AUDIT_ENTITY
                ? 'audit'
                : 'participant',
          ),
        ),
      ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
    };
  }
  listCommitments(_installation, decisionId, options) {
    return this.page(
      COMMITMENT_ENTITY,
      options.status ? 'by-decision-status-updated' : 'by-decision-updated',
      options.status ? [decisionId, options.status] : [decisionId],
      options,
    );
  }
  listMyCommitments(_installation, actor, options) {
    return this.page(COMMITMENT_ENTITY, 'by-assignee-updated', [actor], options);
  }
  listAudit(_installation, commitmentId, options) {
    return this.page(AUDIT_ENTITY, 'by-commitment-time', [commitmentId], options);
  }
  listParticipants(_installation, commitmentId, options) {
    return this.page(PARTICIPANT_ENTITY, 'by-commitment-updated', [commitmentId], options);
  }
}

function creationGuard(receipt) {
  let filter = new Filter();
  for (const [field, value] of Object.entries(creationMarkers(receipt)))
    filter = filter.and(field, FilterConditions.equalTo(value));
  return filter;
}
