import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { format } from 'prettier';
import { caseHarness } from './helpers/case-harness.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { AllowWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createChangeService } from '../src/changes/service.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';
import { ForgeCommitmentRepository } from '../src/commitments/forge-repository.mjs';
import { createConsequenceService } from '../src/consequences/service.mjs';
import { ForgeConsequenceRepository } from '../src/consequences/repository.mjs';
import { candidate } from '../static/hello-world/src/impact-assessment/map-contract.ts';
test('R-G03C finite Graph-candidate case flow uses actual guarded services and current-user stand-ins', async () => {
  const h = await caseHarness({ installationId: INSTALLATION }),
    judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  judge.tick(120000);
  const links = createWorkLinkService({
    repository: h.decisions,
    workItemProvider: new AllowWorkItemProvider(),
    now: h.now,
  });
  const changes = createChangeService({ repository: h.changes, decisions: h.decisions });
  const graph = createGraphContextService({
    repository: h.decisions,
    provider: h.provider,
    commitmentsRepository: new ForgeCommitmentRepository({ storage: h.storage }),
    changesRepository: h.changes,
    caseRepository: h.repository,
    now: h.now,
  });
  const consequences = createConsequenceService({
    repository: new ForgeConsequenceRepository({ storage: h.storage }),
    now: h.now,
  });
  const call = async (name, payload, fn) => {
    const result = await judge.invoke(name, payload, (r) =>
      fn({ ...r, context: { ...h.request({}).context, ...r.context } }),
    );
    assert.equal(result.ok, true, JSON.stringify({ name, result, ledger: judge.ledger.at(-1) }));
    return result;
  };
  const created = await call(
    'createDecision',
    {
      clientRequestId: '00000301-1111-4111-8111-111111111111',
      title: 'R-G03B.1 fictional verification decision',
      description: 'Approved fictional authored fixture only',
      rationale: 'Verify hosted admission and current-user authorization',
    },
    h.decisionService.createDecision,
  );
  const id = created.data.decision.id;
  await call(
    'createDecisionWorkLink',
    {
      decisionId: id,
      clientRequestId: '00000302-1111-4111-8111-111111111111',
      jiraIssue: 'VERIFY-1',
      relationshipIntent: 'implements',
    },
    links.createWorkLink,
  );
  const history = await call(
      'listDecisionChanges',
      { decisionId: id },
      changes.listDecisionChanges,
    ),
    changeId = history.data.values[0].id;
  const context = await call(
    'getDecisionGraphContext',
    { decisionId: id, expectedDecisionVersion: 1, changeId },
    graph.getDecisionGraphContext,
  );
  const edge = context.data.graph.edges.find((v) => v.kind === 'issue-goal');
  assert.ok(edge);
  const selected = candidate(context.data.graph, edge, edge.pathIds[0], context.data);
  assert.equal(selected.evidenceRef.provider, 'teamwork-graph');
  judge.tick(120000);
  const caseResult = await call(
    'createImpactCase',
    {
      decisionId: id,
      expectedDecisionVersion: 1,
      clientRequestId: '00000303-1111-4111-8111-111111111111',
      candidate: selected,
      title: 'Fictional organizational impact review',
      description: 'Authored verification assessment;no copied provider labels',
      proposedResolution: 'Review the connected goal with independent participants',
    },
    h.service.createImpactCase,
  );
  const refreshed = await call(
    'getImpactCase',
    { decisionId: id, caseId: caseResult.data.case.id },
    h.service.getImpactCase,
  );
  const assessed = await call(
    'actImpactCase',
    {
      decisionId: id,
      expectedDecisionVersion: 1,
      caseId: caseResult.data.case.id,
      expectedVersion: 1,
      clientRequestId: '00000304-1111-4111-8111-111111111111',
      action: 'assess',
    },
    h.service.actImpactCase,
  );
  const timeline = await call(
    'listConsequenceTimeline',
    { decisionId: id, caseId: caseResult.data.case.id, source: 'case' },
    consequences.listConsequenceTimeline,
  );
  const fixture = {
    scope: 'Synthetic current-user providers only;no real hosted evidence',
    history,
    context,
    caseResult,
    refreshed,
    assessed,
    timeline,
  };
  await writeFile(
    'static/hello-world/src/verification/workflow.fixture.json',
    await format(JSON.stringify(fixture), { parser: 'json', printWidth: 100, tabWidth: 2 }),
  );
  await writeFile(
    'docs/archive/reports/evidence/R-G03C/verification-workflow-ledger.json',
    JSON.stringify(
      {
        scope: fixture.scope,
        steps: ['create', 'link', 'history', 'Graph', 'case', 'reassess', 'assess', 'timeline'],
        guarded: judge.ledger
          .filter((v) => v.event === 'admitted-invocation')
          .map((v) => ({
            resolver: v.resolver,
            generation: v.generation,
            usage: v.usage,
            transactions: v.transactions,
          })),
      },
      null,
      2,
    ) + '\n',
  );
});
