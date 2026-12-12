import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('checkpoint A inventory maps all 60 approved scenarios without altering classifications', async () => {
  const root = new URL('../', import.meta.url);
  const inventory = JSON.parse(
    await readFile(new URL('tests/fixtures/m2.3b.16-inventory.json', root), 'utf8'),
  );
  const matrix = await readFile(
    new URL('docs/archive/testing/M2.3B.16-failure-test-matrix.md', root),
    'utf8',
  );
  const approved = matrix
    .split('\n')
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter((cells) => /^[JISEF]\d+$/.test(cells[0] ?? ''));
  assert.equal(inventory.length, 60);
  assert.equal(new Set(inventory.map((row) => row.id)).size, 60);
  assert.deepEqual(
    inventory.map((row) => [
      row.id,
      row.scenario,
      row.expected,
      row.approvedClassification,
      row.checkpoint,
    ]),
    approved,
  );
  for (const row of inventory) {
    assert.ok(['covered', 'fixture-ready'].includes(row.coverage));
    assert.ok(row.boundary && row.missing && row.fixture);
    for (const reference of row.supportingTests) {
      const source = await readFile(new URL(reference.testFile, root), 'utf8');
      assert.ok(source.includes(`'${reference.testName}'`), `${row.id} supporting test must exist`);
    }
    const source = await readFile(new URL(row.testFile, root), 'utf8');
    assert.ok(source.includes(`'${row.testName}'`), `${row.id} test reference must exist`);
  }
});
