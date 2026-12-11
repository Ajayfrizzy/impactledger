import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canonical } from '../src/admission/hosted-records.mjs';

import { ForgeDecisionRepository } from '../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { createImpactAssessmentService } from '../src/impact-assessment/service.mjs';
import { createDecisionExportService } from '../src/export/service.mjs';
import { DecisionError } from '../src/decisions/errors.mjs';

import { fixture } from './helpers/native-installation.mjs';
import { currentScope } from '../src/admission/request-scope.mjs';
import { createConsequenceExportService } from '../src/consequence-export/service.mjs';
import { ForgeConsequenceRepository } from '../src/consequences/repository.mjs';
import { createGraphContextService } from '../src/teamwork-graph/service.mjs';
import { createFollowThroughExportService } from '../src/follow-through-export/service.mjs';
import { ForgeFollowThroughRepository } from '../src/follow-through-export/repository.mjs';
async function scenario() {
  const h = fixture();
  for (const [, name] of (
    await readFile(new URL('../manifest.yml', import.meta.url), 'utf8')
  ).matchAll(/^ {6}- name: (impactledger-[\w-]+)$/gm))
    if (!h.storage.entities.has(name)) h.storage.entities.set(name, new Map());
  await h.bootstrap();
  const repository = new ForgeDecisionRepository({ storage: h.storage });
  const grants = new Set(['actor-a']);
  const item = {
    id: '7459321',
    key: 'SECRETVIEW-741',
    summary: 'distinctive protected summary',
    statusName: 'Hidden status',
    projectKey: 'SECRETVIEW',
  };
  const provider = {
    async getVisibleWorkItem() {
      if (!grants.has(currentScope().capability.identity.actor))
        throw new DecisionError('WORK_ITEM_UNAVAILABLE', 'Unavailable');
      return item;
    },
    async listVisibleRelationships() {
      const source = await this.getVisibleWorkItem();
      return {
        source,
        values: [
          {
            id: '939191',
            end: 'outward',
            typeId: '10',
            typeName: 'Secret relation type',
            label: 'secret relationship label',
            availability: 'available',
            target: {
              id: '7459322',
              key: 'SECRETVIEW-742',
              summary: 'distinctive target summary',
              statusName: 'Hidden status',
              projectKey: 'SECRETVIEW',
            },
          },
        ],
        partial: false,
        limitations: [],
      };
    },
  };
  const decision = createDecisionService({
    repository,
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const workLinks = createWorkLinkService({ repository, workItemProvider: provider });
  const impact = createImpactAssessmentService({ repository, workItemProvider: provider });
  const exporter = createDecisionExportService({ repository, workItemProvider: provider });
  const invoke = (name, actor, payload, handler) =>
    h.native.invoke(name, h.request(payload, actor), handler);
  const created = await invoke(
    'createDecision',
    'actor-a',
    {
      clientRequestId: h.requestId(),
      title: 'Shared authored decision',
      description: 'Authored content',
      rationale: 'Authored rationale',
    },
    decision.createDecision,
  );
  assert.equal(created.ok, true, canonical(created));
  const decisionId = created.data.decision.id;
  const link = await invoke(
    'createDecisionWorkLink',
    'actor-a',
    {
      decisionId,
      jiraIssue: item.key,
      relationshipIntent: 'implements',
      clientRequestId: h.requestId(),
    },
    workLinks.createWorkLink,
  );
  assert.equal(link.ok, true, canonical(link));
  const workLinkId = link.data.link.id;

  const graph = createGraphContextService({
    repository,
    provider: {
      jiraSource: async () => ({
        ...(await provider.getVisibleWorkItem()),
        projectId: '3421',
        projectName: 'Protected project',
        relationships: [],
      }),
      query: async (kind) => ({
        coverage: 'observed',
        nodes:
          kind === 'goals'
            ? [
                {
                  id: 'ari:cloud:townsquare:' + h.id.installationId + ':goal/993',
                  type: 'AtlassianGoal',
                  label: 'Protected graph goal',
                },
              ]
            : [],
      }),
    },
  });
  const follow = createFollowThroughExportService({
    repository: new ForgeFollowThroughRepository({ storage: h.storage }),
    decisions: repository,
  });
  const consequences = createConsequenceExportService({
    repository: new ForgeConsequenceRepository({ storage: h.storage }),
  });
  return {
    tick: h.tick,
    grants,
    invoke,
    decisionId,
    decision,
    paths: {
      listDecisionRelationshipEvidence: [
        workLinks.listRelationshipEvidence,
        { decisionId, workLinkId },
        'secret relationship label',
      ],
      generateDecisionImpactAssessment: [
        impact.generateImpactAssessment,
        { decisionId },
        'secret relationship label',
      ],
      getDecisionGraphContext: [
        graph.getDecisionGraphContext,
        { decisionId, expectedDecisionVersion: 1 },
        'Protected graph goal',
      ],
      exportDecisionData: [exporter.exportDecision, { decisionId }, item.summary],
      exportDecisionFollowThrough: [follow.exportDecisionFollowThrough, { decisionId }, null],
      exportDecisionConsequences: [consequences.exportDecisionConsequences, { decisionId }, null],
    },
  };
}
for (const name of [
  'listDecisionRelationshipEvidence',
  'generateDecisionImpactAssessment',
  'getDecisionGraphContext',
  'exportDecisionData',
  'exportDecisionFollowThrough',
  'exportDecisionConsequences',
])
  test(name + ' respects viewer changes', async () => {
    const s = await scenario();
    const [handler, payload, marker] = s.paths[name];
    const call = (actor) => s.invoke(name, actor, payload, handler);
    const positive = await s.invoke(
      'getDecisionGraphContext',
      'actor-a',
      s.paths.getDecisionGraphContext[1],
      s.paths.getDecisionGraphContext[0],
    );
    assert.match(canonical(positive), /Protected graph goal/);
    s.tick(120000);
    const first = await call('actor-a');
    assert.equal(first.ok, true, canonical(first));
    if (marker) assert.ok(canonical(first).includes(marker), canonical(first));
    for (const actor of ['actor-b', 'actor-a']) {
      s.tick(120000);
      if (actor === 'actor-a') s.grants.delete(actor);
      const shared = await s.invoke(
        'getDecision',
        actor,
        { decisionId: s.decisionId },
        s.decision.getDecision,
      );
      assert.equal(shared.data?.decision.title, 'Shared authored decision');
      const response = await call(actor);
      if (actor === 'actor-b' && name.startsWith('export'))
        assert.equal(response.error?.code, 'FORBIDDEN', canonical(response));
      else if (name === 'listDecisionRelationshipEvidence')
        assert.equal(response.error?.code, 'WORK_ITEM_UNAVAILABLE', canonical(response));
      else assert.equal(response.ok, true, canonical(response));
      for (const secret of [
        '7459321',
        '7459322',
        'SECRETVIEW',
        'distinctive protected summary',
        'secret relationship label',
        'Protected graph goal',
      ])
        assert.ok(!canonical(response).includes(secret), canonical(response));
    }
  });
