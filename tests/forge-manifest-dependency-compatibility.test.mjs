import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { PackageValidator } from '@forge/manifest';

const require = createRequire(import.meta.url);
const manifestEntryPoint = require.resolve('@forge/manifest');
const manifestRequire = createRequire(manifestEntryPoint);

async function readResolvedPackageVersion(packageName) {
  // Resolve from @forge/manifest rather than from the application root. This proves that the
  // package used by Forge's validator is the patched package selected by npm's override.
  const packagePath = manifestRequire.resolve(`${packageName}/package.json`);
  const packageJson = JSON.parse(await readFile(packagePath, 'utf8'));
  return packageJson.version;
}

test('Forge Manifest uses the reviewed patched glob dependency chain', async () => {
  assert.equal(await readResolvedPackageVersion('glob'), '14.0.6');
  assert.equal(await readResolvedPackageVersion('minimatch'), '11.0.10');
});

test('patched glob preserves Forge package extra-file validation', async (context) => {
  const fixtureDirectory = await mkdtemp(join(tmpdir(), 'impactledger-forge-manifest-'));
  context.after(async () => rm(fixtureDirectory, { recursive: true, force: true }));

  const fixturePath = join(fixtureDirectory, 'included.txt');
  await writeFile(fixturePath, 'ImpactLedger Forge manifest compatibility fixture.');

  const validator = new PackageValidator();
  const validResult = await validator.validate({
    typedContent: {
      app: {
        package: {
          extraFiles: [join(fixtureDirectory, '*.txt')],
        },
      },
    },
  });
  assert.equal(validResult.success, true);
  assert.deepEqual(validResult.errors, []);

  const missingResult = await validator.validate({
    typedContent: {
      app: {
        package: {
          extraFiles: [join(fixtureDirectory, 'missing', '*.txt')],
        },
      },
    },
  });
  assert.equal(missingResult.success, false);
  assert.equal(missingResult.errors.length, 1);
});
