import { invoke } from '@forge/bridge';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import type { DecisionDataExport } from './data-export/types';
import type { Decision, DecisionDetail } from './decisions/types';
import type { WorkLinkView } from './work-links/types';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(invoke);
const decision: Decision = {
  id: 'decision_11111111111111111111111111111111',
  title: 'Adopt a decision register',
  description: 'Create one durable place for architectural decisions.',
  rationale: 'A shared record reduces repeated debate.',
  projectKey: 'IMP',
  status: 'draft',
  ownerAccountId: 'account-owner',
  createdByAccountId: 'account-owner',
  version: 1,
  createdAt: '2026-10-28T12:00:00.000Z',
  updatedAt: '2026-10-28T12:00:00.000Z',
};
const detail: DecisionDetail = {
  decision,
  capabilities: {
    canEditDecision: true,
    allowedTransitions: ['proposed', 'archived'],
    canExportDecision: true,
    canCreateWorkLink: true,
    canRemoveWorkLink: true,
    canReactivateWorkLink: true,
    canRequestDeletionReview: true,
    canCancelDeletionReview: false,
  },
  auditEvents: [
    {
      id: 'audit_11111111111111111111111111111111',
      decisionId: decision.id,
      action: 'decision.created',
      actorAccountId: 'account-owner',
      occurredAt: decision.createdAt,
      decisionVersion: 1,
      changes: { status: { from: '(unset)', to: 'draft' } },
    },
  ],
};
const workLink: WorkLinkView = {
  link: {
    id: 'worklink_22222222222222222222222222222222',
    decisionId: decision.id,
    relationshipIntent: 'implements',
    creatorAccountId: 'account-owner',
    status: 'active',
    version: 1,
    createdAt: decision.createdAt,
    updatedAt: decision.updatedAt,
  },
  workItem: {
    availability: 'available',
    id: '10001',
    key: 'IMP-1',
    summary: 'Build decision work links',
    statusName: 'In Progress',
    projectKey: 'IMP',
  },
  evidence: {
    id: 'evidence_33333333333333333333333333333333',
    decisionId: decision.id,
    predicate: 'implements',
    evidenceClass: 'explicit-link',
    source: 'impactledger',
    observedAt: decision.updatedAt,
    availability: 'available',
    requiresConfirmation: false,
  },
};
const dataExport: DecisionDataExport = {
  schemaVersion: 'impactledger.decision-export.v2',
  exportId: 'export_44444444444444444444444444444444',
  generatedAt: '2026-10-29T14:00:00.000Z',
  scope: {
    type: 'single-decision',
    decisionId: decision.id,
    requestedByAccountId: 'account-owner',
    authorization: 'owner-or-creator',
    excludedCategories: ['mutation-receipts'],
  },
  decision: {
    classification: 'customer-authored-and-lifecycle',
    id: decision.id,
    title: decision.title,
    status: decision.status,
    version: decision.version,
  },
  deletionReview: {
    classification: 'historical-operational-evidence',
    state: 'none',
    physicalErasurePerformed: false,
  },
  auditHistory: {
    classification: 'historical-operational-evidence',
    order: 'occurredAt-descending-then-id',
    records: detail.auditEvents,
  },
  workLinks: {
    classification: 'stored-explicit-associations-with-live-jira-hydration',
    order: 'updatedAt-descending-then-id',
    records: [{ availability: 'unavailable', omitted: true }],
  },
  completeness: {
    complete: false,
    coverage: 'all-pages-read',
    snapshotConsistency: 'best-effort-non-transactional',
    allAvailablePagesRead: true,
    returned: { auditEvents: 1, workLinks: 1 },
    omitted: {
      unavailableWorkLinks: 1,
      providerUnavailableWorkLinks: 0,
      internalMutationRecords: 'all',
    },
    limitations: ['non-transactional-eventually-consistent-pagination'],
  },
  warnings: ['Downloaded copies are outside Forge access controls.'],
};

function success<T>(data: T) {
  return { ok: true as const, data };
}

function resolverMock({
  list = [decision],
  exportFailure = false,
}: { list?: Decision[]; exportFailure?: boolean } = {}) {
  mockedInvoke.mockImplementation((resolver) => {
    if (resolver === 'listDecisions') return Promise.resolve(success({ values: list }));
    if (resolver === 'getDecision') return Promise.resolve(success(detail));
    if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
    if (resolver === 'exportDecisionData') {
      return Promise.resolve(
        exportFailure
          ? { ok: false, error: { code: 'EXPORT_FAILED', message: 'Export is unavailable.' } }
          : success(dataExport),
      );
    }
    if (resolver === 'createDecision')
      return Promise.resolve(success({ decision, duplicate: false }));
    if (resolver === 'updateDecision')
      return Promise.resolve(success({ decision: { ...decision, version: 2 }, duplicate: false }));
    if (resolver === 'transitionDecision')
      return Promise.resolve(
        success({ decision: { ...decision, status: 'proposed', version: 2 }, duplicate: false }),
      );
    throw new Error(`Unexpected resolver: ${resolver}`);
  });
}

describe('Decision register', () => {
  beforeEach(() => {
    mockedInvoke.mockReset();
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:impactledger-export'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => cleanup());

  it('renders an accessible loading state while the register is requested', () => {
    mockedInvoke.mockReturnValue(new Promise(() => undefined));
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Decision register' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading decisions…');
    expect(mockedInvoke).toHaveBeenCalledWith('listDecisions', { limit: 20 });
  });

  it('renders the empty state and creation entry point', async () => {
    resolverMock({ list: [] });
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'No decisions yet' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Create decision' })).toHaveLength(2);
  });

  it('moves focus into creation and link forms', async () => {
    resolverMock();
    render(<App />);

    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'Create decision' }));
    expect(screen.getByLabelText('Title')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add Jira link' }));
    expect(screen.getByLabelText('Jira work-item key or ID')).toHaveFocus();
  });

  it('does not let an older detail response replace the latest selection', async () => {
    const second = { ...decision, id: 'decision_22222222222222222222222222222222', title: 'Newer' };
    let resolveFirst: ((value: unknown) => void) | undefined;
    mockedInvoke.mockImplementation((resolver, payload) => {
      if (resolver === 'listDecisions') {
        return Promise.resolve(success({ values: [decision, second] }));
      }
      if (resolver === 'getDecision' && payload?.decisionId === decision.id) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      if (resolver === 'getDecision') {
        return Promise.resolve(success({ ...detail, decision: second }));
      }
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: second.title });
    const detailButtons = screen.getAllByRole('button', { name: 'View details' });
    fireEvent.click(detailButtons[0]);
    fireEvent.click(detailButtons[1]);
    const details = screen.getByLabelText('Decision details');
    expect(await within(details).findByRole('heading', { name: second.title })).toBeInTheDocument();
    resolveFirst?.(success(detail));
    await waitFor(() =>
      expect(within(details).getByRole('heading', { name: second.title })).toBeInTheDocument(),
    );
  });

  it('shows the billing-gated storage error with a retry action', async () => {
    mockedInvoke.mockResolvedValue({
      ok: false,
      error: {
        code: 'STORAGE_UNAVAILABLE',
        message: 'Decision storage is not enabled while the zero-cost billing gate is unresolved.',
      },
    });
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Decision storage is not enabled');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('lists decisions and loads an auditable detail view', async () => {
    resolverMock();
    render(<App />);

    expect(await screen.findByRole('heading', { name: decision.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(await screen.findByRole('heading', { name: 'Audit history' })).toBeInTheDocument();
    expect(screen.getByText('account-owner')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to Proposed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate assessment' })).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('getDecision', { decisionId: decision.id });
  });

  it('uses server-derived capabilities to keep a non-owner detail view read-only', async () => {
    const viewerDetail: DecisionDetail = {
      ...detail,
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
    };
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(viewerDetail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [workLink] }));
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(await screen.findByText('Build decision work links')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show Jira relationships' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate assessment' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move to/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Jira link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download JSON' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Export decision data' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Request deletion review' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('No data-lifecycle changes are available to you.')).toBeInTheDocument();
  });

  it('records and cancels a deletion request without implying immediate erasure', async () => {
    let currentDetail = detail;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') {
        return Promise.resolve(success({ values: [currentDetail.decision] }));
      }
      if (resolver === 'getDecision') return Promise.resolve(success(currentDetail));
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'requestDecisionDeletion') {
        currentDetail = {
          ...detail,
          decision: {
            ...decision,
            version: 2,
            deletionState: 'requested',
            deletionRequestedAt: '2026-10-29T20:00:00.000Z',
            deletionRequestedByAccountId: 'account-owner',
          },
          capabilities: {
            canEditDecision: false,
            allowedTransitions: [],
            canExportDecision: true,
            canCreateWorkLink: false,
            canRemoveWorkLink: false,
            canReactivateWorkLink: false,
            canRequestDeletionReview: false,
            canCancelDeletionReview: true,
          },
        };
        return Promise.resolve(success({ decision: currentDetail.decision, duplicate: false }));
      }
      if (resolver === 'cancelDecisionDeletion') {
        currentDetail = { ...detail, decision: { ...decision, version: 3 } };
        return Promise.resolve(success({ decision: currentDetail.decision, duplicate: false }));
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Request deletion review' }));

    expect(screen.getByText(/no data will be erased automatically/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion request' }));
    expect(await screen.findByText(/Deletion request recorded/)).toBeInTheDocument();
    expect(await screen.findByText(/Content and links remain stored/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Jira link' })).not.toBeInTheDocument();
    expect(screen.getByText(/Link changes are frozen/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download JSON' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel deletion request' }));
    expect(await screen.findByText('Deletion request cancelled.')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Request deletion review' }),
    ).toBeInTheDocument();
  });

  it('downloads a permission-minimized JSON export and reports bounded completeness', async () => {
    resolverMock();
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));

    expect(await screen.findByText('JSON export downloaded.')).toBeInTheDocument();
    expect(screen.getByText(/best-effort, non-transactional snapshot/i)).toBeInTheDocument();
    expect(screen.getByText(/Some Jira-linked details were omitted/i)).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('exportDecisionData', {
      decisionId: decision.id,
    });
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:impactledger-export');
  });

  it('keeps a prepared export available when the browser download fails', async () => {
    resolverMock();
    vi.mocked(URL.createObjectURL).mockImplementation(() => {
      throw new Error('Downloads are blocked');
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/browser could not download/i);
    expect(screen.getByRole('button', { name: 'Retry download' })).toBeInTheDocument();
  });

  it('shows a retryable error when export preparation fails', async () => {
    resolverMock({ exportFailure: true });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Export is unavailable.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('ignores a stale export response after another decision is selected', async () => {
    const second = { ...decision, id: 'decision_22222222222222222222222222222222', title: 'Newer' };
    let resolveExport: ((value: unknown) => void) | undefined;
    mockedInvoke.mockImplementation((resolver, payload) => {
      if (resolver === 'listDecisions')
        return Promise.resolve(success({ values: [decision, second] }));
      if (resolver === 'getDecision') {
        const selected = payload?.decisionId === second.id ? second : decision;
        return Promise.resolve(success({ ...detail, decision: selected }));
      }
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'exportDecisionData') {
        return new Promise((resolve) => {
          resolveExport = resolve;
        });
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: second.title });
    const detailButtons = screen.getAllByRole('button', { name: 'View details' });
    fireEvent.click(detailButtons[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));
    fireEvent.click(detailButtons[1]);
    resolveExport?.(success(dataExport));

    await waitFor(() =>
      expect(screen.getByLabelText('Decision details')).toHaveTextContent('Newer'),
    );
    expect(screen.queryByText('JSON export downloaded.')).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('creates a decision with trusted ownership and prevents duplicate submission', async () => {
    let resolveCreate: ((value: unknown) => void) | undefined;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [] }));
      if (resolver === 'createDecision') {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: 'No decisions yet' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Create decision' })[0]);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: decision.title } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: decision.description },
    });
    fireEvent.change(screen.getByLabelText('Rationale'), { target: { value: decision.rationale } });
    fireEvent.change(screen.getByLabelText(/Jira project key/), { target: { value: 'imp' } });

    const createPanel = screen
      .getByRole('heading', { name: 'Create a decision' })
      .closest('section')!;
    const submit = within(createPanel).getByRole('button', { name: 'Create decision' });
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    fireEvent.click(submit);
    expect(
      mockedInvoke.mock.calls.filter(([resolver]) => resolver === 'createDecision'),
    ).toHaveLength(1);

    expect(mockedInvoke).toHaveBeenCalledWith('createDecision', {
      title: decision.title,
      description: decision.description,
      rationale: decision.rationale,
      projectKey: 'IMP',
      clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    resolveCreate?.(success({ decision, duplicate: false }));
    expect(await screen.findByRole('status')).toHaveTextContent('Decision created.');
  });

  it('renders backend field validation without exposing internal errors', async () => {
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [] }));
      return Promise.resolve({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Check the highlighted fields.',
          fieldErrors: { title: 'Must contain between 1 and 120 characters.' },
        },
      });
    });
    render(<App />);
    await screen.findByRole('heading', { name: 'No decisions yet' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Create decision' })[0]);
    const createPanel = screen
      .getByRole('heading', { name: 'Create a decision' })
      .closest('section')!;
    fireEvent.click(within(createPanel).getByRole('button', { name: 'Create decision' }));

    expect(
      await screen.findByText('Must contain between 1 and 120 characters.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
  });

  it('submits an allowed lifecycle transition with optimistic concurrency', async () => {
    resolverMock();
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move to Proposed' }));

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('transitionDecision', {
        decisionId: decision.id,
        expectedVersion: 1,
        status: 'proposed',
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );
  });

  it('requires and submits an approved successor when superseding', async () => {
    const approvedDecision = { ...decision, status: 'approved' as const, version: 3 };
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions')
        return Promise.resolve(success({ values: [approvedDecision] }));
      if (resolver === 'getDecision') {
        return Promise.resolve(
          success({
            ...detail,
            decision: approvedDecision,
            capabilities: {
              ...detail.capabilities,
              canEditDecision: false,
              allowedTransitions: ['superseded', 'archived'],
            },
          }),
        );
      }
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'transitionDecision') {
        return Promise.resolve(
          success({
            decision: { ...approvedDecision, status: 'superseded', version: 4 },
            duplicate: false,
          }),
        );
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: approvedDecision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    const supersede = await screen.findByRole('button', { name: 'Move to Superseded' });
    expect(supersede).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Approved successor decision ID'), {
      target: { value: 'decision_22222222222222222222222222222222' },
    });
    fireEvent.click(supersede);

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('transitionDecision', {
        decisionId: approvedDecision.id,
        expectedVersion: 3,
        status: 'superseded',
        successorDecisionId: 'decision_22222222222222222222222222222222',
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );
  });

  it('loads older audit pages and surfaces pagination failures', async () => {
    let auditCalls = 0;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') {
        return Promise.resolve(success({ ...detail, auditNextCursor: 'audit-page-2' }));
      }
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisionAudit') {
        auditCalls += 1;
        if (auditCalls === 1) {
          return Promise.resolve(
            success({
              values: [
                {
                  ...detail.auditEvents[0],
                  id: 'audit_22222222222222222222222222222222',
                  decisionVersion: 0,
                },
              ],
              nextCursor: 'audit-page-3',
            }),
          );
        }
        return Promise.resolve({
          ok: false,
          error: { code: 'INTERNAL_ERROR', message: 'Audit history is temporarily unavailable.' },
        });
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load older events' }));

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('listDecisionAudit', {
        decisionId: decision.id,
        cursor: 'audit-page-2',
        limit: 50,
      }),
    );
    expect(await screen.findByText(/Version 0/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Load older events' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Audit history is temporarily unavailable.',
    );
  });

  it('creates a Jira work link and refreshes the visible link list', async () => {
    let linkListCalls = 0;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        linkListCalls += 1;
        return Promise.resolve(success({ values: linkListCalls > 1 ? [workLink] : [] }));
      }
      if (resolver === 'createDecisionWorkLink') {
        return Promise.resolve(success({ ...workLink, duplicate: false }));
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add Jira link' }));
    fireEvent.change(screen.getByLabelText('Jira work-item key or ID'), {
      target: { value: 'imp-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link work item' }));

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('createDecisionWorkLink', {
        decisionId: decision.id,
        jiraIssue: 'IMP-1',
        relationshipIntent: 'implements',
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );
    expect(await screen.findByText('Build decision work links')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Jira work item linked.');
  });

  it('renders one neutral unavailable state without protected Jira metadata', async () => {
    const restricted = {
      ...workLink,
      workItem: { availability: 'unavailable' as const },
      evidence: { ...workLink.evidence, availability: 'unavailable' as const },
    };
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [restricted] }));
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(await screen.findByText(/details are unavailable or not visible/)).toBeInTheDocument();
    expect(screen.queryByText('Build decision work links')).not.toBeInTheDocument();
    expect(screen.queryByText('IMP-1')).not.toBeInTheDocument();
  });

  it('renders deterministic Jira relationship evidence and partial-result guidance', async () => {
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [workLink] }));
      }
      if (resolver === 'listDecisionRelationshipEvidence') {
        return Promise.resolve(
          success({
            source: workLink.workItem,
            values: [
              {
                evidence: {
                  id: 'evidence_66666666666666666666666666666666',
                  decisionId: decision.id,
                  predicate: 'blocks',
                  evidenceClass: 'observed-product-relationship',
                  source: 'jira-rest',
                  observedAt: decision.updatedAt,
                  availability: 'available',
                  requiresConfirmation: false,
                  direction: 'outward',
                  sourceRelationshipType: 'Blocks',
                  explanation:
                    'This relationship may warrant review. The available evidence does not establish that the decision caused the observed work.',
                },
                relationship: {
                  direction: 'outward',
                  label: 'blocks',
                  typeName: 'Blocks',
                  availability: 'available',
                  target: {
                    id: '10002',
                    key: 'IMP-2',
                    summary: 'Dependent delivery',
                    statusName: 'To Do',
                    projectKey: 'IMP',
                  },
                },
              },
            ],
            coverage: {
              processingState: 'partial',
              visibilityCoverage: 'current-viewer',
              globalCoverage: 'not-verifiable',
            },
            partial: true,
            limitations: ['one-or-more-related-items-unavailable'],
          }),
        );
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show Jira relationships' }));

    expect(await screen.findByText(/Dependent delivery/)).toBeInTheDocument();
    expect(screen.getByText(/does not establish/)).toBeInTheDocument();
    expect(screen.getByText(/could not be fully processed/)).toBeInTheDocument();
    expect(screen.getByText(/available to your current account/)).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('listDecisionRelationshipEvidence', {
      decisionId: decision.id,
      workLinkId: workLink.link.id,
      limit: 10,
    });
  });

  it('shows viewer-scoped coverage without a warning when returned relationships are complete', async () => {
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [workLink] }));
      }
      if (resolver === 'listDecisionRelationshipEvidence') {
        return Promise.resolve(
          success({
            source: workLink.workItem,
            values: [],
            coverage: {
              processingState: 'complete',
              visibilityCoverage: 'current-viewer',
              globalCoverage: 'not-verifiable',
            },
            partial: false,
            limitations: [],
          }),
        );
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show Jira relationships' }));

    expect(await screen.findByText(/available to your current account/)).toBeInTheDocument();
    expect(screen.getByText(/no visible issue-link relationships/)).toBeInTheDocument();
    expect(screen.queryByText(/could not be fully processed/)).not.toBeInTheDocument();
  });

  it.each(['permission denial', 'ambiguous 404', 'provider failure'])(
    'renders a neutral partial state after relationship target %s',
    async () => {
      mockedInvoke.mockImplementation((resolver) => {
        if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
        if (resolver === 'getDecision') return Promise.resolve(success(detail));
        if (resolver === 'listDecisionWorkLinks') {
          return Promise.resolve(success({ values: [workLink] }));
        }
        if (resolver === 'listDecisionRelationshipEvidence') {
          return Promise.resolve(
            success({
              source: workLink.workItem,
              values: [],
              coverage: {
                processingState: 'partial',
                visibilityCoverage: 'current-viewer',
                globalCoverage: 'not-verifiable',
              },
              partial: true,
              limitations: ['one-or-more-related-items-unavailable'],
            }),
          );
        }
        throw new Error(`Unexpected resolver: ${resolver}`);
      });
      render(<App />);
      await screen.findByRole('heading', { name: decision.title });
      fireEvent.click(screen.getByRole('button', { name: 'View details' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Show Jira relationships' }));

      expect(await screen.findByText(/could not be fully processed/)).toBeInTheDocument();
      expect(screen.getByText(/available to your current account/)).toBeInTheDocument();
      expect(screen.getByText(/no visible issue-link relationships/)).toBeInTheDocument();
      expect(
        screen.queryByText(/Privileged dependency|privately blocks|SECRET-99/),
      ).not.toBeInTheDocument();
    },
  );

  it('distinguishes neutral item unavailability from provider failures', async () => {
    const unavailableLinks: WorkLinkView[] = [
      {
        ...workLink,
        workItem: { availability: 'unavailable' },
        evidence: { ...workLink.evidence, availability: 'unavailable' },
      },
      {
        ...workLink,
        link: { ...workLink.link, id: 'worklink_44444444444444444444444444444444' },
        workItem: { availability: 'provider-unavailable' },
        evidence: {
          ...workLink.evidence,
          id: 'evidence_55555555555555555555555555555555',
          availability: 'provider-unavailable',
        },
      },
    ];
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: unavailableLinks }));
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(await screen.findByText(/details are unavailable or not visible/)).toBeInTheDocument();
    expect(screen.getByText(/temporarily unavailable/)).toBeInTheDocument();
  });

  it('renders link-specific validation errors from the resolver', async () => {
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'createDecisionWorkLink') {
        return Promise.resolve({
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Check the highlighted fields.',
            fieldErrors: { jiraIssue: 'Enter a Jira work-item key or numeric ID.' },
          },
        });
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add Jira link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link work item' }));

    expect(
      await screen.findByText('Enter a Jira work-item key or numeric ID.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Jira work-item key or ID')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('requires confirmation and sends the current link version before removal', async () => {
    let removed = false;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: removed ? [] : [workLink] }));
      }
      if (resolver === 'removeDecisionWorkLink') {
        removed = true;
        return Promise.resolve(
          success({
            ...workLink,
            link: { ...workLink.link, status: 'removed', version: 2 },
            duplicate: false,
          }),
        );
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(screen.getByText(/Remove this durable link/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));

    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('removeDecisionWorkLink', {
        decisionId: decision.id,
        workLinkId: workLink.link.id,
        expectedVersion: 1,
        clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    );
    expect(await screen.findByText(/No Jira work items are linked/)).toBeInTheDocument();
  });

  it('keeps a stale link visible when optimistic removal conflicts', async () => {
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [workLink] }));
      }
      if (resolver === 'removeDecisionWorkLink') {
        return Promise.resolve({
          ok: false,
          error: {
            code: 'CONFLICT',
            message: 'This work link changed. Reload it before trying again.',
          },
        });
      }
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This work link changed. Reload it before trying again.',
    );
    expect(screen.getByText('Build decision work links')).toBeInTheDocument();
  });
});
