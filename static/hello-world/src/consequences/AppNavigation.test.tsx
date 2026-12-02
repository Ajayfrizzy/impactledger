import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import App from '../App';
import fixture from './overview.fixture.json';
import caseFixture from '../cases/case.fixture.json';
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  view: {
    getContext: vi.fn(async () => ({
      accountId: 'manager',
      cloudId: '11111111-1111-4111-8111-111111111111',
    })),
  },
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('overview navigates to the actual decision and selected proposal through existing case controls without provider or monitoring fan-out', async () => {
  const decision = caseFixture.decision;
  vi.mocked(invoke).mockImplementation(((name: string) =>
    Promise.resolve(
      name === 'getConsequenceOverview'
        ? fixture
        : name === 'getDecision'
          ? {
              ok: true,
              data: {
                decision,
                capabilities: {
                  canEditDecision: false,
                  allowedTransitions: [],
                  canExportDecision: false,
                  canCreateWorkLink: false,
                  canRemoveWorkLink: false,
                  canReactivateWorkLink: false,
                  canRequestDeletionReview: false,
                  canCancelDeletionReview: false,
                },
                auditEvents: [],
              },
            }
          : name === 'listDecisions'
            ? { ok: true, data: { values: [decision] } }
            : name === 'getImpactCase'
              ? caseFixture.assessing
              : name === 'listDecisionChanges'
                ? {
                    ok: true,
                    data: {
                      values: [],
                      coverage: 'bounded-observation',
                      hasMore: false,
                      complete: false,
                    },
                  }
                : {
                    ok: true,
                    data: { values: [], coverage: 'bounded-observed-page', complete: false },
                  },
    )) as typeof invoke);
  render(<App />);
  await screen.findByRole('heading', { name: decision.title });
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
      name: 'Overview',
    }),
  );
  fireEvent.change(screen.getByLabelText('Overview panel'), { target: { value: 'negotiations' } });
  fireEvent.click(screen.getByRole('button', { name: 'Load selected overview panel' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Inspect proposal' }));
  const open = await screen.findByRole('button', { name: 'Open selected map case' });
  expect(invoke).toHaveBeenCalledWith('getDecision', {
    decisionId: fixture.data.values[0].decisionId,
  });
  fireEvent.click(open);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith('getImpactCase', {
      decisionId: decision.id,
      caseId: fixture.data.values[0].id,
    }),
  );
  expect(
    await screen.findByRole('button', { name: 'Open selected consequence proposal' }),
  ).toBeInTheDocument();
  expect(
    vi
      .mocked(invoke)
      .mock.calls.some(([name]) =>
        [
          'getDecisionMonitoring',
          'getDecisionGraphContext',
          'generateDecisionImpactAssessment',
          'getDependencyWorkspace',
        ].includes(name),
      ),
  ).toBe(false);
});
