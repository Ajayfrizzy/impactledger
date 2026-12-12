/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import { invoke } from '@forge/bridge';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import fixture from './case.fixture.json';
import { ResolutionCases } from './ResolutionCases';
import { caseRecord, detail } from './api';
import type { Decision } from '../decisions/types';
import type { ResolutionCandidate } from '../impact-assessment/map-contract';
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  view: { getContext: vi.fn(async () => ({ accountId: 'manager' })) },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const mount = (candidate: ResolutionCandidate | undefined = undefined) =>
  render(
    <ResolutionCases
      decision={fixture.decision as Decision}
      candidate={candidate}
      onClearCandidate={vi.fn()}
      onOpenCommitment={vi.fn()}
    />,
  );
function calls(handler: (name: string, payload: Record<string, unknown>) => unknown) {
  vi.mocked(invoke).mockImplementation(((name: string, payload: Record<string, unknown>) =>
    Promise.resolve(handler(name, payload))) as typeof invoke);
}
const listing = (record: unknown = fixture.identified.data.case) => ({
  ok: true,
  data: {
    values: [record],
    coverage: 'bounded-observed-page',
    complete: false,
    exclusions: ['private-provider-references', 'reservations'],
  },
});
async function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Load resolution cases' }));
  fireEvent.click(await screen.findByRole('button', { name: /Assess service migration ·/ }));
  await screen.findByRole('article', { name: 'Resolution case detail' });
}
it('creates only explicitly authored assessment through the actual candidate command', async () => {
  calls((name) => (name === 'createImpactCase' ? fixture.createResult : fixture.identified));
  mount(fixture.candidate as ResolutionCandidate);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Case title'), { target: { value: 'My authored title' } });
  fireEvent.change(screen.getByLabelText('Your impact assessment'), {
    target: { value: 'My human assessment' },
  });
  fireEvent.change(screen.getByLabelText('Your proposed resolution'), {
    target: { value: 'My proposed response' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create authored case' }));
  await screen.findByRole('article', { name: 'Resolution case detail' });
  const request = vi.mocked(invoke).mock.calls.find((v) => v[0] === 'createImpactCase')!;
  expect(request[1]).toMatchObject({
    title: 'My authored title',
    description: 'My human assessment',
    proposedResolution: 'My proposed response',
    candidate: fixture.candidate,
  });
  expect(screen.getByText('Case command confirmed by the server.')).toBeTruthy();
});
it('starts real lifecycle progression after confirmation and offers self-only consent', async () => {
  let stage = fixture.identified;
  calls((name, payload) => {
    if (name === 'listImpactCases') return listing();
    if (name === 'actImpactCase') {
      expect(payload.action).toBe('assess');
      stage = fixture.assessing;
      return fixture.assessResult;
    }
    return stage;
  });
  mount();
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Begin assessment' }));
  await screen.findByRole('button', { name: 'Agree current accepted terms' });
  expect(screen.getByRole('button', { name: 'Request my participation' })).toBeTruthy();
});
it('uses explicit verified closure and displays immutable history with separately derived health', async () => {
  let stage: unknown = fixture.executing;
  calls((name) =>
    name === 'listImpactCases'
      ? listing(fixture.executing.data.case)
      : name === 'getDecisionCommitment'
        ? fixture.childDetail
        : name === 'actImpactCase'
          ? ((stage = fixture.resolved), fixture.resolveResult)
          : name === 'listImpactCaseAudit'
            ? fixture.history
            : stage,
  );
  mount();
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Check current execution versions' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Request independently verified closure' }),
  );
  await screen.findByText(/Verified closure at case v/);
  expect(screen.getByText(/Current resolution health: healthy/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Load attributable case history' }));
  await screen.findByText(/resolve · case v/);
  writeFileSync(
    '../../docs/archive/reports/evidence/R-G03B/fictional-resolution-ui.html',
    '<!-- Fictional local automated UI; no hosted observation -->\n' + document.body.innerHTML,
  );
});
it('preserves authored history on evidence loss and rejects private response fields', async () => {
  const missing = structuredClone(fixture.identified);
  missing.data.evidence = { availability: 'unavailable' } as typeof missing.data.evidence;
  calls((name) => (name === 'listImpactCases' ? listing() : missing));
  mount();
  await open();
  expect(screen.getByText(/Protected evidence is currently unavailable/)).toBeTruthy();
  expect(() =>
    caseRecord({ ...fixture.identified.data.case, creationToken: 'secret' }, fixture.decision.id),
  ).toThrow();
  expect(() =>
    detail(
      { ...missing.data, evidence: { availability: 'unavailable', targetId: 'hidden' } },
      fixture.decision.id,
    ),
  ).toThrow();
});
it('suppresses delayed case reads after decision selection changes and keeps fixed safe errors', async () => {
  let finish: (value: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }) as ReturnType<typeof invoke>,
  );
  const current = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Load resolution cases' }));
  current.rerender(
    <ResolutionCases
      decision={{ ...fixture.decision, id: 'decision_' + 'f'.repeat(32) } as Decision}
      onClearCandidate={vi.fn()}
      onOpenCommitment={vi.fn()}
    />,
  );
  finish(listing());
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /Assess service migration ·/ })).toBeNull(),
  );
});
it('sends self-only response after actual manager approval', async () => {
  let stage: unknown = fixture.joined;
  calls((name, payload) => {
    if (name === 'listImpactCases') return listing(fixture.joined.data.case);
    if (name === 'actImpactCase') {
      expect(payload).not.toHaveProperty('accountId');
      expect(payload).not.toHaveProperty('participantAccountId');
      expect(payload.action).toBe('accept-responsibility');
      stage = fixture.accepted;
      return fixture.acceptResult;
    }
    return stage;
  });
  mount();
  await open();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Accept my responsibility for current terms' }),
  );
  await screen.findByText(/manager · accepted · generation/);
});
it('links an actual existing commitment with exact observed child and case versions', async () => {
  let linked = false;
  calls((name, payload) => {
    if (name === 'listImpactCases') return listing(fixture.assessing.data.case);
    if (name === 'listDecisionCommitments') return fixture.childList;
    if (name === 'linkImpactCaseCommitment') {
      expect(payload.commitmentId).toBe(fixture.childDetail.data.commitment.id);
      expect(payload.expectedCommitmentVersion).toBe(fixture.childDetail.data.commitment.version);
      linked = true;
      return {
        ok: true,
        data: { case: fixture.linked.data.case, duplicate: false, historical: false },
      };
    }
    return linked ? fixture.linked : fixture.assessing;
  });
  mount();
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Choose existing commitment' }));
  await screen.findByLabelText('Same-parent commitment');
  fireEvent.change(screen.getByLabelText('Same-parent commitment'), {
    target: { value: fixture.childDetail.data.commitment.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Link selected commitment' }));
  await screen.findByRole('button', { name: /Open commitment commitment_/ });
});
it('keeps acknowledgement distinct from responsibility and records challenge and decline reasons', async () => {
  const { default: negotiation } = await import('./negotiation.fixture.json');
  const initial = structuredClone(negotiation.responses.initial);
  const participant = initial.data.case.participants[0];
  participant.state = 'joined';
  Reflect.deleteProperty(participant, 'acceptedAt');
  let stage: unknown = initial;
  calls((name, payload) => {
    if (name === 'listImpactCases') return listing(initial.data.case);
    if (name === 'actImpactCase') {
      const action = payload.action as 'acknowledge' | 'challenge' | 'decline';
      if (action === 'challenge') expect(payload.reason).toBe('Disputed causal relationship');
      if (action === 'decline') expect(payload.reason).toBe('Cannot own the amended scope');
      const response = negotiation.responses[action];
      expect(payload).not.toHaveProperty('participantAccountId');
      stage = response.detail;
      return response.result;
    }
    return stage;
  });
  mount();
  await open();
  fireEvent.click(await screen.findByRole('button', { name: 'Acknowledge impact myself' }));
  await screen.findByText(/manager · acknowledged · generation/);
  fireEvent.change(screen.getByLabelText('Participant response reason'), {
    target: { value: 'Disputed causal relationship' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Challenge impact with reason' }));
  await screen.findByText(/Disputed causal relationship/);
  fireEvent.change(screen.getByLabelText('Participant response reason'), {
    target: { value: 'Cannot own the amended scope' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Decline responsibility with reason' }));
  await screen.findByText(/manager · declined · generation/);
});
it('protects current acceptance while retaining explicit challenge and withdrawal controls', async () => {
  const { default: negotiation } = await import('./negotiation.fixture.json');
  const initial = negotiation.responses.initial;
  calls((name) => (name === 'listImpactCases' ? listing(initial.data.case) : initial));
  mount();
  await open();
  await screen.findByText(/manager · accepted · generation/);
  fireEvent.change(screen.getByLabelText('Participant response reason'), {
    target: { value: 'Explicit change of responsibility' },
  });
  const acknowledge = screen.getByRole('button', {
    name: 'Acknowledge impact myself',
  }) as HTMLButtonElement;
  const accept = screen.getByRole('button', {
    name: 'Accept my responsibility for current terms',
  }) as HTMLButtonElement;
  await waitFor(() => {
    expect(
      (screen.getByRole('button', { name: 'Challenge impact with reason' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      (screen.getByRole('button', { name: 'Withdraw my responsibility' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
  expect(acknowledge.disabled).toBe(true);
  expect(accept.disabled).toBe(true);
  fireEvent.click(acknowledge);
  fireEvent.click(accept);
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'actImpactCase')).toHaveLength(0);
  expect(screen.getByText(/manager · accepted · generation/)).toBeTruthy();
});
