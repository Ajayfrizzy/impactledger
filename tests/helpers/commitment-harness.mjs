import { localAdmission } from './local-admission.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { createCommitmentService } from '../../src/commitments/service.mjs';
import { COMMITMENT_ENTITIES } from '../../src/commitments/schema.mjs';
import { ForgeDecisionRepository, DECISION_ENTITY } from '../../src/decisions/forge-repository.mjs';
import { FakeStorage } from './fake-storage.mjs';

export const PARENT_ID = 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
export const REQUEST_ID = '12345678-1234-4234-8234-123456789abc';
export function commitmentHarness() {
  const storage = new FakeStorage({ rejectUndeclaredId: true });
  for (const entity of COMMITMENT_ENTITIES) storage.entities.set(entity.name, new Map());
  const parent = {
    id: PARENT_ID,
    title: 'Parent',
    status: 'approved',
    ownerAccountId: 'manager',
    createdByAccountId: 'creator',
    version: 1,
  };
  const { id, ...value } = parent;
  storage.entities.get(DECISION_ENTITY).set(id, value);
  const repository = new ForgeCommitmentRepository({ storage });
  const decisions = new ForgeDecisionRepository({ storage });
  const diagnostics = [];
  const service = createCommitmentService({
    admission: localAdmission(),
    repository,
    decisions,
    now: () => '2026-11-16T12:00:00.000Z',
    diagnosticLogger: (value) => diagnostics.push(value),
  });
  const request = (patch = {}, actor = 'manager') => ({
    context: { accountId: actor, installationId: 'installation-a' },
    payload: {
      decisionId: PARENT_ID,
      expectedDecisionVersion: 1,
      clientRequestId: REQUEST_ID,
      title: 'Follow through',
      assigneeAccountId: actor,
      ...patch,
    },
  });
  return { storage, repository, decisions, service, request, parent, diagnostics };
}
