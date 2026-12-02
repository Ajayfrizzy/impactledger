import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  createLocalDemoHarness,
  DEMO_ACTORS,
  DEMO_INSTALLATIONS,
} from '../src/demo/local-demo-harness.mjs';

const REQUESTS = {
  create: '10000000-0000-4000-8000-000000000001',
  update: '10000000-0000-4000-8000-000000000002',
  propose: '10000000-0000-4000-8000-000000000003',
  approve: '10000000-0000-4000-8000-000000000004',
  link: '10000000-0000-4000-8000-000000000005',
  remove: '10000000-0000-4000-8000-000000000006',
  reactivate: '10000000-0000-4000-8000-000000000007',
  deletion: '10000000-0000-4000-8000-000000000008',
  releaseFinanceLink: '10000000-0000-4000-8000-000000000009',
  releaseDeletion: '10000000-0000-4000-8000-000000000010',
  releaseCancellation: '10000000-0000-4000-8000-000000000011',
  releaseRemove: '10000000-0000-4000-8000-000000000012',
  releaseReactivate: '10000000-0000-4000-8000-000000000013',
};

function data(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
}

async function createDecision(harness) {
  return data(
    await harness.invoke('createDecision', {
      title: 'Standardize incident communications',
      description: 'Use one workflow for operational and customer communication.',
      rationale: 'The fictional Operations and Web teams need a shared handoff.',
      projectKey: 'OPS',
      clientRequestId: REQUESTS.create,
    }),
  ).decision;
}

describe('M1.5 local product journey (simulated Forge and fictional Jira data)', () => {
  test('runs the decision, evidence, audit, removal, and reactivation journey', async () => {
    const harness = createLocalDemoHarness({ admission: localAdmission() });
    let decision = await createDecision(harness);

    decision = data(
      await harness.invoke('updateDecision', {
        decisionId: decision.id,
        expectedVersion: decision.version,
        patch: { rationale: 'Operations and Web need one accountable rollout record.' },
        clientRequestId: REQUESTS.update,
      }),
    ).decision;
    for (const [status, clientRequestId] of [
      ['proposed', REQUESTS.propose],
      ['approved', REQUESTS.approve],
    ]) {
      decision = data(
        await harness.invoke('transitionDecision', {
          decisionId: decision.id,
          expectedVersion: decision.version,
          status,
          clientRequestId,
        }),
      ).decision;
    }

    const createdLink = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.link,
      }),
    );
    const evidence = data(
      await harness.invoke('listDecisionRelationshipEvidence', {
        decisionId: decision.id,
        workLinkId: createdLink.link.id,
        limit: 10,
      }),
    );
    assert.equal(evidence.values.length, 1);
    assert.equal(evidence.values[0].relationship.target.key, 'WEB-204');
    assert.equal(evidence.values[0].evidence.evidenceClass, 'observed-product-relationship');
    assert.equal(evidence.partial, true);
    const serialized = JSON.stringify(evidence);
    assert.doesNotMatch(serialized, /SEC-9|restricted security|jira-link-protected-1/i);
    assert.match(serialized, /does not establish/);

    const removed = data(
      await harness.invoke('removeDecisionWorkLink', {
        decisionId: decision.id,
        workLinkId: createdLink.link.id,
        expectedVersion: createdLink.link.version,
        clientRequestId: REQUESTS.remove,
      }),
    );
    assert.equal(removed.link.status, 'removed');
    const reactivated = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.reactivate,
      }),
    );
    assert.equal(reactivated.link.status, 'active');
    assert.equal(reactivated.link.version, 3);

    const detail = data(await harness.invoke('getDecision', { decisionId: decision.id }));
    assert.deepEqual(
      new Set(detail.auditEvents.map((event) => event.action)),
      new Set([
        'decision.created',
        'decision.updated',
        'decision.transitioned',
        'decision.work-link.created',
        'decision.work-link.removed',
      ]),
    );
  });

  test('covers duplicate retry, concurrency, permission revocation, failure, and isolation', async () => {
    const harness = createLocalDemoHarness({ admission: localAdmission() });
    const decision = await createDecision(harness);
    const payload = {
      decisionId: decision.id,
      jiraIssue: 'OPS-101',
      relationshipIntent: 'depends-on',
      clientRequestId: REQUESTS.link,
    };
    const [first, retry] = await Promise.all([
      harness.invoke('createDecisionWorkLink', payload),
      harness.invoke('createDecisionWorkLink', payload),
    ]);
    assert.equal(first.ok, true);
    assert.equal(retry.ok, true);
    assert.equal([first.data.duplicate, retry.data.duplicate].filter(Boolean).length, 1);

    const viewerEvidence = data(
      await harness.invoke(
        'listDecisionRelationshipEvidence',
        {
          decisionId: decision.id,
          workLinkId: first.data.link.id,
          limit: 10,
        },
        { accountId: DEMO_ACTORS.viewer },
      ),
    );
    assert.equal(viewerEvidence.partial, true);
    assert.deepEqual(viewerEvidence.values, []);
    assert.doesNotMatch(JSON.stringify(viewerEvidence), /WEB-204|customer status/i);

    const viewerGate = harness.holdNextJiraRequest(DEMO_ACTORS.viewer);
    const interleavedViewerRequest = harness.invoke(
      'listDecisionRelationshipEvidence',
      {
        decisionId: decision.id,
        workLinkId: first.data.link.id,
        limit: 10,
      },
      { accountId: DEMO_ACTORS.viewer },
    );
    await viewerGate.started;

    // Complete a more privileged request while the viewer's Jira call is
    // suspended. The viewer's original asUser client must remain viewer-bound.
    const interleavedOwnerEvidence = data(
      await harness.invoke('listDecisionRelationshipEvidence', {
        decisionId: decision.id,
        workLinkId: first.data.link.id,
        limit: 10,
      }),
    );
    assert.equal(interleavedOwnerEvidence.values[0].relationship.target.key, 'WEB-204');
    viewerGate.release();
    const interleavedViewerEvidence = data(await interleavedViewerRequest);
    assert.equal(interleavedViewerEvidence.partial, true);
    assert.deepEqual(interleavedViewerEvidence.values, []);
    assert.doesNotMatch(
      JSON.stringify(interleavedViewerEvidence),
      /WEB-204|customer status|jira-link-visible-1/i,
    );

    const payloadIdentityClaim = await harness.invoke(
      'listDecisionRelationshipEvidence',
      {
        decisionId: decision.id,
        workLinkId: first.data.link.id,
        accountId: DEMO_ACTORS.owner,
      },
      { accountId: DEMO_ACTORS.viewer },
    );
    assert.equal(payloadIdentityClaim.ok, false);
    assert.equal(payloadIdentityClaim.error.code, 'VALIDATION_ERROR');

    const isolated = data(
      await harness.invoke(
        'listDecisions',
        { limit: 20 },
        { installationId: DEMO_INSTALLATIONS.isolated },
      ),
    );
    assert.deepEqual(isolated.values, []);

    harness.revokeIssue(DEMO_ACTORS.owner, '10001');
    const afterRevocation = data(
      await harness.invoke('listDecisionWorkLinks', { decisionId: decision.id, limit: 20 }),
    );
    assert.deepEqual(afterRevocation.values[0].workItem, { availability: 'unavailable' });
    assert.doesNotMatch(JSON.stringify(afterRevocation), /OPS-101|shared incident/i);

    harness.reset();
    const failureDecision = await createDecision(harness);
    const failureLink = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: failureDecision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.link,
      }),
    );
    harness.failNextRelationshipRead();
    const providerFailure = await harness.invoke('listDecisionRelationshipEvidence', {
      decisionId: failureDecision.id,
      workLinkId: failureLink.link.id,
    });
    assert.equal(providerFailure.ok, false);
    assert.equal(providerFailure.error.code, 'WORK_ITEM_PROVIDER_ERROR');

    harness.reset();
    const resetList = data(await harness.invoke('listDecisions', { limit: 20 }));
    assert.deepEqual(resetList.values, []);
  });

  test('keeps an owner-bound Jira client stable while a viewer request completes', async () => {
    const harness = createLocalDemoHarness({ admission: localAdmission() });
    const decision = await createDecision(harness);
    const link = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.link,
      }),
    );

    const ownerGate = harness.holdNextJiraRequest(DEMO_ACTORS.owner);
    const interleavedOwnerRequest = harness.invoke('listDecisionRelationshipEvidence', {
      decisionId: decision.id,
      workLinkId: link.link.id,
      limit: 10,
    });
    await ownerGate.started;
    const viewerEvidence = data(
      await harness.invoke(
        'listDecisionRelationshipEvidence',
        { decisionId: decision.id, workLinkId: link.link.id, limit: 10 },
        { accountId: DEMO_ACTORS.viewer },
      ),
    );
    assert.deepEqual(viewerEvidence.values, []);

    ownerGate.release();
    const ownerEvidence = data(await interleavedOwnerRequest);
    assert.equal(ownerEvidence.values[0].relationship.target.key, 'WEB-204');
    assert.doesNotMatch(
      JSON.stringify({ viewerEvidence, ownerEvidence }),
      /SEC-9|restricted security|jira-link-protected-1/i,
    );
  });

  test('exports only the owner-authorized and currently visible decision records', async () => {
    const harness = createLocalDemoHarness({ admission: localAdmission() });
    const decision = await createDecision(harness);
    await harness.invoke('createDecisionWorkLink', {
      decisionId: decision.id,
      jiraIssue: 'OPS-101',
      relationshipIntent: 'implements',
      clientRequestId: REQUESTS.link,
    });

    const ownerExport = data(
      await harness.invoke('exportDecisionData', { decisionId: decision.id }),
    );
    assert.equal(ownerExport.workLinks.records[0].jiraWorkItem.key, 'OPS-101');

    const viewerExport = await harness.invoke(
      'exportDecisionData',
      { decisionId: decision.id },
      { accountId: DEMO_ACTORS.viewer },
    );
    assert.equal(viewerExport.ok, false);
    assert.equal(viewerExport.error.code, 'FORBIDDEN');

    harness.revokeIssue(DEMO_ACTORS.owner, '10001');
    const filteredExport = data(
      await harness.invoke('exportDecisionData', { decisionId: decision.id }),
    );
    assert.equal(filteredExport.workLinks.records[0].availability, 'unavailable');
    assert.doesNotMatch(JSON.stringify(filteredExport), /OPS-101|shared incident workflow/i);

    const deletion = data(
      await harness.invoke('requestDecisionDeletion', {
        decisionId: decision.id,
        expectedVersion: decision.version,
        clientRequestId: REQUESTS.deletion,
      }),
    );
    assert.equal(deletion.decision.deletionState, 'requested');
    const pendingExport = data(
      await harness.invoke('exportDecisionData', { decisionId: decision.id }),
    );
    assert.equal(pendingExport.deletionReview.state, 'requested');
    assert.equal(pendingExport.deletionReview.physicalErasurePerformed, false);

    const isolatedExport = await harness.invoke(
      'exportDecisionData',
      { decisionId: decision.id },
      { installationId: DEMO_INSTALLATIONS.isolated },
    );
    assert.equal(isolatedExport.ok, false);
    assert.equal(isolatedExport.error.code, 'NOT_FOUND');
  });

  test('runs the release-candidate journey across impact, deletion freeze, export, and recovery', async () => {
    const harness = createLocalDemoHarness({ admission: localAdmission() });
    let decision = await createDecision(harness);
    decision = data(
      await harness.invoke('updateDecision', {
        decisionId: decision.id,
        expectedVersion: decision.version,
        patch: { rationale: 'A release candidate needs one traceable operational record.' },
        clientRequestId: REQUESTS.update,
      }),
    ).decision;
    for (const [status, clientRequestId] of [
      ['proposed', REQUESTS.propose],
      ['approved', REQUESTS.approve],
    ]) {
      decision = data(
        await harness.invoke('transitionDecision', {
          decisionId: decision.id,
          expectedVersion: decision.version,
          status,
          clientRequestId,
        }),
      ).decision;
    }

    const opsLink = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.link,
      }),
    ).link;
    data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'FIN-301',
        relationshipIntent: 'affected-by',
        clientRequestId: REQUESTS.releaseFinanceLink,
      }),
    );

    const impact = data(
      await harness.invoke('generateDecisionImpactAssessment', { decisionId: decision.id }),
    );
    assert.deepEqual(
      impact.relatedWorkItems.map((finding) => finding.workItem.key),
      ['DATA-88', 'WEB-204'],
    );
    assert.match(JSON.stringify(impact), /does not establish/);
    assert.doesNotMatch(JSON.stringify(impact), /SEC-9|restricted security|protected-1/i);

    decision = data(
      await harness.invoke('requestDecisionDeletion', {
        decisionId: decision.id,
        expectedVersion: decision.version,
        clientRequestId: REQUESTS.releaseDeletion,
      }),
    ).decision;
    const frozenRemoval = await harness.invoke('removeDecisionWorkLink', {
      decisionId: decision.id,
      workLinkId: opsLink.id,
      expectedVersion: opsLink.version,
      clientRequestId: REQUESTS.releaseRemove,
    });
    assert.equal(frozenRemoval.ok, false);
    assert.equal(frozenRemoval.error.code, 'DELETION_PENDING');

    const pendingExport = data(
      await harness.invoke('exportDecisionData', { decisionId: decision.id }),
    );
    assert.equal(pendingExport.deletionReview.state, 'requested');
    assert.equal(pendingExport.deletionReview.physicalErasurePerformed, false);
    assert.equal(pendingExport.workLinks.records.length, 2);

    decision = data(
      await harness.invoke('cancelDecisionDeletion', {
        decisionId: decision.id,
        expectedVersion: decision.version,
        clientRequestId: REQUESTS.releaseCancellation,
      }),
    ).decision;
    const removed = data(
      await harness.invoke('removeDecisionWorkLink', {
        decisionId: decision.id,
        workLinkId: opsLink.id,
        expectedVersion: opsLink.version,
        clientRequestId: REQUESTS.releaseRemove,
      }),
    );
    assert.equal(removed.link.status, 'removed');
    const reactivated = data(
      await harness.invoke('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'OPS-101',
        relationshipIntent: 'implements',
        clientRequestId: REQUESTS.releaseReactivate,
      }),
    );
    assert.equal(reactivated.link.status, 'active');

    const detail = data(await harness.invoke('getDecision', { decisionId: decision.id }));
    const actions = detail.auditEvents.map((event) => event.action);
    for (const expected of [
      'decision.created',
      'decision.updated',
      'decision.transitioned',
      'decision.deletion-requested',
      'decision.deletion-cancelled',
      'decision.work-link.created',
      'decision.work-link.removed',
    ]) {
      assert.ok(actions.includes(expected), `Expected release journey audit action: ${expected}`);
    }
  });
});
