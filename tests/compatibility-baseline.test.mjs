import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { contractDeclarations } from './helpers/compatibility-contract.mjs';
import {
  EXPORT_LIMITS,
  EXPORT_SCHEMA_VERSION,
  createDecisionExportService,
} from '../src/export/service.mjs';
import { IMPACT_ASSESSMENT_LIMITS } from '../src/impact-assessment/service.mjs';
import { MAX_CONCURRENT_TARGET_READS } from '../src/work-links/jira-work-item-provider.mjs';
import { evidenceCoverage } from '../src/work-links/evidence-coverage.mjs';
import { decisionCapabilities } from '../src/decisions/service.mjs';

test('checkpoint A contract declarations retain resolver, request, error, manifest and response types', async () => {
  const expected = JSON.parse(
    await readFile(new URL('./fixtures/m2.3b.16-contract.json', import.meta.url), 'utf8'),
  );
  const actual = await contractDeclarations();
  // M3/R-G03A explicitly amend these three declaration files; old behavior/schema checks remain below.
  const amended = ['manifest.yml', 'src/index.js', 'static/hello-world/src/decisions/types.ts'];
  const accepted = JSON.parse(
    await readFile(
      new URL('./fixtures/rg03a-reviewed-contract-hashes.json', import.meta.url),
      'utf8',
    ),
  );
  const hosted = JSON.parse(
    await readFile(
      new URL('./fixtures/rg03b-reviewed-contract-hashes.json', import.meta.url),
      'utf8',
    ),
  );
  for (const file of amended) {
    assert.equal(
      actual.hashes[file],
      ['manifest.yml', 'src/index.js'].includes(file) ? hosted[file] : accepted[file],
    );
    actual.hashes[file] = expected.hashes[file];
  }
  assert.equal(actual.resolvers.length, 42);
  assert.deepEqual(
    actual.resolvers.filter((name) => expected.resolvers.includes(name)),
    expected.resolvers,
  );
  actual.resolvers = actual.resolvers.filter((name) => expected.resolvers.includes(name));
  assert.deepEqual(actual, expected);
});

test('checkpoint A limits and coverage compatibility remain explicit', () => {
  assert.equal(EXPORT_SCHEMA_VERSION, 'impactledger.decision-export.v2');
  assert.deepEqual(EXPORT_LIMITS, {
    auditPageSize: 50,
    auditPages: 5,
    workLinkPageSize: 10,
    workLinkPagesPerStatus: 3,
    jiraConcurrency: 3,
    responseBytes: 524288,
  });
  assert.equal(EXPORT_LIMITS.workLinkPageSize * EXPORT_LIMITS.workLinkPagesPerStatus * 2, 60);
  assert.equal(2 + EXPORT_LIMITS.auditPages + EXPORT_LIMITS.workLinkPagesPerStatus * 2, 13);
  assert.equal(MAX_CONCURRENT_TARGET_READS, 3);
  assert.deepEqual(IMPACT_ASSESSMENT_LIMITS, {
    explicitWorkLinks: 5,
    relationshipPagesPerLink: 1,
    relationshipsPerLink: 10,
    concurrentSources: 2,
    targetHydrationConcurrencyPerSource: 3,
    maximumConcurrentJiraRequests: 6,
    relatedWorkItems: 40,
    maximumJiraCalls: 55,
  });
  assert.deepEqual(evidenceCoverage(false), {
    processingState: 'complete',
    visibilityCoverage: 'current-viewer',
    globalCoverage: 'not-verifiable',
  });
  assert.deepEqual(evidenceCoverage(true), {
    processingState: 'partial',
    visibilityCoverage: 'current-viewer',
    globalCoverage: 'not-verifiable',
  });
});

test('checkpoint A happy export v2 and owner/viewer capability shapes match the recorded baseline', async () => {
  const decision = {
    id: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    title: 'Fixture',
    description: 'Description',
    rationale: 'Rationale',
    status: 'draft',
    ownerAccountId: 'owner',
    createdByAccountId: 'owner',
    version: 1,
    createdAt: '2026-11-15T00:00:00.000Z',
    updatedAt: '2026-11-15T00:00:00.000Z',
  };
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(decisionCapabilities(decision, 'owner')).filter(
        ([k]) => !['canExportFollowThrough', 'canExportConsequences'].includes(k),
      ),
    ),
    JSON.parse(
      await readFile(new URL('./fixtures/m2.3b.16-owner-capabilities.json', import.meta.url)),
    ),
  );
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(decisionCapabilities(decision, 'viewer')).filter(
        ([k]) => !['canExportFollowThrough', 'canExportConsequences'].includes(k),
      ),
    ),
    JSON.parse(
      await readFile(new URL('./fixtures/m2.3b.16-viewer-capabilities.json', import.meta.url)),
    ),
  );
  for (const [actor, allowed] of [
    ['owner', true],
    ['viewer', false],
  ]) {
    assert.equal(decisionCapabilities(decision, actor).canExportFollowThrough, allowed);
    assert.equal(decisionCapabilities(decision, actor).canExportConsequences, allowed);
  }
  let reads = 0;
  const service = createDecisionExportService({
    admission: localAdmission(),
    repository: {
      async getDecision() {
        reads += 1;
        return structuredClone(decision);
      },
      async listAuditEvents() {
        reads += 1;
        return { values: [] };
      },
      async listWorkLinks() {
        reads += 1;
        return { values: [] };
      },
    },
    workItemProvider: {
      async getVisibleWorkItem() {
        assert.fail('Empty baseline must not call Jira');
      },
    },
    now: () => '2026-11-15T00:00:00.000Z',
  });
  const result = await service.exportDecision({
    payload: { decisionId: decision.id },
    context: { accountId: 'owner', installationId: 'fixture' },
  });
  assert.deepEqual(
    result,
    JSON.parse(await readFile(new URL('./fixtures/m2.3b.16-export.json', import.meta.url))),
  );
  assert.equal(reads, 5);
});
