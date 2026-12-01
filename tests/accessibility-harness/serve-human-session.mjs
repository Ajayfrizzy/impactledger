// Serve only a verified fictional static build. This records no human PASS or accessibility result.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const evidenceFile = process.argv[2];
assert.ok(evidenceFile, 'Pass the isolation.json printed by verify-isolation-post-merge.mjs');
const evidence = JSON.parse(await readFile(evidenceFile, 'utf8'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(evidence.status, 'PASS');
assert.equal(evidence.procedure, 'R-G01.K-post-merge-v1');
assert.equal(evidence.baseline, '1f509e291f12a341d67b5fc0317059399a91ea3e');
assert.equal(evidence.tree, '146a8d03ea69b1fb9e6638e598f081fa09043fcc');
const git = (...args) => execFileSync('git', args, { cwd: root }).toString().trim();
assert.equal(git('rev-parse', 'HEAD'), evidence.baseline);
assert.equal(git('diff', '--name-only', 'HEAD'), '', 'Tracked source changed: reverify');
assert.equal(git('diff', '--cached', '--name-only'), '', 'Index must remain empty');
for (const [file, digest] of Object.entries(evidence.fixtureHashes)) {
  assert.equal(hash(await readFile(path.join(root, 'tests/accessibility-harness', file))), digest);
}
const directory = await realpath(path.join(evidence.workspace, 'harness/harness-build'));
const files = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
  .sort();
assert.deepEqual(files, Object.keys(evidence.harnessArtifacts).sort(), 'Unexpected build files');
// Keep verified bytes in memory so later filesystem edits cannot change the served session.
const content = new Map();
for (const file of files) {
  const bytes = await readFile(path.join(directory, file));
  assert.equal(hash(bytes), evidence.harnessArtifacts[file], `Changed harness asset: ${file}`);
  content.set('/' + file, bytes);
}
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  // Static production-style assets need no HMR or provider connections. This is page CSP,
  // not a claim about browser background traffic, other tabs or Forge-hosted containment.
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
  );
  const route = request.url === '/' ? '/index.html' : request.url;
  const bytes = content.get(route);
  if (request.method !== 'GET' || !bytes) {
    response.writeHead(request.method === 'GET' ? 404 : 405);
    response.end();
    return;
  }
  response.setHeader('Content-Type', types[path.extname(route)] ?? 'application/octet-stream');
  response.end(bytes);
});
server.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
server.listen(5173, '127.0.0.1', () => {
  console.log(
    JSON.stringify({
      origin: 'http://127.0.0.1:5173/',
      applicationCommit: evidence.baseline,
      tree: evidence.tree,
      harnessIdentity: evidence.harnessIdentity,
      isolationEvidenceSHA256: hash(JSON.stringify(evidence)),
      mode: 'Fictional static harness; no human checks executed by this server',
    }),
  );
});
process.on('SIGINT', () => server.close());
process.on('SIGTERM', () => server.close());
