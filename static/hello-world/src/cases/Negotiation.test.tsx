/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import { invoke } from '@forge/bridge';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import fixture from './negotiation.fixture.json';
import { Negotiation } from './Negotiation';
import { caseRecord } from './api';
import { proposalRecord } from './negotiation-api';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const initial = () =>
  caseRecord(structuredClone(fixture.initial.data.case), fixture.initial.data.case.decisionId);
function mock(handler: (name: string, payload: Record<string, unknown>) => unknown) {
  vi.mocked(invoke).mockImplementation(((name: string, payload: Record<string, unknown>) =>
    Promise.resolve(handler(name, payload))) as typeof invoke);
}
it('submits genuine immutable authored alternative then accepts without showing applied success', async () => {
  const confirmed = vi.fn();
  mock((name) =>
    name === 'createImpactProposal'
      ? fixture.createResult
      : name === 'getImpactProposal'
        ? fixture.proposedDetail
        : fixture.acceptResult,
  );
  const record = initial();
  const view = render(
    <Negotiation
      record={record}
      decisionVersion={1}
      actor="manager"
      canManage
      disabled={false}
      onConfirmed={confirmed}
    />,
  );
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Alternative case resolution'), {
    target: { value: 'Explicitly negotiated response for migration' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Submit immutable proposal' }));
  await screen.findByRole('article', { name: 'Selected negotiation' });
  expect(confirmed).toHaveBeenCalledOnce();
  expect(screen.getByText(record.proposedResolution)).toBeTruthy();
  expect(
    screen.getAllByText('Explicitly negotiated response for migration').length,
  ).toBeGreaterThan(0);
  view.rerender(
    <Negotiation
      record={caseRecord(fixture.proposed.data.case, record.decisionId)}
      decisionVersion={1}
      actor="manager"
      canManage
      disabled={false}
      onConfirmed={confirmed}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Accept these exact proposal terms myself' }));
  await screen.findByText(
    'Accepted but not applied. An explicit guarded application is still required.',
  );
  expect(vi.mocked(invoke).mock.calls.at(-1)?.[1]).toMatchObject({
    action: 'accept',
    proposalId: fixture.createResult.data.proposal.id,
    termsDigest: fixture.createResult.data.proposal.termsDigest,
  });
  expect(
    screen.getByRole('button', { name: 'Apply exact accepted terms atomically' }),
  ).toBeTruthy();
});
it('applies only the exact accepted server proposal and displays resulting version', async () => {
  mock((name) =>
    name === 'listImpactProposals'
      ? {
          ok: true,
          data: {
            values: [fixture.acceptedDetail.data.proposal],
            coverage: 'bounded-observed-page',
            complete: false,
          },
        }
      : name === 'getImpactProposal'
        ? fixture.acceptedDetail
        : fixture.applyResult,
  );
  render(
    <Negotiation
      record={caseRecord(fixture.acceptedCase.data.case, fixture.initial.data.case.decisionId)}
      decisionVersion={1}
      actor="manager"
      canManage
      disabled={false}
      onConfirmed={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Load proposal and request history' }));
  fireEvent.click(await screen.findByRole('button', { name: /case · accepted/ }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Apply exact accepted terms atomically' }),
  );
  await screen.findByText(/Applied by manager at/);
  expect(screen.getByText(/Applied historical result/)).toBeTruthy();
  expect(vi.mocked(invoke).mock.calls.at(-1)?.[0]).toBe('applyImpactProposal');
  writeFileSync(
    '../../docs/archive/reports/evidence/R-G03B/fictional-negotiation-ui.html',
    '<!-- Fictional local automated UI; no hosted observation -->\n' + document.body.innerHTML,
  );
});
it('requests participation without claiming responsibility acceptance', async () => {
  mock(() => fixture.requestResult);
  render(
    <Negotiation
      record={initial()}
      decisionVersion={1}
      actor="affected"
      canManage={false}
      disabled={false}
      onConfirmed={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Request my participation' }));
  await screen.findByRole('article', { name: 'Selected negotiation' });
  expect(vi.mocked(invoke).mock.calls[0][1]).toMatchObject({ kind: 'participation', terms: {} });
  expect(
    screen.queryByRole('button', { name: 'Accept these exact proposal terms myself' }),
  ).toBeNull();
  expect(screen.queryByRole('button', { name: 'Approve as required participant' })).toBeNull();
});
it('renders counterproposal and rejection actions with explicit reasons and immutable before/after', async () => {
  mock((name) =>
    name === 'listImpactProposals'
      ? {
          ok: true,
          data: {
            values: [fixture.createResult.data.proposal],
            coverage: 'bounded-observed-page',
            complete: false,
          },
        }
      : fixture.proposedDetail,
  );
  render(
    <Negotiation
      record={initial()}
      decisionVersion={1}
      actor="manager"
      canManage
      disabled={false}
      onConfirmed={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Load proposal and request history' }));
  fireEvent.click(await screen.findByRole('button', { name: /case · proposed/ }));
  await screen.findByRole('button', { name: 'Prepare counterproposal' });
  expect(screen.getByRole('button', { name: 'Reject proposal with reason' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Prepare counterproposal' }));
  expect(screen.getByText(/Counterproposal to impactproposal_/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Negotiation decision reason'), {
    target: { value: 'Alternative terms required' },
  });
  expect(screen.getByRole('button', { name: 'Reject proposal with reason' })).not.toBeDisabled();
});
it('rejects malformed acceptance/private fields and suppresses stale completion after unmount', async () => {
  const p = structuredClone(fixture.acceptedDetail.data.proposal);
  p.acceptances[0].termsDigest = 'f'.repeat(64);
  expect(() => proposalRecord(p, p.decisionId, p.caseId)).toThrow();
  expect(() =>
    proposalRecord(
      { ...fixture.createResult.data.proposal, creationToken: 'secret' },
      p.decisionId,
      p.caseId,
    ),
  ).toThrow();
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }) as ReturnType<typeof invoke>,
  );
  const confirmed = vi.fn(),
    view = render(
      <Negotiation
        record={initial()}
        decisionVersion={1}
        actor="manager"
        canManage
        disabled={false}
        onConfirmed={confirmed}
      />,
    );
  fireEvent.click(screen.getByRole('button', { name: 'Request my participation' }));
  view.unmount();
  finish(fixture.requestResult);
  await waitFor(() => expect(confirmed).not.toHaveBeenCalled());
});
