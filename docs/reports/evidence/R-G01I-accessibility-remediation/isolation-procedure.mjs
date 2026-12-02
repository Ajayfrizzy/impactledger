import {mkdtemp,cp,readFile,writeFile,mkdir,readdir,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';import path from 'node:path';
import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=process.cwd(), git=(...a)=>execFileSync('git',a,{cwd:root}).toString().trim();
assert.equal(git('rev-parse','HEAD'),'c032c15b12ef93d71525612338d4b996b142c2b3');
assert.equal(git('rev-parse','HEAD^{tree}'),'05aed2db742bc81fbc3b30a902c0829c9aeb19b1');
const approved=['static/hello-world/src/App.test.tsx','static/hello-world/src/App.tsx','static/hello-world/src/styles.css'];
assert.deepEqual(git('diff','--name-only','HEAD').split('\n').sort(),approved.slice().sort());
assert.equal(git('diff','--cached','--name-only'),'');
const hash=b=>createHash('sha256').update(b).digest('hex');
const before=JSON.parse(await readFile('/tmp/rg01i-before.json'));
for(const [f,h]of Object.entries(before))if(!approved.includes(f))assert.equal(hash(await readFile(f)),h,f);
const oldWorkspace=await realpath((await readFile('/tmp/rg01i-isolation-before.log','utf8')).trim());
const reuse=process.argv[2];
const workspace=await realpath(reuse||await mkdtemp(path.join(tmpdir(),'rg01i-isolation-')));console.log('Workspace:',workspace);
const graphScript=await readFile(path.join(oldWorkspace,'production/diagnostic.mjs'),'utf8');
const inventory=async dir=>Object.fromEntries(await Promise.all((await readdir(dir,{recursive:true,withFileTypes:true})).filter(f=>f.isFile()).map(async f=>{const p=path.join(f.parentPath,f.name);return[path.relative(dir,p),hash(await readFile(p))];})));
if(!reuse)for(const name of ['production','repeat','harness']){
 const target=path.join(workspace,name);console.log('Copy/build:',name);await cp(path.join(root,'static/hello-world'),target,{recursive:true});
 if(name==='harness'){
  await cp(path.join(root,'tests/accessibility-harness'),target,{recursive:true});
  await cp(path.join(root,'static/hello-world/src'),path.join(target,'app'),{recursive:true});
 }
 await writeFile(path.join(target,'diagnostic.mjs'),graphScript);
 execFileSync(process.execPath,['diagnostic.mjs'],{cwd:target,stdio:'pipe'});
}
const a=await inventory(path.join(workspace,'production/build')), b=await inventory(path.join(workspace,'repeat/build'));
assert.deepEqual(a,b,'Current production builds must reproduce');
const old=JSON.parse(await readFile(path.join(oldWorkspace,'baseline/graph.json')));
const candidate=JSON.parse(await readFile(path.join(workspace,'production/graph.json')));
const harness=JSON.parse(await readFile(path.join(workspace,'harness/graph.json')));
function normalized(graph,dir){return graph.modules.map(m=>m.id.replaceAll(dir,'<root>')).sort();}
assert.deepEqual(normalized(old,path.join(oldWorkspace,'baseline')),normalized(candidate,path.join(workspace,'production')),'No runtime module inventory additions');
const changedModules=[], virtualModules=[];
for(const module of candidate.modules){
 const currentPath=module.id.split('?')[0];
 if(!path.isAbsolute(currentPath)){virtualModules.push(module.id);continue;}
 const priorPath=currentPath.replace(path.join(workspace,'production'),path.join(oldWorkspace,'baseline'));
 try {const [a,b]=await Promise.all([readFile(currentPath),readFile(priorPath)]);if(hash(a)!==hash(b))changedModules.push(path.relative(path.join(workspace,'production'),currentPath));}
 catch(e){if(e.code!=='ENOENT')throw e;}
}
assert.deepEqual(changedModules.sort(),['src/App.tsx','src/styles.css']);
for(const graph of [old,candidate,harness])assert.ok(graph.modules.length&&graph.chunks.length&&graph.chunks.every(c=>c.modules.length),'Complete module/chunk graph');
for(const name of ['production','repeat']){
 const graph=JSON.parse(await readFile(path.join(workspace,name,'graph.json'))),ids=graph.modules.map(m=>m.id);
 assert.ok(ids.some(id=>id.includes('/node_modules/@forge/bridge/')));
 assert.ok(ids.some(id=>id.endsWith('/src/main.tsx')));
 assert.ok(!ids.some(id=>/accessibility-harness|\/app\/App.tsx|\/bridge.ts|\/controller.ts|\/scenarios.ts/.test(id)));
 assert.ok(graph.chunks.every(c=>c.modules.every(id=>!id.includes('accessibility-harness'))));
}
const hi=harness.modules.map(m=>m.id);
assert.ok(hi.some(id=>id.endsWith('/app/App.tsx'))&&hi.some(id=>id.endsWith('/bridge.ts')));
assert.ok(!hi.some(id=>/\/node_modules\/@forge\/(bridge|api|kvs)\/|\/src\/admission\//.test(id)));
for(const f of ['App.tsx','styles.css'])assert.equal(hash(await readFile(path.join(root,'static/hello-world/src',f))),hash(await readFile(path.join(workspace,'harness/app',f))));
const oldAssets=await inventory(path.join(oldWorkspace,'baseline/build'));
const diffs={removed:Object.keys(oldAssets).filter(f=>!(f in a)),added:Object.keys(a).filter(f=>!(f in oldAssets)),modified:Object.keys(a).filter(f=>f in oldAssets&&a[f]!==oldAssets[f]),unchanged:Object.keys(a).filter(f=>a[f]===oldAssets[f])};
assert.deepEqual(diffs.modified,['index.html']);assert.equal(diffs.added.length,3);assert.equal(diffs.removed.length,3);
assert.equal(diffs.unchanged.length,0);
const oldMain=Object.keys(oldAssets).find(f=>/assets\/index-.*\.js$/.test(f));
const newMain=Object.keys(a).find(f=>/assets\/index-.*\.js$/.test(f));
const oldCss=Object.keys(oldAssets).find(f=>f.endsWith('.css')),newCss=Object.keys(a).find(f=>f.endsWith('.css'));
const oldFrame=Object.keys(oldAssets).find(f=>f.includes('iframe-resizer')),newFrame=Object.keys(a).find(f=>f.includes('iframe-resizer'));
const readOld=f=>readFile(path.join(oldWorkspace,'baseline/build',f),'utf8');
const readNew=f=>readFile(path.join(workspace,'production/build',f),'utf8');
assert.equal((await readOld('index.html')).replace(oldMain,newMain).replace(oldCss,newCss),await readNew('index.html'),'HTML only updates reviewed asset references');
assert.equal((await readOld(oldFrame)).replace(path.basename(oldMain),path.basename(newMain)),await readNew(newFrame),'Iframe chunk only updates entry import name');
assert.equal((await readOld(oldCss)).replace('outline:3px solid #85b8ff','outline:3px solid #0c66e4').replace('.detail-column{min-height:', '.detail-column{min-width:0;min-height:'),await readNew(newCss),'CSS output contains exactly the two reviewed rule changes');
for(const f of ['src/App.tsx','src/App.test.tsx','src/styles.css'])assert.equal(hash(await readFile(path.join(root,'static/hello-world',f))),hash(await readFile(path.join(workspace,'production',f))));
const sourceHashes=Object.fromEntries(await Promise.all(approved.map(async f=>[f,hash(await readFile(f))])));
await writeFile(path.join(workspace,'isolation.json'),JSON.stringify({status:'PASS',baselineCommit:git('rev-parse','HEAD'),baselineTree:git('rev-parse','HEAD^{tree}'),workspace,oldWorkspace,sourceHashes,changedModules,virtualModules,oldAssets,currentAssets:a,assetDifferences:diffs,productionModules:candidate.modules.length,harnessModules:harness.modules.length},null,2));
console.log('PASS:',path.join(workspace,'isolation.json'));
