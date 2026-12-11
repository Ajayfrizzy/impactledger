import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

// These deliberately conservative fingerprints require review if public contract declarations move.
// They are baseline drift alarms, not permission to freeze private implementation in later checkpoints.
export async function contractDeclarations() {
  const files = [
    'manifest.yml',
    'src/index.js',
    'src/get-text.mjs',
    'src/decisions/errors.mjs',
    'static/hello-world/src/decisions/types.ts',
    'static/hello-world/src/work-links/types.ts',
    'static/hello-world/src/impact-assessment/types.ts',
    'static/hello-world/src/data-export/types.ts',
  ];
  const hashes = {};
  for (const file of files) {
    let source = await read(file);
    // Compare the original declarations byte-for-byte while allowing only the reviewed
    // additive M2.4B definitions, which have their own strict schema/registration tests.
    if (file === 'manifest.yml')
      source = source
        .split('      - name: impactledger-commitment\n')[0]
        .replace(
          '  trigger:\n    - key: impactledger-installed\n      function: installed-handler\n      events:\n        - avi:forge:installed:app\n',
          '',
        )
        .replace('    - key: installed-handler\n      handler: index.installed\n', '');
    if (file === 'src/index.js')
      source = source
        .replace(
          "\n// Trusted installation lifecycle entry point; not a Custom UI resolver.\nexport { installedHosted as installed } from './admission/forge-admission.mjs';\n",
          '',
        )
        // E-G02.B changes only the private admission facade; registration declarations remain frozen.
        .replace("import { createAdmittedResolver } from './admission/boundary.mjs';\n", '')
        .replace(
          'const resolver = createAdmittedResolver(new Resolver());',
          'const resolver = new Resolver();',
        )
        .replace(/^import .* from '\.\/commitments\/[^']+';\n/gm, '')
        .replace(
          /\/\/ Only the functioning M2\.4B foundation boundaries[\s\S]*?(?=export const handler)/,
          '',
        );
    hashes[file] = createHash('sha256').update(source).digest('hex');
  }
  const index = await read('src/index.js');
  const services = [
    'src/decisions/service.mjs',
    'src/work-links/service.mjs',
    'src/impact-assessment/service.mjs',
    'src/export/service.mjs',
  ];
  const requestFields = {};
  const codes = new Set(['INTERNAL_ERROR']);
  for (const file of [
    ...services,
    'src/decisions/validation.mjs',
    'src/work-links/validation.mjs',
    'src/decisions/forge-repository.mjs',
    'src/decisions/repository.mjs',
    'src/decisions/in-memory-repository.mjs',
    'src/decisions/project-authorizer.mjs',
    'src/work-links/evidence.mjs',
    'src/work-links/jira-work-item-provider.mjs',
  ]) {
    const source = await read(file);
    for (const match of source.matchAll(/new DecisionError\(\s*'([A-Z_]+)'/g)) codes.add(match[1]);
    if (services.includes(file))
      requestFields[file] = [
        ...source.matchAll(/rejectUnknownFields\((input|patch),\s*\[([\s\S]*?)\]\)/g),
      ].map(([, argument, fields]) => ({
        argument,
        fields: [...fields.matchAll(/'([^']+)'/g)].map(([, field]) => field),
      }));
  }
  const provider = await read('src/work-links/jira-work-item-provider.mjs');
  return {
    hashes,
    resolvers: [...index.matchAll(/resolver.define\('([^']+)'/g)]
      .map(([, name]) => name)
      .filter(
        (name) =>
          ![
            'updateDecisionCommitment',
            'actOnDecisionCommitment',
            'manageCommitmentParticipation',
            'createDecisionCommitment',
            'listDecisionCommitments',
            'listMyCommitments',
            'getDecisionCommitment',
            'listCommitmentAudit',
            'listCommitmentParticipants',
          ].includes(name),
      )
      .sort(),
    requestFields,
    publicErrorCodes: [...codes].sort(),
    relationshipPage: Number(provider.match(/MAX_RELATIONSHIPS_PER_PAGE = (\d+)/)[1]),
    relationshipDiscovery: Number(provider.match(/MAX_DISCOVERED_RELATIONSHIPS = (\d+)/)[1]),
  };
}
