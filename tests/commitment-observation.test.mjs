import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { commitmentHarness, PARENT_ID } from './helpers/commitment-harness.mjs';
import { createCommitmentObservationService } from '../src/commitments/observation-service.mjs';
import { registerCommitmentObservationResolvers } from '../src/commitments/observation-resolvers.mjs';
import { COMMITMENT_ENTITY } from '../src/commitments/schema.mjs';
import { DECISION_ENTITY, WORK_LINK_ENTITY } from '../src/decisions/forge-repository.mjs';
import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';
import { createCommitmentLifecycleService } from '../src/commitments/lifecycle-service.mjs';
import { ForgeCommitmentLifecycleRepository } from '../src/commitments/lifecycle-repository.mjs';
import { deferred } from './helpers/fault-plan.mjs';
const TIME = '2026-11-16T14:00:00.000Z';
const LINK = 'worklink_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ITEM = {
  id: '12345',
  key: 'SECRET-1',
  summary: 'Protected canary',
  statusName: 'Done',
  projectKey: 'SECRET',
};
const ok = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.data;
};
async function fixture({ response, failure } = {}) {
  const h = commitmentHarness();
  const initial = ok(await h.service.createDecisionCommitment(h.request()));
  const id = initial.commitment.id;
  const child = h.storage.entities.get(COMMITMENT_ENTITY).get(id);
  child.evidenceWorkLinkId = LINK;
  h.storage.entities
    .get(WORK_LINK_ENTITY)
    .set(LINK, { decisionId: PARENT_ID, jiraIssueId: '12345', status: 'active', version: 1 });
  let calls = 0;
  let userCalls = 0;
  const diagnostics = [];
  const provider = new JiraWorkItemProvider({
    apiClient: {
      asUser() {
        userCalls++;
        return {
          async requestJira() {
            calls++;
            if (failure) throw failure;
            return (
              response ?? {
                status: 200,
                ok: true,
                json: async () => ({
                  id: ITEM.id,
                  key: ITEM.key,
                  fields: {
                    summary: ITEM.summary,
                    status: { name: ITEM.statusName },
                    project: { key: ITEM.projectKey },
                  },
                }),
              }
            );
          },
        };
      },
    },
    routeBuilder: (strings, ...values) =>
      strings.reduce((s, part, i) => s + part + (values[i] ?? ''), ''),
  });
  const service = createCommitmentObservationService({
    admission: localAdmission(),
    repository: h.repository,
    decisions: h.decisions,
    workItemProvider: provider,
    now: () => TIME,
    diagnosticLogger: (v) => diagnostics.push(v),
  });
  const request = (patch = {}) => ({
    context: { accountId: 'reader' },
    payload: { decisionId: PARENT_ID, commitmentId: id, ...patch },
  });
  const progressRequest = () => ({
    context: { accountId: 'reader' },
    payload: { decisionId: PARENT_ID },
  });
  const reset = () => {
    h.storage.faults.calls.length = 0;
  };
  const readCount = () =>
    h.storage.faults.calls.filter((c) => ['read', 'page'].includes(c.stage)).length;
  return {
    ...h,
    id,
    child,
    provider,
    foundation: h.service,
    service,
    request,
    progressRequest,
    reset,
    readCount,
    diagnostics,
    calls: () => calls,
    userCalls: () => userCalls,
  };
}
for (const code of [403, 404])
  test(`M24-25: ${code} returns identical neutral evidence with no protected fields`, async () => {
    const h = await fixture({
      response: {
        status: code,
        ok: false,
        json: async () => {
          throw Error('must not parse protected body');
        },
      },
    });
    h.reset();
    assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
      availability: 'unavailable',
      observedAt: TIME,
    });
    assert.equal(h.calls(), 1);
    assert.equal(h.userCalls(), 1);
    assert.equal(h.readCount(), 6);
    assert.deepEqual(h.diagnostics, []);
  });
for (const status of [429, 500, 502, 503])
  test(`M24-25: ${status} fails closed`, async () => {
    const h = await fixture({ response: { status, ok: false, json: async () => ITEM } });
    assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
      availability: 'provider-unavailable',
      observedAt: TIME,
    });
  });
for (const shape of [
  undefined,
  null,
  {},
  [],
  { id: '12345', fields: {} },
  {
    id: '12345',
    key: 'SECRET-1',
    fields: { summary: ITEM.summary, status: {}, project: { key: ITEM.projectKey } },
  },
])
  test(`M24-25: malformed provider payload ${JSON.stringify(shape)} is redacted`, async () => {
    const h = await fixture({ response: { status: 200, ok: true, json: async () => shape } });
    const data = ok(await h.service.getCommitmentJiraEvidence(h.request()));
    assert.deepEqual(data, { availability: 'provider-unavailable', observedAt: TIME });
  });
for (const failure of ['network', 'json'])
  test(`M24-25: ${failure} exception contains no raw text`, async () => {
    const error = Error('Protected canary SECRET-1');
    const h = await fixture(
      failure === 'network'
        ? { failure: error }
        : {
            response: {
              status: 200,
              ok: true,
              json: async () => {
                throw error;
              },
            },
          },
    );
    assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
      availability: 'provider-unavailable',
      observedAt: TIME,
    });
    assert.deepEqual(h.diagnostics, []);
  });
test('M24-26/36: Done evidence is one current-user call, six reads and zero writes', async () => {
  const h = await fixture();
  const before = structuredClone(h.storage.entities);
  h.reset();
  assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
    availability: 'available',
    observedAt: TIME,
    workItem: ITEM,
  });
  assert.equal(h.calls(), 1);
  assert.equal(h.readCount(), 6);
  assert.deepEqual(h.storage.entities, before);
  assert.equal(h.child.status, 'assigned');
});
test('M24-26: permission revocation discards former evidence without undoing authored fulfillment', async () => {
  let denied = false;
  const h = await fixture({
    response: {
      get status() {
        return denied ? 403 : 200;
      },
      get ok() {
        return !denied;
      },
      json: async () => ({
        id: ITEM.id,
        key: ITEM.key,
        fields: {
          summary: ITEM.summary,
          status: { name: 'Done' },
          project: { key: ITEM.projectKey },
        },
      }),
    },
  });
  h.child.status = 'fulfilled';
  h.child.completionNote = 'Authored and independently reviewed';
  h.child.reviewedByAccountId = 'creator';
  assert.equal(
    ok(await h.service.getCommitmentJiraEvidence(h.request())).availability,
    'available',
  );
  denied = true;
  assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
    availability: 'unavailable',
    observedAt: TIME,
  });
  assert.equal(h.child.status, 'fulfilled');
  assert.equal(h.child.completionNote, 'Authored and independently reviewed');
});
for (const marker of ['requested', 'unknown', null])
  test(`M24-27: frozen parent (${marker}) performs zero Jira calls`, async () => {
    const h = await fixture();
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = marker;
    h.reset();
    assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
      availability: 'unavailable',
      observedAt: TIME,
    });
    assert.equal(h.calls(), 0);
    assert.equal(h.readCount(), 2);
  });
const driftCases = {
  'parent version': (h) => {
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).version++;
  },
  'parent status': (h) => {
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).status = 'archived';
  },
  'parent freeze': (h) => {
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
  },
  'parent missing': (h) => {
    h.storage.entities.get(DECISION_ENTITY).delete(PARENT_ID);
  },
  'commitment missing': (h) => {
    h.storage.entities.get(COMMITMENT_ENTITY).delete(h.id);
  },
  reassignment: (h) => {
    h.child.assigneeAccountId = 'another';
    h.child.version++;
    delete h.child.evidenceWorkLinkId;
  },
  'reviewer replacement': (h) => {
    h.child.reviewerAccountId = 'replacement';
    h.child.reviewerConsentCycle = 2;
  },
  'consent cycle': (h) => {
    h.child.assigneeConsentCycle = 2;
  },
  lifecycle: (h) => {
    h.child.status = 'open';
  },
  'link removal': (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).status = 'removed';
  },
  'link missing': (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).delete(LINK);
  },
  'link version': (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).version++;
  },
  'link association': (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).decisionId =
      'decision_cccccccccccccccccccccccccccccccc';
  },
  'link target': (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).jiraIssueId = '99999';
  },
};
for (const [name, change] of Object.entries(driftCases))
  test(`M24-27/53: delayed ${name} discards all evidence`, async () => {
    const gate = deferred();
    const entered = deferred();
    const h = await fixture();
    const service = createCommitmentObservationService({
      admission: localAdmission(),
      repository: h.repository,
      decisions: h.decisions,
      now: () => TIME,
      workItemProvider: {
        async getVisibleWorkItem() {
          entered.resolve();
          await gate.promise;
          return ITEM;
        },
      },
    });
    h.reset();
    const pending = service.getCommitmentJiraEvidence(h.request());
    await entered.promise;
    change(h);
    gate.resolve();
    assert.deepEqual(ok(await pending), { availability: 'stale', observedAt: TIME });
    assert.equal(h.readCount(), 6);
  });
for (const change of [
  (h) => delete h.child.evidenceWorkLinkId,
  (h) => h.storage.entities.get(WORK_LINK_ENTITY).delete(LINK),
  (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).status = 'removed';
  },
  (h) => {
    h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).decisionId =
      'decision_cccccccccccccccccccccccccccccccc';
  },
])
  test('M24-28: invalid or absent evidence association makes zero Jira calls', async () => {
    const h = await fixture();
    change(h);
    assert.equal(
      ok(await h.service.getCommitmentJiraEvidence(h.request())).availability,
      'unavailable',
    );
    assert.equal(h.calls(), 0);
  });
for (const endpoint of ['getCommitmentJiraEvidence', 'getDecisionCommitmentProgress'])
  for (const [name, request] of [
    ['missing actor', (h) => ({ ...h.request(), context: {} })],
    [
      'spoofed authority',
      (h) =>
        endpoint === 'getCommitmentJiraEvidence'
          ? h.request({ role: 'manager' })
          : { ...h.progressRequest(), payload: { decisionId: PARENT_ID, role: 'manager' } },
    ],
    [
      'missing parent',
      (h) => {
        h.storage.entities.get(DECISION_ENTITY).delete(PARENT_ID);
        return endpoint === 'getCommitmentJiraEvidence' ? h.request() : h.progressRequest();
      },
    ],
  ])
    test(`M24-36: ${endpoint} ${name} denies before provider`, async () => {
      const h = await fixture();
      h.reset();
      const r = await h.service[endpoint](request(h));
      assert.equal(r.ok, false);
      assert.equal(h.calls(), 0);
      assert.ok(h.readCount() <= 1);
    });
test('M24-27: cross-parent and malformed child are unavailable with no provider call', async () => {
  for (const change of [
    (h) => {
      h.child.decisionId = 'decision_cccccccccccccccccccccccccccccccc';
    },
    (h) => {
      h.child.creationState = 'reserved';
    },
    (h) => {
      delete h.child.version;
    },
  ]) {
    const h = await fixture();
    change(h);
    const r = await h.service.getCommitmentJiraEvidence(h.request());
    assert.equal(r.error.code, 'NOT_FOUND');
    assert.equal(h.calls(), 0);
  }
});
for (const stage of [
  'initial parent',
  'child',
  'link',
  'final parent',
  'final child',
  'final link',
])
  test(`M24-36: ${stage} storage exception is safe and bounded`, async () => {
    const h = await fixture();
    h.reset();
    let calls = 0;
    const index =
      ['initial parent', 'child', 'link', 'final parent', 'final child', 'final link'].indexOf(
        stage,
      ) + 1;
    const original = h.storage.entity.bind(h.storage);
    h.storage.entity = (name) => {
      const entity = original(name);
      return {
        ...entity,
        get: async (key) => {
          calls++;
          if (calls === index) throw Error('Protected canary SECRET-1');
          return entity.get(key);
        },
      };
    };
    const result = await h.service.getCommitmentJiraEvidence(h.request());
    assert.equal(result.error.code, 'INTERNAL_ERROR');
    assert.ok(calls <= 6);
    assert.ok(h.calls() <= 1);
    assert.ok(!JSON.stringify({ result, diagnostics: h.diagnostics }).includes('Protected canary'));
  });
function seed(h, count, statuses = ['assigned']) {
  const values = h.storage.entities.get(COMMITMENT_ENTITY);
  values.clear();
  for (let i = 0; i < count; i++) {
    const status = statuses[i % statuses.length];
    values.set(`commitment_${i.toString(16).padStart(32, '0')}`, {
      ...h.child,
      status,
      ...(status === 'cancelled'
        ? { cancellationDisposition: i % 2 ? 'ordinary' : 'unverified-closure' }
        : {}),
    });
  }
}
for (const [name, count, statuses, expected] of [
  ['empty', 0, ['assigned'], null],
  ['mixed', 5, ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled'], 25],
  ['cancelled only', 4, ['cancelled'], null],
  ['fulfilled only', 2, ['fulfilled'], 100],
  ['unfinished', 3, ['assigned', 'open', 'submitted'], 0],
])
  test(`M24-30: ${name} observed progress`, async () => {
    const h = await fixture();
    seed(h, count, statuses);
    h.reset();
    const before = structuredClone(h.storage.entities);
    const p = ok(await h.service.getDecisionCommitmentProgress(h.progressRequest()));
    assert.equal(p.observedRatio, expected);
    assert.equal(p.observedCount, count);
    assert.equal(p.coverage, 'bounded-observation');
    assert.equal(p.pagesRead, 1);
    assert.equal(h.readCount(), 3);
    assert.deepEqual(h.storage.entities, before);
    assert.equal(h.calls(), 0);
    assert.equal(p.cancellations.ordinary + p.cancellations.unverifiedClosure, p.counts.cancelled);
  });
test('M24-31: 151 records stops at three pages, 150 records and five storage calls', async () => {
  const h = await fixture();
  seed(h, 151, ['fulfilled']);
  h.reset();
  const p = ok(await h.service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.equal(p.observedCount, 150);
  assert.equal(p.pagesRead, 3);
  assert.equal(p.truncated, true);
  assert.equal(h.readCount(), 5);
  assert.equal(p.parentDrift, false);
});
test('M24-31: raw reserved/malformed rows consume a page without a fill loop or false exactness', async () => {
  const h = await fixture();
  seed(h, 51);
  let i = 0;
  for (const value of h.storage.entities.get(COMMITMENT_ENTITY).values()) {
    if (i++ < 50) {
      value.creationState = 'reserved';
      delete value.version;
    }
  }
  h.reset();
  const p = ok(await h.service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.equal(p.observedCount, 1);
  assert.equal(p.pagesRead, 2);
  assert.equal(h.readCount(), 4);
  assert.equal(p.truncated, false);
  assert.equal(p.coverage, 'bounded-observation');
});
for (const loop of [true, false])
  test(`M24-31: duplicate IDs and ${loop ? 'repeated' : 'empty continuing'} cursors remain bounded`, async () => {
    const h = await fixture();
    const record = await h.repository.getCommitment('x', h.id);
    let pages = 0;
    const service = createCommitmentObservationService({
      admission: localAdmission(),
      decisions: h.decisions,
      repository: {
        async listCommitments(_installation, _id, options) {
          pages++;
          assert.equal(options.limit, 50);
          return {
            values: pages === 1 ? [record, record] : [],
            nextCursor: loop ? 'repeat' : `page${pages}`,
          };
        },
      },
      now: () => TIME,
    });
    h.reset();
    const p = ok(await service.getDecisionCommitmentProgress(h.progressRequest()));
    assert.equal(p.observedCount, 1);
    assert.equal(p.pagesRead, loop ? 2 : 3);
    assert.equal(p.cursorLoop, loop);
    assert.equal(p.truncated, true);
    assert.equal(pages + h.readCount(), p.pagesRead + 2);
  });
test('M24-31: parent drift is explicitly reported even for complete observed page', async () => {
  const h = await fixture();
  h.storage.faults.add('page', () => {
    h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).version++;
  });
  const p = ok(await h.service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.equal(p.parentDrift, true);
  assert.equal(p.truncated, false);
});
test('M24-31/36: oversized adapter page is processed at most 50, never a hidden fill loop', async () => {
  const h = await fixture();
  const record = await h.repository.getCommitment('x', h.id);
  let pages = 0;
  const service = createCommitmentObservationService({
    admission: localAdmission(),
    decisions: h.decisions,
    repository: {
      async listCommitments() {
        pages++;
        return { values: Array(151).fill(record) };
      },
    },
    now: () => TIME,
  });
  const p = ok(await service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.equal(p.truncated, true);
  assert.equal(p.observedCount, 1);
  assert.equal(pages, 1);
});
test('M24-29: authored history, lists, participants and completed replay redact evidence/ownership', async () => {
  const h = await fixture();
  const event = [...h.storage.entities.get('impactledger-commitment-audit').values()][0];
  event.changes.evidenceWorkLinkId = { from: 'unset', to: LINK };
  const results = [
    await h.foundation.listDecisionCommitments(h.progressRequest()),
    await h.foundation.getDecisionCommitment(h.request()),
    await h.foundation.listCommitmentAudit(h.request()),
    await h.foundation.listCommitmentParticipants(h.request()),
    await h.foundation.createDecisionCommitment({
      context: { accountId: 'manager' },
      payload: {
        decisionId: PARENT_ID,
        expectedDecisionVersion: 1,
        clientRequestId: '12345678-1234-4234-8234-123456789abc',
        title: 'Follow through',
        assigneeAccountId: 'manager',
      },
    }),
  ];
  for (const result of results) {
    ok(result);
    const text = JSON.stringify(result);
    for (const hidden of [
      'creationToken',
      'creationFingerprint',
      'creationReceiptId',
      'evidenceWorkLinkId',
      LINK,
      'SECRET-1',
      'Protected canary',
    ])
      assert.ok(!text.includes(hidden), hidden);
  }
  assert.equal(results[2].data.values[0].changes.evidenceChanged, true);
  assert.equal(results.at(-1).data.historical, true);
});
test('M24-28: submission link guard rejects removed link without provider calls', async () => {
  const h = await fixture();
  const lifecycle = createCommitmentLifecycleService({
    admission: localAdmission(),
    repository: new ForgeCommitmentLifecycleRepository({ storage: h.storage }),
    decisions: h.decisions,
    now: () => TIME,
    diagnosticLogger: () => {},
  });
  h.child.status = 'open';
  const participant = [
    ...h.storage.entities.get('impactledger-commitment-participant').values(),
  ][0];
  participant.state = 'accepted';
  h.storage.entities.get(WORK_LINK_ENTITY).get(LINK).status = 'removed';
  const before = structuredClone(h.storage.entities);
  const result = await lifecycle.actOnDecisionCommitment({
    context: { accountId: 'manager' },
    payload: {
      decisionId: PARENT_ID,
      commitmentId: h.id,
      expectedDecisionVersion: 1,
      expectedVersion: 1,
      clientRequestId: '99999999-1111-4111-8111-111111111111',
      action: 'submit',
      completionNote: 'Done, authored note',
      expectedParticipationVersion: 1,
      expectedConsentCycle: 1,
      evidenceWorkLinkId: LINK,
    },
  });
  assert.equal(result.error.code, 'VALIDATION_ERROR');
  assert.equal(h.calls(), 0);
  assert.deepEqual(h.storage.entities, before);
});
test('M24-36: exactly two additive read-only registrations compose with unchanged 25 B/C/legacy definitions', async () => {
  const h = await fixture();
  const definitions = new Map();
  registerCommitmentObservationResolvers(
    {
      define(name, fn) {
        assert.ok(!definitions.has(name));
        definitions.set(name, fn);
      },
    },
    h.service,
  );
  assert.deepEqual([...definitions.keys()].sort(), [
    'getCommitmentJiraEvidence',
    'getDecisionCommitmentProgress',
  ]);
  ok(await definitions.get('getCommitmentJiraEvidence')(h.request()));
  ok(await definitions.get('getDecisionCommitmentProgress')(h.progressRequest()));
  const index = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(index, /registerCommitmentObservationResolvers\(\s*resolver,/);
  assert.equal([...index.matchAll(/resolver.define\('/g)].length + definitions.size, 27);
});

test('M24-37/53: existing export v2 document and query plan are identical with new follow-through data', async () => {
  const { createDecisionExportService } = await import('../src/export/service.mjs');
  const h = await fixture();
  const service = createDecisionExportService({
    admission: localAdmission(),
    repository: h.decisions,
    workItemProvider: h.provider,
    now: () => TIME,
  });
  const request = { context: { accountId: 'manager' }, payload: { decisionId: PARENT_ID } };
  h.reset();
  const before = ok(await service.exportDecision(request));
  const plan = h.storage.faults.calls
    .filter((c) => ['read', 'page'].includes(c.stage))
    .map((c) => ({ stage: c.stage, entity: c.context.entity, index: c.context.index }));
  seed(h, 7, ['assigned', 'open', 'submitted', 'fulfilled', 'cancelled']);
  h.storage.entities
    .get('impactledger-commitment-participant')
    .set('extra', { private: 'not exported' });
  h.storage.entities
    .get('impactledger-commitment-audit')
    .set('extra', { changes: { evidenceWorkLinkId: LINK } });
  h.storage.entities
    .get('impactledger-commitment-mutation')
    .set('extra', { creationToken: 'not exported' });
  h.reset();
  const after = ok(await service.exportDecision(request));
  assert.deepEqual(after, before);
  assert.deepEqual(
    h.storage.faults.calls
      .filter((c) => ['read', 'page'].includes(c.stage))
      .map((c) => ({ stage: c.stage, entity: c.context.entity, index: c.context.index })),
    plan,
  );
  assert.ok(JSON.stringify(after).includes('impactledger.decision-export.v2'));
  assert.ok(!JSON.stringify(after).includes('not exported'));
});
for (const drift of ['removed', 'frozen'])
  test(`M24-31: progress final parent ${drift} retains only bounded drift-labelled observation`, async () => {
    const h = await fixture();
    h.storage.faults.add('page', () => {
      if (drift === 'removed') h.storage.entities.get(DECISION_ENTITY).delete(PARENT_ID);
      else h.storage.entities.get(DECISION_ENTITY).get(PARENT_ID).deletionState = 'requested';
    });
    assert.equal(
      ok(await h.service.getDecisionCommitmentProgress(h.progressRequest())).parentDrift,
      true,
    );
  });
for (const value of [
  null,
  {},
  { values: [], nextCursor: 42 },
  { values: [], nextCursor: 'x'.repeat(2049) },
])
  test('M24-36: malformed progress page fails closed without unbounded scanning', async () => {
    const h = await fixture();
    let pages = 0;
    const service = createCommitmentObservationService({
      admission: localAdmission(),
      repository: {
        async listCommitments() {
          pages++;
          return value;
        },
      },
      decisions: h.decisions,
      diagnosticLogger: () => {},
    });
    assert.equal(
      (await service.getDecisionCommitmentProgress(h.progressRequest())).error.code,
      'INTERNAL_ERROR',
    );
    assert.equal(pages, 1);
  });
test('M24-30: ordinary and unverified closures are counted independently, never as fulfillment', async () => {
  const h = await fixture();
  seed(h, 2, ['cancelled']);
  const p = ok(await h.service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.deepEqual(p.cancellations, { ordinary: 1, unverifiedClosure: 1 });
  assert.equal(p.counts.fulfilled, 0);
  assert.equal(p.observedRatio, null);
});
test('M24-31: duplicate, cross-parent and malformed rows never inflate observed progress', async () => {
  const h = await fixture();
  const record = await h.repository.getCommitment('x', h.id);
  const service = createCommitmentObservationService({
    admission: localAdmission(),
    repository: {
      async listCommitments() {
        return {
          values: [
            record,
            record,
            {
              ...record,
              id: 'commitment_dddddddddddddddddddddddddddddddd',
              decisionId: 'decision_dddddddddddddddddddddddddddddddd',
            },
            { ...record, creationToken: 'bad' },
            { ...record, creationState: 'reserved' },
          ],
        };
      },
    },
    decisions: h.decisions,
    now: () => TIME,
  });
  const p = ok(await service.getDecisionCommitmentProgress(h.progressRequest()));
  assert.equal(p.observedCount, 1);
  assert.equal(p.counts.assigned, 1);
});
test('M24-25: a syntactically valid provider response for the wrong issue fails closed', async () => {
  const h = await fixture({
    response: {
      status: 200,
      ok: true,
      json: async () => ({
        id: 'wrong-target',
        key: 'SECRET-2',
        fields: {
          summary: 'Protected unrelated item',
          status: { name: 'Done' },
          project: { key: 'SECRET' },
        },
      }),
    },
  });
  assert.deepEqual(ok(await h.service.getCommitmentJiraEvidence(h.request())), {
    availability: 'provider-unavailable',
    observedAt: TIME,
  });
});
for (const stage of ['initial parent', 'page', 'final parent'])
  test(`M24-36: progress ${stage} failure keeps diagnostics private and calls bounded`, async () => {
    const h = await fixture();
    h.reset();
    let reads = 0;
    h.storage.faults.add(
      stage === 'page' ? 'page' : 'read',
      () => {
        reads++;
        if (stage !== 'final parent' || reads === 2) throw Error('PRIVATE progress secret');
      },
      stage === 'final parent' ? ({ entity }) => entity === DECISION_ENTITY : () => true,
    );
    // Final-read fault needs two matched observations, because fault plans are intentionally one-shot.
    if (stage === 'final parent')
      h.storage.faults.add(
        'read',
        () => {
          throw Error('PRIVATE progress secret');
        },
        ({ entity }) => entity === DECISION_ENTITY,
      );
    const result = await h.service.getDecisionCommitmentProgress(h.progressRequest());
    assert.equal(result.error.code, 'INTERNAL_ERROR');
    assert.ok(h.readCount() <= 5);
    assert.equal(h.calls(), 0);
    assert.ok(
      !JSON.stringify({ result, diagnostics: h.diagnostics }).includes('PRIVATE progress secret'),
    );
  });
