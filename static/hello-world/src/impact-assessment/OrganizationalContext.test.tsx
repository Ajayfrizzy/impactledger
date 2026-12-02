import fixture from './impact-map.fixture.json';
import { invoke } from '@forge/bridge';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { OrganizationalContext } from './OrganizationalContext';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const id = fixture.data.decisionId;
const valid = () => structuredClone(fixture);
it('renders normalized current-user context only after explicit action', async () => {
  vi.mocked(invoke).mockResolvedValue(valid());
  render(<OrganizationalContext decisionId={id} version={4} />);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  expect((await screen.findAllByText(/Safer credential lifetime/)).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/teamwork-graph/).length).toBeGreaterThan(0);
});
it('invalidates delayed results on context change and controls provider failures', async () => {
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>,
  );
  const view = render(<OrganizationalContext decisionId={id} version={4} />);
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  view.rerender(<OrganizationalContext decisionId={id} version={5} />);
  finish(valid());
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByText(/Safer credential lifetime/)).toBeNull();
  vi.mocked(invoke).mockRejectedValue(new Error('private provider body'));
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  expect(screen.queryByText('private provider body')).toBeNull();
});

it('clears stale source-link observations without a parent version increment', async () => {
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>,
  );
  const view = render(<OrganizationalContext decisionId={id} version={4} sourceRevision={0} />);
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  view.rerender(<OrganizationalContext decisionId={id} version={4} sourceRevision={1} />);
  finish(valid());
  await waitFor(() => expect(screen.queryByText(/Safer credential lifetime/)).toBeNull());
  expect(invoke).toHaveBeenCalledTimes(1);
});
