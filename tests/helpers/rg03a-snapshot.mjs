// Reconcile only the explicitly accepted R-G03A ownership additions; unknown state still fails exact equality.
import assert from 'node:assert/strict';
import { validCommitted, CHANGE_ENTITY } from '../../src/changes/records.mjs';
import { auditIdentity, OWNERSHIP, validOwnership } from '../../src/decisions/ownership.mjs';
import {
  DECISION_ENTITY,
  AUDIT_ENTITY,
  MUTATION_ENTITY,
} from '../../src/decisions/forge-repository.mjs';
export function supportedSnapshot(actual, expected) {
  const result = structuredClone(actual),
    receipts = new Map(actual[MUTATION_ENTITY]);
  for (const [key, record] of result[MUTATION_ENTITY]) {
    const old = expected[MUTATION_ENTITY].find(([id]) => id === key)?.[1];
    if (record.creationToken && !old?.creationToken) {
      assert.match(record.creationToken, /^[a-f0-9]{64}$/);
      assert.ok(record.changeEvidenceVersion === 2 || [0, 2].includes(record.auditIdentityVersion));
      delete record.creationToken;
      delete record.changeEvidenceVersion;
      delete record.auditIdentityVersion;
    }
  }
  result[CHANGE_ENTITY] = result[CHANGE_ENTITY].filter(([key, record]) => {
    if (expected[CHANGE_ENTITY].some(([id]) => id === key)) return true;
    assert.ok(validCommitted({ ...record, state: 'committed' }, key));
    const receipt = receipts.get(record.mutationId);
    assert.ok(receipt);
    assert.equal(record.token, receipt.creationToken);
    assert.equal(record.fingerprint, receipt.fingerprint);
    assert.equal(record.operation, receipt.operation);
    assert.equal(record.decisionId, receipt.decisionId);
    assert.equal(record.actorAccountId, receipt.actorAccountId);
    assert.equal(record.state, receipt.state === 'completed' ? 'committed' : 'reserved');
    return false;
  });
  for (const entity of [DECISION_ENTITY, AUDIT_ENTITY])
    result[entity] = result[entity].filter(([key, record]) => {
      const old = expected[entity].find(([id]) => id === key)?.[1];
      if (!record.creationState || old?.creationState) return true;
      assert.ok(validOwnership(record));
      const receipt = receipts.get(record.creationReceiptId);
      assert.ok(receipt);
      assert.equal(record.creationToken, receipt.creationToken);
      const change = actual[CHANGE_ENTITY].find(
        ([, value]) => value.mutationId === record.creationReceiptId,
      )?.[1];
      if (change) assert.equal(record.creationFingerprint, change.intentDigest);
      if (entity === DECISION_ENTITY) assert.equal(key, receipt.decisionId);
      else {
        const action =
          receipt.operation === 'decision.create'
            ? 'decision.created'
            : receipt.operation === 'decision.update'
              ? 'decision.updated'
              : receipt.operation === 'decision.work-link.remove'
                ? 'decision.work-link.removed'
                : 'decision.work-link.created';
        assert.equal(key, auditIdentity(record.creationReceiptId, action));
      }
      if (record.creationState === 'reserved') {
        assert.deepEqual(Object.keys(record).sort(), OWNERSHIP.slice().sort());
        assert.equal(old, undefined);
        return false;
      }
      for (const k of OWNERSHIP) delete record[k];
      return true;
    });
  return result;
}
