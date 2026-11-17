import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
const persistenceSources = repository + commitmentRepository + commitmentSchema;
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

const permissionSection = manifest.match(/permissions:\n([\s\S]*?)\napp:/)?.[1];
assert.ok(permissionSection, 'The manifest must contain a permissions section before app.');
const scopes = [...permissionSection.matchAll(/^\s+- ([a-z:-]+)$/gm)]
  .map(([, scope]) => scope)
  .sort();
assert.deepEqual(scopes, ['read:jira-work', 'storage:app']);

const expectedEntities = [
  'impactledger-audit-event',
  'impactledger-commitment',
  'impactledger-commitment-audit',
  'impactledger-commitment-mutation',
  'impactledger-commitment-participant',
  'impactledger-decision',
  'impactledger-mutation',
  'impactledger-work-link',
];
const manifestEntities = [...manifest.matchAll(/^\s{6}- name: (impactledger-[a-z-]+)$/gm)]
  .map(([, entity]) => entity)
  .sort();
assert.deepEqual(manifestEntities, expectedEntities);

const expectedIndexes = [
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
