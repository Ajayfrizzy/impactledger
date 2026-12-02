import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import success from './provider-success.fixture.json';
import denied from './provider-denied.fixture.json';
import { OrganizationalContext } from '../impact-assessment/OrganizationalContext';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('compares only previous transient observations and never infers deletion from bounded omission', async () => {
  vi.mocked(invoke).mockResolvedValue(structuredClone(success));
  render(
    <OrganizationalContext
      decisionId={success.data.decisionId}
      version={success.data.decisionVersion}
    />,
  );
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  await screen.findByText(/First transient authorized observation/);
  fireEvent.click(screen.getByRole('button', { name: 'Reassess current-user providers' }));
  expect(await screen.findByText(/still observed/)).toHaveTextContent(
    'Missing results do not prove deletion',
  );
  expect(invoke).toHaveBeenCalledTimes(2);
});
it('removes protected prior Graph evidence and transient comparison on current-user permission loss', async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(structuredClone(success))
    .mockResolvedValueOnce(structuredClone(denied));
  render(
    <OrganizationalContext
      decisionId={success.data.decisionId}
      version={success.data.decisionVersion}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Discover organizational context' }));
  expect((await screen.findAllByText(/Visible goal/)).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Reassess current-user providers' }));
  await screen.findByText(/Permission loss: prior protected evidence and comparison removed/);
  expect(screen.queryByText(/Visible goal/)).not.toBeInTheDocument();
  expect(screen.queryByText(/still observed/)).not.toBeInTheDocument();
  expect(screen.getAllByText(/jira-rest/).length).toBeGreaterThan(0);
});
