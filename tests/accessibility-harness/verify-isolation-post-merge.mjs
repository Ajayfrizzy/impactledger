// R-G01.K: a separate, exact-source procedure; never changes the historical G.5 verifier.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
const baseline = '1f509e291f12a341d67b5fc0317059399a91ea3e';
const tree = '146a8d03ea69b1fb9e6638e598f081fa09043fcc';
const git = (...args) => execFileSync('git', args, { cwd: root }).toString().trim();
const hash = (value) => createHash('sha256').update(value).digest('hex');
assert.equal(git('rev-parse', 'HEAD'), baseline, 'Unapproved HEAD');
assert.equal(git('rev-parse', 'HEAD^{tree}'), tree, 'Unapproved tree');
assert.equal(git('diff', '--name-only', 'HEAD'), '', 'Tracked changes are not approved');
assert.equal(git('diff', '--cached', '--name-only'), '', 'Index must be empty');
assert.equal(process.versions.node.split('.')[0], '24', 'Use the reviewed Node 24 toolchain');
assert.equal(
  git(
    'ls-files',
    '--others',
    '--exclude-standard',
    '--',
    'src',
    'scripts',
    'static/hello-world',
    '.github',
  ),
  '',
  'Unexpected untracked production input',
);

const frontend = path.join(root, 'static/hello-world');
const dependencies = await realpath(path.join(frontend, 'node_modules'));
const bridgeRoot = await realpath(path.join(dependencies, '@forge/bridge'));
const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'rg01k-isolation-')));
const inventory = async (directory) => {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [path.relative(directory, file), hash(await readFile(file))]),
    ),
  );
};
const runtimeFiles = [
  'index.html',
  'main.tsx',
  'vite.config.ts',
  'bridge.ts',
  'scenarios.ts',
  'controller.ts',
  'validation.ts',
];
const fixtureHashes = Object.fromEntries(
  await Promise.all(
    [...runtimeFiles, 'contract-check.mjs', 'browser-check.mjs', 'verify-isolation.mjs'].map(
      async (file) => [
        file,
        hash(await readFile(path.join(root, 'tests/accessibility-harness', file))),
      ],
    ),
  ),
);

// Only generated outputs and installed dependencies are omitted. An ignored .env or other extra
// build input remains visible and fails the source inventory comparison, rather than being hidden.
await cp(frontend, path.join(workspace, 'production'), {
  recursive: true,
  filter: (source) => {
    const relative = path.relative(frontend, source);
    return (
      !relative.split(path.sep).some((part) => ['node_modules', 'build'].includes(part)) &&
      !relative.endsWith('.tsbuildinfo')
    );
  },
});
const immutable = path.join(workspace, 'immutable');
await mkdir(immutable);
const archive = path.join(workspace, 'baseline.tar');
await writeFile(
  archive,
  execFileSync('git', ['archive', baseline, 'static/hello-world'], { cwd: root }),
);
execFileSync('tar', ['-xf', archive, '-C', immutable]);
await cp(path.join(immutable, 'static/hello-world'), path.join(workspace, 'baseline'), {
  recursive: true,
});
const sourceInputs = await inventory(path.join(workspace, 'baseline'));
assert.deepEqual(
  await inventory(path.join(workspace, 'production')),
  sourceInputs,
  'Current frontend inputs differ from the immutable approved archive',
);
await cp(path.join(workspace, 'production'), path.join(workspace, 'harness'), { recursive: true });
await cp(path.join(frontend, 'src'), path.join(workspace, 'harness/app'), { recursive: true });
assert.deepEqual(
  await inventory(path.join(workspace, 'harness/app')),
  await inventory(path.join(workspace, 'baseline/src')),
  'Harness does not use the exact approved UI',
);
for (const file of runtimeFiles) {
  await cp(
    path.join(root, 'tests/accessibility-harness', file),
    path.join(workspace, 'harness', file),
  );
}

const observer = `import {build} from './node_modules/vite/dist/node/index.js';
import fs from 'node:fs';
const modules=[],chunks=[];
await build({configFile:'./vite.config.ts',plugins:[{name:'rg01k-observer',
moduleParsed(m){modules.push({id:m.id,imports:m.importedIds,dynamic:m.dynamicallyImportedIds});},
generateBundle(_,bundle){for(const [file,c]of Object.entries(bundle))if(c.type==='chunk')
chunks.push({file,modules:Object.keys(c.modules),imports:c.imports,dynamic:c.dynamicImports});}}]});
fs.writeFileSync('graph.json',JSON.stringify({modules,chunks},null,2));`;
const graphs = {};
const normalize = (id, target) =>
  id.replaceAll(dependencies, '[DEPENDENCIES]').replaceAll(target, '[FRONTEND]');
for (const name of ['baseline', 'production', 'harness']) {
  const target = path.join(workspace, name);
  // All builds resolve the same installed dependencies; production UI source is copied, not linked.
  await symlink(dependencies, path.join(target, 'node_modules'), 'dir');
  await writeFile(path.join(target, 'record-graph.mjs'), observer);
  const output = execFileSync(process.execPath, ['record-graph.mjs'], {
    cwd: target,
    encoding: 'utf8',
  });
  await writeFile(path.join(target, 'build-log.txt'), output);
  const graph = JSON.parse(await readFile(path.join(target, 'graph.json'), 'utf8'));
  assert.ok(graph.modules.length && graph.chunks.length, 'Missing module/chunk evidence');
  assert.ok(
    graph.chunks.every((chunk) => chunk.modules.length),
    'Empty chunk evidence',
  );
  const ids = [
    ...graph.modules.map((module) => module.id),
    ...graph.chunks.flatMap((c) => c.modules),
  ];
  const isHarness = name === 'harness';
  assert.ok(ids.includes(path.join(target, isHarness ? 'main.tsx' : 'src/main.tsx')));
  assert.equal(
    ids.some((id) => id.startsWith(bridgeRoot + path.sep)),
    !isHarness,
    'Incorrect Forge bridge resolution',
  );
  if (isHarness) {
    assert.ok(ids.includes(path.join(target, 'bridge.ts')), 'Fictional adapter missing');
    assert.ok(ids.includes(path.join(target, 'scenarios.ts')), 'Fictional scenarios missing');
    assert.ok(ids.includes(path.join(target, 'app/App.tsx')), 'Copied real App missing');
    for (const id of ids) {
      assert.ok(
        !/node_modules\/@forge\/(api|kvs|resolver)\//.test(id),
        'Backend dependency in harness',
      );
      if (id.startsWith('\0')) continue;
      assert.ok(
        id.startsWith(target + path.sep) || id.startsWith(dependencies + path.sep),
        `Unexpected harness import: ${id}`,
      );
    }
  } else {
    assert.ok(
      !ids.some((id) => /accessibility-harness|\/(bridge|controller|scenarios)\.ts$/.test(id)),
      'Harness-only code in production',
    );
  }
  const normalized = {
    modules: await Promise.all(
      graph.modules.map(async (module) => ({
        id: normalize(module.id, target),
        imports: module.imports.map((id) => normalize(id, target)).sort(),
        dynamic: module.dynamic.map((id) => normalize(id, target)).sort(),
        // Virtual modules have no physical file; their presence/edges remain part of the comparison.
        sourceHash: module.id.startsWith('\0')
          ? null
          : hash(await readFile(module.id.split('?')[0])),
      })),
    ),
    chunks: graph.chunks.map((chunk) => ({
      ...chunk,
      modules: chunk.modules.map((id) => normalize(id, target)).sort(),
    })),
  };
  normalized.modules.sort((a, b) => a.id.localeCompare(b.id));
  normalized.chunks.sort((a, b) => a.file.localeCompare(b.file));
  graphs[name] = normalized;
  await writeFile(path.join(target, 'normalized-graph.json'), JSON.stringify(normalized, null, 2));
}
assert.deepEqual(
  graphs.production,
  graphs.baseline,
  'Unexpected production module/edge/source drift',
);
const artifacts = await inventory(path.join(workspace, 'baseline/build'));
assert.deepEqual(
  await inventory(path.join(workspace, 'production/build')),
  artifacts,
  'Unexpected production artifact drift',
);
assert.equal(git('diff', '--name-only', 'HEAD'), '', 'Tracked input changed during verification');
for (const [file, digest] of Object.entries(fixtureHashes)) {
  assert.equal(hash(await readFile(path.join(root, 'tests/accessibility-harness', file))), digest);
}
const result = {
  procedure: 'R-G01.K-post-merge-v1',
  status: 'PASS',
  verifiedAt: new Date().toISOString(),
  baseline,
  tree,
  node: process.version,
  workspace,
  dependencies: 'Same existing physical node_modules for all three builds; no install',
  sourceInputs,
  fixtureHashes,
  harnessIdentity: hash(JSON.stringify(fixtureHashes)),
  verifierHash: hash(await readFile(fileURLToPath(import.meta.url))),
  artifacts,
  harnessArtifacts: await inventory(path.join(workspace, 'harness/harness-build')),
  graphs: Object.fromEntries(
    Object.entries(graphs).map(([name, graph]) => [
      name,
      {
        modules: graph.modules.length,
        chunks: graph.chunks.length,
        sha256: hash(JSON.stringify(graph)),
      },
    ]),
  ),
  limitations: [
    'Installed dependency authenticity and complete browser-wide network isolation are not established.',
    'Fictional fixtures do not establish backend authorization, lifecycle or persistence security.',
    'No human keyboard, screen-reader, zoom or hosted accessibility evidence is generated.',
  ],
};
await writeFile(path.join(workspace, 'isolation.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
