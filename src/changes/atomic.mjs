import {
  auditIdentity,
  reservation,
  claimActual,
  ownedCondition,
  ownershipFields,
  validOwnership,
} from '../decisions/ownership.mjs';
import { readConsistency, consistencyOperation } from '../dependencies/consistency.mjs';
import { randomBytes } from 'node:crypto';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { withInternalStage, DecisionError } from '../decisions/errors.mjs';
import {
  CHANGE_ENTITY,
  makeChange,
  changeKey,
  bytes,
  assertChangeRecordSize,
  validCommitted,
  canonical,
} from './records.mjs';
const strip = (value) => {
  const result = structuredClone(value);
  delete result.id;
  return result;
};
const fail = () => {
  throw new DecisionError('IDEMPOTENCY_CONFLICT', 'Change intent conflicts with stored history.');
};
// Called only after legacy service authorization. Reservation is the sole authoritative change target.
export async function finalizeChange({
  storage,
  tenant,
  decision,
  event,
  mutation,
  expectedVersion,
  successor,
  reserve,
  completed,
}) {
  if (decision.version !== expectedVersion + 1)
    throw new DecisionError('CONFLICT', 'This decision changed. Reload it before trying again.');
  event = { ...event, id: auditIdentity(mutation.id, event.action) };
  mutation = { ...mutation, changeEvidenceVersion: 2 };
  const id = changeKey(mutation.id);
  let plan = makeChange(decision, event, mutation, expectedVersion, successor);
  let candidate = { ...plan, state: 'reserved', token: randomBytes(32).toString('hex') };
  mutation = { ...mutation, creationToken: candidate.token };
  const condition = (record) =>
    new Filter()
      .and('state', C.equalTo('reserved'))
      .and('token', C.equalTo(record.token))
      .and('fingerprint', C.equalTo(record.fingerprint))
      .and('intentDigest', C.equalTo(record.intentDigest));
  const verifyAudit = async (record) => {
    const actual = await storage.entity('impactledger-audit-event').get(event.id);
    const expected = {
      ...strip(event),
      occurredAt: record.occurredAt,
      ...reservation(mutation, record.intentDigest, record.token),
      creationState: 'committed',
    };
    if (canonical(actual) !== canonical(expected)) fail();
  };
  let fence;
  let parentOwnership = {};
  const targetOwnership = (record) => reservation(mutation, record.intentDigest, record.token);
  const assemble = (record) => {
    const recoveredDecision = {
      ...decision,
      updatedAt: record.occurredAt,
      ...(expectedVersion === 0 ? { createdAt: record.occurredAt } : {}),
    };
    const recoveredEvent = { ...event, occurredAt: record.occurredAt };
    if (record.kind === 'administrative') {
      if (recoveredDecision.deletionState === 'requested')
        recoveredDecision.deletionRequestedAt = record.occurredAt;
    }
    const committedRecord = { ...record, state: 'committed' };
    const sets = [
      {
        key: decision.id,
        value: {
          ...strip(recoveredDecision),
          ...(expectedVersion
            ? parentOwnership
            : { ...targetOwnership(record), creationState: 'committed' }),
        },
        entityName: 'impactledger-decision',
        ...(expectedVersion
          ? {
              conditions: new Filter()
                .and('version', C.equalTo(expectedVersion))
                .and('ownerAccountId', C.equalTo(decision.ownerAccountId))
                .and('createdByAccountId', C.equalTo(decision.createdByAccountId)),
            }
          : { conditions: ownedCondition(targetOwnership(record)) }),
      },
      {
        key: event.id,
        value: { ...strip(recoveredEvent), ...targetOwnership(record), creationState: 'committed' },
        conditions: ownedCondition(targetOwnership(record)),
        entityName: 'impactledger-audit-event',
      },
      {
        key: mutation.id,
        value: strip({
          ...completed(mutation, recoveredDecision, record.occurredAt),
          changeEvidenceVersion: 2,
        }),
        entityName: 'impactledger-mutation',
        conditions: new Filter()
          .and('state', C.equalTo('reserved'))
          .and('fingerprint', C.equalTo(mutation.fingerprint))
          .and('actorAccountId', C.equalTo(mutation.actorAccountId))
          .and('operation', C.equalTo(mutation.operation))
          .and('decisionId', C.equalTo(mutation.decisionId))
          .and('changeEvidenceVersion', C.equalTo(2))
          .and('creationToken', C.equalTo(mutation.creationToken)),
      },
      { key: id, value: committedRecord, entityName: CHANGE_ENTITY, conditions: condition(record) },
    ];
    if (expectedVersion && record.kind !== 'administrative')
      sets[0].conditions = sets[0].conditions.and('deletionState', C.notExists());
    if (expectedVersion) {
      const priorStatus = event.changes.status?.from ?? decision.status;
      sets[0].conditions = sets[0].conditions.and('status', C.equalTo(priorStatus));
      if (record.kind === 'administrative')
        sets[0].conditions =
          decision.deletionState === 'requested'
            ? sets[0].conditions.and('deletionState', C.notExists())
            : sets[0].conditions.and('deletionState', C.equalTo('requested'));
    }
    if (expectedVersion && Object.keys(parentOwnership).length) {
      for (const [k, v] of Object.entries(parentOwnership))
        sets[0].conditions = sets[0].conditions.and(k, C.equalTo(v));
    }
    const checks = successor
      ? [
          {
            key: successor.id,
            entityName: 'impactledger-decision',
            conditions: new Filter()
              .and('version', C.equalTo(successor.version))
              .and('status', C.equalTo('approved'))
              .and('ownerAccountId', C.equalTo(successor.ownerAccountId))
              .and('createdByAccountId', C.equalTo(successor.createdByAccountId))
              .and('deletionState', C.notExists()),
          },
        ]
      : [];
    if (fence) sets.push(fence);
    const wire = {
      set: sets.map(({ conditions, ...op }) => ({
        ...op,
        ...(conditions ? { conditions: { [conditions.operator()]: conditions.filters() } } : {}),
      })),
      ...(checks.length
        ? {
            check: checks.map(({ conditions, ...op }) => ({
              ...op,
              conditions: { [conditions.operator()]: conditions.filters() },
            })),
          }
        : {}),
    };
    try {
      assertChangeRecordSize(CHANGE_ENTITY, record);
      assertChangeRecordSize(CHANGE_ENTITY, committedRecord);
    } catch {
      throw new DecisionError(
        'VALIDATION_ERROR',
        'Change evidence exceeds its safe resource budget.',
      );
    }
    if (bytes(wire) > 512 * 1024)
      throw new DecisionError(
        'VALIDATION_ERROR',
        'Change evidence exceeds its safe resource budget.',
      );
    return { sets, checks, recoveredDecision, wire };
  };
  if (expectedVersion) {
    const rawParent = await storage.entity('impactledger-decision').get(decision.id);
    parentOwnership = ownershipFields(rawParent);
    if (
      Object.keys(parentOwnership).length &&
      (!validOwnership(rawParent) || rawParent.creationState !== 'committed')
    )
      fail();
    const revision = await readConsistency(storage, tenant);
    if (revision) fence = consistencyOperation(tenant, revision, true);
  }
  assemble(candidate); // Exact SDK set/check representation preflight before either reservation.
  const previous = await reserve(mutation);
  if (previous?.state === 'completed') {
    if (
      previous.changeEvidenceVersion !== undefined &&
      ![1, 2].includes(previous.changeEvidenceVersion)
    )
      fail();
    const evidence = await storage.entity(CHANGE_ENTITY).get(id);
    if (
      ([1, 2].includes(previous.changeEvidenceVersion) && !evidence) ||
      (evidence &&
        (!validCommitted(evidence) ||
          evidence.mutationId !== mutation.id ||
          evidence.fingerprint !== mutation.fingerprint ||
          evidence.toVersion !== previous.resultDecision.version))
    )
      fail();
    if (previous.changeEvidenceVersion === 2) {
      if (previous.creationToken !== evidence.token) fail();
      await verifyAudit(evidence);
    }
    return { decision: previous.resultDecision, duplicate: true };
  }
  if (previous) {
    if (
      previous.state !== 'reserved' ||
      previous.changeEvidenceVersion !== 2 ||
      typeof previous.creationToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(previous.creationToken) ||
      !Number.isFinite(Date.parse(previous.createdAt)) ||
      new Date(previous.createdAt).toISOString() !== previous.createdAt ||
      Object.keys(previous).sort().join() !== Object.keys(mutation).sort().join()
    )
      fail();
    mutation = {
      ...mutation,
      createdAt: previous.createdAt,
      creationToken: previous.creationToken,
    };
    candidate = { ...candidate, token: previous.creationToken, occurredAt: previous.createdAt };
  }
  try {
    await storage.entity(CHANGE_ENTITY).set(id, candidate, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (error) {
    const stored = await storage.entity(CHANGE_ENTITY).get(id);
    if (!stored) throw error;
    if (stored.state === 'committed') {
      const receipt = await storage.entity('impactledger-mutation').get(mutation.id);
      if (
        receipt?.state === 'completed' &&
        receipt.changeEvidenceVersion === 2 &&
        receipt.creationToken === candidate.token &&
        validCommitted(stored) &&
        stored.mutationId === mutation.id &&
        stored.intentDigest === candidate.intentDigest &&
        stored.fingerprint === mutation.fingerprint &&
        stored.actorAccountId === mutation.actorAccountId &&
        receipt.fingerprint === mutation.fingerprint &&
        receipt.actorAccountId === mutation.actorAccountId &&
        receipt.resultDecision?.version === stored.toVersion
      ) {
        await verifyAudit(stored);
        return { decision: receipt.resultDecision, duplicate: true };
      }
      fail();
    }
    if (
      stored.state !== 'reserved' ||
      stored.intentDigest !== candidate.intentDigest ||
      stored.mutationId !== mutation.id ||
      stored.actorAccountId !== mutation.actorAccountId ||
      stored.fingerprint !== mutation.fingerprint ||
      !/^[a-f0-9]{64}$/.test(stored.token) ||
      stored.fromVersion !== expectedVersion ||
      stored.toVersion !== decision.version ||
      stored.decisionId !== decision.id ||
      stored.operation !== mutation.operation ||
      Object.keys(stored).sort().join() !== Object.keys(candidate).sort().join()
    )
      fail();
    const identity = { ...stored, occurredAt: candidate.occurredAt, token: candidate.token };
    if (canonical(identity) !== canonical(candidate)) fail();
    candidate = stored;
  }
  if (!expectedVersion)
    await claimActual(storage, 'impactledger-decision', decision.id, targetOwnership(candidate));
  await claimActual(storage, 'impactledger-audit-event', event.id, targetOwnership(candidate));
  const { sets, checks, recoveredDecision } = assemble(candidate);
  try {
    const tx = storage.transact();
    for (const { key, value, entityName, conditions } of sets)
      tx.set(key, value, { entityName, ...(conditions ? { conditions } : {}) });
    for (const { key, ...options } of checks) tx.check(key, options);
    await tx.execute();
    return { decision: recoveredDecision, duplicate: false };
  } catch (error) {
    const receipt = await storage.entity('impactledger-mutation').get(mutation.id);
    const change = await storage.entity(CHANGE_ENTITY).get(id);
    if (
      receipt?.state === 'completed' &&
      receipt.changeEvidenceVersion === 2 &&
      receipt.creationToken === candidate.token &&
      canonical(receipt.resultDecision) === canonical(recoveredDecision) &&
      receipt.fingerprint === mutation.fingerprint &&
      receipt.actorAccountId === mutation.actorAccountId &&
      change?.state === 'committed' &&
      change.intentDigest === candidate.intentDigest &&
      change.token === candidate.token &&
      canonical(change) === canonical({ ...candidate, state: 'committed' }) &&
      receipt.operation === mutation.operation &&
      receipt.decisionId === mutation.decisionId
    ) {
      await verifyAudit(change);
      return { decision: receipt.resultDecision, duplicate: true };
    }
    if (expectedVersion) {
      const current = await storage.entity('impactledger-decision').get(decision.id);
      if (!current) throw new DecisionError('NOT_FOUND', 'Decision not found.');
      if (current.version !== expectedVersion)
        throw new DecisionError(
          'CONFLICT',
          'This decision changed. Reload it before trying again.',
        );
    }
    if (!expectedVersion)
      return withInternalStage('storage.decision.create.transaction', async () => {
        throw error;
      });
    throw error;
  }
}
