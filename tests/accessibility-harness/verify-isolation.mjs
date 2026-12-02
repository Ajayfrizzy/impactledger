import { mkdtemp, cp, readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root = process.cwd();
const baseline = 'c032c15b12ef93d71525612338d4b996b142c2b3';
const git = (...args) => execFileSync('git', args, { cwd: root });
if (
  git('rev-parse', 'HEAD').toString().trim() !== baseline ||
  git('rev-parse', `${baseline}^{tree}`).toString().trim() !==
    '05aed2db742bc81fbc3b30a902c0829c9aeb19b1'
)
  throw Error('Baseline mismatch');
if (
  git(
    'diff',
    '--name-only',
    baseline,
    '--',
    'static/hello-world',
    'src',
    'manifest.yml',
    'package.json',
    'package-lock.json',
  ).length
)
  throw Error('Production drift');
const workspace = await mkdtemp(path.join(tmpdir(), 'impactledger-harness-'));
const hash = (value) => createHash('sha256').update(value).digest('hex');
const inventory = async (dir) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(dir, { recursive: true, withFileTypes: true }))
        .filter((x) => x.isFile())
        .map(async (x) => {
          const f = path.join(x.parentPath, x.name);
          return [path.relative(dir, f), hash(await readFile(f))];
        }),
    ),
  );
const graphScript = `import {build} from './node_modules/vite/dist/node/index.js';import fs from 'node:fs';const modules=[],chunks=[];await build({configFile:'./vite.config.ts',plugins:[{name:'isolation-recorder',moduleParsed(m){modules.push({id:m.id,imports:m.importedIds,dynamic:m.dynamicallyImportedIds})},generateBundle(_,b){for(const [file,c]of Object.entries(b))if(c.type==='chunk')chunks.push({file,modules:Object.keys(c.modules),imports:c.imports,dynamic:c.dynamicImports})}}]});fs.writeFileSync('graph.json',JSON.stringify({modules,chunks}));`;
for (const name of ['baseline', 'production', 'harness']) {
  const target = path.join(workspace, name);
  await mkdir(target);
  await cp(path.join(root, 'static/hello-world'), target, { recursive: true });
  if (name === 'baseline') {
    const archive = path.join(workspace, 'baseline.tar');
    await writeFile(archive, git('archive', baseline, 'static/hello-world'));
    const extracted = path.join(workspace, 'immutable');
    await mkdir(extracted);
    execFileSync('tar', ['-xf', archive, '-C', extracted]);
    await cp(path.join(extracted, 'static/hello-world'), target, { recursive: true });
  }
  if (name === 'harness') {
    await cp(path.join(root, 'tests/accessibility-harness'), target, { recursive: true });
    await cp(path.join(root, 'static/hello-world/src'), path.join(target, 'app'), {
      recursive: true,
    });
  }
  await writeFile(path.join(target, 'diagnostic.mjs'), graphScript);
  execFileSync(process.execPath, ['diagnostic.mjs'], { cwd: target, stdio: 'pipe' });
  const graph = JSON.parse(await readFile(path.join(target, 'graph.json')));
  if (!graph.modules.length || !graph.chunks.length || graph.chunks.some((c) => !c.modules.length))
    throw Error('Incomplete graph');
  const ids = graph.modules.map((m) => m.id);
  if (name === 'harness' && !ids.some((id) => id.endsWith('/main.tsx')))
    throw Error('Wrong harness entry');
  if (name !== 'harness' && !ids.some((id) => id.endsWith('/src/main.tsx')))
    throw Error('Wrong production entry');
  if (name !== 'harness') {
    if (ids.some((id) => /accessibility-harness|scenarios\.ts|controller\.ts/.test(id)))
      throw Error('Harness leaked');
    if (!ids.some((id) => id.includes('/node_modules/@forge/bridge/')))
      throw Error('Production bridge missing');
  } else {
    if (
      !ids.some((id) => id.endsWith('/bridge.ts')) ||
      !ids.some((id) => id.endsWith('/app/App.tsx')) ||
      ids.some((id) => id.includes('/node_modules/@forge/bridge/'))
    )
      throw Error('Harness graph wrong');
  }
}
const a = await inventory(path.join(workspace, 'baseline/build'));
const b = await inventory(path.join(workspace, 'production/build'));
if (JSON.stringify(a) !== JSON.stringify(b)) throw Error('Production artifact drift');
await writeFile(
  path.join(workspace, 'isolation.json'),
  JSON.stringify({ workspace, artifacts: a, status: 'PASS' }, null, 2),
);
console.log(workspace);
