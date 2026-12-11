import { execFileSync } from 'node:child_process';
import { HOSTED_AUTHORIZATION, NATIVE_PRODUCTION_POLICY } from '../src/admission/authorization.mjs';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { validateStagingRelease } from '../src/admission/staging-release.mjs';
import { RELEASE_IDENTITY } from '../src/admission/release-identity.mjs';

const root = new URL('../', import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, root), 'utf8');
}

const [manifest, repository, resolver, rootPackageText, frontendPackageText, buildHtml] =
  await Promise.all([
    read('manifest.yml'),
    read('src/decisions/forge-repository.mjs'),
    read('src/index.js'),
    read('package.json'),
    read('static/hello-world/package.json'),
    read('static/hello-world/build/index.html'),
  ]);
const commitmentRepository = await read('src/commitments/forge-repository.mjs');
const commitmentSchema = await read('src/commitments/schema.mjs');
const persistenceSources =
  repository +
  commitmentRepository +
  commitmentSchema +
  (await read('src/changes/records.mjs')) +
  (await read('src/changes/service.mjs')) +
  (await read('src/cases/schema.mjs')) +
  (await read('src/cases/repository.mjs')) +
  (await read('src/negotiation/schema.mjs')) +
  (await read('src/dependencies/records.mjs')) +
  (await read('src/dependencies/consistency.mjs')) +
  (await read('src/admission/hosted-records.mjs'));
const rootPackage = JSON.parse(rootPackageText);
const frontendPackage = JSON.parse(frontendPackageText);

assert.deepEqual(rootPackage.engines, {
  node: '>=24.0.0 <25.0.0',
  npm: '>=11.0.0 <12.0.0',
});
assert.deepEqual(frontendPackage.engines, rootPackage.engines);

// These values are release invariants, not configuration discovered from the candidate itself.
// Hard-coding them ensures an accidental app registration, module migration, scope addition, or
// output-path change fails the release gate instead of being accepted as a new baseline.
for (const requiredManifestFragment of [
  'jira:globalPage:',
  'resource: main',
  'handler: index.handler',
  'path: static/hello-world/build',
  'name: nodejs24.x',
  'architecture: arm64',
  'id: ari:cloud:ecosystem::app/4add4223-b8ce-4db0-a630-41e80e1a584f',
]) {
  assert.ok(
    manifest.includes(requiredManifestFragment),
    `Missing release manifest invariant: ${requiredManifestFragment}`,
  );
}

// The installation receipt can only originate from this dedicated Forge lifecycle trigger.
assert.match(
  manifest,
  / {2}trigger:\n {4}- key: impactledger-installed\n {6}function: installed-handler\n {6}events:\n {8}- avi:forge:installed:app\n/,
);
assert.match(manifest, / {4}- key: installed-handler\n {6}handler: index\.installed\n/);
assert.match(
  resolver,
  /export \{ installedHosted as installed \} from '\.\/admission\/forge-admission\.mjs';/,
);

const permissionSection = manifest.match(/permissions:\n([\s\S]*?)\napp:/)?.[1];
assert.ok(permissionSection, 'The manifest must contain a permissions section before app.');
const scopes = [...permissionSection.matchAll(/^\s+- ([a-z:-]+)$/gm)]
  .map(([, scope]) => scope)
  .sort();
assert.deepEqual(
  scopes,
  [
    'read:jira-work',
    'storage:app',
    'read:graph:issue:jira',
    'read:graph:goal:atlassian',
    'read:graph:project:jira',
    'read:graph:team:atlassian',
  ].sort(),
);

const expectedEntities = [
  'impactledger-admission-control',
  'impactledger-admission-lease',
  'impactledger-dependency-consistency',
  'impactledger-dependency-workspace',
  'impactledger-dependency-membership',
  'impactledger-dependency-edge',
  'impactledger-m3-proposal',
  'impactledger-m3-case',
  'impactledger-m3-audit',
  'impactledger-m3-mutation',
  'impactledger-m3-case-membership',
  'impactledger-audit-event',
  'impactledger-commitment',
  'impactledger-commitment-audit',
  'impactledger-commitment-mutation',
  'impactledger-commitment-participant',
  'impactledger-decision',
  'impactledger-decision-change',
  'impactledger-mutation',
  'impactledger-work-link',
];
const manifestEntities = [...manifest.matchAll(/^\s{6}- name: (impactledger-[a-z0-9-]+)$/gm)]
  .map(([, entity]) => entity)
  .sort();
assert.deepEqual(manifestEntities, expectedEntities.sort());

const expectedIndexes = [
  'by-updated',
  'by-due-date',
  'by-updated',
  'by-workspace-created',
  'by-workspace-created',
  'by-decision-created',
  'by-case-created',
  'by-decision-created',
  'by-decision-updated',
  'by-aggregate-time',
  'by-decision-time',
  'by-decision-state-created',
  'by-decision-created',
  'by-decision-version',
  'by-assignee-updated',
  'by-commitment-time',
  'by-commitment-updated',
  'by-decision-state-created',
  'by-decision-status-updated',
  'by-decision-time',
  'by-decision-updated',
  'by-decision-state-created',
  'by-decision-status-updated',
  'by-decision-time',
  'by-owner-updated',
  'by-project-updated',
  'by-status-updated',
  'by-updated',
];
// R-G03A actual-key ownership is an additive attribute amendment, not another entity/index.
for (const [entity, count] of [
  ['impactledger-decision', 18],
  ['impactledger-audit-event', 12],
]) {
  const body = manifest.split('      - name: ' + entity + '\n')[1]?.split('        indexes:')[0];
  assert.ok(body, 'Missing ownership schema ' + entity);
  assert.equal([...body.matchAll(/^ {10}[A-Za-z]+:\n/gm)].length, count);
  for (const field of [
    'creationState',
    'creationToken',
    'creationReceiptId',
    'creationFingerprint',
  ])
    assert.ok(body.includes('          ' + field + ':\n            type: string'));
}
const mutationSchema = manifest
  .split('      - name: impactledger-mutation\n')[1]
  ?.split('        indexes:')[0];
assert.equal([...mutationSchema.matchAll(/^ {10}[A-Za-z]+:\n/gm)].length, 12);
assert.ok(mutationSchema.includes('          creationToken:\n            type: string'));
assert.ok(mutationSchema.includes('          auditIdentityVersion:\n            type: integer'));
const manifestIndexes = [...manifest.matchAll(/^\s{10}- name: (by-[a-z-]+)$/gm)]
  .map(([, index]) => index)
  .sort();
assert.deepEqual(manifestIndexes, expectedIndexes.sort());

for (const entity of expectedEntities) {
  assert.ok(persistenceSources.includes(`'${entity}'`), `Repository is missing entity ${entity}.`);
}
for (const index of expectedIndexes) {
  assert.ok(persistenceSources.includes(`'${index}'`), `Repository is missing index ${index}.`);
}

const expectedResolvers = [
  'admissionOperator',
  'exportDecisionConsequences',
  'getConsequenceOverview',
  'listConsequenceTimeline',
  'getDecisionMonitoring',
  'createDependencyWorkspace',
  'listDependencyWorkspaces',
  'getDependencyWorkspace',
  'enrollDependencyCommitment',
  'mutateDependencyEdge',
  'listDependencyHistory',
  'createImpactProposal',
  'getImpactProposal',
  'listImpactProposals',
  'actImpactProposal',
  'applyImpactProposal',
  'createImpactCase',
  'listImpactCases',
  'getImpactCase',
  'actImpactCase',
  'linkImpactCaseCommitment',
  'listImpactCaseAudit',
  'getDecisionGraphContext',
  'listDecisionChanges',
  'compareDecisionChange',
  'getDecisionCommitmentProgress',
  'getCommitmentJiraEvidence',
  'updateDecisionCommitment',
  'actOnDecisionCommitment',
  'manageCommitmentParticipation',
  'createDecisionCommitment',
  'listDecisionCommitments',
  'listMyCommitments',
  'getDecisionCommitment',
  'listCommitmentAudit',
  'listCommitmentParticipants',
  'cancelDecisionDeletion',
  'createDecision',
  'createDecisionWorkLink',
  'exportDecisionData',
  'exportDecisionFollowThrough',
  'generateDecisionImpactAssessment',
  'getDecision',
  'getDecisionWorkLink',
  'getText',
  'listDecisionAudit',
  'listDecisionRelationshipEvidence',
  'listDecisionWorkLinks',
  'listDecisions',
  'removeDecisionWorkLink',
  'requestDecisionDeletion',
  'transitionDecision',
  'updateDecision',
];
const resolverNames = [
  ...(resolver + (await read('src/commitments/observation-resolvers.mjs'))).matchAll(
    /resolver\.define\('([^']+)'/g,
  ),
]
  .map(([, name]) => name)
  .sort();
assert.deepEqual(resolverNames, expectedResolvers.sort());

const assetReferences = [...buildHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map(
  ([, reference]) => reference,
);
assert.ok(assetReferences.length > 0, 'The production HTML must reference built assets.');
assert.ok(
  assetReferences.every((reference) => reference.startsWith('./assets/')),
  `Forge Custom UI assets must be relative; found: ${assetReferences.join(', ')}`,
);
const builtAssets = await Promise.all(
  assetReferences.map((reference) =>
    read(`static/hello-world/build/${reference.slice('./'.length)}`),
  ),
);
assert.doesNotMatch(
  builtAssets.join('\n'),
  /prosemirror|atlaskit\/editor|EditorView/i,
  'The vulnerable editor chain must not enter the production Custom UI bundle.',
);

console.log(
  `Verified release configuration: ${manifestEntities.length} entities, ${manifestIndexes.length} indexes, ${resolverNames.length} resolvers, ${assetReferences.length} relative assets, and no ProseMirror/editor bundle marker.`,
);

const fixtureSource = await read('static/hello-world/src/verification/config.ts');
assert.deepEqual(NATIVE_PRODUCTION_POLICY, { enabled: false });
assert.match(fixtureSource, /NATIVE_PRODUCTION_CLIENT_MODE: boolean = false;/);
if (process.argv[2] === '--staging') {
  assert.equal(process.argv.length, 4, 'Supply exact private staging review inputs.');
  const expected = JSON.parse(await readFile(process.argv[3], 'utf8'));
  async function bundleTree(folder, relative = '') {
    const files = [];
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) files.push(...(await bundleTree(`${folder}/${entry.name}`, path)));
      else if (entry.isFile())
        files.push({ path, content: await readFile(`${folder}/${entry.name}`) });
      else throw Error('Unsupported browser bundle entry');
    }
    return files;
  }
  validateStagingRelease({
    configuration: HOSTED_AUTHORIZATION,
    release: RELEASE_IDENTITY,
    fixtureSource,
    bundleFiles: await bundleTree(new URL('../static/hello-world/build', import.meta.url).pathname),
    expected,
  });
  console.log(
    'Verified exact staging profile and ordinary browser bundle; independent review remains required.',
  );
} else {
  assert.equal(process.argv.length, 2, 'Unknown release verification mode.');
  assert.deepEqual(HOSTED_AUTHORIZATION, { enabled: false });
  assert.match(fixtureSource, /HOSTED_VERIFICATION_CLIENT_MODE: boolean = false;/);
  console.log('Verified hosted verification client presentation disabled.');
}
execFileSync(process.execPath, ['scripts/stamp-admission-release.mjs', '--check'], {
  stdio: 'inherit',
});
