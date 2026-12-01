import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test, mock } from 'node:test';
import ResolverModule from '@forge/resolver';
import { registerHooks } from 'node:module';
const Resolver = ResolverModule.default;
import { kvs } from '@forge/kvs';
import api from '@forge/api';
import { evaluateAdmission, normalizeForgeContext, APP_ID } from '../src/admission/policy.mjs';
import { productionAdmitted, PRODUCTION_CONTROL } from '../src/admission/forge-admission.mjs';
import {
  createLocalTestAdmission,
  createAdmittedResolver,
  protectService,
  UNAVAILABLE_MESSAGE,
} from '../src/admission/boundary.mjs';
import { RESOLVER_CLASSES, SERVICE_OPERATIONS } from '../src/admission/registry.mjs';
import { getText } from '../src/get-text.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';
import { createCommitmentService } from '../src/commitments/service.mjs';
import { createCommitmentLifecycleService } from '../src/commitments/lifecycle-service.mjs';
import { createCommitmentObservationService } from '../src/commitments/observation-service.mjs';
import { createWorkLinkService } from '../src/work-links/service.mjs';
import { createImpactAssessmentService } from '../src/impact-assessment/service.mjs';
import { createDecisionExportService } from '../src/export/service.mjs';
import { createLifecyclePlanner } from '../src/lifecycle/planner.mjs';
import { createLocalDemoHarness } from '../src/demo/local-demo-harness.mjs';
import { admissionFixture, localAdmission } from './helpers/local-admission.mjs';
import { inventoryJourney, data } from './helpers/eg01c-journey.mjs';
import { MUTATION_ENTITY, AUDIT_ENTITY, COMMITMENT_ENTITY } from '../src/commitments/schema.mjs';

const denial = { ok: false, error: { code: 'INTERNAL_ERROR', message: UNAVAILABLE_MESSAGE } };
const evaluate = (patch) => {
  const input = admissionFixture();
  patch?.(input);
  return evaluateAdmission({ ...input, now: input.now() });
};
test('EG02-01/25: classification equals actual53 registrations, every domain method covered, new registration fails equality', () => {
  const source =
    readFileSync('src/index.js', 'utf8') +
    readFileSync('src/commitments/observation-resolvers.mjs', 'utf8');
  const names = [...source.matchAll(/resolver\.define\('([^']+)'/g)].map((m) => m[1]);
  assert.equal(names.length, 53);
  assert.deepEqual(names.sort(), Object.keys(RESOLVER_CLASSES).sort());
  const domain = Object.values(SERVICE_OPERATIONS)
    .flatMap(Object.values)
    .filter((n) => n !== 'planDecisionDeletion');
  assert.deepEqual(
    domain.sort(),
    names.filter((n) => !['getText', 'admissionOperator'].includes(n)).sort(),
  );
  assert.throws(() =>
    assert.deepEqual([...names, 'futureResolver'].sort(), Object.keys(RESOLVER_CLASSES).sort()),
  );
  assert.ok(
    readFileSync('src/index.js', 'utf8').includes(
      'const resolver = createAdmittedResolver(new Resolver());',
    ),
  );
});
const invalid = [
  [
    'missing control',
    (x) => {
      x.control = undefined;
    },
  ],
  [
    'null control',
    (x) => {
      x.control = null;
    },
  ],
  [
    'string control',
    (x) => {
      x.control = JSON.stringify(x.control);
    },
  ],
  [
    'schema2',
    (x) => {
      x.control.schemaVersion = 2;
    },
  ],
  [
    'string schema',
    (x) => {
      x.control.schemaVersion = '1';
    },
  ],
  [
    'BLOCKED',
    (x) => {
      x.control.mode = 'BLOCKED';
    },
  ],
  [
    'OBSERVE',
    (x) => {
      x.control.mode = 'OBSERVE';
    },
  ],
  [
    'unknown mode',
    (x) => {
      x.control.mode = 'enabled';
    },
  ],
  [
    'extra control',
    (x) => {
      x.control.paid = false;
    },
  ],
  [
    'wrong app',
    (x) => {
      x.control.appId = 'another-app';
    },
  ],
  [
    'wrong context app',
    (x) => {
      x.identity.appId = 'another-app';
    },
  ],
  [
    'missing context',
    (x) => {
      x.identity = undefined;
    },
  ],
  [
    'missing environment',
    (x) => {
      delete x.identity.environmentId;
    },
  ],
  [
    'unknown environment',
    (x) => {
      x.identity.environmentType = 'CUSTOM';
    },
  ],
  [
    'lowercase environment',
    (x) => {
      x.identity.environmentType = 'development';
    },
  ],
  [
    'wrong environment id',
    (x) => {
      x.identity.environmentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    },
  ],
  [
    'unsupported environment scope',
    (x) => {
      x.control.environment.type = 'TEST';
    },
  ],
  [
    'wrong environment type',
    (x) => {
      x.identity.environmentType = 'PRODUCTION';
    },
  ],
  [
    'extra environment field',
    (x) => {
      x.control.environment.allow = true;
    },
  ],
  [
    'empty environment id',
    (x) => {
      x.control.environment.id = '';
    },
  ],
  [
    'mismatched build',
    (x) => {
      x.buildIdentity = 'other';
    },
  ],
  [
    'empty build',
    (x) => {
      x.control.buildId = '';
    },
  ],
  [
    'unknown approval',
    (x) => {
      x.control.approval.owner = 'manager';
    },
  ],
  [
    'nonlocal approval scope',
    (x) => {
      x.control.approval.scope = 'PRODUCTION';
    },
  ],
  [
    'empty approval ref',
    (x) => {
      x.control.approval.reference = '';
    },
  ],
  [
    'empty evidence ref',
    (x) => {
      x.control.approval.evidenceReference = '';
    },
  ],
  [
    'control reference chars',
    (x) => {
      x.control.approval.reference = 'private\ncanary';
    },
  ],
  [
    'invalid approval time',
    (x) => {
      x.control.approval.expiresAt = 'tomorrow';
    },
  ],
  [
    'noncanonical time',
    (x) => {
      x.control.approval.expiresAt = '2026-11-19T14:00:00Z';
    },
  ],
  [
    'invalid calendar time',
    (x) => {
      x.control.approval.expiresAt = '2026-02-30T00:00:00.000Z';
    },
  ],
  [
    'expired',
    (x) => {
      x.control.approval.expiresAt = x.now();
    },
  ],
  [
    'not begun',
    (x) => {
      x.control.approval.notBefore = '2026-11-19T12:00:00.001Z';
    },
  ],
  [
    'inverted window',
    (x) => {
      x.control.approval.notBefore = x.control.approval.expiresAt;
    },
  ],
  [
    'ALL installation',
    (x) => {
      x.control.installationScope.kind = 'ALL';
    },
  ],
  [
    'empty installation',
    (x) => {
      x.control.installationScope.ids = [];
    },
  ],
  [
    'duplicate installation',
    (x) => {
      x.control.installationScope.ids.push(x.identity.installationId);
    },
  ],
  [
    'foreign installation',
    (x) => {
      x.identity.installationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    },
  ],
  [
    'invalid installation',
    (x) => {
      x.control.installationScope.ids = ['*'];
    },
  ],
  [
    'extra scope',
    (x) => {
      x.control.installationScope.autoDiscover = true;
    },
  ],
  [
    'huge installation list',
    (x) => {
      x.control.installationScope.ids = Array(33).fill(x.identity.installationId);
    },
  ],
  [
    'array extra field',
    (x) => {
      x.control.installationScope.ids.extra = true;
    },
  ],
  [
    'array hole',
    (x) => {
      x.control.installationScope.ids = Array(1);
    },
  ],
  [
    'missing app version',
    (x) => {
      delete x.identity.appVersion;
    },
  ],
  [
    'unknown identity field',
    (x) => {
      x.identity.admin = true;
    },
  ],
  [
    'symbol control',
    (x) => {
      x.control[Symbol('private')] = true;
    },
  ],
  [
    'prototype control',
    (x) => {
      Object.setPrototypeOf(x.control, { active: true });
    },
  ],
];
for (const [name, patch] of invalid)
  test(`EG02-02/05/06/23/26: ${name} denies purely`, () => assert.equal(evaluate(patch), false));

test('EG02-06: canonical inclusive start and exclusive expiry with explicit local data only', () => {
  assert.equal(evaluate(), true);
  assert.equal(
    evaluate((x) => {
      x.control.approval.notBefore = x.now();
    }),
    true,
  );
  for (const v of [undefined, null, false, 'ACTIVE', [], () => true])
    assert.equal(evaluateAdmission(v), false);
});
test('EG02-02/18: accessors, throwing clock and cyclic/hostile configuration never grant admission', async () => {
  let getterCalls = 0;
  const x = admissionFixture();
  Object.defineProperty(x.control, 'mode', {
    get() {
      getterCalls++;
      return 'ACTIVE';
    },
    enumerable: true,
  });
  assert.equal(evaluateAdmission({ ...x, now: x.now() }), false);
  const cap = createLocalTestAdmission(x);
  const s = protectService(
    'decision',
    {
      listDecisions() {
        throw Error('bypass');
      },
    },
    cap,
  );
  assert.deepEqual(await s.listDecisions({}), denial);
  assert.equal(getterCalls, 0);
  const clock = admissionFixture();
  clock.now = () => {
    throw Error('private-clock');
  };
  assert.deepEqual(
    await protectService(
      'decision',
      {
        listDecisions() {
          throw Error('bypass');
        },
      },
      createLocalTestAdmission(clock),
    ).listDecisions({}),
    denial,
  );
});
test('EG02-05/26: real SDK identity projection shape, exact UUID/type checks and production always BLOCKED', () => {
  const x = admissionFixture();
  const context = {
    appAri: { appId: APP_ID.split('/').at(-1) },
    environmentAri: { environmentId: x.identity.environmentId },
    environmentType: x.identity.environmentType,
    appVersion: '1.0.0',
    installationAri: { installationId: x.identity.installationId },
  };
  assert.deepEqual(normalizeForgeContext(context), x.identity);
  for (const bad of [
    undefined,
    null,
    {},
    { ...context, environmentType: 'development' },
    { ...context, installationAri: {} },
    { ...context, appAri: { appId: 'foreign' } },
  ])
    assert.equal(normalizeForgeContext(bad), undefined);
  assert.equal(PRODUCTION_CONTROL.mode, 'BLOCKED');
  assert.ok(Object.isFrozen(PRODUCTION_CONTROL));
  assert.equal(productionAdmitted(), false);
  assert.match(
    readFileSync('node_modules/@forge/api/out/api/runtime.d.ts', 'utf8'),
    /getAppContext\(\): AppContext/,
  );
});

let productionHandler;
async function realHandler() {
  if (productionHandler) return productionHandler;
  // Node's CJS default import differs from Forge's bundler interop for this installed package.
  // Adjust only that import in the local loader; execute every actual registration/service unchanged.
  const entry = new URL('../src/index.js', import.meta.url).href;
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);
      if (url !== entry) return loaded;
      const source = String(loaded.source).replace(
        "import Resolver from '@forge/resolver';",
        "import ResolverModule from '@forge/resolver'; const Resolver = ResolverModule.default;",
      );
      return { ...loaded, format: 'module', source };
    },
  });
  try {
    productionHandler = (await import('../src/index.js')).handler;
  } finally {
    hooks.deregister();
  }
  return productionHandler;
}
for (const name of Object.keys(RESOLVER_CLASSES).filter((n) => n !== 'getText'))
  test(`EG02-03/09/18/21: production ${name} rejects forged selectors with zero domain IO or denial logs`, async () => {
    const io = [];
    const logs = [];
    const spies = [
      mock.method(kvs, 'entity', () => {
        io.push('storage');
        throw Error('private-storage');
      }),
      mock.method(kvs, 'transact', () => {
        io.push('transaction');
        throw Error('private-transaction');
      }),
      mock.method(api, 'asUser', () => {
        io.push('jira');
        throw Error('private-jira');
      }),
      mock.method(console, 'error', (...v) => logs.push(v)),
    ];
    try {
      const handler = await realHandler();
      for (let n = 0; n < 3; n++)
        assert.deepEqual(
          await handler(
            {
              call: {
                functionKey: name,
                payload: {
                  mode: 'ACTIVE',
                  appId: APP_ID,
                  environment: 'DEVELOPMENT',
                  operator: 'owner',
                  admission: localAdmission(),
                  decisionId: 'private-decision',
                  receipt: 'private-receipt',
                },
              },
              context: { accountId: 'forged', environmentType: 'DEVELOPMENT' },
            },
            { principal: { accountId: 'manager' } },
          ),
          denial,
        );
      assert.deepEqual(io, []);
      assert.deepEqual(logs, []);
    } finally {
      for (const spy of spies) spy.mock.restore();
    }
  });

test('EG02-04: actual production getText stays literal and facade cannot replace it with data handler', async () => {
  const handler = await realHandler();
  assert.equal(
    await handler({ call: { functionKey: 'getText' }, context: {} }, {}),
    'Hello world!',
  );
  assert.throws(() =>
    createAdmittedResolver(new Resolver(), localAdmission()).define('getText', () => ({
      secret: true,
    })),
  );
  const r = new Resolver();
  createAdmittedResolver(r).define('getText', getText);
  assert.equal(r.getFunction('getText')(), 'Hello world!');
});
test('EG02-01/07: unknown resolver/service names and unbranded objects/callbacks cannot delegate', async () => {
  for (const cap of [
    undefined,
    null,
    true,
    () => true,
    { mode: 'ACTIVE' },
    { ...localAdmission() },
  ]) {
    const s = protectService(
      'decision',
      {
        listDecisions() {
          throw Error('bypass');
        },
        newMethod() {
          throw Error('bypass');
        },
      },
      cap,
    );
    assert.deepEqual(await s.listDecisions({}), denial);
    assert.deepEqual(await s.newMethod({}), denial);
  }
  const resolver = new Resolver();
  createAdmittedResolver(resolver, localAdmission()).define('newResolver', () => {
    throw Error('bypass');
  });
  assert.deepEqual(resolver.getFunction('newResolver')({}), denial);
  assert.deepEqual(
    await protectService(
      'decision',
      {
        newMethod() {
          throw Error('bypass');
        },
      },
      localAdmission(),
    ).newMethod(),
    denial,
  );
});
const constructors = {
  decision: createDecisionService,
  commitment: createCommitmentService,
  lifecycle: createCommitmentLifecycleService,
  observation: createCommitmentObservationService,
  workLink: createWorkLinkService,
  impact: createImpactAssessmentService,
  export: createDecisionExportService,
  inventory: createLifecyclePlanner,
};
for (const [kind, create] of Object.entries(constructors))
  for (const method of Object.keys(SERVICE_OPERATIONS[kind]))
    test(`EG02-07/20: direct ${kind}.${method} defaults BLOCKED before dependencies`, async () => {
      let calls = 0;
      const dep = new Proxy(
        {},
        {
          get() {
            return () => {
              calls++;
              throw Error('private-domain');
            };
          },
        },
      );
      const service = create({
        repository: dep,
        decisions: dep,
        commitmentInventory: dep,
        installationAuthorizer: dep,
        projectAuthorizer: dep,
        workItemProvider: dep,
        diagnosticLogger() {
          calls++;
        },
      });
      if (kind === 'inventory')
        await assert.rejects(
          service[method]({}),
          (e) => e.code === 'INTERNAL_ERROR' && e.message === UNAVAILABLE_MESSAGE,
        );
      else assert.deepEqual(await service[method]({}), denial);
      assert.equal(calls, 0);
    });

test('EG02-08/09/19: isolated ACTIVE/BLOCKED fixtures never share mutable authority or domain data', async () => {
  const h = await inventoryJourney();
  const before = structuredClone(h.storage.entities);
  const blocked = createDecisionService({
    repository: h.repository,
    projectAuthorizer: {
      requireBrowsePermission() {
        throw Error('unexpected');
      },
    },
  });
  const [allowed, denied] = await Promise.all([
    h.decisions.listDecisions(h.request({})),
    blocked.listDecisions(h.request({})),
  ]);
  assert.equal(allowed.ok, true);
  assert.deepEqual(denied, denial);
  assert.deepEqual(h.storage.entities, before);
  const fixture = admissionFixture();
  const cap = createLocalTestAdmission(fixture);
  fixture.control.mode = 'BLOCKED';
  fixture.identity.appId = 'foreign';
  assert.equal(
    (
      await createDecisionService({
        admission: cap,
        repository: h.repository,
        projectAuthorizer: {},
      }).listDecisions(h.request({}))
    ).ok,
    true,
  );
  const demo = createLocalDemoHarness();
  assert.deepEqual(await demo.invoke('listDecisions', {}), denial);
});

test('EG02-15/17/24: real B01 partial ownership remains byte-identical under BLOCKED even after historical completion', async () => {
  const h = await inventoryJourney();
  const req = h.createRequest();
  h.storage.faults.add(
    'reservation.after',
    Error('lost-ack'),
    (c) => c.entity === COMMITMENT_ENTITY,
  );
  assert.equal((await h.b.createDecisionCommitment(req)).ok, false);
  const blocked = createCommitmentService({ repository: h.commitments, decisions: h.repository });
  let before = structuredClone(h.storage.entities);
  h.storage.faults.calls.length = 0;
  assert.deepEqual(await blocked.createDecisionCommitment(req), denial);
  assert.deepEqual(h.storage.entities, before);
  assert.deepEqual(h.storage.faults.calls, []);
  data(await h.b.createDecisionCommitment(req));
  await h.freeze();
  before = structuredClone(h.storage.entities);
  h.storage.faults.calls.length = 0;
  assert.deepEqual(await blocked.createDecisionCommitment(req), denial);
  assert.deepEqual(h.storage.entities, before);
  assert.deepEqual(h.storage.faults.calls, []);
  assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'completed');
});

test('EG02-16: prior ACTIVE atomic invocation can finish while later BLOCKED calls deny without cleanup', async () => {
  const h = await inventoryJourney();
  await h.create();
  const blocked = createCommitmentLifecycleService({ repository: h.c, decisions: h.repository });
  h.storage.beforeTransactionExecute = async () => {
    assert.deepEqual(
      await blocked.actOnDecisionCommitment(
        h.command('actOnDecisionCommitment', { action: 'accept' }),
      ),
      denial,
    );
  };
  const count = h.storage.entities.get(AUDIT_ENTITY).size;
  data(await h.call('actOnDecisionCommitment', { action: 'accept' }));
  assert.equal(h.child().status, 'open');
  assert.equal(h.storage.entities.get(AUDIT_ENTITY).size, count + 1);
});

test('EG02-06/23: clock expiry affects subsequent admission, not global shared state or monthly counters', async () => {
  const f = admissionFixture();
  let clock = f.now();
  f.now = () => clock;
  const cap = createLocalTestAdmission(f);
  let calls = 0;
  const s = protectService(
    'decision',
    {
      listDecisions() {
        calls++;
        return 'allowed';
      },
    },
    cap,
  );
  assert.equal(s.listDecisions({}), 'allowed');
  clock = f.control.approval.expiresAt;
  assert.deepEqual(await s.listDecisions({}), denial);
  assert.equal(calls, 1);
});

test('EG02-22/26: application has no local ACTIVE fixture imports/calls, runtime setter, remote flag or billing dependency', () => {
  function walk(path) {
    return readdirSync(path, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path + '/' + e.name) : [path + '/' + e.name],
    );
  }
  for (const file of walk('src').filter((f) => /\.(mjs|js)$/.test(f))) {
    const s = readFileSync(file, 'utf8');
    assert.equal(/from ['"][^'"]*tests\//.test(s), false, file);
    assert.equal(/localAdmission\(/.test(s), false, file);
    if (file !== 'src/admission/boundary.mjs')
      assert.equal(/createLocalTestAdmission\(/.test(s), false, file);
  }
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), [
    '@forge/api',
    '@forge/kvs',
    '@forge/resolver',
  ]);
  const source = readFileSync('src/admission/forge-admission.mjs', 'utf8');
  assert.equal(/return true|mode:\s*'ACTIVE'/.test(source), false); // BLOCKED is the only executable production binding.
});

for (const entity of [
  MUTATION_ENTITY,
  COMMITMENT_ENTITY,
  'impactledger-commitment-participant',
  AUDIT_ENTITY,
])
  test(`EG02-15: expiry after ${entity} claim stops before atomic finalization and preserves original claims`, async () => {
    const h = await inventoryJourney();
    const f = admissionFixture();
    let clock = f.now();
    f.now = () => clock;
    const service = createCommitmentService({
      admission: createLocalTestAdmission(f),
      repository: h.commitments,
      decisions: h.repository,
    });
    const req = h.createRequest();
    h.storage.faults.calls.length = 0;
    let pending;
    h.storage.faults.add(
      'reservation.after',
      () => {
        pending = structuredClone(h.storage.entities);
        clock = f.control.approval.expiresAt;
      },
      (c) => c.entity === entity,
    );
    const result = await service.createDecisionCommitment(req);
    assert.equal(result.ok, false);
    assert.equal(h.storage.faults.pending, 0);
    for (const [name, values] of pending)
      for (const [key, value] of values)
        assert.deepEqual(h.storage.entities.get(name).get(key), value);
    assert.equal(
      [...h.storage.entities.get(COMMITMENT_ENTITY).values()].filter(
        (v) => v.creationState === 'committed',
      ).length,
      0,
    );
    assert.equal(
      [...h.storage.entities.get(AUDIT_ENTITY).values()].filter(
        (v) => v.creationState === 'committed',
      ).length,
      0,
    );
    assert.equal([...h.storage.entities.get(MUTATION_ENTITY).values()][0].state, 'reserved');
    assert.equal(
      h.storage.faults.calls.some((c) => c.stage === 'transaction.before'),
      false,
    );
  });

test('EG02-08/20: explicit local resolver facade preserves ACTIVE validation/results and one-query ceiling', async () => {
  const h = await inventoryJourney();
  const resolver = new Resolver();
  const req = h.request({});
  let received;
  createAdmittedResolver(resolver, localAdmission()).define('listDecisions', (r) => {
    received = r;
    return h.decisions.listDecisions(r);
  });
  const expected = await h.decisions.listDecisions(req);
  h.storage.faults.calls.length = 0;
  assert.deepEqual(await resolver.getFunction('listDecisions')(req), expected);
  assert.equal(received, req);
  assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'page').length, 1);
  assert.equal(h.storage.faults.calls.filter((c) => c.stage === 'read').length, 0);
  const unauthenticated = { context: {}, payload: {} };
  assert.deepEqual(
    await resolver.getFunction('listDecisions')(unauthenticated),
    await h.decisions.listDecisions(unauthenticated),
  );
});

test('EG02-16/24: expired admission after lost commit acknowledgement preserves completed history for explicit later replay', async () => {
  const h = await inventoryJourney();
  await h.create();
  const f = admissionFixture();
  let clock = f.now();
  f.now = () => clock;
  const repository = (await import('../src/commitments/lifecycle-repository.mjs'))
    .ForgeCommitmentLifecycleRepository;
  const life = createCommitmentLifecycleService({
    admission: createLocalTestAdmission(f),
    repository: new repository({ storage: h.storage }),
    decisions: h.repository,
  });
  const req = h.command('actOnDecisionCommitment', { action: 'accept' });
  const audits = h.storage.entities.get(AUDIT_ENTITY).size;
  h.storage.faults.add('transaction.after', () => {
    clock = f.control.approval.expiresAt;
    throw Error('private lost acknowledgement');
  });
  assert.deepEqual(await life.actOnDecisionCommitment(req), denial);
  assert.equal(h.child().status, 'open');
  assert.equal(h.storage.entities.get(AUDIT_ENTITY).size, audits + 1);
  const before = structuredClone(h.storage.entities);
  const restored = createCommitmentLifecycleService({
    admission: localAdmission(),
    repository: new repository({ storage: h.storage }),
    decisions: h.repository,
  });
  h.storage.faults.calls.length = 0;
  assert.equal(data(await restored.actOnDecisionCommitment(req)).historical, true);
  assert.deepEqual(h.storage.entities, before);
  assert.ok(h.storage.faults.calls.every((c) => c.stage === 'read'));
});

test('EG02-01/03: unclassified dispatch denies before SDK lookup even without a registration', async () => {
  const guarded = createAdmittedResolver(new Resolver(), localAdmission());
  const handler = guarded.getDefinitions();
  assert.deepEqual(await handler({ call: { functionKey: 'futureDomainOperation' } }, {}), denial);
  assert.deepEqual(await handler({}, {}), denial);
});
