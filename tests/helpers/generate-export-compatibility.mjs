import { writeFile } from 'node:fs/promises';
import { commitmentHarness } from './commitment-harness.mjs';
import { localAdmission } from './local-admission.mjs';
import { ForgeCommitmentLifecycleRepository } from '../../src/commitments/lifecycle-repository.mjs';
import { createCommitmentLifecycleService } from '../../src/commitments/lifecycle-service.mjs';
import { createFollowThroughExportService } from '../../src/follow-through-export/service.mjs';
import { ForgeFollowThroughRepository } from '../../src/follow-through-export/repository.mjs';
const h = commitmentHarness();
const created = await h.service.createDecisionCommitment(h.request());
if (!created.ok) throw new Error('Create failed');
let child = created.data.commitment;
const lifecycle = createCommitmentLifecycleService({
  admission: localAdmission(),
  repository: new ForgeCommitmentLifecycleRepository({ storage: h.storage }),
  decisions: h.decisions,
});
let n = 1;
for (const [actor, patch] of [
  [
    'reviewer',
    { action: 'offer', role: 'reviewer', expectedParticipationVersion: 0, expectedConsentCycle: 0 },
  ],
  [
    'manager',
    {
      action: 'confirm',
      role: 'reviewer',
      participantAccountId: 'reviewer',
      expectedParticipationVersion: 1,
      expectedConsentCycle: 1,
    },
  ],
]) {
  const result = await lifecycle.manageCommitmentParticipation({
    context: { ...h.request().context, accountId: actor },
    payload: {
      decisionId: h.parent.id,
      commitmentId: child.id,
      expectedDecisionVersion: 1,
      expectedVersion: child.version,
      clientRequestId: `${String(++n).padStart(8, '0')}-1111-4111-8111-111111111111`,
      ...patch,
    },
  });
  if (!result.ok) throw new Error(JSON.stringify(result));
  child = result.data.commitment;
}
for (const patch of [
  { action: 'accept', expectedParticipationVersion: 1, expectedConsentCycle: 1 },
  {
    action: 'submit',
    completionNote: 'Authored completion',
    expectedParticipationVersion: 2,
    expectedConsentCycle: 1,
  },
  { action: 'cancel', reason: 'Unverified', cancellationDisposition: 'unverified-closure' },
  { action: 'reopen', reason: 'Fresh consent' },
]) {
  const result = await lifecycle.actOnDecisionCommitment({
    context: h.request().context,
    payload: {
      decisionId: h.parent.id,
      commitmentId: child.id,
      expectedDecisionVersion: 1,
      expectedVersion: child.version,
      clientRequestId: `${String(++n).padStart(8, '0')}-1111-4111-8111-111111111111`,
      ...patch,
    },
  });
  if (!result.ok) throw new Error(JSON.stringify(result));
  child = result.data.commitment;
}
const service = createFollowThroughExportService({
  admission: localAdmission(),
  repository: new ForgeFollowThroughRepository({ storage: h.storage }),
  decisions: h.decisions,
});
const result = await service.exportDecisionFollowThrough({
  context: h.request().context,
  payload: { decisionId: h.parent.id },
});
if (!result.ok) throw new Error(JSON.stringify(result));
await writeFile(
  'static/hello-world/src/data-export/lifecycle-export.fixture.json',
  JSON.stringify(result, null, 2) + '\n',
);
