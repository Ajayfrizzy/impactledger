import { afterEach, expect, test, vi } from 'vitest';
import { invoke } from './bridge';
import {
  startViewerObservation,
  finishViewerObservation,
  closeViewerSession,
} from './shell/viewer-session';
const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@forge/bridge', () => ({ invoke: mock.invoke }));
afterEach(() => {
  closeViewerSession();
  mock.invoke.mockReset();
});
test('viewer-scoped queue serializes foreground requests and rejects stale queued dispatch', async () => {
  startViewerObservation();
  finishViewerObservation('actor-one');
  const resolves: Array<(v: unknown) => void> = [];
  mock.invoke.mockImplementation(
    () =>
      new Promise((r) => {
        resolves.push(r);
      }),
  );
  const first = invoke('listDecisionChanges', {}),
    second = invoke('listDecisionChanges', {});
  const observed = Promise.allSettled([first, second]);
  await vi.waitFor(() => expect(mock.invoke).toHaveBeenCalledTimes(1));
  startViewerObservation();
  finishViewerObservation('actor-two');
  for (const resolve of resolves) resolve({ ok: true });
  const result = await observed;
  expect(result.every((v) => v.status === 'rejected')).toBe(true);
  expect(mock.invoke).toHaveBeenCalledTimes(1);
});
test('emergency close is not blocked behind an outstanding foreground invocation', async () => {
  startViewerObservation();
  finishViewerObservation('operator');
  let finish!: (v: unknown) => void;
  mock.invoke
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    )
    .mockResolvedValue({ ok: true });
  const first = invoke('listDecisionChanges', {});
  await vi.waitFor(() => expect(mock.invoke).toHaveBeenCalledTimes(1));
  await invoke('admissionOperator', { action: 'close' });
  expect(mock.invoke).toHaveBeenCalledTimes(2);
  finish({ ok: true });
  await first;
});
