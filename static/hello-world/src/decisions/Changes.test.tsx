import { invoke } from '@forge/bridge';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Changes } from './Changes';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const id = 'decision_' + 'a'.repeat(32);
const row = {
  id: 'decisionchange_' + 'b'.repeat(32),
  decisionId: id,
  fromVersion: 1,
  toVersion: 2,
  kind: 'revision',
  changedFields: ['title'],
  occurredAt: '2026-11-28T12:00:00.000Z',
  actorAccountId: 'owner',
  reassessmentNeeded: true,
};
it('renders bounded history and actual before/after comparison', async () => {
  vi.mocked(invoke).mockImplementation(async (name) => ({
    ok: true,
    data:
      name === 'listDecisionChanges'
        ? { values: [row], complete: false, hasMore: false, coverage: 'bounded-observation' }
        : {
            historyAvailable: true,
            coverage: 'bounded-observation',
            comparison: { ...row, changes: { title: { from: 'Old', to: 'New' } } },
          },
  }));
  const select = vi.fn();
  render(<Changes decisionId={id} onSelectChange={select} />);
  expect(screen.queryByRole('button', { name: 'Assess impact of this change' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Version 1 → 2: revision' }));
  expect(await screen.findByText('Old')).toBeTruthy();
  expect(screen.getByText('New')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Assess impact of this change' }));
  expect(select).toHaveBeenCalledWith(row.id);
});
it('suppresses a delayed old selection response', async () => {
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>,
  );
  const view = render(<Changes decisionId={id} />);
  const oldFinish = finish;
  view.rerender(<Changes decisionId={'decision_' + 'c'.repeat(32)} />);
  oldFinish({ ok: true, data: { values: [row] } });
  await new Promise((r) => setTimeout(r, 0));
  await waitFor(() => expect(screen.queryByText('Version 1 → 2: revision')).toBeNull());
});

it('rejects cross-decision malformed history without rendering its values', async () => {
  vi.mocked(invoke).mockResolvedValue({
    ok: true,
    data: { values: [{ ...row, decisionId: 'other', changedFields: ['privateToken'] }] },
  });
  render(<Changes decisionId={id} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('privateToken')).toBeNull();
});

it('invalidates first comparison immediately and never shows it after second request failure', async () => {
  const second = { ...row, id: 'decisionchange_' + 'd'.repeat(32), fromVersion: 2, toVersion: 3 };
  let rejectSecond: (error: Error) => void = () => {};
  vi.mocked(invoke).mockImplementation(async (name, payload) => {
    if (name === 'listDecisionChanges')
      return {
        ok: true,
        data: {
          values: [second, row],
          coverage: 'bounded-observation',
          hasMore: false,
          complete: false,
        },
      };
    if ((payload as { changeId: string }).changeId === row.id)
      return {
        ok: true,
        data: {
          comparison: {
            ...row,
            changes: { title: { from: 'First previous', to: 'First revised' } },
          },
          historyAvailable: true,
          coverage: 'bounded-observation',
        },
      };
    return new Promise((_r, reject) => {
      rejectSecond = reject;
    });
  });
  render(<Changes decisionId={id} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Version 1 → 2: revision' }));
  expect(await screen.findByText('First previous')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Version 2 → 3: revision' }));
  expect(screen.queryByText('First previous')).toBeNull();
  rejectSecond(new Error('private diagnostics'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('First previous')).toBeNull();
  expect(screen.getByRole('button', { name: 'Retry selected comparison' })).toBeTruthy();
});
