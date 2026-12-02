import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { parseMonitoringPage } from './api';
import { Monitoring } from './Monitoring';
import completeFixture from './monitoring.fixture.json';
const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../bridge', () => ({ invoke: mock.invoke }));
afterEach(() => {
  cleanup();
  mock.invoke.mockReset();
});
const id = 'decision_' + 'a'.repeat(32);
const partial = {
  ok: true,
  data: {
    contractVersion: 1,
    decisionId: id,
    decisionVersion: 1,
    observation: {
      status: 'partial',
      pages: 1,
      observedKeys: 192,
      continuation: 'c2lnbmVkX2N1cnNvcg',
    },
    coverage: 'incomplete-observation',
    complete: false,
  },
};
test('partial monitoring contract cannot carry a healthy result or previous browser results', () => {
  expect(parseMonitoringPage(partial, id, 1).status).toBe('partial');
  expect(() =>
    parseMonitoringPage({ ...partial, data: { ...partial.data, cases: [] } }, id, 1),
  ).toThrow();
  expect(() =>
    parseMonitoringPage({ ...partial, data: { ...partial.data, complete: true } }, id, 1),
  ).toThrow();
  expect(() => parseMonitoringPage(partial, 'decision_' + 'b'.repeat(32), 1)).toThrow();
});
test('continuation is manual and sends only the signed identity plus selection', async () => {
  mock.invoke.mockResolvedValue(partial);
  render(
    <Monitoring
      decisionId={id}
      version={1}
      revision={0}
      onOpenCase={() => {}}
      onOpenCommitment={() => {}}
      onSelectChange={() => {}}
    />,
  );
  expect(mock.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review authored changes' }));
  await screen.findByText(/Observation incomplete/);
  expect(mock.invoke).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/Current resolution health/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Continue observation' }));
  await waitFor(() => expect(mock.invoke).toHaveBeenCalledTimes(2));
  expect(mock.invoke.mock.calls[1][1]).toEqual({
    decisionId: id,
    expectedDecisionVersion: 1,
    continuation: partial.data.observation.continuation,
  });
});
test('legacy bounded observation still parses without a continuation extension', () => {
  const raw = completeFixture as {
    ok?: boolean;
    data?: { decisionId?: string; decisionVersion?: number };
  };
  const envelope = 'data' in raw ? raw : { ok: true, data: raw };
  const data = envelope.data as { decisionId: string; decisionVersion: number };
  expect(parseMonitoringPage(envelope, data.decisionId, data.decisionVersion).status).toBe(
    'complete',
  );
});
