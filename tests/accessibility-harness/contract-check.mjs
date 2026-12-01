// Additional test-only file: execute adapter negatives and backend-validator parity without a browser.
import ts from '../../static/hello-world/node_modules/typescript/lib/typescript.js';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { lifecycleInput } from '../../src/commitments/lifecycle-validation.mjs';
const dir = await mkdtemp(path.join(tmpdir(), 'harness-contract-'));
for (const name of ['validation', 'scenarios', 'controller', 'bridge']) {
  const transpiled = ts.transpileModule(
    await readFile(new URL(`./${name}.ts`, import.meta.url), 'utf8'),
    {
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    },
  );
  assert.deepEqual(transpiled.diagnostics, [], `${name} must parse without transpiler diagnostics`);
  let code = transpiled.outputText;
  for (const dep of ['validation', 'scenarios', 'controller'])
    code = code
      .replaceAll(`'./${dep}'`, `'./${dep}.mjs'`)
      .replaceAll(`"./${dep}"`, `"./${dep}.mjs"`);
  await writeFile(path.join(dir, `${name}.mjs`), code);
}
const { invoke } = await import(path.join(dir, 'bridge.mjs'));
const { validate } = await import(path.join(dir, 'validation.mjs'));
let passed = 0;
for (const limit of [-1, 0, 0.5, 51, '20', null]) {
  const r = await invoke('listDecisions', { limit });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'VALIDATION_ERROR');
  passed++;
}
for (const limit of [1, 20, 50]) {
  assert.equal((await invoke('listDecisions', { limit })).ok, true);
  passed++;
}
assert.equal((await invoke('getDecision', {})).ok, false);
passed++;
console.log(`${passed} adapter assertions passed`);
const value = {
  decisionId: `decision_${'1'.repeat(32)}`,
  commitmentId: `commitment_${'2'.repeat(32)}`,
  expectedVersion: 1,
  expectedDecisionVersion: 1,
  clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  patch: { description: null },
};
let parity = 0;
for (const description of [
  'x'.repeat(3999),
  'x'.repeat(4000),
  'x'.repeat(4001),
  'x'.repeat(4500),
  '',
  '  ',
  null,
  undefined,
  1,
  false,
  {},
]) {
  const input = { ...value, patch: { description } };
  let backend = true;
  try {
    lifecycleInput(input, 'update');
  } catch {
    backend = false;
  }
  assert.equal(
    validate('updateDecisionCommitment', input, Object.keys(input)) === undefined,
    backend,
    `description ${String(description).length}`,
  );
  parity++;
}
console.log(`${parity} differential description assertions passed`);
const backend = await import('../../src/decisions/validation.mjs');
const childValidators = await import('../../src/commitments/validation.mjs');
const { fields, supportedResolvers } = await import(path.join(dir, 'bridge.mjs'));
const { RESOLVER_CLASSES } = await import('../../src/admission/registry.mjs');
let matrix = 0;
for (const name of supportedResolvers) {
  assert.ok(Object.hasOwn(RESOLVER_CLASSES, name));
  for (const malformed of [null, [], 1, 'x', { unexpected: true }]) {
    assert.notEqual(validate(name, malformed, fields[name]), undefined);
    matrix++;
  }
  if (fields[name].includes('limit')) {
    for (const limit of [-1, 0, 0.5, 51, '1', null, undefined, 1, 50]) {
      const payload = {
        ...(fields[name].includes('decisionId') ? { decisionId: value.decisionId } : {}),
        ...(fields[name].includes('commitmentId') ? { commitmentId: value.commitmentId } : {}),
        limit,
      };
      let accepted = true;
      try {
        backend.pageLimit(limit);
      } catch {
        accepted = false;
      }
      assert.equal(validate(name, payload, fields[name]) === undefined, accepted);
      matrix++;
    }
  }
}
for (const kind of ['update', 'act', 'participation']) {
  const name =
    kind === 'update'
      ? 'updateDecisionCommitment'
      : kind === 'act'
        ? 'actOnDecisionCommitment'
        : 'manageCommitmentParticipation';
  const input =
    kind === 'update'
      ? value
      : kind === 'act'
        ? {
            ...value,
            patch: undefined,
            action: 'submit',
            completionNote: 'Fictional work',
            expectedParticipationVersion: 1,
            expectedConsentCycle: 1,
          }
        : {
            ...value,
            patch: undefined,
            action: 'offer',
            role: 'reviewer',
            expectedParticipationVersion: 0,
            expectedConsentCycle: 0,
          };
  if (kind !== 'update') delete input.patch;
  for (const key of Object.keys(input))
    for (const bad of [null, [], {}, '', false, -1]) {
      const payload = { ...input, [key]: bad };
      let accepted = true;
      try {
        lifecycleInput(payload, kind === 'act' ? 'action' : kind);
      } catch {
        accepted = false;
      }
      assert.equal(
        validate(name, payload, fields[name]) === undefined,
        accepted,
        `${name}.${key} ${JSON.stringify(bad)}`,
      );
      matrix++;
    }
}
void childValidators;
console.log(`${matrix} registry/field/differential matrix assertions passed`);
const controller = await import(path.join(dir, 'controller.mjs'));
controller.reset('populated');
const approvedBefore = structuredClone(controller.state);
// G.4 historical failure retained in report; correct the assertion, not production immutability.
let result = await invoke('updateDecision', {
  decisionId: value.decisionId,
  expectedVersion: 1,
  clientRequestId: value.clientRequestId,
  patch: { title: 'Fictional revised' },
});
assert.equal(result.ok, false);
assert.equal(result.error.code, 'INVALID_TRANSITION');
assert.deepEqual(controller.state, approvedBefore);
assert.equal(controller.state.decision.version, 1);
assert.equal(controller.state.decisionAudit.length, 0);
assert.equal(controller.state.mutationReceipts.length, 0);
assert.deepEqual(
  (await invoke('listDecisionAudit', { decisionId: value.decisionId })).data.values,
  [],
);
// G.4-contained deletion workflows remain unsupported. Assert rejection rather than fake success.
for (const name of ['requestDecisionDeletion', 'cancelDecisionDeletion']) {
  controller.reset('populated');
  const before = structuredClone(controller.state);
  await assert.rejects(
    invoke(name, {
      decisionId: value.decisionId,
      expectedVersion: name === 'cancelDecisionDeletion' ? 2 : 1,
      clientRequestId: value.clientRequestId,
    }),
    /Unsupported harness contextual/,
  );
  assert.deepEqual(controller.state, before);
}
controller.reset('export-failure');
assert.equal((await invoke('exportDecisionData', { decisionId: value.decisionId })).ok, false);
assert.equal(
  (await invoke('exportDecisionData', { decisionId: value.decisionId })).data.schemaVersion,
  'impactledger.decision-export.v2',
);
controller.reset('loading');
const held = invoke('listDecisions', {});
controller.release();
assert.equal((await held).ok, true);
const obsolete = invoke('listDecisions', {});
const rejection = assert.rejects(obsolete, /session reset/);
controller.reset('populated');
await rejection;
controller.reset('populated');
const first = await invoke('listDecisions', {});
const second = await invoke('listDecisions', { cursor: first.data.nextCursor });
assert.equal(second.data.values.length, 0);
controller.reset('review');
result = await invoke('actOnDecisionCommitment', {
  decisionId: value.decisionId,
  commitmentId: value.commitmentId,
  expectedDecisionVersion: 1,
  expectedVersion: 1,
  clientRequestId: value.clientRequestId,
  action: 'accept-completion',
  expectedParticipationVersion: 1,
  expectedConsentCycle: 1,
});
assert.equal(result.data.commitment.status, 'fulfilled');
console.log(
  'Approved immutability, two unsupported deletion cases, and six export/reset/deferred/pagination/review cases passed',
);

// Contextual security regression: revoked reviewer consent must never fulfill work.
controller.reset('review');
controller.state.participants.find((p) => p.role === 'reviewer').state = 'revoked';
const revoked = await invoke('actOnDecisionCommitment', {
  decisionId: value.decisionId,
  commitmentId: value.commitmentId,
  expectedDecisionVersion: 1,
  expectedVersion: 1,
  clientRequestId: value.clientRequestId,
  action: 'accept-completion',
  expectedParticipationVersion: 1,
  expectedConsentCycle: 999,
});
assert.equal(
  revoked.ok,
  false,
  'SECURITY BLOCKER: revoked reviewer / stale consent cycle must not receive successful completion',
);

// Node-only oracle: execute production validation/policy, never bundle them into the browser adapter.
const { planLifecycle } = await import('../../src/commitments/lifecycle-policy.mjs');
const { toResolverResult } = await import('../../src/decisions/errors.mjs');
const { participantId, publicCommitment } = await import('../../src/commitments/service.mjs');
const { reviewScripts } = await import(path.join(dir, 'scenarios.mjs'));
let contextual = 0;
for (const step of reviewScripts) {
  controller.reset(step.scenario);
  // Includes the original regression's explicitly mutated context.
  Object.assign(controller.state, structuredClone(step.before));
  const input = { ...step.payload, clientRequestId: value.clientRequestId };
  const before = structuredClone(controller.state);
  const oracleBefore = structuredClone(step.before);
  const oracle = await toResolverResult(
    async () => {
      const validated = lifecycleInput(input, 'action');
      const plan = await planLifecycle({
        input: validated,
        kind: 'act',
        parent: oracleBefore.decision,
        current: {
          ...oracleBefore.commitment,
          creationState: 'committed',
          creationToken: '6'.repeat(64),
          creationFingerprint: '7'.repeat(64),
          creationReceiptId: `commitmentmutation_${'5'.repeat(32)}`,
        },
        actor: step.actor,
        receipt: {
          createdAt: '2026-11-20T12:00:00.000Z',
          id: `commitmentmutation_${'5'.repeat(32)}`,
          creationToken: '6'.repeat(64),
          fingerprint: '7'.repeat(64),
        },
        readParticipant: async (id) => {
          const p = oracleBefore.participants.find(
            (p) => participantId(oracleBefore.commitment.id, p.accountId, p.role) === id,
          );
          return (
            p && {
              ...p,
              id,
              creationState: 'committed',
              creationToken: '6'.repeat(64),
              creationFingerprint: '7'.repeat(64),
              creationReceiptId: `commitmentmutation_${'5'.repeat(32)}`,
            }
          );
        },
        readLink: async () => {
          throw Error('Unexpected link read');
        },
      });
      return { commitment: publicCommitment(plan.next), duplicate: false, historical: false };
    },
    { diagnosticLogger: () => assert.fail('Unexpected backend diagnostic') },
  );
  assert.deepEqual(oracleBefore, step.before, `${step.id} policy does not mutate input`);
  assert.deepEqual(oracle, step.response, `${step.id} production policy envelope`);
  const actual = await invoke(step.operation, input);
  assert.deepEqual(actual, oracle, `${step.id} contextual envelope parity`);
  assert.deepEqual(controller.state, step.after, `${step.id} exact resulting snapshot`);
  if (!actual.ok) {
    assert.deepEqual(controller.state, before, `${step.id} no fictional state change`);
    assert.equal(controller.state.commitment.status, 'submitted');
  }
  contextual++;
}
assert.equal(revoked.error.code, 'CONFLICT');
console.log(
  `${contextual} contextual script/policy comparisons passed; original revoked regression retained`,
);
let unsupported = 0;
for (const input of [
  { ...value, patch: { title: 'Structurally valid but unscripted' } },
  { ...value, patch: { description: null } },
]) {
  controller.reset('populated');
  const before = structuredClone(controller.state);
  await assert.rejects(invoke('updateDecisionCommitment', input), /Unsupported harness contextual/);
  assert.deepEqual(controller.state, before);
  unsupported++;
}
controller.reset('review');
for (const patch of [
  { expectedConsentCycle: 999 },
  { expectedParticipationVersion: 2 },
  { action: 'reject-completion', reason: 'Unscripted' },
]) {
  const before = structuredClone(controller.state);
  await assert.rejects(
    invoke('actOnDecisionCommitment', {
      ...reviewScripts[0].payload,
      ...patch,
      clientRequestId: value.clientRequestId,
    }),
    /Unsupported harness contextual/,
  );
  assert.deepEqual(controller.state, before);
  unsupported++;
}
for (const name of ['manageCommitmentParticipation', 'createDecision', 'unknownResolver']) {
  controller.reset('populated');
  const before = structuredClone(controller.state);
  const payload =
    name === 'manageCommitmentParticipation'
      ? {
          ...value,
          action: 'offer',
          role: 'reviewer',
          expectedParticipationVersion: 0,
          expectedConsentCycle: 0,
        }
      : {
          title: 'Unscripted',
          description: 'Unscripted',
          rationale: 'Unscripted',
          clientRequestId: value.clientRequestId,
        };
  delete payload.patch;
  await assert.rejects(invoke(name, payload), /Unsupported harness/);
  assert.deepEqual(controller.state, before);
  unsupported++;
}
controller.reset('review');
const successPayload = { ...reviewScripts[0].payload, clientRequestId: value.clientRequestId };
await invoke('actOnDecisionCommitment', successPayload);
const completed = structuredClone(controller.state);
await assert.rejects(invoke('actOnDecisionCommitment', successPayload), /Unsupported harness/);
assert.deepEqual(controller.state, completed);
console.log(
  `${unsupported + 1} unsupported/consumed-step checks passed; no generic lifecycle fallback`,
);

// G.5 Node-only service oracle. No production service/repository is imported by the browser graph.
const { createDecisionService, decisionCapabilities, stableId } =
  await import('../../src/decisions/service.mjs');
const { InMemoryDecisionRepository } = await import('../../src/decisions/in-memory-repository.mjs');
const { AllowProjectAuthorizer } = await import('../../src/decisions/project-authorizer.mjs');
const { localAdmission } = await import('../helpers/local-admission.mjs');
const { decisionScripts, fixtureActor } = await import(path.join(dir, 'scenarios.mjs'));
const installation = 'fictional-installation';
const fixedTime = '2026-11-20T12:00:00.000Z';
const repositorySnapshot = async (repository, id) => ({
  decision: await repository.getDecision(installation, id),
  audit: (await repository.listAuditEvents(installation, id, { limit: 50 })).values,
  reserved: (
    await repository.listMutations(installation, { decisionId: id, state: 'reserved', limit: 50 })
  ).values,
  completed: (
    await repository.listMutations(installation, { decisionId: id, state: 'completed', limit: 50 })
  ).values,
});
let decisions = 0;
for (const step of decisionScripts) {
  const repository = new InMemoryDecisionRepository();
  const seed = {
    id: stableId('mutation', 'fictional-seed'),
    fingerprint: 'fixture-seed',
    actorAccountId: 'fictional-owner',
    operation: 'decision.create',
    decisionId: step.before.decision.id,
    state: 'reserved',
    createdAt: fixedTime,
  };
  await repository.createDecisionWithAudit(
    installation,
    step.before.decision,
    {
      id: `audit_${'9'.repeat(32)}`,
      decisionId: step.before.decision.id,
      action: 'decision.created',
      actorAccountId: 'fictional-owner',
      occurredAt: fixedTime,
      decisionVersion: 1,
      changes: {},
    },
    seed,
  );
  const service = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => fixedTime,
    diagnosticLogger: () => assert.fail('Unexpected decision diagnostic'),
  });
  const before = await repositorySnapshot(repository, step.before.decision.id);
  const request = {
    context: { accountId: step.actor, installationId: installation },
    payload: { ...step.payload, clientRequestId: value.clientRequestId },
  };
  const expected = await service.updateDecision(request);
  const after = await repositorySnapshot(repository, step.before.decision.id);
  assert.deepEqual(expected, step.response, `${step.id} actual backend response`);
  assert.deepEqual(
    decisionCapabilities(step.before.decision, step.actor),
    step.before.capabilities,
    `${step.id} actual capability parity`,
  );
  assert.equal(fixtureActor(step.scenario), step.actor);
  controller.reset(step.scenario);
  Object.assign(controller.state, structuredClone(step.before));
  const fixtureBefore = structuredClone(controller.state);
  const actual = await invoke(step.operation, request.payload);
  assert.deepEqual(actual, expected, `${step.id} scripted envelope parity`);
  assert.deepEqual(controller.state, step.after, `${step.id} full snapshot`);
  if (!actual.ok) {
    assert.deepEqual(controller.state, fixtureBefore);
    assert.deepEqual(after.decision, before.decision);
    assert.deepEqual(after.audit, before.audit);
    assert.deepEqual(after.completed, before.completed);
    // Stale updates can legitimately reserve a backend receipt before optimistic rejection.
    if (actual.error.code !== 'CONFLICT') assert.deepEqual(after.reserved, before.reserved);
    assert.equal(controller.state.decision.version, fixtureBefore.decision.version);
    assert.deepEqual(controller.state.mutationReceipts, fixtureBefore.mutationReceipts);
  } else {
    assert.equal(controller.state.decision.version, 2);
    assert.equal(controller.state.decision.title, 'Fictional revised');
    assert.equal(after.audit.length, before.audit.length + 1);
    const added = after.audit.filter((e) => !before.audit.some((b) => b.id === e.id));
    assert.deepEqual(added, step.after.decisionAudit);
    assert.equal(after.completed.length, before.completed.length + 1);
    assert.equal(controller.state.mutationReceipts.length, 0, 'No receipt simulation in browser');
    const detail = await invoke('getDecision', { decisionId: controller.state.decision.id });
    assert.deepEqual(detail.data.decision, step.after.decision);
    assert.deepEqual(detail.data.auditEvents, step.after.decisionAudit);
  }
  decisions++;
}
console.log(`${decisions} decision service/envelope/capability/state comparisons passed`);
controller.reset('draft-edit');
let edited = await invoke('updateDecision', {
  ...decisionScripts.find((s) => s.id === 'draft-edit-update').payload,
  clientRequestId: value.clientRequestId,
});
assert.equal(edited.ok, true);
const winning = structuredClone(controller.state);
edited = await invoke('updateDecision', {
  ...decisionScripts.find((s) => s.id === 'draft-edit-stale-update').payload,
  clientRequestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
});
assert.equal(edited.error.code, 'CONFLICT');
assert.deepEqual(controller.state, winning);
await assert.rejects(
  invoke('updateDecision', {
    decisionId: winning.decision.id,
    expectedVersion: 2,
    patch: { title: 'Unscripted' },
    clientRequestId: value.clientRequestId,
  }),
  /Unsupported harness/,
);
assert.deepEqual(controller.state, winning);
console.log('Sequential draft success/stale/unsupported checks passed');
