import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const buildHtml = await readFile(new URL('../build/index.html', import.meta.url), 'utf8');
const assetReferences = [...buildHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map(
  ([, reference]) => reference,
);

assert.ok(assetReferences.length > 0, 'The production HTML must reference built assets.');
assert.ok(
  assetReferences.every((reference) => reference.startsWith('./assets/')),
  `Forge Custom UI assets must be relative; found: ${assetReferences.join(', ')}`,
);

console.log(`Verified ${assetReferences.length} relative Forge Custom UI asset references.`);
