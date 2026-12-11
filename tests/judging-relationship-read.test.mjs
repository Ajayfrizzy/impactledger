import assert from 'node:assert/strict';
import test from 'node:test';
import { caseHarness, ok } from './helpers/case-harness.mjs';
import { judgingHarness } from './helpers/judging-admission.mjs';
import { INSTALLATION } from './helpers/hosted-admission.mjs';
import { createLocalDemoHarness, DEMO_ACTORS } from '../src/demo/local-demo-harness.mjs';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { createImpactAssessmentService } from '../src/impact-assessment/service.mjs';
test('JUDGING completes denied Jira reads and preserves capacity for relationship and impact evidence', async () => {
  const h = await caseHarness({ installationId: INSTALLATION });
  const judge = judgingHarness({ storage: h.storage });
  await judge.bootstrapJudging();
  const options = {
    repository: h.decisions,
    admission: h.admission,
    workItemProvider: new JiraWorkItemProvider({
      apiClient: createLocalDemoHarness().jira.forActor(DEMO_ACTORS.owner),
      routeBuilder: (parts, ...values) =>
        parts.reduce((out, part, i) => out + part + (values[i] ?? ''), ''),
    }),
  };
  const links = createWorkLinkService(options),
    impact = createImpactAssessmentService(options);
  const decisionId = h.parent.id;
  const invoke = (name, payload, method) => {
    judge.tick(120000);
    return judge.invoke(name, { decisionId, ...payload }, method);
  };
  // The seeded issue is invisible to this provider. Both reads must finish with an idle lease.
  for (let i = 0; i < 2; i++) {
    const page = ok(await invoke('listDecisionWorkLinks', {}, links.listWorkLinks));
    assert.equal(page.values.length, 1);
    assert.equal(judge.ledger.at(-1).uncertain, false);
  }
  const created = ok(
    await invoke(
      'createDecisionWorkLink',
      { jiraIssue: 'OPS-101', relationshipIntent: 'implements', clientRequestId: h.uuid() },
      links.createWorkLink,
    ),
  );
  const page = ok(
    await invoke(
      'listDecisionRelationshipEvidence',
      { workLinkId: created.link.id },
      links.listRelationshipEvidence,
    ),
  );
  assert.match(JSON.stringify(page), /WEB-204/);
  assert.match(
    JSON.stringify(
      ok(await invoke('generateDecisionImpactAssessment', {}, impact.generateImpactAssessment)),
    ),
    /WEB-204/,
  );
  assert.equal((await judge.inspect()).data.idleLeases, 2);
  const denied = await judge.invoke(
    'listDecisionRelationshipEvidence',
    { decisionId, workLinkId: created.link.id },
    () => assert.fail('Unauthorized actor reached service'),
    'outside-grant',
  );
  assert.equal(denied.ok, false);
});
