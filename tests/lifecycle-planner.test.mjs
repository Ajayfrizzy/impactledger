import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DecisionError } from '../src/decisions/errors.mjs';
import { InMemoryDecisionRepository } from '../src/decisions/in-memory-repository.mjs';
import { AllowProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';

const INSTALLATION = 'installation-one';
const OTHER_INSTALLATION = 'installation-two';
const OWNER = 'account-owner';
const ADMIN = 'account-admin';

function request(payload, installationId = INSTALLATION) {
  return { payload, context: { accountId: OWNER, installationId } };
}

async function setup() {
  const repository = new InMemoryDecisionRepository();
  let clock = 0;
  const decisions = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => `2026-10-29T20:00:${String(clock++).padStart(2, '0')}.000Z`,
  });
  const created = await decisions.createDecision(
    request({
      title: 'Lifecycle safeguards',
      description: 'Define bounded and authorized deletion planning.',
      rationale: 'Deletion must preserve security and referential integrity.',
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    }),
  );
  const requested = await decisions.requestDecisionDeletion(
    request({
      decisionId: created.data.decision.id,
      expectedVersion: 1,
      clientRequestId: '22222222-2222-4222-8222-222222222222',
    }),
  );
  return { repository, decisions, decision: requested.data.decision };
}

function planner(repository, allowedInstallation = INSTALLATION) {
  return createLifecyclePlanner({
    admission: localAdmission(),
    repository,
    commitmentInventory: {
      async listDecisionCommitmentCandidates() {
        return { values: [] };
      },
      async listDecisionCommitmentAuditCandidates() {
        return { values: [] };
      },
      async listDecisionCommitmentReceiptCandidates() {
        return { values: [] };
      },
      async listCommitmentParticipantCandidates() {
        return { values: [] };
      },
    },
    installationAuthorizer: {
      async requireInstallationAdmin({ installationKey, actorAccountId }) {
        if (installationKey !== allowedInstallation || actorAccountId !== ADMIN) {
          throw new DecisionError('FORBIDDEN', 'Installation administration is required.');
        }
      },
    },
  });
}

describe('privileged lifecycle planning (local simulation)', () => {
  test('requires a trusted administrator and installation boundary', async () => {
    const { repository, decision } = await setup();
    await assert.rejects(
      planner(repository).planDecisionDeletion({
        installationKey: INSTALLATION,
        actorAccountId: OWNER,
        targetDecisionId: decision.id,
      }),
      (error) => error.code === 'FORBIDDEN',
    );
    await assert.rejects(
      planner(repository).planDecisionDeletion({
        installationKey: OTHER_INSTALLATION,
        actorAccountId: ADMIN,
        targetDecisionId: decision.id,
      }),
      (error) => error.code === 'FORBIDDEN',
    );
  });

  test('returns bounded dependencies and never marks a decision safe to delete', async () => {
    const { repository, decision } = await setup();
    const plan = await planner(repository).planDecisionDeletion({
      installationKey: INSTALLATION,
      actorAccountId: ADMIN,
      targetDecisionId: decision.id,
      limit: 1,
    });

    assert.equal(plan.decision.deletionState, 'requested');
    assert.equal(plan.safeToDelete, false);
    assert.equal(plan.limits.storageReads, 11);
    assert.equal(plan.limits.maxStorageReads, 14);
    assert.equal(plan.dependencies.auditEvents.values.length, 1);
    assert.equal(plan.dependencies.auditEvents.truncated, true);
    assert.ok(plan.blockers.includes('dependency-scan-truncated'));
    assert.ok(plan.blockers.includes('inbound-decision-reference-scan-unavailable'));
    assert.ok(plan.blockers.includes('audit-retention-decision-required'));
    assert.deepEqual(Object.keys(plan.dependencies.completedMutations.values[0]).sort(), [
      'completedAt',
      'createdAt',
      'id',
      'operation',
    ]);
  });

  test('fails safely after an interrupted storage read', async () => {
    const { repository, decision } = await setup();
    repository.failNextOperation = true;
    await assert.rejects(
      planner(repository).planDecisionDeletion({
        installationKey: INSTALLATION,
        actorAccountId: ADMIN,
        targetDecisionId: decision.id,
      }),
      (error) =>
        error.code === 'INTERNAL_ERROR' &&
        error.message === 'The deletion inventory could not be verified.',
    );
  });
});
