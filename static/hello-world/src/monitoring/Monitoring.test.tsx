import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import fixture from './monitoring.fixture.json';
import { Monitoring } from './Monitoring';
import { parseMonitoring } from './api';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const props = () => ({
  decisionId: fixture.data.decisionId,
  version: fixture.data.decisionVersion,
  revision: 0,
  onOpenCase: vi.fn(),
  onOpenCommitment: vi.fn(),
  onSelectChange: vi.fn(),
});
it('loads actual normalized monitoring only on explicit action and navigates affected authored records', async () => {
  vi.mocked(invoke).mockResolvedValue(structuredClone(fixture));
  const p = props();
  render(<Monitoring {...p} />);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review authored changes' }));
  expect(await screen.findByText(/Historical verified closure: not recorded/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Inspect resolution case' }));
  expect(p.onOpenCase).toHaveBeenCalledWith(fixture.data.cases[0].id);
  fireEvent.click(screen.getByRole('button', { name: /Inspect commitment v/ }));
  expect(p.onOpenCommitment).toHaveBeenCalledWith(fixture.data.commitments[0].id);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/no exact global metrics/)).toBeInTheDocument();
});
it('distinguishes administrative indicators and unavailable history without fabricating impacts', async () => {
  const result = structuredClone(fixture);
  result.data.indicators[0].classification = 'administrative';
  result.data.historicalCoverage = 'historical-gap';
  vi.mocked(invoke).mockResolvedValue(result);
  render(<Monitoring {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review authored changes' }));
  expect(
    await screen.findByText(/Administrative change; no material impact inferred/),
  ).toBeInTheDocument();
  expect(screen.getByText(/historical-gap/)).toBeInTheDocument();
});
it('discards late observations after source or case invalidation', async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const p = props();
  const view = render(<Monitoring {...p} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review authored changes' }));
  view.rerender(<Monitoring {...p} revision={1} />);
  finish(fixture);
  await Promise.resolve();
  expect(screen.queryByRole('button', { name: 'Inspect resolution case' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Review authored changes' })).toBeEnabled();
});
it('returns explicit retry state for unavailable or malformed responses', async () => {
  vi.mocked(invoke).mockRejectedValue(new Error('private provider error'));
  render(<Monitoring {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review authored changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable or stale');
  expect(screen.queryByText('private provider error')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry monitoring' })).toBeEnabled();
  expect(() =>
    parseMonitoring(
      { ...fixture, data: { ...fixture.data, complete: true } },
      props().decisionId,
      props().version,
    ),
  ).toThrow();
});
