import { invoke, view } from '@forge/bridge';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Commitments, MyCommitments } from './Commitments';
import { commitmentApi } from './api';
import { PORTABILITY_DISCLOSURE } from './PortabilityDisclosure';
import { overdue, statusLabel } from './presentation';
import { DecisionExport } from '../data-export/DecisionExport';
import type { Decision } from '../decisions/types';
import type { Commitment, Participant, Progress } from './types';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn(), view: { getContext: vi.fn() } }));
const mock = vi.mocked(invoke);
const TIME = '2026-11-16T12:00:00.000Z';
const parent: Decision = {
  id: 'decision_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  title: 'Parent',
  description: 'Decision',
  rationale: 'Why',
  status: 'approved',
  ownerAccountId: 'manager',
  createdByAccountId: 'manager',
  version: 1,
  createdAt: TIME,
  updatedAt: TIME,
};
const initial: Commitment = {
  id: 'commitment_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  decisionId: parent.id,
  title: 'Authored commitment',
  assigneeAccountId: 'manager',
  createdByAccountId: 'manager',
  status: 'assigned',
  version: 1,
  createdAt: TIME,
  updatedAt: TIME,
  assigneeConsentCycle: 1,
};
const self: Participant = {
  id: 'commitmentparticipant_cccccccccccccccccccccccccccccccc',
  decisionId: parent.id,
  commitmentId: initial.id,
  accountId: 'manager',
  role: 'assignee',
  state: 'confirmed',
  version: 1,
  consentCycle: 1,
  confirmedByAccountId: 'manager',
  createdAt: TIME,
  updatedAt: TIME,
};
let child: Commitment;
let participants: Participant[];
let actor: string;
let decision: Decision;
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const success = (data: unknown) => ({ ok: true, data });
const failure = (code = 'CONFLICT') => ({
  ok: false,
  error: { code, message: 'The record changed. Reload before trying again.' },
});
function response(name: string) {
  switch (name) {
    case 'listDecisionCommitments':
    case 'listMyCommitments':
      return success({ values: [child] });
    case 'getDecision':
      return success({ decision, capabilities: {}, auditEvents: [] });
    case 'getDecisionCommitment':
      return success({ commitment: child, capabilities: {} });
    case 'listCommitmentParticipants':
      return success({ values: participants });
    case 'listCommitmentAudit':
      return success({ values: [] });
    case 'getCommitmentJiraEvidence':
      return success({ availability: 'unavailable', observedAt: TIME });
    default:
      throw Error(`Unexpected resolver ${name}`);
  }
}
async function open() {
  render(<Commitments decision={decision} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open follow-through' }));
  await screen.findByRole('button', { name: child.title });
  fireEvent.click(screen.getByRole('button', { name: child.title }));
  await screen.findByRole('heading', { name: child.title });
  await screen.findByText(/Your assignee participation:/);
}
beforeEach(() => {
  child = { ...initial };
  participants = [{ ...self }];
  actor = 'manager';
  decision = { ...parent };
  mock.mockReset();
  mock.mockImplementation(async (name) => response(name));
  vi.mocked(view.getContext).mockImplementation(
    async () => ({ accountId: actor }) as Awaited<ReturnType<typeof view.getContext>>,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('M24-39/41: mutation, errors and focus', () => {
  it('focuses the loaded detail heading and uses labelled semantic controls', async () => {
    await open();
    expect(screen.getByRole('heading', { name: child.title })).toHaveFocus();
    expect(screen.getByLabelText('Participation role')).toBeVisible();
    expect(screen.getByLabelText('Scope title')).toHaveValue(child.title);
    expect(await screen.findByRole('button', { name: 'Accept assignment' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Decline assignment' })).toBeDisabled();
  });
  it('prevents duplicate create, retains input after uncertainty and retries only the identical request ID', async () => {
    const gate = deferred<unknown>();
    mock.mockImplementation(async (name) =>
      name === 'createDecisionCommitment' ? gate.promise : response(name),
    );
    render(<Commitments decision={decision} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open follow-through' }));
    await screen.findByLabelText('Commitment title');
    fireEvent.change(screen.getByLabelText('Commitment title'), {
      target: { value: 'Retained title' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create commitment' }));
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
    fireEvent.submit(screen.getByLabelText('Commitment title').closest('form')!);
    expect(mock.mock.calls.filter(([n]) => n === 'createDecisionCommitment')).toHaveLength(1);
    await act(async () => gate.reject(Error('Uncertain transport')));
    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('Commitment title')).toHaveValue('Retained title');
    expect(screen.getByRole('button', { name: 'Create commitment' })).toBeDisabled();
    const first = mock.mock.calls.find(([n]) => n === 'createDecisionCommitment')![1];
    mock.mockImplementation(async (name) =>
      name === 'createDecisionCommitment'
        ? success({ commitment: child, duplicate: true, historical: true })
        : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry same request' }));
    await screen.findByText(/Historical replay: this request/);
    const requests = mock.mock.calls.filter(([n]) => n === 'createDecisionCommitment');
    expect(requests).toHaveLength(2);
    expect(requests[1][1]).toEqual(first);
  });
  it('retains a completion note and focuses safe error feedback on a stale submission', async () => {
    child.status = 'open';
    participants[0].state = 'accepted';
    await open();
    fireEvent.change(await screen.findByLabelText('Authored completion note'), {
      target: { value: 'Authored evidence and outcome' },
    });
    mock.mockImplementation(async (name) =>
      name === 'actOnDecisionCommitment' ? failure() : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Submit for independent review' }));
    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('Authored completion note')).toHaveValue(
      'Authored evidence and outcome',
    );
    expect(mock.mock.calls.filter(([n]) => n === 'actOnDecisionCommitment')).toHaveLength(1);
  });
  it('announces completed historical replay separately and refreshes server state', async () => {
    await open();
    mock.mockImplementation(async (name) =>
      name === 'actOnDecisionCommitment'
        ? success({ commitment: child, duplicate: true, historical: true })
        : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Accept assignment' }));
    await screen.findByText(
      'Historical replay — already completed; refreshing current server state.',
    );
    expect(mock.mock.calls.filter(([n]) => n === 'getDecisionCommitment').length).toBeGreaterThan(
      1,
    );
  });
  it('shows readable privacy and explicit no-retry guidance without raw HTML', async () => {
    child.description = '<img src=x onerror=alert(1)>';
    await open();
    expect(screen.getAllByText(child.description)[0]).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText(/not verified employees/)).toBeVisible();
  });
});

describe('M24-50/53: authority, participation and cancellation', () => {
  it('owner=creator submitter cannot self-review and sees unverified closure', async () => {
    child.status = 'submitted';
    child.submittedByAccountId = 'manager';
    child.completionNote = 'Submitted work';
    await open();
    expect(
      screen.queryByRole('button', { name: 'Accept completion independently' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Self-review is never available/)).toBeVisible();
    fireEvent.change(screen.getByLabelText(/^Reason/), {
      target: { value: 'No independent reviewer available' },
    });
    mock.mockImplementation(async (name) =>
      name === 'actOnDecisionCommitment'
        ? success({
            commitment: {
              ...child,
              status: 'cancelled',
              cancellationDisposition: 'unverified-closure',
            },
            duplicate: false,
            historical: false,
          })
        : response(name),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Close without independent verification — not fulfilled',
      }),
    );
    await waitFor(() =>
      expect(
        mock.mock.calls.some(
          ([n, p]) =>
            n === 'actOnDecisionCommitment' &&
            (p as Record<string, unknown>).cancellationDisposition === 'unverified-closure',
        ),
      ).toBe(true),
    );
  });
  it('accepted independent reviewer can explicitly review without manager powers', async () => {
    actor = 'reviewer';
    child = {
      ...child,
      status: 'submitted',
      submittedByAccountId: 'manager',
      reviewerAccountId: 'reviewer',
      reviewerConsentCycle: 3,
      completionNote: 'Authored work',
    };
    participants.push({
      ...self,
      id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
      accountId: 'reviewer',
      role: 'reviewer',
      state: 'accepted',
      version: 4,
      consentCycle: 3,
    });
    await open();
    expect(screen.getByRole('button', { name: 'Accept completion independently' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Save commitment scope' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Revoke selected participation' }),
    ).not.toBeInTheDocument();
  });
  it('stale reviewer consent never offers independent review', async () => {
    actor = 'reviewer';
    child = {
      ...child,
      status: 'submitted',
      submittedByAccountId: 'manager',
      reviewerAccountId: 'reviewer',
      reviewerConsentCycle: 3,
    };
    participants.push({
      ...self,
      id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
      accountId: 'reviewer',
      role: 'reviewer',
      state: 'accepted',
      consentCycle: 2,
    });
    await open();
    expect(
      screen.queryByRole('button', { name: 'Accept completion independently' }),
    ).not.toBeInTheDocument();
  });
  it('self-offer sends no arbitrary account selector or authority', async () => {
    actor = 'reader';
    participants = [];
    await open();
    mock.mockImplementation(async (name) =>
      name === 'manageCommitmentParticipation' ? failure('FORBIDDEN') : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Offer my participation' }));
    await screen.findByRole('alert');
    const p = mock.mock.calls.find(([n]) => n === 'manageCommitmentParticipation')![1] as Record<
      string,
      unknown
    >;
    expect(p).toMatchObject({
      action: 'offer',
      role: 'assignee',
      expectedParticipationVersion: 0,
      expectedConsentCycle: 0,
    });
    expect(p).not.toHaveProperty('participantAccountId');
    expect(p).not.toHaveProperty('actorAccountId');
  });
  it('manager confirms only a listed offer and assignment requires a subsequent proposal', async () => {
    participants.push({
      ...self,
      id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
      accountId: 'other',
      state: 'offered',
      confirmedByAccountId: 'manager',
    });
    await open();
    await screen.findByRole('option', { name: /other — assignee — offered/ });
    fireEvent.change(screen.getByLabelText('Existing participant offer'), {
      target: { value: participants[1].id },
    });
    expect(screen.getByRole('button', { name: 'Confirm assignee offer' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: 'Propose reassignment with fresh acceptance' }),
    ).not.toBeInTheDocument();
  });
  it('reviewer replacement requires reason and fresh consent', async () => {
    child.reviewerAccountId = 'old';
    child.reviewerConsentCycle = 1;
    participants.push({
      ...self,
      id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
      accountId: 'new',
      role: 'reviewer',
      state: 'offered',
      confirmedByAccountId: 'manager',
    });
    await open();
    fireEvent.change(screen.getByLabelText('Existing participant offer'), {
      target: { value: participants[1].id },
    });
    expect(
      screen.getByRole('button', { name: 'Nominate / replace independent reviewer' }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Reason/), {
      target: { value: 'Replace unavailable reviewer' },
    });
    expect(
      screen.getByRole('button', { name: 'Nominate / replace independent reviewer' }),
    ).toBeEnabled();
    expect(screen.getByText(/old acceptance grants no authority/)).toBeVisible();
  });
  it('reviewer nominee explicitly accepts, and withdrawal requires a reason', async () => {
    actor = 'reviewer';
    child.reviewerAccountId = actor;
    child.reviewerConsentCycle = 2;
    participants.push({
      ...self,
      id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
      accountId: actor,
      role: 'reviewer',
      state: 'confirmed',
      consentCycle: 2,
    });
    await open();
    fireEvent.change(screen.getByLabelText('Participation role'), {
      target: { value: 'reviewer' },
    });
    expect(
      screen.getByRole('button', { name: 'Accept independent reviewer nomination' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Withdraw my consent' })).toBeDisabled();
  });
  it('reopening requires fresh acceptance rather than reusing old participant acceptance', async () => {
    delete child.assigneeConsentCycle;
    participants[0].state = 'accepted';
    await open();
    expect(screen.queryByRole('button', { name: 'Accept assignment' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Offer my participation' })).toBeEnabled();
  });
  it('archived parent permits resolution but no edits or reassignment', async () => {
    decision.status = 'archived';
    await open();
    expect(await screen.findByRole('button', { name: 'Accept assignment' })).toBeEnabled();
    expect(screen.queryByLabelText('Scope title')).not.toBeInTheDocument();
    expect(screen.getByText(/existing work may be resolved/)).toBeVisible();
  });
  it('deletion freeze disables mutations and preserves history', async () => {
    decision.deletionState = 'requested';
    await open();
    expect(await screen.findByRole('button', { name: 'Accept assignment' })).toBeDisabled();
    expect(screen.getByRole('region', { name: 'Commitment history' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Create commitment' })).not.toBeInTheDocument();
  });
  for (const [disposition, label] of [
    ['ordinary', 'Cancelled — not fulfilled.'],
    ['unverified-closure', 'Closed without independent verification — not fulfilled.'],
  ] as const)
    it(`renders structured ${disposition} cancellation distinctly`, async () => {
      child.status = 'cancelled';
      child.cancellationDisposition = disposition;
      await open();
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'Reopen with fresh consent' })).toBeDisabled();
    });
});

describe('M24-40: stale responses never reach another view', () => {
  it('discards delayed evidence after selected commitment changes', async () => {
    const gate = deferred<unknown>();
    const second = {
      ...child,
      id: 'commitment_dddddddddddddddddddddddddddddddd',
      title: 'Second commitment',
    };
    mock.mockImplementation(async (name, payload) =>
      name === 'listDecisionCommitments'
        ? success({ values: [child, second] })
        : name === 'getDecisionCommitment'
          ? success({
              commitment:
                (payload as Record<string, unknown>).commitmentId === second.id ? second : child,
              capabilities: {},
            })
          : name === 'getCommitmentJiraEvidence'
            ? gate.promise
            : response(name),
    );
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Jira evidence' }));
    fireEvent.click(screen.getByRole('button', { name: 'Second commitment' }));
    await screen.findByRole('heading', { name: 'Second commitment' });
    await act(async () =>
      gate.resolve(
        success({
          availability: 'available',
          observedAt: TIME,
          workItem: {
            id: 'secret',
            key: 'SECRET-1',
            summary: 'Old protected summary',
            statusName: 'Done',
            projectKey: 'SECRET',
          },
        }),
      ),
    );
    expect(screen.queryByText(/Old protected summary/)).not.toBeInTheDocument();
  });
  it('discards delayed details after the selected decision changes', async () => {
    const gate = deferred<unknown>();
    mock.mockImplementation(async (name) =>
      name === 'getDecisionCommitment' ? gate.promise : response(name),
    );
    const rendered = render(<Commitments decision={decision} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open follow-through' }));
    fireEvent.click(await screen.findByRole('button', { name: child.title }));
    const another = { ...decision, id: 'decision_dddddddddddddddddddddddddddddddd' };
    rendered.rerender(<Commitments decision={another} />);
    await act(async () => gate.resolve(success({ commitment: child, capabilities: {} })));
    expect(screen.queryByRole('heading', { name: child.title })).not.toBeInTheDocument();
  });
  it('discards mutation results after closing the view without refreshing the next view', async () => {
    const gate = deferred<unknown>();
    await open();
    mock.mockImplementation(async (name) =>
      name === 'actOnDecisionCommitment' ? gate.promise : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Accept assignment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close follow-through' }));
    const before = mock.mock.calls.length;
    await act(async () =>
      gate.resolve(success({ commitment: child, duplicate: false, historical: false })),
    );
    expect(mock.mock.calls.length).toBe(before);
    expect(screen.queryByText(/Change recorded/)).not.toBeInTheDocument();
  });
  it('discards evidence after manual revision refresh invalidates the child', async () => {
    const gate = deferred<unknown>();
    await open();
    mock.mockImplementation(async (name) =>
      name === 'getCommitmentJiraEvidence' ? gate.promise : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Jira evidence' }));
    child = { ...child, version: 2, assigneeConsentCycle: 2, assigneeAccountId: 'other' };
    fireEvent.click(screen.getByRole('button', { name: 'Refresh commitment details' }));
    await screen.findByText('other');
    await act(async () =>
      gate.resolve(
        success({
          availability: 'available',
          observedAt: TIME,
          workItem: {
            id: '1',
            key: 'SECRET-1',
            summary: 'Stale revision evidence',
            statusName: 'Done',
            projectKey: 'SECRET',
          },
        }),
      ),
    );
    expect(screen.queryByText(/Stale revision evidence/)).not.toBeInTheDocument();
  });
});

describe('M24-30/31/43: observed progress and my work', () => {
  const observed: Progress = {
    observedCount: 5,
    counts: { assigned: 1, open: 1, submitted: 1, fulfilled: 1, cancelled: 1 },
    cancellations: { ordinary: 0, unverifiedClosure: 1 },
    observedRatio: 25,
    pagesRead: 3,
    observedAt: TIME,
    truncated: true,
    cursorLoop: false,
    parentDrift: true,
    coverage: 'bounded-observation',
  };
  it('labels progress as observed, splits cancellation counts and explains drift/index lag', async () => {
    await open();
    mock.mockImplementation(async (name) =>
      name === 'getDecisionCommitmentProgress' ? success(observed) : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Refresh observed progress' }));
    await screen.findByText(/Observed figure: 25%/);
    expect(screen.getByText(/Parent changed during observation/)).toBeVisible();
    expect(screen.getByText(/Even an exhausted cursor cannot rule out index lag/)).toBeVisible();
  });
  it('shows loading then empty own assignments and preserves empty continuation pages', async () => {
    const gate = deferred<unknown>();
    mock.mockImplementation(async (name) =>
      name === 'listMyCommitments' ? gate.promise : response(name),
    );
    render(<MyCommitments />);
    fireEvent.click(screen.getByRole('button', { name: 'View my assignments' }));
    expect(screen.getByText('Loading my assignments…')).toBeVisible();
    await act(async () => gate.resolve(success({ values: [], nextCursor: 'continue' })));
    await screen.findByText('No assignments observed on this page.');
    expect(screen.getByRole('button', { name: 'Next assignment page' })).toBeEnabled();
  });
  it('shows permission denial and offers an explicit my-work reload', async () => {
    mock.mockResolvedValue(failure('FORBIDDEN'));
    render(<MyCommitments />);
    fireEvent.click(screen.getByRole('button', { name: 'View my assignments' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('assignments could not be loaded');
    expect(screen.getByRole('button', { name: 'Reload my assignments' })).toBeEnabled();
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it('never fetches another my-work page without explicit user action', async () => {
    mock.mockResolvedValue(success({ values: [], nextCursor: 'again' }));
    render(<MyCommitments />);
    fireEvent.click(screen.getByRole('button', { name: 'View my assignments' }));
    await screen.findByRole('button', { name: 'Next assignment page' });
    expect(mock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next assignment page' }));
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
    expect(mock.mock.calls[1][1]).toEqual({ limit: 20, cursor: 'again' });
  });
  it('shows provider failure as unverified availability without Jira details', async () => {
    await open();
    mock.mockImplementation(async (name) =>
      name === 'getCommitmentJiraEvidence'
        ? success({ availability: 'provider-unavailable', observedAt: TIME })
        : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Jira evidence' }));
    expect(
      await screen.findByText('Jira provider unavailable; permission could not be verified.'),
    ).toBeVisible();
  });
});

it('M24-37/53: exact portability disclosure appears at creation, history and existing export action', async () => {
  await open();
  expect(screen.getAllByText(PORTABILITY_DISCLOSURE)).toHaveLength(2);
  render(<DecisionExport decisionId={parent.id} />);
  expect(screen.getAllByText(PORTABILITY_DISCLOSURE)).toHaveLength(3);
  expect(mock.mock.calls.some(([n]) => n === 'exportDecisionData')).toBe(false);
});
for (const [date, status, expected] of [
  ['2026-11-15', 'assigned', true],
  ['2026-11-16', 'open', false],
  ['2026-11-17', 'submitted', false],
  ['2026-11-15', 'fulfilled', false],
  ['2026-11-15', 'cancelled', false],
] as const)
  it(`M24-32: ${date}/${status} uses the UTC day independently of lifecycle`, () => {
    expect(overdue({ ...initial, dueDate: date, status }, new Date('2026-11-16T00:01:00Z'))).toBe(
      expected,
    );
    expect(
      overdue({ ...initial, dueDate: date, status }, new Date('2026-11-15T19:01:00-05:00')),
    ).toBe(expected);
  });
it('M24-32: overdue changes at UTC midnight without creating a new lifecycle state', () => {
  const c = { ...initial, dueDate: '2026-11-15' };
  expect(overdue(c, new Date('2026-11-15T23:59:59.999Z'))).toBe(false);
  expect(overdue(c, new Date('2026-11-16T00:00:00.000Z'))).toBe(true);
  expect(statusLabel(c)).toBe('Assigned — acceptance pending');
});

describe('M24-36/43: typed resolver envelopes and privacy', () => {
  for (const response of [
    null,
    {},
    { ok: true, data: { values: [], extra: 'secret' } },
    { ok: true, data: { values: Array(51).fill(initial) } },
    { ok: true, data: { values: [{ ...initial, creationToken: 'secret' }] } },
    { ok: true, data: { values: [{ ...initial, evidenceWorkLinkId: 'secret' }] } },
    { ok: true, data: { values: [{ ...initial, title: 'x'.repeat(270000) }] } },
  ])
    it('rejects malformed, private or oversized list envelopes', async () => {
      mock.mockResolvedValue(response);
      await expect(commitmentApi.list(parent.id)).rejects.toMatchObject({
        code: 'INVALID_RESPONSE',
      });
    });
  it('rejects protected fields on unavailable evidence', async () => {
    mock.mockResolvedValue(
      success({ availability: 'unavailable', observedAt: TIME, workItem: { key: 'SECRET-1' } }),
    );
    await expect(commitmentApi.evidence(parent.id, child.id)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
  it('rejects forged role fields before invoke', async () => {
    await expect(
      commitmentApi.act({
        decisionId: parent.id,
        commitmentId: child.id,
        expectedDecisionVersion: 1,
        expectedVersion: 1,
        clientRequestId: crypto.randomUUID(),
        action: 'accept',
        expectedParticipationVersion: 1,
        expectedConsentCycle: 1,
        role: 'manager',
      } as unknown as Parameters<typeof commitmentApi.act>[0]),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(mock).not.toHaveBeenCalled();
  });
  it('preserves the exact typed existing get/list/participation request boundaries', async () => {
    await commitmentApi.get(parent.id, child.id);
    await commitmentApi.participants(parent.id, child.id, 'opaque');
    expect(mock.mock.calls[0]).toEqual([
      'getDecisionCommitment',
      { decisionId: parent.id, commitmentId: child.id },
    ]);
    expect(mock.mock.calls[1]).toEqual([
      'listCommitmentParticipants',
      { decisionId: parent.id, commitmentId: child.id, limit: 50, cursor: 'opaque' },
    ]);
  });
});

it('M24-41: Escape closes details and restores focus to the invoking commitment button', async () => {
  await open();
  fireEvent.keyDown(screen.getByRole('heading', { name: child.title }), { key: 'Escape' });
  expect(screen.queryByRole('region', { name: 'Commitment details' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: child.title })).toHaveFocus();
});

for (const [action, status, label] of [
  ['accept', 'assigned', 'Accept assignment'],
  ['decline', 'assigned', 'Decline assignment'],
  ['submit', 'open', 'Submit for independent review'],
  ['cancel', 'open', 'Cancel commitment — not fulfilled'],
  ['reopen', 'fulfilled', 'Reopen with fresh consent'],
  ['accept-completion', 'submitted', 'Accept completion independently'],
  ['reject-completion', 'submitted', 'Reject completion with reason'],
] as const)
  it(`M24-39/50: ${action} sends the approved narrow payload with current versions`, async () => {
    child.status = status;
    if (status === 'open') participants[0].state = 'accepted';
    if (status === 'submitted') {
      child.submittedByAccountId = 'another';
      child.completionNote = 'Submitted note';
    }
    await open();
    fireEvent.change(screen.getByLabelText(/^Reason/), {
      target: { value: 'Explicit human reason' },
    });
    if (action === 'submit')
      fireEvent.change(screen.getByLabelText('Authored completion note'), {
        target: { value: 'Explicit authored submission' },
      });
    mock.mockImplementation(async (name) =>
      name === 'actOnDecisionCommitment' ? failure('CONFLICT') : response(name),
    );
    fireEvent.click(screen.getByRole('button', { name: label }));
    await screen.findByRole('alert');
    const p = mock.mock.calls.find(([n]) => n === 'actOnDecisionCommitment')![1] as Record<
      string,
      unknown
    >;
    expect(p).toMatchObject({
      decisionId: parent.id,
      commitmentId: child.id,
      expectedDecisionVersion: 1,
      expectedVersion: 1,
      action,
    });
    expect(p.clientRequestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(p).not.toHaveProperty('role');
    expect(p).not.toHaveProperty('actorAccountId');
    if (['accept', 'decline', 'submit'].includes(action))
      expect(p).toMatchObject({ expectedParticipationVersion: 1, expectedConsentCycle: 1 });
    if (action === 'cancel') expect(p.cancellationDisposition).toBe('ordinary');
    if (action.includes('completion')) expect(p).not.toHaveProperty('expectedParticipationVersion');
  });

for (const name of ['withdraw', 'revoke', 'confirm', 'accept-review'] as const)
  it(`M24-49/50: ${name} participation requires an explicit command and exact consent versions`, async () => {
    if (name === 'accept-review') {
      actor = 'reviewer';
      child.reviewerAccountId = actor;
      child.reviewerConsentCycle = 2;
      participants.push({
        ...self,
        id: 'commitmentparticipant_dddddddddddddddddddddddddddddddd',
        accountId: actor,
        role: 'reviewer',
        consentCycle: 2,
      });
    }
    if (name === 'confirm') participants[0].state = 'offered';
    await open();
    fireEvent.change(screen.getByLabelText(/^Reason/), {
      target: { value: 'Explicit participation decision' },
    });
    if (name === 'accept-review')
      fireEvent.change(screen.getByLabelText('Participation role'), {
        target: { value: 'reviewer' },
      });
    if (name === 'confirm' || name === 'revoke')
      fireEvent.change(screen.getByLabelText('Existing participant offer'), {
        target: { value: participants[0].id },
      });
    const label = {
      withdraw: 'Withdraw my consent',
      revoke: 'Revoke selected participation',
      confirm: 'Confirm assignee offer',
      'accept-review': 'Accept independent reviewer nomination',
    }[name];
    mock.mockImplementation(async (resolver) =>
      resolver === 'manageCommitmentParticipation' ? failure() : response(resolver),
    );
    fireEvent.click(screen.getByRole('button', { name: label }));
    await screen.findByRole('alert');
    const p = mock.mock.calls.find(([n]) => n === 'manageCommitmentParticipation')![1] as Record<
      string,
      unknown
    >;
    expect(p.action).toBe(name);
    expect(p.expectedParticipationVersion).toBe(1);
    expect(p.expectedConsentCycle).toBe(name === 'accept-review' ? 2 : 1);
    expect(p).not.toHaveProperty('actorAccountId');
    if (name === 'confirm' || name === 'revoke') expect(p.participantAccountId).toBe('manager');
    else expect(p).not.toHaveProperty('participantAccountId');
  });

it('M24-40: reviewer selection invalidates a pending evidence request immediately', async () => {
  const gate = deferred<unknown>();
  await open();
  mock.mockImplementation(async (name) =>
    name === 'getCommitmentJiraEvidence' ? gate.promise : response(name),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh Jira evidence' }));
  fireEvent.change(screen.getByLabelText('Participation role'), { target: { value: 'reviewer' } });
  await act(async () =>
    gate.resolve(
      success({
        availability: 'available',
        observedAt: TIME,
        workItem: {
          id: '1',
          key: 'SECRET-1',
          summary: 'Outdated selected consent',
          statusName: 'Done',
          projectKey: 'SECRET',
        },
      }),
    ),
  );
  expect(screen.queryByText(/Outdated selected consent/)).not.toBeInTheDocument();
});
it('M24-40/43: invalidating pending evidence keeps explicit refresh usable', async () => {
  const gate = deferred<unknown>();
  await open();
  mock.mockImplementation(async (name) =>
    name === 'getCommitmentJiraEvidence' ? gate.promise : response(name),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh Jira evidence' }));
  expect(screen.getByRole('button', { name: 'Refresh Jira evidence' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Participation role'), { target: { value: 'reviewer' } });
  expect(screen.getByRole('button', { name: 'Refresh Jira evidence' })).toBeEnabled();
  await act(async () => gate.resolve(success({ availability: 'unavailable', observedAt: TIME })));
  expect(screen.getByRole('button', { name: 'Refresh Jira evidence' })).toBeEnabled();
});
it('M24-39: editing scope sends only changed allowlisted fields and explicit evidence removal', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Scope title'), { target: { value: 'Revised scope' } });
  fireEvent.click(screen.getByLabelText('Remove current evidence association'));
  mock.mockImplementation(async (name) =>
    name === 'updateDecisionCommitment' ? failure() : response(name),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save commitment scope' }));
  await screen.findByRole('alert');
  expect(mock.mock.calls.find(([n]) => n === 'updateDecisionCommitment')![1]).toMatchObject({
    expectedVersion: 1,
    patch: { title: 'Revised scope', evidenceWorkLinkId: null },
  });
  expect(screen.getByLabelText('Scope title')).toHaveValue('Revised scope');
});
it('M24-50: reassignment proposes a confirmed account with fresh consent versions', async () => {
  participants.push({
    ...self,
    id: 'commitmentparticipant_dddddddddddddddddddddddddddd',
    accountId: 'other',
    state: 'accepted',
    version: 5,
    consentCycle: 3,
  });
  await open();
  fireEvent.change(screen.getByLabelText('Existing participant offer'), {
    target: { value: participants[1].id },
  });
  fireEvent.change(screen.getByLabelText(/^Reason/), {
    target: { value: 'Explicitly propose new assignee' },
  });
  mock.mockImplementation(async (name) =>
    name === 'actOnDecisionCommitment' ? failure() : response(name),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Propose reassignment with fresh acceptance' }),
  );
  await screen.findByRole('alert');
  expect(mock.mock.calls.find(([n]) => n === 'actOnDecisionCommitment')![1]).toMatchObject({
    action: 'reassign',
    assigneeAccountId: 'other',
    expectedParticipationVersion: 5,
    expectedConsentCycle: 3,
  });
});
it('M24-39/41: known validation rejection retains editable input for an explicit corrected submission', async () => {
  mock.mockImplementation(async (name) =>
    name === 'createDecisionCommitment' ? failure('VALIDATION_ERROR') : response(name),
  );
  render(<Commitments decision={decision} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open follow-through' }));
  const title = await screen.findByLabelText('Commitment title');
  fireEvent.change(title, { target: { value: 'Retained invalid input' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create commitment' }));
  await screen.findByText(/request was rejected by validation/);
  expect(title).toBeEnabled();
  expect(title).toHaveValue('Retained invalid input');
  fireEvent.change(title, { target: { value: 'Corrected input' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create commitment' }));
  await waitFor(() =>
    expect(mock.mock.calls.filter(([name]) => name === 'createDecisionCommitment')).toHaveLength(2),
  );
  expect(
    mock.mock.calls.filter(([name]) => name === 'createDecisionCommitment')[1][1],
  ).toMatchObject({ title: 'Corrected input' });
});
it('M24-43: identity failure leaves authored reads available and mutation controls unavailable', async () => {
  vi.mocked(view.getContext).mockRejectedValue(Error('context unavailable'));
  render(<Commitments decision={decision} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open follow-through' }));
  await screen.findByText(/Signed-in identity unavailable/);
  expect(screen.queryByRole('button', { name: 'Create commitment' })).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: child.title })).toBeVisible();
});
