import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

test('release identity ignores macOS metadata but detects source changes', () => {
  const root = mkdtempSync(join(tmpdir(), 'impactledger-stamp-'));
  try {
    for (const path of ['src', 'scripts', 'static/hello-world/src', 'static/hello-world/scripts'])
      cpSync(path, join(root, path), { recursive: true });
    for (const path of [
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
    ]) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      cpSync(path, join(root, path));
    }
    const stamp = () =>
      execFileSync(process.execPath, ['scripts/stamp-admission-release.mjs'], {
        cwd: root,
        encoding: 'utf8',
      }).trim();
    const baseline = stamp();
    writeFileSync(join(root, 'src/admission/.DS_Store'), 'metadata');
    assert.equal(stamp(), baseline);
    const file = join(root, 'src/admission/hosted-records.mjs');
    writeFileSync(file, readFileSync(file, 'utf8') + '\n// changed\n');
    assert.notEqual(stamp(), baseline);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
