import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const hash = (data) => createHash('sha256').update(data).digest('hex');
const excluded = new Set(['src/admission/authorization.mjs', 'src/admission/release-identity.mjs']);
async function tree(folder) {
  let files = [];
  for (const e of await readdir(folder, { withFileTypes: true })) {
    const path = folder + '/' + e.name;
    if (e.isDirectory()) files.push(...(await tree(path)));
    else if (
      !excluded.has(path) &&
      e.name !== '.DS_Store' &&
      !e.name.includes('.test.') &&
      !e.name.includes('.fixture.') &&
      !e.name.endsWith('-fixture.ts')
    )
      files.push(path);
  }
  return files;
}
const paths = [
  ...(await tree('src')),
  ...(await tree('static/hello-world/src')),
  ...(await tree('scripts')),
  ...(await tree('static/hello-world/scripts')),
  'manifest.yml',
  'package.json',
  'package-lock.json',
  'static/hello-world/package.json',
  'static/hello-world/package-lock.json',
  'static/hello-world/vite.config.ts',
  'static/hello-world/index.html',
  'static/hello-world/eslint.config.js',
  'static/hello-world/tsconfig.json',
  'static/hello-world/tsconfig.app.json',
  'static/hello-world/tsconfig.node.json',
  '.github/workflows/ci.yml',
  '.prettierignore',
  '.prettierrc.json',
  'eslint.config.mjs',
];
const inputs = [];
for (const path of paths.sort()) inputs.push({ path, sha256: hash(await readFile(path)) });
const digest = hash(JSON.stringify(inputs));
if (process.argv.includes('--check')) {
  const stamp = await readFile('src/admission/release-identity.mjs', 'utf8');
  if (!stamp.includes(`RELEASE_IDENTITY = '${digest}'`))
    throw Error('Stale admission release identity');
  console.log('Verified admission release identity ' + digest);
} else {
  await writeFile(
    'src/admission/release-identity.mjs',
    `// Generated from canonical release inputs; never an authorization or financial approval.\nexport const RELEASE_IDENTITY = '${digest}';\n`,
  );
  await mkdir('docs/archive/reports/evidence/post-submission-documentation', { recursive: true });
  await writeFile(
    'docs/archive/reports/evidence/post-submission-documentation/release-input-inventory.json',
    JSON.stringify(
      {
        algorithm: 'SHA256(UTF8(JSON.stringify(sorted [{path,sha256}])))',
        excluded: [...excluded],
        nonInputs: [
          'tests',
          '*.test.*',
          '*.fixture.*',
          '*-fixture.ts',
          'docs',
          'build outputs',
          'dependencies',
          '.DS_Store',
          '.git',
        ],
        releaseDigest: digest,
        inputs,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(digest);
}
