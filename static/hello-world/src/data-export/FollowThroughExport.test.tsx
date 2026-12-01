import { invoke } from '@forge/bridge';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FollowThroughExport } from './FollowThroughExport';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('shows bounded disclosures and explicit preparation retry', async () => {
  vi.mocked(invoke).mockRejectedValue(new Error('Unavailable'));
  render(<FollowThroughExport decisionId="decision-a" />);
  fireEvent.click(screen.getByRole('button', { name: 'Download follow-through JSON' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('could not prepare'));
  expect(screen.getByRole('button', { name: 'Retry follow-through preparation' })).toBeTruthy();
});
it('does not download a stale response after selection changes', async () => {
  let resolve: (value: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }) as ReturnType<typeof invoke>,
  );
  const create = vi.fn();
  URL.createObjectURL = create;
  const view = render(<FollowThroughExport decisionId="a" />);
  fireEvent.click(screen.getByRole('button', { name: 'Download follow-through JSON' }));
  view.rerender(<FollowThroughExport decisionId="b" />);
  const { validResponse } = await import('./follow-through-fixture');
  resolve(validResponse());
  await new Promise((r) => setTimeout(r, 0));
  expect(create).not.toHaveBeenCalled();
});

it('initiates a valid download, cleans URL and hides local retry after success', async () => {
  const { validResponse } = await import('./follow-through-fixture');
  vi.mocked(invoke).mockResolvedValue(validResponse());
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<FollowThroughExport decisionId="decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" />);
  fireEvent.click(screen.getByRole('button', { name: 'Download follow-through JSON' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('initiated'));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  expect(screen.queryByRole('button', { name: 'Retry follow-through download' })).toBeNull();
  expect(document.querySelector('a[download]')).toBeNull();
});

it('retains validated data only for a failed download and retries without invoking again', async () => {
  const { validResponse } = await import('./follow-through-fixture');
  vi.mocked(invoke).mockResolvedValue(validResponse());
  URL.createObjectURL = vi
    .fn()
    .mockImplementationOnce(() => {
      throw new Error('private transport body');
    })
    .mockReturnValue('blob:retry');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<FollowThroughExport decisionId="decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" />);
  fireEvent.click(screen.getByRole('button', { name: 'Download follow-through JSON' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Retry follow-through download' })).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Retry follow-through download' }));
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Retry follow-through download' })).toBeNull();
});
it('does not steal intentionally moved focus during delayed preparation', async () => {
  const { validResponse } = await import('./follow-through-fixture');
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>,
  );
  URL.createObjectURL = vi.fn(() => 'blob:focus');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(
    <>
      <FollowThroughExport decisionId="decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" />
      <button>Other action</button>
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Download follow-through JSON' }));
  const other = screen.getByRole('button', { name: 'Other action' });
  other.focus();
  finish(validResponse());
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('initiated'));
  expect(document.activeElement).toBe(other);
});

it('prevents duplicate preparation while a request is pending and unmount discards valid data', async () => {
  const { validResponse } = await import('./follow-through-fixture');
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>,
  );
  URL.createObjectURL = vi.fn();
  const view = render(
    <FollowThroughExport decisionId="decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" />,
  );
  const button = screen.getByRole('button', { name: 'Download follow-through JSON' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(invoke).toHaveBeenCalledTimes(1);
  view.unmount();
  finish(validResponse());
  await new Promise((r) => setTimeout(r, 0));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
