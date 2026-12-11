import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNativeProduction } from '../src/admission/native-production.mjs';
import {
  CONTROL,
  LEASE,
  canonical,
  controlKey,
  leaseKey,
  controlData,
} from '../src/admission/hosted-records.mjs';

import { ForgeDecisionRepository } from '../src/decisions/forge-repository.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { createImpactAssessmentService } from '../src/impact-assessment/service.mjs';
import { createDecisionExportService } from '../src/export/service.mjs';
import { DecisionError } from '../src/decisions/errors.mjs';

import { fixture } from './helpers/native-installation.mjs';
test('disabled policy denies without SDK dispatch', async () => {
  const h = fixture();
  const disabled = createNativeProduction({ ...h.options, policy: { enabled: false } });
  assert.equal(disabled.enabled, false);
  assert.equal(await disabled.installed(h.event), false);
  assert.equal(
    (await disabled.operator(h.request({ action: 'native-advance', requestId: h.requestId() }))).ok,
    false,
  );
  assert.equal(
    (await disabled.invoke('listDecisions', h.request({}), () => assert.fail())).ok,
    false,
  );
  assert.equal(h.storage.faults.calls.length, 0);
});

test('positive lifecycle evidence and current admin check are both mandatory; no payload authority', async () => {
  const h = fixture();
  assert.equal((await h.op('native-advance')).data.status, 'WAITING_FOR_INSTALLATION');
  assert.equal(h.receipt(), undefined);
  assert.equal(await h.native.installed(h.event), false); // resolver module is not the lifecycle trigger
  assert.equal(await h.install({ ...h.event, id: 'foreign' }), false);
  assert.equal(await h.install(), true);
  const before = canonical(h.receipt());
  assert.equal(await h.install(), true);
  assert.equal(canonical(h.receipt()), before);
  h.admin(false);
  assert.equal((await h.op('native-status')).data.canAdvance, false);
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal((await h.op('native-advance', 'intruder', { admin: true })).ok, false);
  assert.equal(h.control(), undefined);
  assert.equal(
    (await h.native.invoke('listDecisions', h.request({}), () => assert.fail())).ok,
    false,
  );
});

test('setup requires explicit visibility acknowledgement and records its provenance', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  assert.equal((await h.op('native-advance', 'admin', { acknowledgeVisibility: false })).ok, false);
  assert.equal(h.control(), undefined);
  await h.advance();
  const data = JSON.parse(h.receipt().data);
  assert.equal(data.operator, 'admin');
  assert.equal(data.disclosure, 'installation-visibility-v1');
  assert.ok(data.claimedAt);
});

test('repeated status and non-administrator attempts do not consume bootstrap attempts', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  const receipt = canonical(h.receipt());
  h.admin(false);
  for (let n = 0; n < 3; n++) {
    assert.equal((await h.op('native-status')).data.canAdvance, false);
    assert.equal((await h.op('native-advance')).ok, false);
  }
  assert.equal(canonical(h.receipt()), receipt);
  assert.equal(h.control(), undefined);
});

test('bootstrap retries consume a durable bounded attempt allowance', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  for (let n = 0; n < 16; n++) {
    h.storage.faults.add('reservation.before', Error('throttled'), (v) => v.entity === LEASE);
    assert.equal((await h.op('native-advance')).ok, false);
  }
  assert.equal(JSON.parse(h.receipt().data).attempts, 16);
  assert.equal((await h.op('native-advance')).data.status, 'RECOVERY_REQUIRED');
  assert.equal(JSON.parse(h.receipt().data).attempts, 16);
});

test('competing administrators converge on one durable operator; duplicate event cannot reopen', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  const out = await Promise.all([
    h.op('native-advance', 'admin'),
    h.op('native-advance', 'other-admin'),
  ]);
  assert.equal(out.filter((r) => r.ok).length, 1);
  assert.equal(h.receipt().state, 'NATIVE_BOUND');
  assert.equal(h.control().state, 'CLOSED');
  const saved = canonical(h.receipt());
  assert.equal(await h.install(), true);
  assert.equal(canonical(h.receipt()), saved);
  const loser = JSON.parse(h.receipt().data).operator === 'admin' ? 'other-admin' : 'admin';
  assert.equal((await h.op('native-advance', loser)).ok, false);
});

test('interruption during prepared lease claim is recovered without replacing existing control', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  h.storage.faults.add('reservation.before', Error('not committed'), (v) => v.entity === LEASE);
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal(h.receipt().state, 'NATIVE_PREPARING');
  const saved = canonical(h.control());
  assert.ok(h.control());
  assert.equal(
    (await h.native.invoke('listDecisions', h.request({}), () => assert.fail())).ok,
    false,
  );
  assert.equal(await h.advance(), 'INITIALIZING');
  assert.equal(h.receipt().state, 'NATIVE_BOUND');
  assert.equal(canonical(h.control()), saved);
  assert.equal(h.storage.entities.get(LEASE).size, 2);
});

test('lost acknowledgements of claim, record and final publication converge by readback', async () => {
  const h = fixture();
  h.storage.faults.add('reservation.after', Error('lost lifecycle acknowledgement'));
  assert.equal(await h.install(), true);
  h.storage.faults.add('transaction.after', Error('lost claim acknowledgement'));
  h.storage.faults.add('reservation.after', Error('lost record acknowledgement'));
  h.storage.faults.add('transaction.after', Error('lost publication acknowledgement'));
  assert.equal(await h.advance(), 'INITIALIZING');
  assert.equal(h.receipt().state, 'NATIVE_BOUND');
  assert.equal(h.control().state, 'CLOSED');
});

test('unknown publication outcome stays preparing and retry publishes exact records', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  h.storage.faults.add('transaction.before', Error('publication failed'), (v) =>
    v.operations.some((o) => o.value?.state === 'NATIVE_BOUND'),
  );
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal(h.receipt().state, 'NATIVE_PREPARING');
  const saved = canonical(h.control());
  assert.equal(await h.advance(), 'INITIALIZING');
  assert.equal(canonical(h.control()), saved);
  assert.equal(h.receipt().state, 'NATIVE_BOUND');
});

test('known unexpected state and missing established control fail closed, never bootstrap again', async () => {
  const h = fixture();
  h.storage.entities.get(CONTROL).set(controlKey(h.binding), { unknown: true });
  assert.equal(await h.install(), false);
  h.storage.entities.get(CONTROL).delete(controlKey(h.binding));
  assert.equal(await h.install(), true);
  assert.equal(await h.advance(), 'INITIALIZING');
  h.storage.entities.get(CONTROL).delete(controlKey(h.binding));
  assert.equal(await h.install(), true); // duplicate event does not recreate it
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal(h.control(), undefined);
});

test('forged tenant, wrong version/module/environment and missing actor are denied', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  const forged = h.request({ action: 'native-advance', requestId: h.requestId() });
  forged.context.installationId = 'foreign';
  assert.equal((await h.native.operator(forged)).ok, false);
  for (const [k, v] of [
    ['appVersion', 'unknown'],
    ['moduleKey', 'unknown'],
    ['environmentType', 'STAGING'],
  ]) {
    const old = h.runtime[k];
    h.runtime[k] = v;
    assert.equal((await h.op('native-advance')).ok, false);
    h.runtime[k] = old;
  }
  assert.equal((await h.op('native-advance', '')).ok, false);
  assert.equal(h.control(), undefined);
});

test('setup through existing maintenance, activation, real decision service and permanent closure', async () => {
  const h = fixture();
  await h.bootstrap();
  assert.equal(controlData(h.control()).nativeActivated, true);
  h.admin(false); // Ordinary authenticated users do not need a site admin grant after setup.
  const service = createDecisionService({
    repository: new ForgeDecisionRepository({ storage: h.storage }),
    projectAuthorizer: { requireBrowsePermission: async () => {} },
  });
  const payload = {
    clientRequestId: h.requestId(),
    title: 'Native onboarding proof',
    description: 'Local fixture',
    rationale: 'Actual product service',
  };
  const created = await h.native.invoke(
    'createDecision',
    h.request(payload, 'ordinary-user'),
    service.createDecision,
  );
  assert.equal(created.ok, true, canonical({ created, ledger: h.ledger.at(-1) }));
  assert.equal(created.data.decision.ownerAccountId, 'ordinary-user');
  const detail = await h.native.invoke(
    'getDecision',
    h.request({ decisionId: created.data.decision.id }, 'ordinary-user'),
    service.getDecision,
  );
  assert.equal(detail.ok, true);
  const shared = await h.native.invoke(
    'getDecision',
    h.request({ decisionId: created.data.decision.id }, 'another-user'),
    service.getDecision,
  );
  assert.equal(shared.ok, true);
  assert.equal(shared.data.decision.title, payload.title);
  const unauthorized = await h.native.invoke(
    'updateDecision',
    h.request(
      {
        decisionId: created.data.decision.id,
        expectedVersion: 1,
        patch: { title: 'Unauthorized' },
        clientRequestId: h.requestId(),
      },
      'another-user',
    ),
    service.updateDecision,
  );
  assert.equal(unauthorized.ok, false);
  assert.equal(unauthorized.error.code, 'FORBIDDEN');
  assert.equal((await h.op('native-close')).ok, false);
  h.admin(true);
  assert.equal((await h.op('native-close')).data.status, 'CLOSED');
  assert.equal(controlData(h.control()).nativeRevoked, true);
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal(
    (await h.native.invoke('listDecisions', h.request({}), () => assert.fail())).ok,
    false,
  );
  assert.equal(h.storage.entities.get(LEASE).get(leaseKey(h.binding, 0)).state, 'IDLE');
  assert.equal(h.storage.entities.get(LEASE).get(leaseKey(h.binding, 1)).state, 'IDLE');
});

test('administrator permission is checked again at each setup step', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  await h.advance();
  const saved = canonical(h.control());
  h.admin(false);
  assert.equal((await h.op('native-advance')).ok, false);
  assert.equal(canonical(h.control()), saved);
});

test('explicit closure during initialization prevents later activation', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  await h.advance();
  await h.advance(); // MAINTENANCE
  assert.equal((await h.op('native-close')).data.status, 'CLOSED');
  assert.equal(controlData(h.control()).nativeRevoked, true);
  assert.equal((await h.op('native-advance')).ok, false);
});

test('malformed prepared record cannot be overwritten by a retry', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  h.storage.faults.add('reservation.before', Error('interruption'), (v) => v.entity === LEASE);
  assert.equal((await h.op('native-advance')).ok, false);
  h.storage.entities.get(LEASE).set(leaseKey(h.binding, 0), { malformed: true });
  assert.equal((await h.op('native-advance')).ok, false);
  assert.deepEqual(h.storage.entities.get(LEASE).get(leaseKey(h.binding, 0)), { malformed: true });
  assert.equal(h.receipt().state, 'NATIVE_PREPARING');
});

test('invalid resource policy does not create an eligibility receipt', async () => {
  const h = fixture();
  const invalid = createNativeProduction({
    ...h.options,
    policy: { ...h.policy, budget: { requests: -1, operations: 1, bytes: 1 } },
  });
  h.runtime.moduleKey = h.policy.lifecycleModuleKey;
  assert.equal(await invalid.installed(h.event), false);
  assert.equal(h.receipt(), undefined);
});

test('real Forge resolver uses backend principal for native onboarding', async () => {
  // Requires the actual locked @forge/resolver package. Do not replace this test with a mock.
  const ResolverModule = (await import('@forge/resolver')).default;
  const h = fixture();
  assert.equal(await h.install(), true);
  const resolver = new ResolverModule.default();
  resolver.define('admissionOperator', (request) => h.native.operator(request));
  const handler = resolver.getDefinitions();
  const event = {
    call: {
      functionKey: 'admissionOperator',
      payload: { action: 'native-advance', requestId: h.requestId(), acknowledgeVisibility: true },
    },
    context: {
      accountId: 'forged-browser-actor',
      installationId: h.id.installationId,
      cloudId: h.id.installationId,
    },
  };
  assert.equal((await handler(event, {})).ok, false);
  assert.equal(h.control(), undefined);
  assert.equal((await handler(event, { principal: { accountId: 'actual-admin' } })).ok, true);
  assert.equal(JSON.parse(h.receipt().data).operator, 'actual-admin');
});

test('new installation identity cannot reuse a previous installation receipt', async () => {
  const h = fixture();
  assert.equal(await h.install(), true);
  await h.advance();
  const previous = canonical(h.receipt());
  const other = '99999999-9999-4999-8999-999999999999';
  h.runtime.installationAri = { installationId: other };
  h.runtime.installation = { ari: { installationId: other }, contexts: [{ cloudId: other }] };
  assert.equal(await h.install(h.event), false);
  const newRequest = {
    context: { accountId: 'admin', installationId: other, cloudId: other },
    payload: { action: 'native-status', requestId: h.requestId() },
  };
  assert.equal((await h.native.operator(newRequest)).data.status, 'WAITING_FOR_INSTALLATION');
  assert.equal(
    (await h.native.invoke('listDecisions', { ...newRequest, payload: {} }, () => assert.fail()))
      .ok,
    false,
  );
  assert.equal(canonical(h.receipt()), previous);
});

test('native actors see shared records while Jira evidence follows current viewer and revocation', async () => {
  const h = fixture();
  await h.bootstrap();
  const repository = new ForgeDecisionRepository({ storage: h.storage });
  let allowed = true;
  const item = {
    id: '7459321',
    key: 'SECRETVIEW-741',
    summary: 'distinctive protected summary',
    statusName: 'Hidden status',
    projectKey: 'SECRETVIEW',
  };
  const provider = {
    async getVisibleWorkItem() {
      if (!allowed) throw new DecisionError('WORK_ITEM_UNAVAILABLE', 'Unavailable');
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
  const collect = async (actor) => ({
    decision: await invoke('getDecision', actor, { decisionId }, decision.getDecision),
    audit: await invoke('listDecisionAudit', actor, { decisionId }, decision.listDecisionAudit),
    link: await invoke(
      'getDecisionWorkLink',
      actor,
      { decisionId, workLinkId },
      workLinks.getWorkLink,
    ),
    links: await invoke('listDecisionWorkLinks', actor, { decisionId }, workLinks.listWorkLinks),
    evidence: await invoke(
      'listDecisionRelationshipEvidence',
      actor,
      { decisionId, workLinkId },
      workLinks.listRelationshipEvidence,
    ),
    impact: await invoke(
      'generateDecisionImpactAssessment',
      actor,
      { decisionId },
      impact.generateImpactAssessment,
    ),
    export: await invoke('exportDecisionData', actor, { decisionId }, exporter.exportDecision),
  });
  const visible = await collect('actor-a');
  for (const [name, response] of Object.entries(visible))
    assert.equal(response.ok, true, `${name}: ${canonical(response)}`);
  assert.match(canonical(visible), /distinctive protected summary/);
  assert.match(canonical(visible), /secret relationship label/);
  allowed = false;
  h.tick(120000);
  const shared = await invoke('getDecision', 'actor-b', { decisionId }, decision.getDecision);
  assert.equal(shared.ok, true, canonical(shared));
  assert.equal(shared.data.decision.title, 'Shared authored decision');
  const denied = await invoke(
    'getDecisionWorkLink',
    'actor-b',
    { decisionId, workLinkId },
    workLinks.getWorkLink,
  );
  assert.equal(denied.ok, true, canonical(denied));
  assert.equal(denied.data.link.id, workLinkId);
  for (const marker of [
    '7459321',
    '7459322',
    'SECRETVIEW-741',
    'SECRETVIEW-742',
    'distinctive protected summary',
    'distinctive target summary',
    'secret relationship label',
    'Secret relation type',
  ])
    assert.equal(canonical(denied).includes(marker), false, `disclosed ${marker}`);
  const revoked = await invoke(
    'getDecisionWorkLink',
    'actor-a',
    { decisionId, workLinkId },
    workLinks.getWorkLink,
  );
  assert.equal(revoked.ok, true, canonical(revoked));
  assert.equal(canonical(revoked).includes('SECRETVIEW-741'), false);
});
