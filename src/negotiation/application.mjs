import { PROOF } from '../dependencies/metadata.mjs';
import { randomBytes } from 'node:crypto';
import { lifecycleInput } from '../commitments/lifecycle-validation.mjs';
import { planLifecycle } from '../commitments/lifecycle-policy.mjs';
import { publicCommitment } from '../commitments/service.mjs';
import { validReceipt } from '../commitments/storage-shapes.mjs';
import { MUTATION_ENTITY, AUDIT_ENTITY } from '../commitments/schema.mjs';
import { id, hash, fail } from '../cases/records.mjs';
export async function commitmentApplication({
  input,
  proposal,
  parent,
  child,
  actor,
  receipt,
  read,
  repository,
  lifecycleRepository,
  tenant,
}) {
  const normalized = lifecycleInput(
    {
      decisionId: parent.id,
      commitmentId: child.id,
      expectedDecisionVersion: parent.version,
      expectedVersion: child.version,
      clientRequestId: input.clientRequestId,
      patch: proposal.terms,
    },
    'update',
  );
  const fingerprint = hash([
    'proposal-application',
    receipt.id,
    proposal.id,
    proposal.version,
    proposal.termsDigest,
    actor,
    normalized,
  ]);
  const legacyId = id('commitmentmutation', [tenant, actor, receipt.id, proposal.id]);
  const existing = await read(() => repository.raw(MUTATION_ENTITY, legacyId));
  let legacy = {
    id: legacyId,
    decisionId: parent.id,
    commitmentId: child.id,
    actorAccountId: actor,
    operation: 'commitment.update',
    fingerprint,
    state: 'reserved',
    createdAt: receipt.createdAt,
    parentDecisionVersion: parent.version,
    expectedVersion: child.version,
    creationToken: randomBytes(32).toString('hex'),
    resultParticipation: {},
  };
  if (existing !== undefined) {
    if (
      !validReceipt({ ...existing, id: legacyId }) ||
      existing.fingerprint !== fingerprint ||
      existing.actorAccountId !== actor ||
      existing.state !== 'reserved' ||
      existing.commitmentId !== child.id ||
      existing.decisionId !== parent.id
    )
      fail();
    legacy = { ...existing, id: legacyId };
  }
  const plan = await planLifecycle({
    input: normalized,
    kind: 'update',
    parent,
    current: child,
    actor,
    receipt: legacy,
    readParticipant: () => {
      fail();
    },
    readLink: () => {
      fail();
    },
  });
  delete plan.next[PROOF];
  // This adapter reuses the legacy policy but claims its own actual mutation-bound audit key.
  plan.event.id = id('commitmentaudit', [legacyId, proposal.id]);
  const completed = {
    ...legacy,
    state: 'completed',
    completedAt: legacy.createdAt,
    resultCommitment: publicCommitment(plan.next),
    resultParticipation: {},
  };
  if (!validReceipt(completed)) fail();
  const operations = lifecycleRepository.prepareMutation({ parent, plan, receipt: completed });
  return {
    operations: operations.filter((o) => o.key !== parent.id),
    claims: [
      { entity: MUTATION_ENTITY, key: legacyId, receipt: legacy, isReceipt: true, existing },
      { entity: AUDIT_ENTITY, key: plan.event.id, receipt: legacy },
    ],
    legacyResult: { commitmentId: child.id, version: plan.next.version, mutationId: legacyId },
    next: plan.next,
  };
}
