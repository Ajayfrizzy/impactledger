import dependencyFixture from '../dependencies/dependency.fixture.json';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { Overview } from './Overview';
import { ConsequenceTimeline } from './Timeline';
import { parseOverview, parseTimeline } from './api';
import overviewFixture from './overview.fixture.json';
import overviewPages from './overview-pages.fixture.json';
import timelineFixture from './timeline.fixture.json';
import timelinePages from './timeline-pages.fixture.json';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const decisionId = timelineFixture.data.decisionId;
it('overview explicitly loads one selected queue,labels observed metrics and navigates real case/proposal targets', async () => {
  vi.mocked(invoke).mockResolvedValue(structuredClone(overviewFixture));
  const navigate = vi.fn();
  render(<Overview onNavigate={navigate} />);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'negotiations' } });
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  await screen.findByText('1 observed records');
  expect(screen.getByText(/not an installation snapshot/)).toBeInTheDocument();
  expect(screen.getByText(/authoritative outstanding/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open case' }));
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({ id: overviewFixture.data.values[0].id, kind: 'case' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Inspect proposal' }));
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'proposal', caseId: overviewFixture.data.values[0].id }),
  );
  expect(invoke).toHaveBeenCalledTimes(1);
});
it('overview explicit continuation does not hydrate full monitoring or workspaces on panel changes', async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(overviewPages.first)
    .mockResolvedValueOnce(overviewPages.second);
  render(<Overview onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Overview panel'), {
    target: { value: 'dependency-risk' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  await screen.findByText('20 observed records');
  fireEvent.click(screen.getByRole('button', { name: 'Continue selected overview panel' }));
  await screen.findByText('5 observed records');
  expect(invoke).toHaveBeenLastCalledWith('getConsequenceOverview', {
    panel: 'dependency-risk',
    cursor: overviewPages.first.data.nextCursor,
  });
  expect(vi.mocked(invoke).mock.calls.every(([name]) => name === 'getConsequenceOverview')).toBe(
    true,
  );
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'overdue' } });
  expect(screen.queryByText('5 observed records')).not.toBeInTheDocument();
  expect(invoke).toHaveBeenCalledTimes(2);
});
it('overview drops late results and clears old selection on filter changes', async () => {
  let finish!: (v: unknown) => void;
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(<Overview onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'negotiations' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'historical' } });
  finish(overviewFixture);
  await Promise.resolve();
  expect(screen.queryByRole('button', { name: 'Open case' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Load selected overview panel' })).toBeEnabled();
});
it('empty observed overview is not absence and malformed response has an explicit retry', async () => {
  const empty = structuredClone(overviewFixture);
  empty.data.values = [];
  empty.data.observedMetrics.records = 0;
  delete (empty.data.observedMetrics.byState as Record<string, number>).assessing;
  vi.mocked(invoke)
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce({ ok: false, error: { message: 'private diagnostic' } });
  render(<Overview onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'negotiations' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  expect(await screen.findByText(/No matching records on this observed page/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
});
it('timeline preserves independent source continuation,attribution and explicit authored navigation', async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(timelinePages.first)
    .mockResolvedValueOnce(timelinePages.second);
  const navigate = vi.fn();
  render(<ConsequenceTimeline decisionId={decisionId} revision={0} onNavigate={navigate} />);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Timeline source'), { target: { value: 'case' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load consequence history' }));
  await screen.findByRole('button', { name: 'Continue case source' });
  expect(screen.getAllByText(/authored by manager/).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Timeline source'), { target: { value: 'commitment' } });
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Continue case source' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Timeline source'), { target: { value: 'case' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue case source' }));
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  expect(invoke).toHaveBeenLastCalledWith('listConsequenceTimeline', {
    decisionId,
    source: 'case',
    pageSize: 20,
    cursor: timelinePages.first.data.nextCursor,
  });
  await screen.findByText(/6 observed events/);
  fireEvent.click(screen.getAllByRole('button', { name: 'Open source record' })[0]);
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ kind: 'case', decisionId }));
});
it('timeline discards late results after source or decision changes and shows safe retry', async () => {
  let finish!: (v: unknown) => void;
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(<ConsequenceTimeline decisionId={decisionId} revision={0} onNavigate={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Timeline source'), { target: { value: 'case' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load consequence history' }));
  fireEvent.change(screen.getByLabelText('Timeline source'), { target: { value: 'change' } });
  finish(timelineFixture);
  await Promise.resolve();
  expect(screen.queryByText(/observed events/)).not.toBeInTheDocument();
  vi.mocked(invoke).mockRejectedValue(new Error('private'));
  fireEvent.click(screen.getByRole('button', { name: 'Load consequence history' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable or context changed');
});
it('strict runtime contracts reject fabricated observed metrics and unordered or private timeline fields', () => {
  expect(() =>
    parseOverview(
      { ...overviewFixture.data, observedMetrics: { records: 999, byState: {} } },
      'negotiations',
    ),
  ).toThrow();
  const timeline = structuredClone(timelineFixture.data);
  const extra = { ...timeline.events[0], creationIdentity: 'secret' };
  expect(() => parseTimeline({ ...timeline, events: [extra] }, decisionId, 'case')).toThrow();
  expect(() => parseTimeline({ ...timeline, complete: true }, decisionId, 'case')).toThrow();
});

it('dependency blockers require a separately requested real workspace observation,never overview fan-out', async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(overviewPages.first)
    .mockResolvedValueOnce(dependencyFixture.active);
  const navigate = vi.fn();
  render(<Overview onNavigate={navigate} />);
  fireEvent.change(screen.getByLabelText('Overview panel'), {
    target: { value: 'dependency-risk' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  await screen.findByText('20 observed records');
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getAllByRole('button', { name: 'Observe workspace blockers' })[0]);
  expect(
    await screen.findByRole('region', { name: 'Observed dependency risks' }),
  ).toBeInTheDocument();
  expect(invoke).toHaveBeenLastCalledWith('getDependencyWorkspace', {
    workspaceId: overviewPages.first.data.values[0].id,
  });
  expect(screen.getByText(/direct satisfied · chain/)).toBeInTheDocument();
});
