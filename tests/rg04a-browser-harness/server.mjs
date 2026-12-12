import { judgingHarness } from '../helpers/judging-admission.mjs';
import { INSTALLATION } from '../helpers/hosted-admission.mjs';
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { build } from '../../static/hello-world/node_modules/vite/dist/node/index.js';
import react from '../../static/hello-world/node_modules/@vitejs/plugin-react/dist/index.js';
import { dependencyHarness } from '../helpers/dependency-harness.mjs';
import { ok } from '../helpers/case-harness.mjs';
import { initializeConsistency } from '../../src/dependencies/consistency.mjs';
import { ForgeCommitmentRepository } from '../../src/commitments/forge-repository.mjs';
import { createChangeService } from '../../src/changes/service.mjs';
import { createGraphContextService } from '../../src/teamwork-graph/service.mjs';
import { createMonitoringService } from '../../src/monitoring/service.mjs';
import { createConsequenceService } from '../../src/consequences/service.mjs';
import { ForgeConsequenceRepository } from '../../src/consequences/repository.mjs';
import { createConsequenceExportService } from '../../src/consequence-export/service.mjs';
import { createFollowThroughExportService } from '../../src/follow-through-export/service.mjs';
import { ForgeFollowThroughRepository } from '../../src/follow-through-export/repository.mjs';
import { createDecisionExportService } from '../../src/export/service.mjs';
import { createWorkLinkService } from '../../src/work-links/service.mjs';
import { createImpactAssessmentService } from '../../src/impact-assessment/service.mjs';
import { createCommitmentObservationService } from '../../src/commitments/observation-service.mjs';
import { AllowWorkItemProvider } from '../../src/work-links/jira-work-item-provider.mjs';
const root = new URL('../../', import.meta.url).pathname,
  out = '/tmp/impactledger-rg04a-browser-build';
await mkdir(out, { recursive: true });
// Build CURRENT App source with an explicit test-only bridge alias; original human harness is preserved.
await build({
  configFile: false,
  root: root + 'static/hello-world',
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@forge\/bridge$/, replacement: new URL('./bridge.ts', import.meta.url).pathname },
    ],
  },
  build: { outDir: out, emptyOutDir: true },
});
const h = await dependencyHarness({ installationId: INSTALLATION });
await initializeConsistency(h.storage, INSTALLATION, { quiescentCutover: true });
const seedLink = h.storage.entities.get('impactledger-work-link').values().next().value;
Object.assign(seedLink, {
  jiraIssueKey: 'IMP-1',
  relationshipIntent: 'implements',
  creatorAccountId: 'manager',
  createdAt: h.now(),
  updatedAt: h.now(),
});
const c = await h.create();
ok(await h.act(c.id, 'assess'));
const a = await h.newChild(h.parent.id, 'Prerequisite reviewed work'),
  b = await h.newChild(h.parent.id, 'Dependent migration work');
const w = await h.newWorkspace('Migration workspace');
for (const child of [a, b]) ok(await h.enroll(w, child));
await h.fulfill(a.id);
await h.propose(w, a, b);
ok(await h.service.linkImpactCaseCommitment(h.linkRequest(c.id, b.id)));
const reviewRoot = ok(
  await h.decisionService.createDecision(
    h.request({
      clientRequestId: h.uuid(),
      title: 'Reviewable browser decision',
      description: 'Fictional review queue source',
      rationale: 'Exercise genuine overview navigation',
    }),
  ),
).decision;
ok(
  await h.decisionService.transitionDecision(
    h.request({
      decisionId: reviewRoot.id,
      expectedVersion: 1,
      status: 'proposed',
      clientRequestId: h.uuid(),
    }),
  ),
);
let actor = 'manager',
  environment = 'local-a';
const ledger = [];
const commitments = new ForgeCommitmentRepository({ storage: h.storage }),
  raw = new ForgeConsequenceRepository({ storage: h.storage }),
  provider = new AllowWorkItemProvider(
    new Map([
      [
        '1',
        {
          id: '1',
          key: 'IMP-1',
          summary: 'Simulated Jira migration work',
          statusName: 'In progress',
          projectKey: 'IMP',
        },
      ],
    ]),
  );
const base = {
  admission: h.admission,
  decisions: h.decisions,
  repository: h.repository,
  now: h.now,
};
const changes = createChangeService({ ...base, repository: h.changes });
const graph = createGraphContextService({
  ...base,
  repository: h.decisions,
  provider: h.provider,
  commitmentsRepository: commitments,
  changesRepository: h.changes,
  caseRepository: h.repository,
});
const monitor = createMonitoringService({ ...base, changes: h.changes, commitments });
const consequences = createConsequenceService({ ...base, repository: raw });
const exports = createConsequenceExportService({ ...base, repository: raw });
const follow = createFollowThroughExportService({
  ...base,
  repository: new ForgeFollowThroughRepository({ storage: h.storage }),
});
const legacy = createDecisionExportService({
  ...base,
  repository: h.decisions,
  workItemProvider: provider,
});
const links = createWorkLinkService({
  ...base,
  repository: h.decisions,
  workItemProvider: provider,
});
const impact = createImpactAssessmentService({
  ...base,
  repository: h.decisions,
  workItemProvider: provider,
});
const observation = createCommitmentObservationService({
  ...base,
  repository: commitments,
  workItemProvider: provider,
});
const routes = new Map();
const add = (service, names) => {
  for (const [name, method] of Object.entries(names)) routes.set(name, (r) => service[method](r));
};
for (const service of [
  h.decisionService,
  h.commitments,
  h.lifecycle,
  h.service,
  h.negotiation,
  h.dependencies,
  changes,
  graph,
  monitor,
  consequences,
  exports,
  follow,
])
  for (const [name, method] of Object.entries(service))
    if (typeof method === 'function') routes.set(name, (r) => service[name](r));
add(links, {
  createDecisionWorkLink: 'createWorkLink',
  listDecisionWorkLinks: 'listWorkLinks',
  getDecisionWorkLink: 'getWorkLink',
  removeDecisionWorkLink: 'removeWorkLink',
  listDecisionRelationshipEvidence: 'listRelationshipEvidence',
});
add(impact, { generateDecisionImpactAssessment: 'generateImpactAssessment' });
add(legacy, { exportDecisionData: 'exportDecision' });
add(observation, {
  getDecisionCommitmentProgress: 'getDecisionCommitmentProgress',
  getCommitmentJiraEvidence: 'getCommitmentJiraEvidence',
});
const judge = judgingHarness({
  storage: h.storage,
  patch: { actors: ['manager', 'reviewer', 'viewer'], validUntil: '2026-12-02T13:00:00.000Z' },
});
await judge.bootstrapJudging();
judge.tick(120000);
let invocationCount = 0,
  activeInvocations = 0,
  nextWindow = false;
const evidence = root + 'docs/archive/reports/evidence/R-G03C/';
await writeFile(
  evidence + 'browser-seed.json',
  JSON.stringify(
    {
      scope:
        'Actual services with FakeStorage and explicit simulated Jira/Graph providers;no hosted execution',
      decision: h.parent.id,
      case: c.id,
      commitments: [a.id, b.id],
      workspace: w.id,
    },
    null,
    2,
  ),
);
const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== '127.0.0.1:5194') {
      res.writeHead(403);
      res.end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-src 'none'",
    );
    let data;
    if (req.url === '/context')
      data = {
        accountId: actor,
        cloudId: '11111111-1111-4111-8111-111111111111',
        environmentId: environment,
        environmentType: 'DEVELOPMENT',
      };
    else if (req.url === '/invoke' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 524288) throw new Error('request ceiling');
      }
      const input = JSON.parse(body),
        fn = routes.get(input.name);
      if (!fn) throw new Error('Unsupported local resolver ' + input.name);
      const start = performance.now();
      if (++invocationCount % 4 === 0) nextWindow = true;
      // Simulated user time advances only between invocations, never across a live20s deadline.
      if (activeInvocations === 0 && nextWindow) {
        judge.tick(120000);
        nextWindow = false;
      }
      activeInvocations++;
      try {
        data = await judge.invoke(
          input.name,
          input.payload,
          (r) => fn({ ...r, context: { ...h.request({}).context, ...r.context } }),
          actor,
        );
      } finally {
        activeInvocations--;
      }
      await writeFile(
        evidence + 'browser-judging-admission-ledger.json',
        JSON.stringify(
          {
            scope:
              'Synthetic exact JUDGING controller wraps every product invocation;local grants used for fixture construction only',
            events: judge.ledger,
          },
          null,
          2,
        ),
      );
      ledger.push({
        name: input.name,
        admission: 'JUDGING',
        ok: data.ok,
        error: data.error?.code,
        milliseconds: performance.now() - start,
      });
      await writeFile(evidence + 'browser-service-ledger.json', JSON.stringify(ledger, null, 2));
    } else if (req.url?.startsWith('/fixture-viewer?')) {
      const next = new URL(req.url, 'http://127.0.0.1:5194').searchParams.get('actor');
      if (!['manager', 'reviewer', 'viewer'].includes(next))
        throw new Error('Unsupported fictional actor');
      actor = next;
      data = { localFixture: true, actor };
    } else {
      const path = req.url === '/' ? '/index.html' : req.url;
      if (!/^\/(index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(path)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const bytes = await readFile(out + path);
      res.setHeader(
        'Content-Type',
        path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html',
      );
      res.end(bytes);
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  } catch (error) {
    console.error(error.message);
    res.writeHead(500);
    res.end(
      JSON.stringify({
        ok: false,
        error: { code: 'LOCAL_HARNESS_ERROR', message: 'Local fixture request failed.' },
      }),
    );
  }
});
server.listen(5194, '127.0.0.1', () =>
  console.log(
    'R-G04A actual App/service loopback harness http://127.0.0.1:5194 ; all providers simulated',
  ),
);
