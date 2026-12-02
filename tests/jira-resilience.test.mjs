import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createImpactAssessmentService } from '../src/impact-assessment/service.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { stableId } from '../src/decisions/service.mjs';
import { toResolverResult } from '../src/decisions/errors.mjs';
import {
  ForgeDecisionRepository,
  DECISION_ENTITY,
  WORK_LINK_ENTITY,
} from '../src/decisions/forge-repository.mjs';
import { FakeStorage } from './helpers/fake-storage.mjs';
import { deferred } from './helpers/fault-plan.mjs';
import {
  jiraIssue,
  jiraResponse,
  jiraHttpFailure,
  jiraRequestFailure,
  jiraJsonFailure,
  invalidJiraShapes,
  invalidRelationshipCollections,
  malformedRelationships,
  jiraSequence,
  routeBuilder,
} from './helpers/jira-faults.mjs';
import {
  persistentSnapshot,
  assertPersistentState,
  assertProtectedMarkersAbsent,
  assertProviderCalls,
} from './helpers/state-assertions.mjs';

const TIME = '2026-11-15T00:00:00.000Z';
const DECISION_ID = `decision_${'a'.repeat(32)}`;
const MARKERS = [
  'PRIVATE_',
  'PROTECTED_',
  '"status":403',
  '"status":404',
  '"status":429',
  '"status":500',
  '"status":503',
];
function assertJiraCalls(fixture, limits) {
  assertProviderCalls(fixture, limits);
  assert.equal(
    fixture.asUserCalls,
    fixture.calls.length,
    'Every attempted asUser call must be accounted for',
  );
}
const coverage = (partial) => ({
  processingState: partial ? 'partial' : 'complete',
  visibilityCoverage: 'current-viewer',
  globalCoverage: 'not-verifiable',
});
const request = (extra = {}) => ({
  payload: { decisionId: DECISION_ID, ...extra },
  context: { accountId: 'viewer', installationId: 'fixture-installation' },
});
const metadata = (id) => ({
  id,
  key: `OPS-${id}`,
  summary: 'Visible work',
  statusName: 'Backlog',
  projectKey: 'OPS',
});
function issue(id, links = []) {
  const item = metadata(id);
  return jiraIssue({
    id,
    key: item.key,
    fields: {
      summary: item.summary,
      status: { name: item.statusName },
      project: { key: item.projectKey },
      issuelinks: links,
    },
  });
}
function relationship(index, targetId = `target-${index}`, prefix = '') {
  return {
    direction: `${prefix}COPIED_DIRECTION`,
    evidenceId: `${prefix}COPIED_EVIDENCE_ID`,
    provenance: { reference: `${prefix}COPIED_PROVENANCE` },
    id: `${prefix}relationship-${index}`,
    type: {
      id: `${prefix}type-id`,
      name: `${prefix}Blocks`,
      inward: `${prefix}blocked by`,
      outward: `${prefix}blocks`,
    },
    outwardIssue: {
      id: targetId,
      key: `${prefix}COPIED_KEY`,
      fields: {
        summary: `${prefix}COPIED_SUMMARY`,
        project: { key: `${prefix}COPIED_PROJECT` },
        status: { name: `${prefix}COPIED_STATUS` },
      },
    },
  };
}
function harness(count = 1) {
  const storage = new FakeStorage();
  storage.entities.get(DECISION_ENTITY).set(DECISION_ID, {
    title: 'Read-only fixture',
    status: 'draft',
    ownerAccountId: 'owner',
    createdByAccountId: 'owner',
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  });
  const links = Array.from({ length: count }, (_, index) => ({
    id: `worklink_${String(index).padStart(32, '0')}`,
    decisionId: DECISION_ID,
    jiraIssueId: `source-${index}`,
    jiraIssueKey: `PRIVATE_STORED_KEY_${index}`,
    relationshipIntent: 'implements',
    creatorAccountId: 'owner',
    status: 'active',
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
    reservationMutationId: 'PRIVATE_RECEIPT',
    reservationFingerprint: 'PRIVATE_FINGERPRINT',
    reservationActorAccountId: 'PRIVATE_RESERVER',
    reservationVersion: 99,
    creationFingerprint: 'PRIVATE_RECOVERY',
    creationActorAccountId: 'PRIVATE_CREATOR',
    resultWorkLink: { private: 'PRIVATE_RESULT' },
    internalExtra: 'PRIVATE_INTERNAL',
  }));
  for (const { id, ...value } of links) storage.entities.get(WORK_LINK_ENTITY).set(id, value);
  const repository = new ForgeDecisionRepository({ storage });
  const before = persistentSnapshot(storage);
  return { storage, repository, links, unchanged: () => assertPersistentState(storage, before) };
}
function provider(fixture) {
  return new JiraWorkItemProvider({ apiClient: fixture.apiClient, routeBuilder });
}
function assertPage(page, partial) {
  assert.deepEqual(page.coverage, coverage(partial));
  assert.equal(page.partial, partial);
  assertProtectedMarkersAbsent(page, MARKERS);
}
function assertAssessment(result, partial) {
  assert.equal(result.ok, true);
  const completeness = result.data.completeness;
  assert.equal(completeness.state, partial ? 'partial' : 'complete');
  for (const [key, value] of Object.entries(coverage(partial)))
    assert.equal(completeness[key], value);
  assertProtectedMarkersAbsent(result, MARKERS);
}
async function publicFailure(step, relationshipRead = false) {
  const fixture = jiraSequence([step]);
  const p = provider(fixture);
  const result = await toResolverResult(
    () =>
      relationshipRead
        ? p.listVisibleRelationships('PRIVATE_REFERENCE')
        : p.getVisibleWorkItem('PRIVATE_REFERENCE'),
    {
      diagnosticLogger: () =>
        assert.fail('Expected domain failures must not log provider diagnostics'),
    },
  );
  assert.equal(result.ok, false);
  assertProtectedMarkersAbsent(result, MARKERS);
  assertJiraCalls(fixture, { count: 1, maximum: 1 });
  assert.equal(fixture.asUserCalls, 1);
  return result;
}

test('J1: source 403 and 404 have byte-identical public errors and one user-scoped call', async () => {
  for (const relationships of [false, true]) {
    const results = [];
    for (const status of [403, 404])
      results.push(
        await publicFailure(
          {
            ...jiraHttpFailure(status),
            headers: { private: `PRIVATE_HEADER_${status}` },
            json: async () => assert.fail('Denied body must never be parsed'),
          },
          relationships,
        ),
      );
    assert.equal(JSON.stringify(results[0]), JSON.stringify(results[1]));
    assert.equal(results[0].error.code, 'WORK_ITEM_UNAVAILABLE');
  }
});

for (const [id, step] of [
  ['J3', () => jiraHttpFailure(429)],
  ['J4', () => jiraHttpFailure(500)],
  ['J5', () => jiraHttpFailure(503)],
  ['J6', () => jiraRequestFailure(new Error('PRIVATE_TRANSPORT_STACK'))],
  ['J7', () => jiraJsonFailure(new SyntaxError('PRIVATE_JSON_BODY'))],
]) {
  test(`${id}: provider failure is safe and performs no automatic retry`, async () => {
    for (const relationships of [false, true]) {
      const result = await publicFailure(step(), relationships);
      assert.equal(result.error.code, 'WORK_ITEM_PROVIDER_ERROR');
      assert.doesNotMatch(result.error.message, /403|404|429|500|503|stack|PRIVATE_|PROTECTED_/);
    }
  });
}

test('J7: invalid parsed issue shapes fail safely at both provider entry points', async () => {
  for (const body of [
    ...invalidJiraShapes(),
    [],
    'PRIVATE_BODY',
    { ...issue('one'), fields: { summary: 'PRIVATE_SUMMARY' } },
  ]) {
    for (const relationships of [false, true])
      assert.equal(
        (await publicFailure(jiraResponse(body), relationships)).error.code,
        'WORK_ITEM_PROVIDER_ERROR',
      );
  }
});

test('J8/J13: missing collections are partial while genuine emptiness is viewer-scoped complete', async () => {
  for (const collection of [...invalidRelationshipCollections(), []]) {
    const fixture = jiraSequence([
      jiraResponse({
        ...issue('source'),
        fields: { ...issue('source').fields, issuelinks: collection },
      }),
    ]);
    const page = await provider(fixture).listVisibleRelationships('source');
    const partial = !Array.isArray(collection);
    assertPage(page, partial);
    assert.deepEqual(page.values, []);
    assert.deepEqual(page.limitations, partial ? ['relationship-collection-unavailable'] : []);
    assertJiraCalls(fixture, { count: 1, maximum: 1 });
  }
});

test('J9: each missing relationship component is omitted without target requests or fragments', async () => {
  const valid = relationship('private', 'PRIVATE_TARGET', 'PRIVATE_');
  const missing = [
    (r) => delete r.id,
    (r) => delete r.type,
    (r) => delete r.type.name,
    (r) => delete r.outwardIssue,
    (r) => delete r.outwardIssue.id,
    (r) => delete r.type.outward,
    (r) => {
      r.inwardIssue = { id: 'PRIVATE_OTHER_END' };
    },
    (r) => {
      r.inwardIssue = r.outwardIssue;
      delete r.outwardIssue;
      delete r.type.inward;
    },
  ].map((mutate) => {
    const value = structuredClone(valid);
    mutate(value);
    return value;
  });
  for (const malformed of [...malformedRelationships(), ...missing]) {
    const fixture = jiraSequence([jiraResponse(issue('source', [malformed]))]);
    const page = await provider(fixture).listVisibleRelationships('source');
    assertPage(page, true);
    assert.deepEqual(page.values, []);
    assert.deepEqual(page.limitations, ['malformed-relationships-omitted']);
    assertJiraCalls(fixture, { count: 1, maximum: 1 });
  }
});

function mixedFixture() {
  const visible = relationship('visible', 'visible');
  return jiraSequence([
    jiraResponse(
      issue('source-0', [
        visible,
        relationship('denied', 'PRIVATE_DENIED', 'PRIVATE_'),
        relationship('missing', 'PRIVATE_MISSING', 'PRIVATE_'),
        relationship('failure', 'PRIVATE_FAILED', 'PRIVATE_'),
        structuredClone(visible),
        { id: 'PRIVATE_MALFORMED' },
      ]),
    ),
    jiraResponse(issue('visible')),
    jiraHttpFailure(403),
    jiraHttpFailure(404),
    jiraHttpFailure(500),
  ]);
}

test('J2: target 403 and 404 have identical neutral pages and evidence resolver envelopes', async () => {
  const results = [];
  for (const status of [403, 404]) {
    const fixture = jiraSequence([
      jiraResponse(issue('source-0', [relationship('hidden', 'PRIVATE_TARGET', 'PRIVATE_')])),
      jiraHttpFailure(status),
    ]);
    const h = harness();
    const page = await provider(fixture).listVisibleRelationships('source-0');
    assertPage(page, true);
    assert.deepEqual(page.values, [{ availability: 'unavailable' }]);
    assert.deepEqual(page.limitations, ['one-or-more-related-items-unavailable']);
    const resolverFixture = jiraSequence([
      jiraResponse(issue('source-0', [relationship('hidden', 'PRIVATE_TARGET', 'PRIVATE_')])),
      jiraHttpFailure(status),
    ]);
    const result = await createWorkLinkService({
      admission: localAdmission(),
      repository: h.repository,
      workItemProvider: provider(resolverFixture),
      now: () => TIME,
    }).listRelationshipEvidence(request({ workLinkId: h.links[0].id }));
    assert.equal(result.ok, true);
    assertPage(result.data, true);
    assert.deepEqual(result.data.values, []);
    assertJiraCalls(fixture, { count: 2, maximum: 3 });
    assertJiraCalls(resolverFixture, { count: 2, maximum: 3 });
    h.unchanged();
    results.push({ page, result });
  }
  assert.equal(JSON.stringify(results[0]), JSON.stringify(results[1]));
});

test('J10/I6: mixed pages expose only independently checked evidence across provider and resolvers', async () => {
  const fixture = mixedFixture();
  const page = await provider(fixture).listVisibleRelationships('source-0');
  assertPage(page, true);
  assert.equal(page.values.length, 4);
  assert.deepEqual(
    page.values.map((value) => value.availability),
    ['available', 'unavailable', 'unavailable', 'provider-unavailable'],
  );
  assert.equal(page.values[0].target.id, 'visible');
  assert.deepEqual(page.limitations, [
    'malformed-relationships-omitted',
    'one-or-more-related-items-unavailable',
  ]);
  assertJiraCalls(fixture, { count: 5, maximum: 3 });
  const h = harness();
  for (const assessment of [false, true]) {
    const fixture = mixedFixture();
    const service = {
      repository: h.repository,
      workItemProvider: provider(fixture),
      now: () => TIME,
    };
    const result = assessment
      ? await createImpactAssessmentService({
          ...service,
          admission: localAdmission(),
        }).generateImpactAssessment(request())
      : await createWorkLinkService({
          ...service,
          admission: localAdmission(),
        }).listRelationshipEvidence(request({ workLinkId: h.links[0].id }));
    const protectedEvidenceIds = ['denied', 'missing', 'failure'].flatMap((id) => {
      const reference = stableId('jira-relationship', h.links[0].id, `PRIVATE_relationship-${id}`);
      const target =
        id === 'denied'
          ? 'PRIVATE_DENIED'
          : id === 'missing'
            ? 'PRIVATE_MISSING'
            : 'PRIVATE_FAILED';
      return [
        reference,
        stableId(
          'evidence',
          'observed-product-relationship',
          DECISION_ID,
          'PRIVATE_blocks',
          target,
          reference,
        ),
      ];
    });
    assertProtectedMarkersAbsent(result, protectedEvidenceIds);
    if (assessment) {
      assertAssessment(result, true);
      assert.deepEqual(
        result.data.relatedWorkItems.map((value) => value.workItem.id),
        ['visible'],
      );
      assert.deepEqual(
        result.data.projects.map((value) => value.key),
        ['OPS'],
      );
      assert.equal(result.data.relatedWorkItems[0].evidencePaths.length, 1);
    } else {
      assert.equal(result.ok, true);
      assertPage(result.data, true);
      assert.equal(result.data.values.length, 1);
      assert.equal(result.data.values[0].evidence.objectRef.id, 'visible');
    }
    assertJiraCalls(fixture, { count: 5, maximum: 3 });
    h.unchanged();
  }
});

test('J11/J12/I6: source denial preserves exactly authorized link fields and separate explicit provenance', async () => {
  const results = [];
  for (const status of [403, 404]) {
    const h = harness();
    const fixture = jiraSequence([jiraHttpFailure(status)]);
    const result = await createImpactAssessmentService({
      admission: localAdmission(),
      repository: h.repository,
      workItemProvider: provider(fixture),
      now: () => TIME,
    }).generateImpactAssessment(request());
    assertAssessment(result, true);
    const association = result.data.explicitAssociations[0];
    const link = h.links[0];
    assert.deepEqual(association.link, {
      id: link.id,
      relationshipIntent: 'implements',
      creatorAccountId: 'owner',
      createdAt: TIME,
      updatedAt: TIME,
      version: 1,
    });
    assert.deepEqual(association.workItem, { availability: 'unavailable' });
    assertProtectedMarkersAbsent(result, ['source-0']);
    assert.deepEqual(association.evidence.objectRef, { type: 'jira-work-item' });
    assert.deepEqual(association.evidence.provenance, {
      reference: link.id,
      actorAccountId: 'owner',
    });
    assert.equal(association.evidence.source, 'impactledger');
    assert.equal(association.evidence.evidenceClass, 'explicit-link');
    assert.equal(association.evidence.predicate, 'implements');
    assert.equal(association.evidence.availability, 'unavailable');
    assert.equal(association.evidence.requiresConfirmation, false);
    assert.deepEqual(Object.keys(association).sort(), [
      'evidence',
      'explanation',
      'link',
      'workItem',
    ]);
    assert.deepEqual(Object.keys(association.evidence).sort(), [
      'availability',
      'decisionId',
      'evidenceClass',
      'id',
      'objectRef',
      'observedAt',
      'predicate',
      'provenance',
      'requiresConfirmation',
      'source',
      'subjectRef',
    ]);
    assert.deepEqual(result.data.relatedWorkItems, []);
    assert.deepEqual(result.data.projects, []);
    assertJiraCalls(fixture, { count: 1, maximum: 1 });
    h.unchanged();
    results.push(result);
  }
  assert.equal(JSON.stringify(results[0]), JSON.stringify(results[1]));
});

test('I1/I6: each provider failure retains authorized findings from another source without mutation', async () => {
  for (const failure of [
    () => jiraHttpFailure(429),
    () => jiraHttpFailure(500),
    () => jiraHttpFailure(503),
    () => jiraRequestFailure(),
    () => jiraJsonFailure(),
  ]) {
    const h = harness(2);
    const fixture = jiraSequence([
      failure(),
      jiraResponse(issue('source-1', [relationship('visible', 'visible')])),
      jiraResponse(issue('visible')),
    ]);
    const result = await createImpactAssessmentService({
      admission: localAdmission(),
      repository: h.repository,
      workItemProvider: provider(fixture),
      now: () => TIME,
    }).generateImpactAssessment(request());
    assertAssessment(result, true);
    assert.deepEqual(result.data.explicitAssociations[0].workItem, {
      availability: 'provider-unavailable',
    });
    assert.deepEqual(result.data.explicitAssociations[0].link, {
      id: h.links[0].id,
      relationshipIntent: 'implements',
      creatorAccountId: 'owner',
      createdAt: TIME,
      updatedAt: TIME,
      version: 1,
    });
    assertProtectedMarkersAbsent(result, ['source-0']);
    assert.deepEqual(
      result.data.relatedWorkItems.map((value) => value.workItem.id),
      ['visible'],
    );
    assert.deepEqual(result.data.projects[0].items.map((value) => value.workItem.id).sort(), [
      'source-1',
      'visible',
    ]);
    assertJiraCalls(fixture, { count: 3, maximum: 6 });
    h.unchanged();
  }
});

test('J14/I7: empty and visible-subset assessments are processing-complete and globally unverifiable', async () => {
  for (const [linkCount, targets] of [
    [0, []],
    [1, []],
    [1, [relationship('visible', 'visible')]],
  ]) {
    const h = harness(linkCount);
    const makeFixture = () =>
      jiraSequence(
        linkCount
          ? [
              jiraResponse(issue('source-0', targets)),
              ...(targets.length ? [jiraResponse(issue('visible'))] : []),
            ]
          : [],
      );
    if (linkCount) {
      const directFixture = makeFixture();
      const page = await provider(directFixture).listVisibleRelationships('source-0');
      assertPage(page, false);
      assert.equal(page.values.length, targets.length);
      assert.deepEqual(page.limitations, []);
      assertJiraCalls(directFixture, { count: 1 + targets.length, maximum: 3 });
    }
    const fixture = makeFixture();
    const result = await createImpactAssessmentService({
      admission: localAdmission(),
      repository: h.repository,
      workItemProvider: provider(fixture),
      now: () => TIME,
    }).generateImpactAssessment(request());
    assertAssessment(result, false);
    assert.equal(result.data.relatedWorkItems.length, targets.length);
    assert.equal(result.data.completeness.limitations.length, 1); // Causation caveat only.
    assertJiraCalls(fixture, { count: linkCount + targets.length, maximum: 3 });
    h.unchanged();
  }
});

test('J15: discovery stops at raw record 200 and requested pages never exceed ten targets', async () => {
  for (const mostlyMalformed of [false, true]) {
    const raw = Array.from({ length: 201 }, (_, index) =>
      mostlyMalformed && index < 199
        ? { id: 'PRIVATE_MALFORMED' }
        : relationship(index, index === 200 ? 'PRIVATE_BEYOND_DISCOVERY' : `target-${index}`),
    );
    const visibleIds = mostlyMalformed
      ? ['target-199']
      : Array.from({ length: 10 }, (_, index) => `target-${index}`);
    const fixture = jiraSequence([
      jiraResponse(issue('source-0', raw)),
      ...visibleIds.map((id) => jiraResponse(issue(id))),
    ]);
    const page = await provider(fixture).listVisibleRelationships('source-0', { limit: 999 });
    assertPage(page, true);
    assert.deepEqual(
      page.values.map((value) => value.target.id),
      visibleIds,
    );
    assert.ok(page.limitations.includes('relationship-discovery-limit-reached'));
    assert.equal(
      fixture.calls.some((call) => call.includes('PRIVATE_BEYOND_DISCOVERY')),
      false,
    );
    assertJiraCalls(fixture, { count: 1 + visibleIds.length, maximum: 3 });
  }
});

test('J16: two opaque cursor pages return twelve unique evidence IDs in stable order', async () => {
  const raw = Array.from({ length: 12 }, (_, index) => relationship(index));
  raw.splice(4, 0, structuredClone(raw[0]));
  const makeFixture = () =>
    jiraSequence([
      jiraResponse(issue('source-0', raw)),
      ...Array.from({ length: 10 }, (_, i) => jiraResponse(issue(`target-${i}`))),
      jiraResponse(issue('source-0', raw)),
      jiraResponse(issue('target-10')),
      jiraResponse(issue('target-11')),
    ]);
  const results = [];
  for (let replay = 0; replay < 2; replay += 1) {
    const fixture = makeFixture();
    const h = harness();
    const service = createWorkLinkService({
      admission: localAdmission(),
      repository: h.repository,
      workItemProvider: provider(fixture),
      now: () => TIME,
    });
    const first = await service.listRelationshipEvidence(request({ workLinkId: h.links[0].id }));
    assert.equal(first.ok, true);
    assertPage(first.data, false);
    assert.equal(first.data.values.length, 10);
    assert.equal(typeof first.data.nextCursor, 'string');
    assert.doesNotMatch(first.data.nextCursor, /source|target|relationship/);
    const second = await service.listRelationshipEvidence(
      request({ workLinkId: h.links[0].id, cursor: first.data.nextCursor }),
    );
    assert.equal(second.ok, true);
    assertPage(second.data, false);
    assert.equal(second.data.values.length, 2);
    assert.equal(second.data.nextCursor, undefined);
    const values = [...first.data.values, ...second.data.values];
    assert.equal(new Set(values.map((value) => value.evidence.id)).size, 12);
    assert.deepEqual(
      values.map((value) => value.evidence.objectRef.id),
      Array.from({ length: 12 }, (_, i) => `target-${i}`),
    );
    assertJiraCalls(fixture, { count: 14, maximum: 3 });
    h.unchanged();
    results.push({ first, second });
  }
  assert.deepEqual(results[0], results[1]);
});

test('J17: ten gated target reads reach but never exceed three concurrent requests', async () => {
  const gates = Array.from({ length: 10 }, () => deferred());
  const fixture = jiraSequence([
    jiraResponse(
      issue(
        'source-0',
        gates.map((_, i) => relationship(i)),
      ),
    ),
    ...gates.map((gate, i) => async () => {
      await gate.promise;
      return jiraResponse(issue(`target-${i}`));
    }),
  ]);
  const pending = provider(fixture).listVisibleRelationships('source-0');
  for (let start = 0; start < 10; start += 3) {
    await fixture.waitForCalls(1 + Math.min(start + 3, 10));
    assert.equal(fixture.active, Math.min(3, 10 - start));
    gates.slice(start, start + 3).forEach((gate) => gate.resolve());
  }
  const page = await pending;
  assertPage(page, false);
  assert.equal(page.values.length, 10);
  assertJiraCalls(fixture, { count: 11, maximum: 3 });
  assert.equal(fixture.maximum, 3);
});

test('I2/I3/I4/I5: five real-provider sources enforce one page, 40 findings and measured 6/55 ceilings', async () => {
  const sourceGate = deferred();
  const targetGate = deferred();
  const sourceCalls = [];
  const targetCalls = [];
  const perSourceActive = new Map();
  const peaks = new Map();
  const fixture = jiraSequence(
    Array.from({ length: 55 }, () => async (endpoint) => {
      const id = String(endpoint).match(/issue\/([^?]+)/)[1];
      if (String(endpoint).includes('issuelinks')) {
        sourceCalls.push(id);
        await sourceGate.promise;
        return jiraResponse(
          issue(
            id,
            Array.from({ length: 11 }, (_, i) => relationship(`${id}-${i}`, `${id}-t${i}`)),
          ),
        );
      }
      targetCalls.push(id);
      const source = id.split('-t')[0];
      perSourceActive.set(source, (perSourceActive.get(source) ?? 0) + 1);
      peaks.set(source, Math.max(peaks.get(source) ?? 0, perSourceActive.get(source)));
      try {
        await targetGate.promise;
        return jiraResponse(issue(id));
      } finally {
        perSourceActive.set(source, perSourceActive.get(source) - 1);
      }
    }),
  );
  const realProvider = provider(fixture);
  let activeSources = 0;
  let maximumSources = 0;
  const h = harness(6);
  const service = createImpactAssessmentService({
    admission: localAdmission(),
    repository: h.repository,
    workItemProvider: {
      async listVisibleRelationships(...args) {
        activeSources += 1;
        maximumSources = Math.max(maximumSources, activeSources);
        try {
          return await realProvider.listVisibleRelationships(...args);
        } finally {
          activeSources -= 1;
        }
      },
    },
    now: () => TIME,
  });
  const pending = service.generateImpactAssessment(request());
  await fixture.waitForCalls(2);
  assert.equal(fixture.active, 2);
  assert.equal(activeSources, 2);
  sourceGate.resolve();
  await fixture.waitForCalls(8);
  assert.equal(fixture.active, 6);
  targetGate.resolve();
  const result = await pending;
  assertAssessment(result, true);
  assert.equal(maximumSources, 2);
  assert.equal(activeSources, 0);
  assertJiraCalls(fixture, { count: 55, maximum: 6 });
  assert.equal(fixture.maximum, 6);
  assert.equal(fixture.asUserCalls, 55);
  assert.deepEqual(sourceCalls, ['source-0', 'source-1', 'source-2', 'source-3', 'source-4']);
  for (const source of sourceCalls) {
    assert.equal(peaks.get(source), 3);
    assert.equal(targetCalls.filter((id) => id.startsWith(`${source}-t`)).length, 10);
  }
  const expected = sourceCalls
    .flatMap((source) => Array.from({ length: 10 }, (_, i) => metadata(`${source}-t${i}`)))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, 40);
  assert.deepEqual(
    result.data.relatedWorkItems.map((value) => value.workItem),
    expected,
  );
  assert.equal(result.data.explicitAssociations.length, 5);
  assert.equal(result.data.completeness.processedExplicitLinks, 5);
  assert.ok(result.data.relatedWorkItems.every((value) => value.evidencePaths.length === 1));
  const limitations = result.data.completeness.limitations.join(' ');
  assert.match(limitations, /Explicit-link processing limit/);
  assert.match(limitations, /Relationship-page limit/);
  assert.match(limitations, /response-size limit/);
  h.unchanged();
});
