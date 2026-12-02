import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { deferred } from './helpers/fault-plan.mjs';
import { jiraHttpFailure, jiraRequestFailure, jiraJsonFailure } from './helpers/jira-faults.mjs';
import { assertProviderCalls, assertProtectedMarkersAbsent } from './helpers/state-assertions.mjs';
import {
  harness,
  decision,
  link,
  audit,
  receipt,
  request,
  ID,
  TIME,
  DECISION_ENTITY,
  MUTATION_ENTITY,
  diagnostics,
  internalFailure,
  sensitiveError,
  visibleResponse,
  PRIVATE,
  assertReadOnly,
} from './helpers/resilience-harness.mjs';

const invoke = (h, actor = 'owner') =>
  h.exportService.exportDecision(request({ decisionId: ID }, actor));
function success(result) {
  assert.equal(result.ok, true);
  assert.equal(result.data.schemaVersion, 'impactledger.decision-export.v2');
  assert.equal(result.data.completeness.complete, false);
  assert.equal(result.data.completeness.snapshotConsistency, 'best-effort-non-transactional');
  assertProtectedMarkersAbsent(result, PRIVATE);
  return result.data;
}
function calls(h, method) {
  return h.wrapper.faults.calls.filter((call) => call.stage === method);
}
function pages(h, method, values) {
  values.forEach((page) => h.wrapper.respondNext(method, page));
}

for (const kind of ['audit', 'active', 'removed']) {
  test(`E1/E2: ${kind} duplicate cursor pages deduplicate sort and terminate without looping`, async () => {
    const records = kind === 'audit' ? [audit(2), audit(1), audit(3)] : [link(2), link(1), link(3)];
    const h = harness({
      steps: Array.from({ length: 3 }, (_, i) => visibleResponse(String(10001 + i))),
    });
    const before = h.snapshot();
    const method = kind === 'audit' ? 'listAuditEvents' : 'listWorkLinks';
    if (kind === 'removed') pages(h, method, [{ values: [] }]);
    pages(h, method, [
      { values: [records[0], records[1]], nextCursor: 'repeat' },
      { values: [records[0], records[2]], nextCursor: 'repeat' },
    ]);
    const data = success(await invoke(h));
    assert.equal(data.completeness.coverage, 'bounded-partial');
    assert.ok(data.completeness.limitations.includes('storage-cursor-could-not-progress'));
    const output =
      kind === 'audit'
        ? data.auditHistory.records
        : data.workLinks.records.map((value) => value.record);
    assert.equal(output.length, 3);
    assert.equal(new Set(output.map((value) => value.id)).size, 3);
    assert.deepEqual(
      output.map((value) => value.id),
      [...records].sort((a, b) => a.id.localeCompare(b.id)).map((value) => value.id),
    );
    assert.equal(
      kind === 'audit'
        ? data.completeness.returned.auditEvents
        : data.completeness.returned.workLinks,
      3,
    );
    const queried = calls(h, method).filter(
      (call) => kind === 'audit' || call.context.args[1].status === kind,
    );
    assert.equal(queried.length, 2);
    assertReadOnly(h, before);
  });
}

test('E1/E2: empty progressing pages retain later records and alternating cursors cannot loop', async () => {
  for (const cycle of [false, true]) {
    const h = harness();
    const before = h.snapshot();
    pages(
      h,
      'listAuditEvents',
      cycle
        ? [
            { values: [audit(1)], nextCursor: 'a' },
            { values: [], nextCursor: 'b' },
            { values: [audit(1)], nextCursor: 'a' },
          ]
        : [{ values: [], nextCursor: 'a' }, { values: [audit(1)] }],
    );
    const data = success(await invoke(h));
    assert.equal(data.auditHistory.records.length, 1);
    assert.equal(calls(h, 'listAuditEvents').length, cycle ? 3 : 2);
    assert.equal(data.completeness.coverage, cycle ? 'bounded-partial' : 'all-pages-read');
    assert.equal(
      data.completeness.limitations.includes('storage-cursor-could-not-progress'),
      cycle,
    );
    assertReadOnly(h, before);
  }
});

for (const kind of ['audit', 'active', 'removed']) {
  test(`E3: ${kind} null missing and non-array values never return a partial document`, async (t) => {
    const logs = diagnostics(t);
    for (const value of [null, {}, { values: null }, { values: 'PRIVATE_BAD_PAGE' }]) {
      logs.length = 0;
      const h = harness();
      const before = h.snapshot();
      const method = kind === 'audit' ? 'listAuditEvents' : 'listWorkLinks';
      if (kind === 'removed') pages(h, method, [{ values: [] }]);
      pages(h, method, [value]);
      const result = await invoke(h);
      internalFailure(result, logs);
      assert.equal('data' in result, false);
      assertReadOnly(h, before);
      assert.equal(h.jira.asUserCalls, 0);
      assert.equal(calls(h, method).length, kind === 'removed' ? 2 : 1);
    }
  });
}

for (const kind of ['audit', 'active', 'removed']) {
  test(`E4: ${kind} partial final page is retained at the exact page bound`, async () => {
    const h = harness({ steps: Array.from({ length: 21 }, () => visibleResponse()) });
    const before = h.snapshot();
    const count = kind === 'audit' ? 5 : 3;
    const size = kind === 'audit' ? 50 : 10;
    const method = kind === 'audit' ? 'listAuditEvents' : 'listWorkLinks';
    if (kind === 'removed') pages(h, method, [{ values: [] }]);
    const recordCount = (count - 1) * size + 1;
    pages(
      h,
      method,
      Array.from({ length: count }, (_, page) => ({
        values: Array.from({ length: page === count - 1 ? 1 : size }, (_, i) =>
          kind === 'audit' ? audit(page * size + i) : link(page * size + i),
        ),
        nextCursor: `page-${page + 1}`,
      })),
    );
    const data = success(await invoke(h));
    assert.equal(data.completeness.coverage, 'bounded-partial');
    assert.equal(data.completeness.allAvailablePagesRead, false);
    assert.ok(data.completeness.limitations.includes('record-page-limit-reached'));
    assert.equal(
      kind === 'audit' ? data.auditHistory.records.length : data.workLinks.records.length,
      recordCount,
    );
    assert.equal(
      kind === 'audit'
        ? data.completeness.returned.auditEvents
        : data.completeness.returned.workLinks,
      recordCount,
    );
    const queried = calls(h, method).filter(
      (call) => kind === 'audit' || call.context.args[1].status === kind,
    );
    assert.equal(queried.length, count);
    assertReadOnly(h, before);
  });
}

test('E5/E6: denied and provider-failed Jira exports omit link and audit provenance without writes or retries', async () => {
  const results = [];
  const failures = [
    () => jiraHttpFailure(403),
    () => jiraHttpFailure(404),
    () => jiraHttpFailure(429),
    () => jiraHttpFailure(500),
    () => jiraHttpFailure(503),
    () => jiraRequestFailure(),
    () => jiraJsonFailure(),
  ];
  for (let index = 0; index < failures.length; index += 1) {
    const hidden = link(0, {
      jiraIssueId: 'PRIVATE_ISSUE_ID',
      jiraIssueKey: 'PRIVATE_KEY',
      creatorAccountId: 'PRIVATE_ACTOR',
    });
    const h = harness({
      links: [hidden],
      audits: [
        audit(0, {
          workLinkId: hidden.id,
          actorAccountId: 'PRIVATE_ACTOR',
          changes: { hidden: 'PRIVATE_RELATIONSHIP_DIRECTION_PROJECT' },
        }),
      ],
      steps: [failures[index]()],
    });
    h.put(MUTATION_ENTITY, receipt());
    const before = h.snapshot();
    const result = await invoke(h);
    const data = success(result);
    assertProtectedMarkersAbsent(result, [hidden.id, 'audit_00000000000000000000000000000000']);
    assert.equal(data.workLinks.records[0].omitted, true);
    assert.deepEqual(Object.keys(data.workLinks.records[0]).sort(), [
      'availability',
      'classification',
      'omitted',
      'reason',
    ]);
    assert.equal(data.auditHistory.records[0].action, 'decision.work-link.activity');
    assert.equal(data.auditHistory.records[0].availability, 'unavailable');
    assert.equal(data.completeness.omitted.unavailableWorkLinks, index < 2 ? 1 : 0);
    assert.equal(data.completeness.omitted.providerUnavailableWorkLinks, index < 2 ? 0 : 1);
    assert.equal(h.jira.calls.length, 1);
    assert.equal(h.jira.asUserCalls, 1);
    assertReadOnly(h, before);
    results.push(result);
  }
  assert.equal(JSON.stringify(results[0]), JSON.stringify(results[1]));
  for (const result of results.slice(3)) assert.deepEqual(result, results[2]);
});

test('E7/E8: final decision drift is truthful while disappearance and authority loss return no document', async () => {
  for (const mode of ['version', 'disappear', 'authority']) {
    const h = harness();
    const before = h.snapshot();
    h.wrapper.respondNext('getDecision', decision());
    h.wrapper.respondNext(
      'getDecision',
      mode === 'version'
        ? decision({ version: 2 })
        : mode === 'disappear'
          ? undefined
          : decision({ ownerAccountId: 'other', createdByAccountId: 'other' }),
    );
    const result = await invoke(h);
    if (mode === 'version') {
      const data = success(result);
      assert.equal(data.decision.version, 2);
      assert.equal(data.completeness.decisionVersionAtStart, 1);
      assert.equal(data.completeness.decisionVersionAtEnd, 2);
      assert.ok(data.completeness.limitations.includes('decision-changed-during-export'));
    } else {
      assert.equal(result.ok, false);
      assert.equal(result.error.code, mode === 'disappear' ? 'NOT_FOUND' : 'FORBIDDEN');
      assert.equal('data' in result, false);
    }
    assert.equal(calls(h, 'getDecision').length, 2);
    assertReadOnly(h, before);
  }
});

test('E8/E10: initial denial stops before audit link and Jira reads; original creator retains authority', async () => {
  for (const mode of ['viewer', 'no-context', 'forged']) {
    const h = harness({ links: [link()] });
    const before = h.snapshot();
    const req =
      mode === 'no-context'
        ? { payload: { decisionId: ID } }
        : request(
            {
              decisionId: ID,
              ...(mode === 'forged' ? { accountId: 'owner', installationId: 'other' } : {}),
            },
            mode === 'viewer' ? 'viewer' : 'owner',
          );
    const result = await h.exportService.exportDecision(req);
    assert.equal(
      result.error.code,
      mode === 'viewer'
        ? 'FORBIDDEN'
        : mode === 'no-context'
          ? 'UNAUTHENTICATED'
          : 'VALIDATION_ERROR',
    );
    assert.equal(calls(h, 'getDecision').length, mode === 'viewer' ? 1 : 0);
    assert.equal(calls(h, 'listAuditEvents').length + calls(h, 'listWorkLinks').length, 0);
    assert.equal(h.jira.asUserCalls, 0);
    assertReadOnly(h, before);
  }
  const h = harness({ record: decision({ ownerAccountId: 'other' }) });
  const before = h.snapshot();
  success(await invoke(h));
  assertReadOnly(h, before);
});

for (const kind of ['audit', 'active', 'removed', 'final']) {
  test(`E11: ${kind} storage rejection returns one safe internal result and no document`, async (t) => {
    const logs = diagnostics(t);
    const h = harness();
    const before = h.snapshot();
    let reads = 0;
    const method =
      kind === 'audit' ? 'listAuditEvents' : kind === 'final' ? 'getDecision' : 'listWorkLinks';
    h.wrapper.faults.add(method, sensitiveError(), ({ args }) =>
      kind === 'final'
        ? ++reads === 2
        : kind === 'active' || kind === 'removed'
          ? args[1].status === kind
          : true,
    );
    const result = await invoke(h);
    internalFailure(result, logs);
    assert.equal('data' in result, false);
    assertReadOnly(h, before);
    assert.equal(h.wrapper.faults.pending, 0);
  });
}

test('E12: repeated exports recheck current Jira permissions without receipts reservations or audit writes', async () => {
  const h = harness({ links: [link()], steps: [visibleResponse(), jiraHttpFailure(403)] });
  h.put(MUTATION_ENTITY, receipt());
  const before = h.snapshot();
  const first = success(await invoke(h));
  const second = success(await invoke(h));
  assert.equal(first.workLinks.records[0].availability, 'available');
  assert.equal(second.workLinks.records[0].availability, 'unavailable');
  assert.equal(h.jira.calls.length, 2);
  assert.equal(h.jira.asUserCalls, 2);
  assertReadOnly(h, before);
});

test('E4/E9: maximum export measures 13 storage reads 60 Jira checks and three concurrent requests', async () => {
  const gates = Array.from({ length: 60 }, () => deferred());
  const h = harness({
    audits: Array.from({ length: 251 }, (_, i) => audit(i)),
    links: Array.from({ length: 62 }, (_, i) => link(i, { status: i < 31 ? 'active' : 'removed' })),
    steps: gates.map((gate) => async () => {
      await gate.promise;
      return visibleResponse();
    }),
  });
  const before = h.snapshot();
  const pending = invoke(h);
  for (let start = 0; start < 60; start += 3) {
    await h.jira.waitForCalls(start + 3);
    assert.equal(h.jira.active, 3);
    gates.slice(start, start + 3).forEach((gate) => gate.resolve());
  }
  const data = success(await pending);
  assertProviderCalls(h.jira, { count: 60, maximum: 3 });
  assert.equal(h.jira.maximum, 3);
  assert.equal(h.jira.asUserCalls, 60);
  assert.equal(h.wrapper.faults.calls.length, 13);
  assert.equal(
    h.storage.faults.calls.filter(({ stage }) => stage === 'read' || stage === 'page').length,
    13,
  );
  assert.equal(calls(h, 'getDecision').length, 2);
  assert.equal(calls(h, 'listAuditEvents').length, 5);
  assert.equal(calls(h, 'listWorkLinks').length, 6);
  assert.ok(calls(h, 'listAuditEvents').every(({ context }) => context.args[2].limit === 50));
  assert.ok(calls(h, 'listWorkLinks').every(({ context }) => context.args[1].limit === 10));
  assert.deepEqual(data.completeness.pagesRead, {
    auditEvents: 5,
    activeWorkLinks: 3,
    removedWorkLinks: 3,
  });
  assert.deepEqual(data.completeness.returned, { auditEvents: 250, workLinks: 60 });
  assert.equal(data.completeness.coverage, 'bounded-partial');
  assertReadOnly(h, before);
});

test('E9: multibyte payload truncation is deterministic and an irreducible document fails safely', async () => {
  for (const irreducible of [false, true]) {
    const h = harness({
      record: decision(irreducible ? { description: '界'.repeat(200000) } : {}),
      audits: irreducible
        ? []
        : Array.from({ length: 10 }, (_, i) =>
            audit(i, { changes: { description: '界'.repeat(40000) } }),
          ),
    });
    const before = h.snapshot();
    const result = await invoke(h);
    assertReadOnly(h, before);
    if (irreducible) {
      assert.equal(result.error.code, 'EXPORT_TOO_LARGE');
      assert.equal('data' in result, false);
      continue;
    }
    const data = success(result);
    assert.ok(Buffer.byteLength(JSON.stringify(result), 'utf8') <= 512 * 1024);
    assert.equal(data.completeness.payloadTruncated, true);
    assert.equal(data.completeness.coverage, 'bounded-partial');
    assert.equal(data.completeness.returned.auditEvents, data.auditHistory.records.length);
    assert.equal(
      data.completeness.omitted.payloadTruncatedAuditEvents,
      10 - data.auditHistory.records.length,
    );
    assert.ok(data.completeness.limitations.includes('response-size-limit-reached'));
    assert.deepEqual(await invoke(h), result);
    assertReadOnly(h, before);
  }
});

test('E9: full resolver envelope fits 512 KiB even at the exact document boundary', async () => {
  const h = harness();
  const initial = success(await invoke(h));
  const overhead = Buffer.byteLength(JSON.stringify(initial), 'utf8');
  h.put(
    DECISION_ENTITY,
    decision({ description: 'x'.repeat(512 * 1024 - overhead + 'Description'.length) }),
  );
  const before = h.snapshot();
  const result = await invoke(h);
  assert.ok(result.ok === false || Buffer.byteLength(JSON.stringify(result), 'utf8') <= 512 * 1024);
  if (!result.ok) assert.equal(result.error.code, 'EXPORT_TOO_LARGE');
  assertReadOnly(h, before);
});

test('E8/E10: genuine local installation isolation denies export before collection reads', async () => {
  const { InMemoryDecisionRepository } = await import('../src/decisions/in-memory-repository.mjs');
  const { createDecisionService } = await import('../src/decisions/service.mjs');
  const { AllowProjectAuthorizer } = await import('../src/decisions/project-authorizer.mjs');
  const { createDecisionExportService } = await import('../src/export/service.mjs');
  const { repositoryFaults } = await import('./helpers/fault-plan.mjs');
  const repository = new InMemoryDecisionRepository();
  const service = createDecisionService({
    admission: localAdmission(),
    repository,
    projectAuthorizer: new AllowProjectAuthorizer(),
    now: () => TIME,
  });
  const created = await service.createDecision(
    request({
      title: 'Local',
      description: 'Description',
      rationale: 'Rationale',
      clientRequestId: '11111111-1111-4111-8111-111111111111',
    }),
  );
  assert.equal(created.ok, true);
  const id = created.data.decision.id;
  async function snapshot() {
    return {
      decision: await repository.getDecision('fixture', id),
      audit: await repository.listAuditEvents('fixture', id),
      active: await repository.listWorkLinks('fixture', {
        decisionId: id,
        status: 'active',
        limit: 50,
      }),
      removed: await repository.listWorkLinks('fixture', {
        decisionId: id,
        status: 'removed',
        limit: 50,
      }),
      reserved: await repository.listMutations('fixture', {
        decisionId: id,
        state: 'reserved',
        limit: 50,
      }),
      completed: await repository.listMutations('fixture', {
        decisionId: id,
        state: 'completed',
        limit: 50,
      }),
    };
  }
  const before = await snapshot();
  const wrapper = repositoryFaults(repository);
  const exporter = createDecisionExportService({
    admission: localAdmission(),
    repository: wrapper.repository,
    workItemProvider: {
      async getVisibleWorkItem() {
        assert.fail('No Jira read permitted');
      },
    },
    now: () => TIME,
  });
  const result = await exporter.exportDecision(
    request({ decisionId: id }, 'owner', 'different-installation'),
  );
  assert.equal(result.error.code, 'NOT_FOUND');
  assert.equal(wrapper.faults.calls.length, 1);
  assert.equal(wrapper.faults.calls[0].stage, 'getDecision');
  assert.deepEqual(await snapshot(), before);
});

test('E6/E12: gated Jira permission loss during hydration omits that link and its audit provenance', async () => {
  const gate = deferred();
  const hidden = link(1, { jiraIssueKey: 'PRIVATE_HIDDEN_KEY' });
  const h = harness({
    links: [link(), hidden],
    audits: [audit(1, { workLinkId: hidden.id, changes: { hidden: 'PRIVATE_CONTENT' } })],
    steps: Array.from({ length: 2 }, () => async (endpoint) => {
      if (String(endpoint).includes('/10001?')) {
        await gate.promise;
        return jiraHttpFailure(403);
      }
      return visibleResponse();
    }),
  });
  const before = h.snapshot();
  const pending = invoke(h);
  await h.jira.waitForCalls(2);
  gate.resolve();
  const result = await pending;
  const data = success(result);
  assert.equal(
    data.workLinks.records.filter((value) => value.availability === 'available').length,
    1,
  );
  assert.equal(
    data.workLinks.records.filter((value) => value.availability === 'unavailable').length,
    1,
  );
  assertProtectedMarkersAbsent(result, [hidden.id]);
  assert.equal(data.auditHistory.records[0].availability, 'unavailable');
  assert.equal(h.jira.asUserCalls, 2);
  assertReadOnly(h, before);
});

test('E9: oversized hydrated links are removed deterministically when no audit records remain', async () => {
  const h = harness({
    links: [link(), link(1)],
    steps: [
      () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: '10000',
          key: 'OPS-1',
          fields: {
            summary: '界'.repeat(180000),
            status: { name: 'Backlog' },
            project: { key: 'OPS' },
          },
        }),
      }),
      visibleResponse(),
    ],
  });
  const before = h.snapshot();
  const data = success(await invoke(h));
  assert.equal(data.completeness.payloadTruncated, true);
  assert.equal(data.completeness.returned.workLinks, 0);
  assert.equal(data.completeness.omitted.payloadTruncatedWorkLinks, 2);
  assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, data }), 'utf8') <= 512 * 1024);
  assertReadOnly(h, before);
});
