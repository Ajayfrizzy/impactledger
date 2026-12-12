import { createWorkLinkService } from '../src/work-links/service.mjs';
import { AllowWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { dependencyHarness } from './helpers/dependency-harness.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { exerciseJudgingWriter as exerciseHostedWriter } from './helpers/hosted-writer.mjs';
import { initializeConsistency } from '../src/dependencies/consistency.mjs';
import { ok } from './helpers/case-harness.mjs';
const families = {
  createDecision: async (h) => [
    h.request({
      clientRequestId: h.uuid(),
      title: 'Planned dynamically created fictional root',
      description: 'Private test scope',
      rationale: 'Exact compiled key inventory',
    }),
    h.decisionService.createDecision,
  ],
  updateDecision: async (h) => [
    h.request({
      decisionId: h.parent.id,
      expectedVersion: 1,
      clientRequestId: h.uuid(),
      patch: { title: 'Admitted revision' },
    }),
    h.decisionService.updateDecision,
  ],
  transitionDecision: async (h) => [
    h.request({
      decisionId: h.parent.id,
      expectedVersion: 1,
      clientRequestId: h.uuid(),
      status: 'proposed',
    }),
    h.decisionService.transitionDecision,
  ],
  requestDecisionDeletion: async (h) => [
    h.request({ decisionId: h.parent.id, expectedVersion: 1, clientRequestId: h.uuid() }),
    h.decisionService.requestDecisionDeletion,
  ],
  cancelDecisionDeletion: async (h) => {
    ok(
      await h.decisionService.requestDecisionDeletion(
        h.request({ decisionId: h.parent.id, expectedVersion: 1, clientRequestId: h.uuid() }),
      ),
    );
    return [
      h.request({ decisionId: h.parent.id, expectedVersion: 2, clientRequestId: h.uuid() }),
      h.decisionService.cancelDecisionDeletion,
    ];
  },
  createDecisionCommitment: async (h) => [
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      clientRequestId: h.uuid(),
      title: 'Planned dynamic fictional child',
      assigneeAccountId: 'manager',
    }),
    h.commitments.createDecisionCommitment,
  ],
  actOnDecisionCommitment: async (h) => {
    const child = await h.newChild();
    return [
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        commitmentId: child.id,
        expectedVersion: 1,
        clientRequestId: h.uuid(),
        action: 'accept',
        expectedParticipationVersion: 1,
        expectedConsentCycle: 1,
      }),
      h.lifecycle.actOnDecisionCommitment,
    ];
  },
  updateDecisionCommitment: async (h) => {
    const child = await h.newChild();
    return [
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        commitmentId: child.id,
        expectedVersion: 1,
        clientRequestId: h.uuid(),
        patch: { title: 'Admitted scope revision' },
      }),
      h.lifecycle.updateDecisionCommitment,
    ];
  },
  manageCommitmentParticipation: async (h) => {
    const child = await h.newChild();
    return [
      h.request(
        {
          decisionId: h.parent.id,
          expectedDecisionVersion: 1,
          commitmentId: child.id,
          expectedVersion: 1,
          clientRequestId: h.uuid(),
          role: 'reviewer',
          action: 'offer',
          expectedParticipationVersion: 0,
          expectedConsentCycle: 0,
        },
        'reviewer',
      ),
      h.lifecycle.manageCommitmentParticipation,
    ];
  },
  createImpactCase: async (h) => [h.createRequest(), h.service.createImpactCase],
  actImpactCase: async (h) => {
    const c = await h.create();
    return [h.actRequest(c.id, 'assess'), h.service.actImpactCase];
  },
  linkImpactCaseCommitment: async (h) => {
    const c = await h.create();
    ok(await h.act(c.id, 'assess'));
    const child = await h.newChild();
    return [h.linkRequest(c.id, child.id), h.service.linkImpactCaseCommitment];
  },
  createDependencyWorkspace: async (h) => [
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      clientRequestId: h.uuid(),
      title: 'Admitted workspace',
      description: 'No arbitrary workspace access',
    }),
    h.dependencies.createDependencyWorkspace,
  ],
  enrollDependencyCommitment: async (h) => {
    const w = await h.newWorkspace(),
      child = await h.newChild();
    return [
      h.base(w, { commitmentId: child.id, expectedCommitmentVersion: 1 }),
      h.dependencies.enrollDependencyCommitment,
    ];
  },
  mutateDependencyEdge: async (h) => {
    const w = await h.newWorkspace(),
      a = await h.newChild(),
      b = await h.newChild();
    ok(await h.enroll(w, a));
    ok(await h.enroll(w, b));
    return [
      h.base(w, {
        action: 'propose',
        prerequisiteId: a.id,
        dependentId: b.id,
        parentVersions: { [h.parent.id]: 1 },
        rationale: 'Explicit admitted dependency',
      }),
      h.dependencies.mutateDependencyEdge,
    ];
  },
};
function workLinks(h) {
  return createWorkLinkService({
    admission: h.admission,
    repository: h.decisions,
    workItemProvider: new AllowWorkItemProvider(
      new Map([
        [
          '2',
          {
            id: '2',
            key: 'IMP-2',
            summary: 'Fictional admitted work item',
            statusName: 'Open',
            projectKey: 'IMP',
          },
        ],
      ]),
    ),
    now: h.now,
  });
}
const linkPayload = (h) => ({
  decisionId: h.parent.id,
  jiraIssue: '2',
  relationshipIntent: 'implements',
  clientRequestId: h.uuid(),
});
families.createDecisionWorkLink = async (h) => [
  h.request(linkPayload(h)),
  workLinks(h).createWorkLink,
];
families.removeDecisionWorkLink = async (h) => {
  const service = workLinks(h),
    link = ok(await service.createWorkLink(h.request(linkPayload(h)))).link;
  return [
    h.request({
      decisionId: h.parent.id,
      workLinkId: link.id,
      expectedVersion: link.version,
      clientRequestId: h.uuid(),
    }),
    service.removeWorkLink,
  ];
};
for (const resolver of ['createImpactProposal', 'actImpactProposal', 'applyImpactProposal'])
  families[resolver] = async (h) => {
    const c = await h.create();
    ok(await h.act(c.id, 'assess'));
    await h.consent(c.id);
    const base = (extra) =>
      h.request({
        decisionId: h.parent.id,
        expectedDecisionVersion: 1,
        caseId: c.id,
        expectedVersion: h.current(c.id).version,
        clientRequestId: h.uuid(),
        ...extra,
      });
    if (resolver === 'createImpactProposal')
      return [
        base({ kind: 'case', terms: { proposedResolution: 'Reviewed replacement resolution' } }),
        h.negotiation.createImpactProposal,
      ];
    let p = ok(
      await h.negotiation.createImpactProposal(
        base({ kind: 'case', terms: { proposedResolution: 'Reviewed replacement resolution' } }),
      ),
    ).proposal;
    if (resolver === 'applyImpactProposal')
      p = ok(
        await h.negotiation.actImpactProposal(
          base({
            proposalId: p.id,
            expectedProposalVersion: p.version,
            termsDigest: p.termsDigest,
            action: 'accept',
          }),
        ),
      ).proposal;
    return [
      base({
        proposalId: p.id,
        expectedProposalVersion: p.version,
        termsDigest: p.termsDigest,
        ...(resolver === 'actImpactProposal' ? { action: 'accept' } : {}),
      }),
      h.negotiation[resolver],
    ];
  };
for (const [resolver, prepare] of Object.entries(families))
  test(`R-G03C JUDGING actual ${resolver} writer is admission-fenced and historical replay remains valid`, async () => {
    const h = await dependencyHarness({ installationId: INSTALLATION });
    await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
    const [request, action] = await prepare(h);
    const result = await exerciseHostedWriter(h, resolver, request, action);
    assert.ok(result.ledger.keys >= 2);
    await writeFile(
      `docs/archive/reports/evidence/R-G03C/judging-writer-${resolver}.json`,
      JSON.stringify(result.ledger, null, 2) + '\n',
    );
  });

for (const variant of ['equivalent-receipt-only', 'reactivation'])
  test(`R-G03C JUDGING actual work-association ${variant} SDK branch is fenced`, async () => {
    const h = await dependencyHarness({ installationId: INSTALLATION });
    await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
    const service = workLinks(h),
      link = ok(await service.createWorkLink(h.request(linkPayload(h)))).link;
    if (variant === 'reactivation')
      ok(
        await service.removeWorkLink(
          h.request({
            decisionId: h.parent.id,
            workLinkId: link.id,
            expectedVersion: link.version,
            clientRequestId: h.uuid(),
          }),
        ),
      );
    const result = await exerciseHostedWriter(
      h,
      'createDecisionWorkLink',
      h.request(linkPayload(h)),
      service.createWorkLink,
    );
    await writeFile(
      `docs/archive/reports/evidence/R-G03C/judging-writer-work-link-${variant}.json`,
      JSON.stringify(result.ledger, null, 2) + '\n',
    );
  });

test('R-G03C JUDGING only the approved actImpactCase join to participation proposal composition is admitted', async () => {
  const h = await dependencyHarness({ installationId: INSTALLATION });
  await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
  const c = await h.create();
  const request = h.actRequest(
    c.id,
    'join',
    { expectedParticipantVersion: 0, consentGeneration: h.current(c.id).consentGeneration },
    'reviewer',
  );
  const result = await exerciseHostedWriter(h, 'actImpactCase', request, h.service.actImpactCase);
  assert.equal(result.result.data.proposal.kind, 'participation');
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-writer-composed-participation.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});

test('R-G03C JUDGING combined enrolled commitment proposal application retains both domain engines and one admission guard', async () => {
  const h = await dependencyHarness({ installationId: INSTALLATION });
  await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
  const c = await h.create();
  ok(await h.act(c.id, 'assess'));
  const child = await h.newChild(),
    w = await h.newWorkspace();
  ok(await h.enroll(w, child));
  ok(await h.childAct(child.id, 'accept'));
  ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, child.id)));
  await h.consent(c.id);
  const base = (extra) =>
    h.request({
      decisionId: h.parent.id,
      expectedDecisionVersion: 1,
      caseId: c.id,
      expectedVersion: h.current(c.id).version,
      clientRequestId: h.uuid(),
      ...extra,
    });
  let p = ok(
    await h.negotiation.createImpactProposal(
      base({
        kind: 'commitment',
        targetId: child.id,
        expectedTargetVersion: h.child(child.id).version,
        terms: { title: 'Applied through both reviewed engines' },
      }),
    ),
  ).proposal;
  p = ok(
    await h.negotiation.actImpactProposal(
      base({
        proposalId: p.id,
        expectedProposalVersion: p.version,
        termsDigest: p.termsDigest,
        action: 'accept',
      }),
    ),
  ).proposal;
  const result = await exerciseHostedWriter(
    h,
    'applyImpactProposal',
    base({ proposalId: p.id, expectedProposalVersion: p.version, termsDigest: p.termsDigest }),
    h.negotiation.applyImpactProposal,
  );
  assert.ok(result.ledger.conditions.some((v) => v.entity === 'impactledger-commitment'));
  assert.ok(
    result.ledger.conditions.some((v) => v.entity === 'impactledger-dependency-consistency'),
  );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/judging-writer-combined-commitment-application.json',
    JSON.stringify(result.ledger, null, 2) + '\n',
  );
});
