import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const frontend = resolve(root, 'static/hello-world');
const npmCli = process.env.npm_execpath;

assert.equal(
  process.versions.node.split('.')[0],
  '24',
  'Release verification requires Node.js 24.',
);
assert.ok(npmCli, 'Run this verifier through `npm run verify:release`.');

function run(command, args, { cwd = root, capture = false } = {}) {
  console.log(`\n[release] ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd,
    encoding: capture ? 'utf8' : undefined,
    stdio: capture ? 'pipe' : 'inherit',
  });
  if (result.error) throw result.error;
  return result;
}

function requireSuccess(command, args, options) {
  const result = run(command, args, options);
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(' ')} failed with status ${result.status}.`,
  );
}

function npm(args, cwd = root) {
  requireSuccess(process.execPath, [npmCli, ...args], { cwd });
}

function audit(args, cwd, expected) {
  // Keep npm's human-readable advisory chain visible, even when the finding is an accepted release
  // blocker. The JSON pass then makes the exception exact: any new count or severity fails closed.
  const human = run(process.execPath, [npmCli, 'audit', ...args], { cwd });
  const machine = run(process.execPath, [npmCli, 'audit', ...args, '--json'], {
    cwd,
    capture: true,
  });
  let report;
  try {
    report = JSON.parse(machine.stdout);
  } catch {
    process.stdout.write(machine.stdout ?? '');
    process.stderr.write(machine.stderr ?? '');
    throw new Error('npm audit did not return valid JSON.');
  }
  const actual = report.metadata?.vulnerabilities;
  assert.deepEqual(actual, expected, `Unexpected npm audit result in ${cwd}.`);
  const expectedStatus = expected.total === 0 ? 0 : 1;
  assert.equal(human.status, expectedStatus, 'Unexpected human-readable npm audit exit status.');
  assert.equal(
    machine.status,
    expectedStatus,
    'Unexpected machine-readable npm audit exit status.',
  );
}

const npmVersionResult = run(process.execPath, [npmCli, '--version'], { capture: true });
assert.equal(npmVersionResult.status, 0, 'Unable to determine npm version.');
const npmVersion = npmVersionResult.stdout.trim();
assert.equal(npmVersion.split('.')[0], '11', 'Release verification requires npm 11.');
console.log(`[release] Runtime: Node.js ${process.versions.node}; npm ${npmVersion}`);

npm(['ci']);
npm(['ci'], frontend);
npm(['run', 'format:check']);
npm(['run', 'lint']);
npm(['test']);
npm(['run', 'lint'], frontend);
npm(['run', 'typecheck'], frontend);
npm(['test'], frontend);
npm(['run', 'build'], frontend);
requireSuccess(process.execPath, [resolve(root, 'scripts/verify-release-config.mjs')]);

const cleanAudit = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
const knownFrontendAudit = { info: 0, low: 0, moderate: 0, high: 5, critical: 0, total: 5 };
audit(['--omit=dev'], root, cleanAudit);
audit([], frontend, knownFrontendAudit);
audit(['--omit=dev'], frontend, knownFrontendAudit);

const forgeCli = resolve(
  dirname(process.execPath),
  '../lib/node_modules/@forge/cli/out/bin/cli.js',
);
assert.ok(existsSync(forgeCli), `Forge CLI was not found for Node.js 24 at ${forgeCli}.`);
const forgeLint = run(process.execPath, [forgeCli, 'lint'], { capture: true });
process.stdout.write(forgeLint.stdout ?? '');
process.stderr.write(forgeLint.stderr ?? '');
if (forgeLint.status !== 0) {
  const output = `${forgeLint.stdout ?? ''}\n${forgeLint.stderr ?? ''}`;
  const knownApprovalOnly =
    output.includes('MAJOR_VERSION_RULE') &&
    output.includes('0 errors') &&
    output.includes('0 warnings') &&
    output.includes('1 approval');
  assert.ok(knownApprovalOnly, 'Forge lint failed with an unreviewed finding.');
  console.warn(
    '[release] Accepted blocker: the existing MAJOR_VERSION_RULE approval remains open.',
  );
}

console.log(
  '\n[release] Local release verification passed with documented blockers still visible.',
);
