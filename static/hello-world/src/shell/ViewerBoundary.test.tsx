import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import { ViewerBoundary } from './ViewerBoundary';
import { ConsequenceExport } from '../data-export/ConsequenceExport';
import exportFixture from '../data-export/consequence.fixture.json';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn(), view: { getContext: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
const context = (actor: string, cloudId = 'site-a') =>
  ({ accountId: actor, cloudId }) as Awaited<ReturnType<typeof view.getContext>>;
function PersonalOwner() {
  const [data, setData] = useState('No personal queue');
  useEffect(() => {
    let alive = true;
    void invoke<string>('personal-test-read').then((v) => {
      if (alive && typeof v === 'string') setData(v);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <>
      <p>{data}</p>
      <label>
        Retained draft
        <input defaultValue="Draft for this viewer" />
      </label>
    </>
  );
}
it('genuine account change remounts independently owned features and rejects valid delayed old export/queue results', async () => {
  let actor = 'manager';
  vi.mocked(view.getContext).mockImplementation(async () => context(actor));
  let oldQueue!: (v: string) => void, oldExport!: (v: unknown) => void;
  let queues = 0;
  vi.mocked(invoke).mockImplementation(((name: string) =>
    name === 'exportDecisionConsequences'
      ? new Promise((resolve) => {
          oldExport = resolve;
        })
      : ++queues === 1
        ? new Promise((resolve) => {
            oldQueue = resolve;
          })
        : Promise.resolve('Current viewer queue')) as typeof invoke);
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn() });
  render(
    <ViewerBoundary>
      <PersonalOwner />
      <ConsequenceExport decisionId={exportFixture.data.decision.id} capability />
    </ViewerBoundary>,
  );
  const draft = await screen.findByLabelText('Retained draft');
  fireEvent.change(draft, { target: { value: 'Private old draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download consequences JSON' }));
  actor = 'new-actor';
  fireEvent(window, new Event('focus'));
  await screen.findByText('Current viewer queue');
  expect(screen.getByLabelText('Retained draft')).toHaveValue('Draft for this viewer');
  await act(async () => {
    oldQueue('Protected prior viewer queue');
    oldExport(exportFixture);
  });
  expect(screen.queryByText('Protected prior viewer queue')).not.toBeInTheDocument();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Retry consequence download' }),
  ).not.toBeInTheDocument();
});
it('same viewer preserves drafts;site change and failed or missing context clear all owners conservatively', async () => {
  let observed = context('manager');
  vi.mocked(view.getContext).mockImplementation(async () => observed);
  vi.mocked(invoke).mockResolvedValue('Authorized queue');
  render(
    <ViewerBoundary>
      <PersonalOwner />
    </ViewerBoundary>,
  );
  const draft = await screen.findByLabelText('Retained draft');
  fireEvent.change(draft, { target: { value: 'Keep same viewer' } });
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(view.getContext).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText('Retained draft')).toHaveValue('Keep same viewer');
  observed = context('manager', 'site-b');
  fireEvent(window, new Event('focus'));
  await waitFor(() =>
    expect(screen.getByLabelText('Retained draft')).toHaveValue('Draft for this viewer'),
  );
  vi.mocked(view.getContext).mockRejectedValueOnce(new Error('host failure'));
  fireEvent(window, new Event('focus'));
  await screen.findByRole('alert');
  expect(screen.queryByLabelText('Retained draft')).not.toBeInTheDocument();
  observed = {} as typeof observed;
  fireEvent.click(screen.getByRole('button', { name: 'Retry viewer context' }));
  await screen.findByRole('alert');
  expect(screen.queryByText('Authorized queue')).not.toBeInTheDocument();
  observed = context('manager');
  fireEvent.click(screen.getByRole('button', { name: 'Retry viewer context' }));
  await screen.findByLabelText('Retained draft');
});
it('out-of-order host context responses cannot restore the previous viewer', async () => {
  let finish!: (v: Awaited<ReturnType<typeof view.getContext>>) => void;
  vi.mocked(view.getContext)
    .mockResolvedValueOnce(context('old'))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(context('new'));
  vi.mocked(invoke).mockResolvedValue('Queue');
  render(
    <ViewerBoundary>
      <PersonalOwner />
    </ViewerBoundary>,
  );
  await screen.findByLabelText('Retained draft');
  fireEvent(window, new Event('focus'));
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(view.getContext).toHaveBeenCalledTimes(3));
  await act(async () => {
    finish(context('old'));
  });
  fireEvent.change(screen.getByLabelText('Retained draft'), {
    target: { value: 'New viewer draft' },
  });
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(view.getContext).toHaveBeenCalledTimes(4));
  expect(screen.getByLabelText('Retained draft')).toHaveValue('New viewer draft');
});

it('prepared local download retry is cleared on a viewer transition', async () => {
  let actor = 'manager';
  vi.mocked(view.getContext).mockImplementation(async () => context(actor));
  vi.mocked(invoke).mockResolvedValue(exportFixture);
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:prepared'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    throw new Error('browser blocked');
  });
  render(
    <ViewerBoundary>
      <ConsequenceExport decisionId={exportFixture.data.decision.id} capability />
    </ViewerBoundary>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Download consequences JSON' }));
  await screen.findByRole('button', { name: 'Retry consequence download' });
  actor = 'different';
  fireEvent(window, new Event('focus'));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Retry consequence download' }),
    ).not.toBeInTheDocument(),
  );
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:prepared');
  expect(document.querySelector('a[download]')).toBeNull();
});
