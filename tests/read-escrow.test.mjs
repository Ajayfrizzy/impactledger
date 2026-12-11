import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadEscrow } from '../src/admission/read-escrow.mjs';

const size = { sdkRequests: 1, readUnits: 2, readBytes: 12 };
test('refuses an exhausted budget before invoking the SDK callback', async () => {
  const budget = createReadEscrow(size);
  let invoked = 0;
  await budget.dispatch(size, () => ++invoked);
  await assert.rejects(budget.dispatch(size, () => ++invoked));
  assert.equal(invoked, 1);
});
test('concurrent operations cannot spend the same local allowance', async () => {
  const budget = createReadEscrow(size);
  let complete;
  const first = budget.dispatch(
    size,
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await assert.rejects(budget.dispatch(size, () => 'unreachable'));
  complete('finished');
  assert.equal(await first, 'finished');
});
test('failed and ambiguous reads do not refund their bound', async () => {
  const budget = createReadEscrow(size);
  await assert.rejects(
    budget.dispatch(size, () => {
      throw Error('unknown outcome');
    }),
  );
  assert.deepEqual(budget.remaining(), { sdkRequests: 0, readUnits: 0, readBytes: 0 });
});
test('rejects invalid bounds and snapshots do not change the budget', async () => {
  const budget = createReadEscrow(size);
  budget.remaining().readBytes = 1000;
  await assert.rejects(budget.dispatch({ ...size, readBytes: 13 }, () => 'unreachable'));
  await assert.rejects(budget.dispatch({ ...size, readBytes: 0 }, () => 'unreachable'));
});
