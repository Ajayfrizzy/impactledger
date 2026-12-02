import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  createLocalDemoHarness,
  DEMO_ACTORS,
  DEMO_INSTALLATIONS,
} from '../src/demo/local-demo-harness.mjs';
import {
  createImpactAssessmentService,
  IMPACT_ASSESSMENT_LIMITS,
} from '../src/impact-assessment/service.mjs';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';

const REQUESTS = {
  decision: '20000000-0000-4000-8000-000000000001',
  opsLink: '20000000-0000-4000-8000-000000000002',
  financeLink: '20000000-0000-4000-8000-000000000003',
};
const BOUNDED_DECISION_ID = 'decision_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function data(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
}

async function assessmentFixture() {
  const harness = createLocalDemoHarness({ admission: localAdmission() });
  const decision = data(
    await harness.invoke('createDecision', {
      title: 'Standardize incident communications',
      description: 'Coordinate a fictional cross-team rollout.',
      rationale: 'Operations, Finance, Web, and Data need traceable context.',
      projectKey: 'OPS',
      clientRequestId: REQUESTS.decision,
    }),
  ).decision;
  for (const [jiraIssue, relationshipIntent, clientRequestId] of [
    ['OPS-101', 'implements', REQUESTS.opsLink],
    ['FIN-301', 'affected-by', REQUESTS.financeLink],
  ]) {
    data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue,
        relationshipIntent,
        clientRequestId,
      }),
    );
  }
  return { harness, decision };
}

describe('Cross-team impact assessment (simulated Forge and fictional Jira data)', () => {
  test('reports complete processing without claiming global Jira coverage', async () => {
    const service = createImpactAssessmentService({
      admission: localAdmission(),
      repository: {
        async getDecision() {
          return {
            id: BOUNDED_DECISION_ID,
            title: 'Viewer-scoped assessment',
            status: 'draft',
            version: 1,
          };
        },
        async listWorkLinks() {
          return {
            values: [
              {
                id: 'worklink_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                decisionId: BOUNDED_DECISION_ID,
                jiraIssueId: '10001',
                relationshipIntent: 'implements',
                creatorAccountId: 'account-owner',
                status: 'active',
                version: 1,
                createdAt: '2026-11-02T08:00:00.000Z',
                updatedAt: '2026-11-02T08:00:00.000Z',
              },
            ],
          };
        },
      },
      workItemProvider: {
        async listVisibleRelationships() {
          return {
            source: {
              id: '10001',
              key: 'OPS-1',
              summary: 'Visible source',
              statusName: 'To Do',
              projectKey: 'OPS',
            },
            values: [],
            nextCursor: undefined,
            partial: false,
            limitations: [],
          };
        },
      },
      now: () => '2026-11-02T08:30:00.000Z',
    });

    const result = data(
      await service.generateImpactAssessment({
        payload: { decisionId: BOUNDED_DECISION_ID },
        context: { accountId: 'account-viewer', installationId: 'installation-one' },
      }),
    );
    assert.equal(result.completeness.state, 'complete');
    assert.equal(result.completeness.processingState, 'complete');
    assert.equal(result.completeness.visibilityCoverage, 'current-viewer');
    assert.equal(result.completeness.globalCoverage, 'not-verifiable');
  });

  test('deduplicates visible targets while preserving every authorized evidence path', async () => {
    const { harness, decision } = await assessmentFixture();
    const assessment = data(
      await harness.invoke('generateDecisionImpactAssessment', { decisionId: decision.id }),
    );

    assert.equal(assessment.decision.id, decision.id);
    assert.equal(assessment.explicitAssociations.length, 2);
    assert.deepEqual(
      assessment.relatedWorkItems.map((finding) => finding.workItem.key),
      ['DATA-88', 'WEB-204'],
    );
    const webFinding = assessment.relatedWorkItems.find(
      (finding) => finding.workItem.key === 'WEB-204',
    );
    assert.equal(webFinding.classification, 'potential-review-candidate');
    assert.equal(webFinding.evidencePaths.length, 2);
    assert.deepEqual(
      new Set(webFinding.evidencePaths.map((path) => path.sourceWorkItem.key)),
      new Set(['OPS-101', 'FIN-301']),
    );
    assert.deepEqual(
      assessment.projects.map((project) => project.key),
      ['DATA', 'FIN', 'OPS', 'WEB'],
    );
    assert.equal(assessment.completeness.state, 'partial');
    assert.equal(assessment.completeness.processingState, 'partial');
    assert.equal(assessment.completeness.visibilityCoverage, 'current-viewer');
    assert.equal(assessment.completeness.globalCoverage, 'not-verifiable');
    assert.match(webFinding.evidencePaths[0].explanation, /may warrant review/);
    assert.match(webFinding.evidencePaths[0].explanation, /does not establish/);
    assert.doesNotMatch(JSON.stringify(assessment), /SEC-9|restricted security|protected-1/i);
  });

  test('rechecks viewer permissions, revocation, installation isolation, and payload identity', async () => {
    const { harness, decision } = await assessmentFixture();
    const viewerAssessment = data(
      await harness.invoke(
        'generateDecisionImpactAssessment',
        { decisionId: decision.id },
        { accountId: DEMO_ACTORS.viewer },
      ),
    );
    assert.deepEqual(viewerAssessment.relatedWorkItems, []);
    assert.deepEqual(
      viewerAssessment.projects.map((project) => project.key),
      ['OPS'],
    );
    assert.doesNotMatch(JSON.stringify(viewerAssessment), /WEB-204|FIN-301|DATA-88|SEC-9/);

    harness.revokeIssue(DEMO_ACTORS.owner, '10002');
    harness.revokeIssue(DEMO_ACTORS.owner, '10005');
    const afterRevocation = data(
      await harness.invoke('generateDecisionImpactAssessment', { decisionId: decision.id }),
    );
    assert.deepEqual(afterRevocation.relatedWorkItems, []);
    assert.deepEqual(
      afterRevocation.projects.map((project) => project.key),
      ['FIN', 'OPS'],
    );

    const isolated = await harness.invoke(
      'generateDecisionImpactAssessment',
      { decisionId: decision.id },
      { installationId: DEMO_INSTALLATIONS.isolated },
    );
    assert.equal(isolated.ok, false);
    assert.equal(isolated.error.code, 'NOT_FOUND');

    const forgedIdentity = await harness.invoke(
      'generateDecisionImpactAssessment',
      { decisionId: decision.id, accountId: DEMO_ACTORS.owner },
      { accountId: DEMO_ACTORS.viewer },
    );
    assert.equal(forgedIdentity.ok, false);
    assert.equal(forgedIdentity.error.code, 'VALIDATION_ERROR');

    const forgedCoverage = await harness.invoke('generateDecisionImpactAssessment', {
      decisionId: decision.id,
      globalCoverage: 'complete',
    });
    assert.equal(forgedCoverage.ok, false);
    assert.equal(forgedCoverage.error.code, 'VALIDATION_ERROR');
  });

  test('emits identical project-free assessments when Jira returns 403 or 404', async () => {
    const results = [];
    for (const status of [403, 404]) {
      const service = createImpactAssessmentService({
        admission: localAdmission(),
        repository: {
          async getDecision() {
            return {
              id: BOUNDED_DECISION_ID,
              title: 'Protected assessment source',
              status: 'draft',
              version: 1,
            };
          },
          async listWorkLinks() {
            return {
              values: [
                {
                  id: 'worklink_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  decisionId: BOUNDED_DECISION_ID,
                  jiraIssueId: 'protected-source-id',
                  jiraIssueKey: 'SECRET-1',
                  relationshipIntent: 'implements',
                  creatorAccountId: 'account-owner',
                  status: 'active',
                  version: 1,
                  createdAt: '2026-10-29T12:00:00.000Z',
                  updatedAt: '2026-10-29T12:00:00.000Z',
                },
              ],
            };
          },
        },
        workItemProvider: new JiraWorkItemProvider({
          apiClient: {
            asUser() {
              return { requestJira: async () => ({ ok: false, status }) };
            },
          },
          routeBuilder(strings, ...values) {
            return strings.reduce(
              (result, part, index) => result + part + (values[index] ?? ''),
              '',
            );
          },
        }),
        now: () => '2026-10-29T13:00:00.000Z',
      });
      results.push(
        await service.generateImpactAssessment({
          payload: { decisionId: BOUNDED_DECISION_ID },
          context: { accountId: 'account-viewer', installationId: 'installation-one' },
        }),
      );
    }

    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].data.explicitAssociations[0].workItem.availability, 'unavailable');
    assert.deepEqual(results[0].data.relatedWorkItems, []);
    assert.deepEqual(results[0].data.projects, []);
    assert.doesNotMatch(
      JSON.stringify(results),
      /403|404|protected-source-id|SECRET-1|projectKey/i,
    );
  });

  test('marks suppressed relationship targets partial without exposing protected details', async () => {
    const results = [];
    for (const status of [403, 404]) {
      const responses = [
        {
          ok: true,
          status: 200,
          json: async () => ({
            id: '10001',
            key: 'IMP-1',
            fields: {
              summary: 'Visible source',
              status: { name: 'In Progress' },
              project: { key: 'IMP' },
              issuelinks: [
                {
                  id: 'protected-relationship',
                  type: {
                    id: 'protected-type',
                    name: 'Privileged dependency',
                    inward: 'is privately blocked by',
                    outward: 'privately blocks',
                  },
                  outwardIssue: { id: '10002', key: 'SECRET-1' },
                },
              ],
            },
          }),
        },
        { ok: false, status },
      ];
      const service = createImpactAssessmentService({
        admission: localAdmission(),
        repository: {
          async getDecision() {
            return {
              id: BOUNDED_DECISION_ID,
              title: 'Permission-filtered assessment',
              status: 'draft',
              version: 1,
            };
          },
          async listWorkLinks() {
            return {
              values: [
                {
                  id: 'worklink_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  decisionId: BOUNDED_DECISION_ID,
                  jiraIssueId: '10001',
                  relationshipIntent: 'implements',
                  creatorAccountId: 'account-owner',
                  status: 'active',
                  version: 1,
                  createdAt: '2026-11-01T12:00:00.000Z',
                  updatedAt: '2026-11-01T12:00:00.000Z',
                },
              ],
            };
          },
        },
        workItemProvider: new JiraWorkItemProvider({
          apiClient: {
            asUser() {
              return { requestJira: async () => responses.shift() };
            },
          },
          routeBuilder(strings, ...values) {
            return strings.reduce(
              (result, part, index) => result + part + (values[index] ?? ''),
              '',
            );
          },
        }),
        now: () => '2026-11-01T13:00:00.000Z',
      });
      results.push(
        await service.generateImpactAssessment({
          payload: { decisionId: BOUNDED_DECISION_ID },
          context: { accountId: 'account-viewer', installationId: 'installation-one' },
        }),
      );
    }

    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].data.completeness.state, 'partial');
    assert.equal(results[0].data.completeness.processingState, 'partial');
    assert.equal(results[0].data.completeness.globalCoverage, 'not-verifiable');
    assert.deepEqual(results[0].data.relatedWorkItems, []);
    assert.deepEqual(
      results[0].data.projects.map((project) => project.key),
      ['IMP'],
    );
    assert.equal(results[0].data.completeness.limitations.length, 2);
    assert.doesNotMatch(
      JSON.stringify(results),
      /403|404|protected|Privileged|privately|outward|10002|SECRET-1/,
    );
  });

  test('returns a bounded partial assessment on provider failure and processing limits', async () => {
    let providerCalls = 0;
    let activeProviderCalls = 0;
    let maximumConcurrentProviderCalls = 0;
    const links = Array.from(
      { length: IMPACT_ASSESSMENT_LIMITS.explicitWorkLinks + 1 },
      (_, index) => ({
        id: `worklink_${index}`,
        decisionId: BOUNDED_DECISION_ID,
        jiraIssueId: `source-${index}`,
        jiraIssueKey: `SRC-${index}`,
        relationshipIntent: 'implements',
        creatorAccountId: 'account-owner',
        status: 'active',
        version: 1,
        createdAt: '2026-10-29T12:00:00.000Z',
        updatedAt: '2026-10-29T12:00:00.000Z',
      }),
    );
    const service = createImpactAssessmentService({
      admission: localAdmission(),
      repository: {
        async getDecision() {
          return {
            id: BOUNDED_DECISION_ID,
            title: 'Bounded assessment',
            status: 'draft',
            version: 1,
          };
        },
        async listWorkLinks() {
          return { values: links, nextCursor: 'more-links' };
        },
      },
      workItemProvider: {
        async listVisibleRelationships(reference) {
          providerCalls += 1;
          activeProviderCalls += 1;
          maximumConcurrentProviderCalls = Math.max(
            maximumConcurrentProviderCalls,
            activeProviderCalls,
          );
          await Promise.resolve();
          try {
            if (reference === 'source-0') throw new Error('simulated provider failure');
            const sourceIndex = Number(reference.slice('source-'.length));
            return {
              source: {
                id: reference,
                key: reference.toUpperCase(),
                summary: 'Fictional bounded source',
                statusName: 'To Do',
                projectKey: 'SRC',
              },
              values: Array.from(
                { length: IMPACT_ASSESSMENT_LIMITS.relationshipsPerLink },
                (_, targetIndex) => ({
                  id: `relationship-${sourceIndex}-${targetIndex}`,
                  end: 'outward',
                  typeName: 'Blocks',
                  label: 'blocks',
                  availability: 'available',
                  target: {
                    id: `target-${sourceIndex}-${targetIndex}`,
                    key: `TARGET-${sourceIndex}-${targetIndex}`,
                    summary: 'Fictional bounded target',
                    statusName: 'To Do',
                    projectKey: 'TARGET',
                  },
                }),
              ),
              nextCursor: reference === 'source-1' ? 'more-relationships' : undefined,
              partial: false,
              limitations: [],
            };
          } finally {
            activeProviderCalls -= 1;
          }
        },
      },
      now: () => '2026-10-29T13:00:00.000Z',
    });
    const result = data(
      await service.generateImpactAssessment({
        payload: { decisionId: BOUNDED_DECISION_ID },
        context: { accountId: 'account-owner', installationId: 'installation-one' },
      }),
    );

    assert.equal(providerCalls, IMPACT_ASSESSMENT_LIMITS.explicitWorkLinks);
    assert.equal(maximumConcurrentProviderCalls, IMPACT_ASSESSMENT_LIMITS.concurrentSources);
    assert.equal(result.explicitAssociations.length, IMPACT_ASSESSMENT_LIMITS.explicitWorkLinks);
    assert.equal(result.relatedWorkItems.length, IMPACT_ASSESSMENT_LIMITS.relatedWorkItems);
    assert.equal(result.completeness.state, 'partial');
    assert.equal(result.completeness.processingState, 'partial');
    assert.equal(result.completeness.visibilityCoverage, 'current-viewer');
    assert.equal(result.completeness.globalCoverage, 'not-verifiable');
    assert.equal(result.completeness.limits.maximumJiraCalls, 55);
    assert.equal(result.completeness.limits.maximumConcurrentJiraRequests, 6);
    assert.ok(
      result.completeness.limitations.some((value) => /link processing limit/i.test(value)),
    );
    assert.ok(result.completeness.limitations.some((value) => /page limit/i.test(value)));
    assert.ok(
      result.completeness.limitations.some((value) => /could not be assessed/i.test(value)),
    );
    assert.doesNotMatch(JSON.stringify(result), /simulated provider failure/);
  });
});
