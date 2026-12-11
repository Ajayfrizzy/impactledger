import { invoke, view } from '@forge/bridge';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import { RelationshipEvidence } from './work-links/RelationshipEvidence';
import { DecisionExport } from './data-export/DecisionExport';
import type { RelationshipEvidencePage } from './work-links/types';
import type { DecisionDataExport } from './data-export/types';
import type { Decision, DecisionDetail } from './decisions/types';
import type { WorkLinkView } from './work-links/types';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  view: {
    getContext: vi.fn(async () => ({
      accountId: 'account-owner',
      cloudId: '11111111-1111-4111-8111-111111111111',
    })),
  },
}));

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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function evidencePage(key = 'WEB-1', nextCursor?: string): RelationshipEvidencePage {
  return {
    source: workLink.workItem,
    values: [
      {
        evidence: {
          ...workLink.evidence,
          id: `evidence-${key}`,
          evidenceClass: 'observed-product-relationship',
          source: 'jira-rest',
        },
        relationship: {
          direction: 'outward',
          label: 'blocks',
          typeName: 'Blocks',
          availability: 'available',
          target: {
            id: key,
            key,
            summary: `Review ${key}`,
            statusName: 'Backlog',
            projectKey: 'WEB',
          },
        },
      },
    ],
    nextCursor,
    coverage: {
      processingState: 'complete',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    },
    partial: false,
    limitations: [],
  };
}
function success<T>(data: T) {
  return { ok: true as const, data };
}

function resolverMock({
  list = [decision],
  exportFailure = false,
}: { list?: Decision[]; exportFailure?: boolean } = {}) {
  mockedInvoke.mockImplementation((resolver) => {
    if (resolver === 'listDecisionChanges')
      return Promise.resolve(
        success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
      );
    if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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

  it('renders an accessible loading state while the register is requested', async () => {
    mockedInvoke.mockReturnValue(new Promise(() => undefined));
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Decision register' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading decisions…');
    await waitFor(() => expect(mockedInvoke).toHaveBeenCalledWith('listDecisions', { limit: 20 }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Impact map',
      }),
    );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(viewerDetail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [workLink] }));
      }
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      throw new Error(`Unexpected resolver: ${resolver}`);
    });

    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    expect(await screen.findByText('Build decision work links')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show Jira relationships' })).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Impact map',
      }),
    );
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
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
    expect(screen.getByText('No data-lifecycle changes are available to you.')).toBeInTheDocument();
  });

  it('records and cancels a deletion request without implying immediate erasure', async () => {
    let currentDetail = detail;
    mockedInvoke.mockImplementation((resolver) => {
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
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
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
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
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/browser could not download/i);
    expect(screen.getByRole('button', { name: 'Retry download' })).toBeInTheDocument();
  });

  it('shows a retryable error when export preparation fails', async () => {
    resolverMock({ exportFailure: true });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      throw new Error(`Unexpected resolver: ${resolver}`);
    });
    render(<App />);
    await screen.findByRole('heading', { name: second.title });
    const detailButtons = screen.getAllByRole('button', { name: 'View details' });
    fireEvent.click(detailButtons[0]);
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Download JSON' }));
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Decisions',
      }),
    );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [] }));
      if (resolver === 'createDecision') {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        linkListCalls += 1;
        return Promise.resolve(success({ values: linkListCalls > 1 ? [workLink] : [] }));
      }
      if (resolver === 'createDecisionWorkLink') {
        return Promise.resolve(success({ ...workLink, duplicate: false }));
      }
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: [restricted] }));
      }
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
        if (resolver === 'listDecisionChanges')
          return Promise.resolve(
            success({
              values: [],
              coverage: 'bounded-observation',
              hasMore: false,
              complete: false,
            }),
          );
        if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
        if (resolver === 'listDecisionChanges')
          return Promise.resolve(
            success({
              values: [],
              coverage: 'bounded-observation',
              hasMore: false,
              complete: false,
            }),
          );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
      if (resolver === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
      if (resolver === 'getDecision') return Promise.resolve(success(detail));
      if (resolver === 'listDecisionWorkLinks') {
        return Promise.resolve(success({ values: unavailableLinks }));
      }
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
      if (resolver === 'listDecisionCommitments') return Promise.resolve(success({ values: [] }));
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
      if (resolver === 'listDecisionChanges')
        return Promise.resolve(
          success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
        );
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
  for (const openerIndex of [0, 1]) {
    it(`R-G01.I: cancelling creation restores opener ${openerIndex} without a mutation`, async () => {
      mockedInvoke.mockResolvedValue(success({ values: [] }));
      render(<App />);
      await screen.findByRole('heading', { name: 'No decisions yet' });
      const opener = screen.getAllByRole('button', { name: 'Create decision' })[openerIndex];
      opener.focus();
      fireEvent.click(opener);
      expect(screen.getByLabelText('Title')).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(opener).toHaveFocus());
      expect(mockedInvoke.mock.calls.every(([name]) => name !== 'createDecision')).toBe(true);
    });
  }

  it('R-G01.I: cancelling editing restores the newly rendered Edit control', async () => {
    mockedInvoke.mockImplementation((name) =>
      Promise.resolve(
        success(
          name === 'listDecisions'
            ? { values: [decision] }
            : name === 'getDecision'
              ? detail
              : { values: [] },
        ),
      ),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    const edit = await screen.findByRole('button', { name: 'Edit' });
    edit.focus();
    fireEvent.click(edit);
    expect(screen.getByLabelText('Title')).toHaveFocus();
    expect(edit).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus());
    expect(mockedInvoke.mock.calls.every(([name]) => name !== 'updateDecision')).toBe(true);
  });

  for (const outcome of ['resolve', 'reject'] as const) {
    it(`R-G01.I: focused retry hands off to loading then ${outcome} content`, async () => {
      const retry = deferred<unknown>();
      mockedInvoke
        .mockRejectedValueOnce(new Error('Register unavailable'))
        .mockReturnValueOnce(retry.promise);
      render(<App />);
      const alert = await screen.findByRole('alert');
      const button = within(alert).getByRole('button', { name: 'Try again' });
      button.focus();
      fireEvent.click(button);
      expect(screen.getByRole('status')).toHaveFocus();
      await act(async () => {
        if (outcome === 'resolve') retry.resolve(success({ values: [] }));
        else retry.reject(new Error('Still unavailable'));
      });
      expect(
        outcome === 'reject'
          ? screen.getByRole('alert')
          : screen.getByLabelText('Decision register results'),
      ).toHaveFocus();
      expect(mockedInvoke).toHaveBeenCalledTimes(2);
    });
  }

  it('R-G01.I: retry completion does not steal focus after the user moves elsewhere', async () => {
    const retry = deferred<unknown>();
    mockedInvoke.mockRejectedValueOnce(new Error('Unavailable')).mockReturnValueOnce(retry.promise);
    render(<App />);
    const button = await screen.findByRole('button', { name: 'Try again' });
    button.focus();
    fireEvent.click(button);
    const create = await screen.findByRole('button', { name: 'Create decision' });
    create.focus();
    await act(async () => retry.resolve(success({ values: [] })));
    expect(create).toHaveFocus();
  });

  it('R-G01.I: initial loading completion does not autofocus ordinary results', async () => {
    const first = deferred<unknown>();
    mockedInvoke.mockReturnValue(first.promise);
    render(<App />);
    const create = await screen.findByRole('button', { name: 'Create decision' });
    create.focus();
    await act(async () => first.resolve(success({ values: [] })));
    expect(create).toHaveFocus();
  });

  it('R-G01.I: closing decision details returns focus to its surviving list control', async () => {
    mockedInvoke.mockImplementation((name) =>
      Promise.resolve(
        success(
          name === 'listDecisions'
            ? { values: [decision] }
            : name === 'getDecision'
              ? detail
              : { values: [] },
        ),
      ),
    );
    render(<App />);
    const opener = await screen.findByRole('button', { name: 'View details' });
    opener.focus();
    fireEvent.click(opener);
    const close = await screen.findByRole('button', { name: 'Close decision details' });
    close.focus();
    fireEvent.click(close);
    expect(opener).toHaveFocus();
  });

  for (const moveAway of [false, true]) {
    it(`R-G01.I: successful edit focus respects user move ${moveAway}`, async () => {
      const save = deferred<unknown>();
      mockedInvoke.mockImplementation((name) =>
        name === 'updateDecision'
          ? save.promise
          : Promise.resolve(
              success(
                name === 'listDecisions'
                  ? { values: [decision] }
                  : name === 'getDecision'
                    ? detail
                    : { values: [] },
              ),
            ),
      );
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
      const button = screen.getByRole('button', { name: 'Save changes' });
      button.focus();
      fireEvent.click(button);
      const create = screen.getByRole('button', { name: 'Create decision' });
      if (moveAway) create.focus();
      await act(async () =>
        save.resolve(success({ decision: { ...decision, version: 2 }, duplicate: false })),
      );
      const status = await screen.findByRole('status');
      expect(status).toHaveTextContent('Decision updated.');
      expect(moveAway ? create : status).toHaveFocus();
    });
  }

  it('R-G01.I: an immediately resolved edit retains its focus handoff until form removal', async () => {
    mockedInvoke.mockImplementation((name) =>
      Promise.resolve(
        success(
          name === 'listDecisions'
            ? { values: [decision] }
            : name === 'getDecision'
              ? detail
              : name === 'updateDecision'
                ? { decision: { ...decision, version: 2 }, duplicate: false }
                : { values: [] },
        ),
      ),
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const button = screen.getByRole('button', { name: 'Save changes' });
    button.focus();
    fireEvent.click(button);
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status).toHaveFocus());
    expect(status).toHaveTextContent('Decision updated.');
    const dismiss = screen.getByRole('button', { name: 'Dismiss notification' });
    dismiss.focus();
    fireEvent.click(dismiss);
    expect(screen.getByRole('button', { name: 'Create decision' })).toHaveFocus();
    expect(status).not.toBeInTheDocument();
  });

  it('F1/F11: named pending register and detail reads prevent duplicates and recover after rejection', async () => {
    const list = deferred<unknown>();
    const detailRequest = deferred<unknown>();
    mockedInvoke.mockImplementation((name) =>
      name === 'listDecisions'
        ? list.promise
        : name === 'getDecision'
          ? detailRequest.promise
          : Promise.resolve(success({ values: [] })),
    );
    render(<App />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Loading decisions'));
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeDisabled();
    await act(async () => list.resolve(success({ values: [decision] })));
    expect(screen.getByRole('button', { name: 'Apply filters' })).toBeEnabled();
    const select = screen.getByRole('button', { name: 'View details' });
    fireEvent.click(select);
    fireEvent.click(select);
    expect(select).toBeDisabled();
    expect(within(screen.getByLabelText('Decision details')).getByRole('status')).toHaveTextContent(
      'Loading decision',
    );
    expect(mockedInvoke.mock.calls.filter(([name]) => name === 'getDecision')).toHaveLength(1);
    await act(async () => detailRequest.reject(new Error('Detail unavailable')));
    expect(screen.getByRole('alert')).toHaveTextContent('Detail unavailable');
    expect(select).toBeEnabled();
    mockedInvoke.mockImplementation((name) =>
      Promise.resolve(
        success(
          name === 'getDecision'
            ? detail
            : name === 'listDecisionChanges'
              ? { values: [], coverage: 'bounded-observation', hasMore: false, complete: false }
              : { values: [] },
        ),
      ),
    );
    fireEvent.click(select);
    expect(await screen.findByRole('heading', { name: 'Audit history' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('F1/F10: register rejection clears loading and permits explicit accessible retry', async () => {
    const retry = deferred<unknown>();
    mockedInvoke
      .mockRejectedValueOnce(new Error('Register unavailable'))
      .mockReturnValueOnce(retry.promise);
    render(<App />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('listDecisions · UNAVAILABLE');
    expect(alert).not.toHaveTextContent('Register unavailable');
    const button = screen.getByRole('button', { name: 'Try again' });
    button.focus();
    expect(button).toHaveFocus();
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Loading decisions'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => retry.resolve(success({ values: [] })));
    expect(screen.getByRole('heading', { name: 'No decisions yet' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledTimes(2);
  });

  it('F2/F10/F11: evidence rejection clears on explicit retry without duplicate requests', async () => {
    const pending = deferred<unknown>();
    mockedInvoke
      .mockRejectedValueOnce(new Error('Evidence unavailable'))
      .mockReturnValueOnce(pending.promise);
    render(<RelationshipEvidence decisionId={decision.id} workLinkId={workLink.link.id} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Jira relationship evidence');
    expect(await screen.findByRole('alert')).toHaveTextContent('Evidence unavailable');
    const retry = screen.getByRole('button', { name: 'Retry evidence' });
    retry.focus();
    expect(retry).toHaveFocus();
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(mockedInvoke).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => pending.resolve(success(evidencePage())));
    expect(screen.getByText(/Review WEB-1/)).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('available to your current account');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('F6/F9/F10/F11: pagination failure retains records and cursor for explicit deduplicated retry', async () => {
    const pending = deferred<unknown>();
    const retry = deferred<unknown>();
    const first = evidencePage('WEB-1', 'cursor-one');
    first.coverage.processingState = 'partial';
    first.partial = true;
    mockedInvoke
      .mockResolvedValueOnce(success(first))
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(retry.promise);
    render(<RelationshipEvidence decisionId={decision.id} workLinkId={workLink.link.id} />);
    await screen.findByText(/Review WEB-1/);
    const more = screen.getByRole('button', { name: 'Load more relationships' });
    more.focus();
    fireEvent.click(more);
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Loading relationships…' })).toBeDisabled();
    expect(mockedInvoke).toHaveBeenCalledTimes(2);
    await act(async () => pending.reject(new Error('Next page unavailable')));
    expect(screen.getByRole('alert')).toHaveTextContent('Next page unavailable');
    expect(screen.getByText(/Review WEB-1/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('could not be fully processed');
    const button = screen.getByRole('button', { name: 'Retry evidence' });
    expect(button).toBeEnabled();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mockedInvoke).toHaveBeenCalledTimes(3);
    expect(mockedInvoke.mock.calls[2]).toEqual([
      'listDecisionRelationshipEvidence',
      { decisionId: decision.id, workLinkId: workLink.link.id, cursor: 'cursor-one', limit: 10 },
    ]);
    const second = evidencePage('WEB-2');
    second.values.unshift(first.values[0]);
    await act(async () => retry.resolve(success(second)));
    expect(screen.getAllByText(/Review WEB-1/)).toHaveLength(1);
    expect(screen.getByText(/Review WEB-2/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Load more relationships' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('could not be fully processed');
  });

  it('F5: evidence selection hides old data and ignores late pagination completion', async () => {
    const old = deferred<unknown>();
    const current = deferred<unknown>();
    mockedInvoke
      .mockResolvedValueOnce(success(evidencePage('OLD-1', 'next')))
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const view = render(<RelationshipEvidence decisionId="first" workLinkId="first-link" />);
    await screen.findByText(/Review OLD-1/);
    fireEvent.click(screen.getByRole('button', { name: 'Load more relationships' }));
    view.rerender(<RelationshipEvidence decisionId="second" workLinkId="second-link" />);
    expect(screen.queryByText(/Review OLD-1/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading Jira relationship evidence');
    await act(async () => current.resolve(success(evidencePage('NEW-1'))));
    await act(async () => old.resolve(success(evidencePage('STALE-1'))));
    expect(screen.getByText(/Review NEW-1/)).toBeInTheDocument();
    expect(screen.queryByText(/Review STALE-1/)).not.toBeInTheDocument();
  });

  it('F4/F10/F11: export rejection recovers explicitly and pending actions do not duplicate requests', async () => {
    const pending = deferred<unknown>();
    const retry = deferred<unknown>();
    mockedInvoke.mockReturnValueOnce(pending.promise).mockReturnValueOnce(retry.promise);
    render(<DecisionExport decisionId={decision.id} />);
    const download = screen.getByRole('button', { name: 'Download JSON' });
    fireEvent.click(download);
    fireEvent.click(download);
    expect(mockedInvoke).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Preparing…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Preparing a bounded');
    await act(async () => pending.reject(new Error('Export unavailable')));
    expect(screen.getByRole('alert')).toHaveTextContent('Export unavailable');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    const again = screen.getByRole('button', { name: 'Try again' });
    again.focus();
    expect(again).toHaveFocus();
    fireEvent.click(again);
    fireEvent.click(again);
    expect(mockedInvoke).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => retry.resolve(success(dataExport)));
    expect(screen.getByRole('status')).toHaveTextContent('JSON export downloaded');
    expect(screen.getByRole('button', { name: 'Refresh export' })).toBeEnabled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
    expect(
      mockedInvoke.mock.calls.every(
        ([name, payload]) =>
          name === 'exportDecisionData' &&
          JSON.stringify(payload) === JSON.stringify({ decisionId: decision.id }),
      ),
    ).toBe(true);
  });

  for (const failure of ['blob', 'anchor'] as const) {
    it(`F7/F8: ${failure} failure keeps prepared data and retry downloads without a resolver call`, async () => {
      mockedInvoke.mockResolvedValue(success(dataExport));
      if (failure === 'blob')
        vi.spyOn(globalThis, 'Blob').mockImplementationOnce(() => {
          throw new Error('Blob unavailable');
        });
      else
        vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => {
          throw new Error('Anchor unavailable');
        });
      render(<DecisionExport decisionId={decision.id} />);
      fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('export was prepared');
      expect(document.querySelectorAll('a[download]')).toHaveLength(0);
      const retry = screen.getByRole('button', { name: 'Retry download' });
      retry.focus();
      expect(retry).toHaveFocus();
      fireEvent.click(retry);
      await screen.findByText('JSON export downloaded.');
      expect(screen.getByRole('status')).toHaveTextContent('JSON export downloaded');
      expect(mockedInvoke).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:impactledger-export');
      const blob = vi.mocked(URL.createObjectURL).mock.calls.at(-1)?.[0] as Blob;
      const contents = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
      expect(JSON.parse(contents)).toEqual(dataExport);
      expect(JSON.parse(contents).schemaVersion).toBe('impactledger.decision-export.v2');
    });
  }

  it('F5: changed export selection blocks obsolete downloads and clears prepared state', async () => {
    const old = deferred<unknown>();
    mockedInvoke
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(
        success({ ...dataExport, scope: { ...dataExport.scope, decisionId: 'second' } }),
      );
    const view = render(<DecisionExport decisionId="first" />);
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    view.rerender(<DecisionExport decisionId="second" />);
    expect(screen.getByRole('button', { name: 'Download JSON' })).toBeEnabled();
    await act(async () => old.resolve(success(dataExport)));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByText('JSON export downloaded.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    await screen.findByText('JSON export downloaded.');
    expect(screen.getByRole('status')).toHaveTextContent('JSON export downloaded');
    view.rerender(<DecisionExport decisionId="third" />);
    expect(
      screen.queryByRole('button', { name: 'Download this JSON again' }),
    ).not.toBeInTheDocument();
  });

  it('F9: export status distinguishes bounded processing and provider-unavailable omissions', async () => {
    mockedInvoke.mockResolvedValue(
      success({
        ...dataExport,
        completeness: {
          ...dataExport.completeness,
          coverage: 'bounded-partial',
          omitted: {
            ...dataExport.completeness.omitted,
            unavailableWorkLinks: 0,
            providerUnavailableWorkLinks: 1,
          },
        },
      }),
    );
    render(<DecisionExport decisionId={decision.id} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    await screen.findByText('JSON export downloaded.');
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('bounded partial');
    expect(status).toHaveTextContent('visibility could not be verified');
    expect(status).toHaveTextContent('best-effort, non-transactional snapshot');
    expect(status).not.toHaveTextContent('globally complete');
  });
  it('F1/F11: rejected creation retains input and reenables explicit submission without automatic retries', async () => {
    const pending = deferred<unknown>();
    mockedInvoke.mockImplementation((name) =>
      name === 'createDecision' ? pending.promise : Promise.resolve(success({ values: [] })),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'No decisions yet' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Create decision' })[0]);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Retained title' } });
    const createPanel = screen
      .getByRole('heading', { name: 'Create a decision' })
      .closest('section')!;
    const save = within(createPanel).getByRole('button', { name: 'Create decision' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(mockedInvoke.mock.calls.filter(([name]) => name === 'createDecision')).toHaveLength(1);
    await act(async () => pending.reject(new Error('Save unavailable')));
    expect(screen.getByRole('alert')).toHaveTextContent('Save unavailable');
    expect(screen.getByLabelText('Title')).toHaveValue('Retained title');
    expect(within(createPanel).getByRole('button', { name: 'Create decision' })).toBeEnabled();
    expect(mockedInvoke.mock.calls.filter(([name]) => name === 'createDecision')).toHaveLength(1);
  });

  for (const outcome of ['resolve', 'reject'] as const) {
    it(`F5: late ${outcome} detail completion cannot replace the selected decision`, async () => {
      const old = deferred<unknown>();
      const second = { ...decision, id: 'second', title: 'Current selection' };
      mockedInvoke.mockImplementation((name, payload) =>
        name === 'listDecisions'
          ? Promise.resolve(success({ values: [decision, second] }))
          : name === 'getDecision'
            ? payload?.decisionId === decision.id
              ? old.promise
              : Promise.resolve(success({ ...detail, decision: second }))
            : Promise.resolve(
                success(
                  name === 'listDecisionChanges'
                    ? {
                        values: [],
                        coverage: 'bounded-observation',
                        hasMore: false,
                        complete: false,
                      }
                    : { values: [] },
                ),
              ),
      );
      render(<App />);
      await screen.findByRole('heading', { name: second.title });
      const buttons = screen.getAllByRole('button', { name: 'View details' });
      fireEvent.click(buttons[0]);
      fireEvent.click(buttons[1]);
      const panel = screen.getByLabelText('Decision details');
      await within(panel).findByRole('heading', { name: second.title });
      await act(async () => {
        if (outcome === 'resolve') old.resolve(success(detail));
        else old.reject(new Error('Old detail failure'));
      });
      expect(within(panel).getByRole('heading', { name: second.title })).toBeInTheDocument();
      expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
      expect(
        within(panel).queryByRole('heading', { name: decision.title }),
      ).not.toBeInTheDocument();
    });

    it(`F5: late ${outcome} initial evidence completion cannot overwrite newer selection`, async () => {
      const old = deferred<unknown>();
      mockedInvoke
        .mockReturnValueOnce(old.promise)
        .mockResolvedValueOnce(success(evidencePage('CURRENT-1')));
      const view = render(<RelationshipEvidence decisionId="first" workLinkId="first-link" />);
      view.rerender(<RelationshipEvidence decisionId="second" workLinkId="second-link" />);
      await screen.findByText(/Review CURRENT-1/);
      await act(async () => {
        if (outcome === 'resolve') old.resolve(success(evidencePage('OLD-1')));
        else old.reject(new Error('Old evidence failure'));
      });
      expect(screen.getByText(/Review CURRENT-1/)).toBeInTheDocument();
      expect(screen.queryByText(/Review OLD-1/)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  }

  it('F9/F10: complete evidence with legacy aliases keeps its viewer limitation discoverable', async () => {
    const page = evidencePage();
    page.values = [];
    mockedInvoke.mockResolvedValue(success(page));
    render(<RelationshipEvidence decisionId={decision.id} workLinkId={workLink.link.id} />);
    expect(
      await screen.findByText('Jira reports no visible issue-link relationships.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'absence of a relationship does not guarantee that none exists',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(/globally complete/i)).not.toBeInTheDocument();
  });

  it('F10: native recovery controls preserve logical document order and focusable names', async () => {
    mockedInvoke.mockRejectedValueOnce(new Error('Evidence unavailable'));
    render(<RelationshipEvidence decisionId={decision.id} workLinkId={workLink.link.id} />);
    const alert = await screen.findByRole('alert');
    const retry = screen.getByRole('button', { name: 'Retry evidence' });
    expect(alert).toContainElement(retry);
    expect(retry).toHaveAttribute('type', 'button');
    expect(retry.tabIndex).toBe(0);
    expect(retry).not.toHaveAttribute('aria-hidden');
    retry.focus();
    expect(document.activeElement).toBe(retry);
  });
});

it('R-G02C2 capability removal suppresses an outstanding valid follow-through export', async () => {
  cleanup();
  let allowed = true;
  let finish: (value: unknown) => void = () => {};
  mockedInvoke.mockImplementation((name) => {
    if (name === 'listDecisions') return Promise.resolve(success({ values: [decision] }));
    if (name === 'getDecision')
      return Promise.resolve(
        success({
          ...detail,
          capabilities: { ...detail.capabilities, canExportFollowThrough: allowed },
        }),
      );
    if (name === 'listDecisionWorkLinks') return Promise.resolve(success({ values: [] }));
    if (name === 'exportDecisionFollowThrough')
      return new Promise((r) => {
        finish = r;
      }) as ReturnType<typeof invoke>;
    if (name === 'listDecisionChanges')
      return Promise.resolve(
        success({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false }),
      );
    throw new Error('Unexpected operation');
  });
  const create = vi.fn();
  URL.createObjectURL = create;
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
  await screen.findByRole('heading', { name: 'Audit history' });
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
      name: 'Data and lifecycle',
    }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Download follow-through JSON' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close decision details' }));
  allowed = false;
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
      name: 'Decisions',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'View details' }));
  await screen.findByRole('heading', { name: 'Audit history' });
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
      name: 'Data and lifecycle',
    }),
  );
  expect(screen.queryByRole('button', { name: 'Download follow-through JSON' })).toBeNull();
  const { validResponse } = await import('./data-export/follow-through-fixture');
  const old = validResponse();
  old.data.decision.id = decision.id;
  await act(async () => {
    finish(old);
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(create).not.toHaveBeenCalled();
  cleanup();
});

describe('R-G04A actual App viewer transition security', () => {
  const oldContext = {
    accountId: 'account-owner',
    cloudId: '11111111-1111-4111-8111-111111111111',
    environmentId: 'old-environment',
  };
  beforeEach(() => {
    mockedInvoke.mockReset();
    vi.mocked(view.getContext).mockResolvedValue(
      oldContext as Awaited<ReturnType<typeof view.getContext>>,
    );
  });
  afterEach(() => {
    cleanup();
    vi.mocked(view.getContext).mockResolvedValue(
      oldContext as Awaited<ReturnType<typeof view.getContext>>,
    );
  });
  for (const change of ['account', 'site', 'environment'] as const)
    it(`pending ${change} observation gates valid old list results and clears the actual App`, async () => {
      const list = deferred<unknown>(),
        host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
      let lists = 0;
      mockedInvoke.mockImplementation(((name: string) =>
        name === 'listDecisions'
          ? ++lists === 1
            ? list.promise
            : Promise.resolve(success({ values: [] }))
          : Promise.resolve(success({ values: [] }))) as typeof invoke);
      render(<App />);
      await waitFor(() =>
        expect(mockedInvoke).toHaveBeenCalledWith('listDecisions', { limit: 20 }),
      );
      vi.mocked(view.getContext).mockReturnValue(host.promise);
      fireEvent(window, new Event('focus'));
      expect(screen.getByRole('status')).toHaveTextContent('Checking current viewer context');
      expect(screen.queryByRole('button', { name: 'Create decision' })).not.toBeInTheDocument();
      await act(async () => {
        list.resolve(success({ values: [decision] }));
      });
      expect(screen.queryByRole('heading', { name: decision.title })).not.toBeInTheDocument();
      const next = {
        ...oldContext,
        ...(change === 'account'
          ? { accountId: 'new-viewer' }
          : change === 'site'
            ? { cloudId: '22222222-2222-4222-8222-222222222222' }
            : { environmentId: 'new-environment' }),
      };
      await act(async () => {
        host.resolve(next as Awaited<ReturnType<typeof view.getContext>>);
      });
      await screen.findByRole('heading', { name: 'No decisions yet' });
      expect(screen.queryByRole('heading', { name: decision.title })).not.toBeInTheDocument();
      expect(lists).toBe(2);
    });
  it('same-viewer pending observation hides and inerts the actual form while preserving its draft', async () => {
    resolverMock();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const title = screen.getByLabelText('Title');
    fireEvent.change(title, { target: { value: 'Same-viewer retained draft' } });
    const host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    expect(screen.queryByRole('textbox', { name: 'Title' })).not.toBeInTheDocument();
    expect(title.closest('[inert]')).not.toBeNull();
    await act(async () => {
      host.resolve(oldContext as Awaited<ReturnType<typeof view.getContext>>);
    });
    expect(await screen.findByLabelText('Title')).toHaveValue('Same-viewer retained draft');
  });
  it('valid delayed old detail cannot populate the actual App after host failure or account change', async () => {
    const old = deferred<unknown>(),
      host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    let reads = 0;
    mockedInvoke.mockImplementation(((name: string) =>
      name === 'listDecisions'
        ? Promise.resolve(success({ values: [decision] }))
        : name === 'getDecision'
          ? (reads++, old.promise)
          : Promise.resolve(success({ values: [] }))) as typeof invoke);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    await act(async () => {
      old.resolve(success(detail));
    });
    expect(screen.queryByRole('heading', { name: 'Audit history' })).not.toBeInTheDocument();
    await act(async () => {
      host.reject(new Error('host unavailable'));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Previous records and drafts have been cleared',
    );
    expect(reads).toBe(1);
    vi.mocked(view.getContext).mockResolvedValue({
      ...oldContext,
      accountId: 'new-viewer',
    } as Awaited<ReturnType<typeof view.getContext>>);
    fireEvent.click(screen.getByRole('button', { name: 'Retry viewer context' }));
    await screen.findByRole('button', { name: 'View details' });
    expect(screen.queryByRole('heading', { name: 'Audit history' })).not.toBeInTheDocument();
  });
  it('a valid delayed old-viewer export cannot download while host observation is pending', async () => {
    const exportResult = deferred<unknown>(),
      host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    resolverMock();
    const base = mockedInvoke.getMockImplementation()!;
    mockedInvoke.mockImplementation(((name: string, payload: unknown) =>
      name === 'exportDecisionData'
        ? exportResult.promise
        : base(name, payload as never)) as typeof invoke);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:old-viewer'),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    await act(async () => {
      exportResult.resolve(success(dataExport));
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    await act(async () => {
      host.resolve({ ...oldContext, accountId: 'new-viewer' } as Awaited<
        ReturnType<typeof view.getContext>
      >);
    });
    await screen.findByRole('button', { name: 'View details' });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it('actual App holds a valid protected provider completion during the pending host interval', async () => {
    const provider = deferred<unknown>(),
      host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    resolverMock();
    const base = mockedInvoke.getMockImplementation()!;
    mockedInvoke.mockImplementation(((name: string, payload: unknown) =>
      name === 'listDecisionWorkLinks'
        ? Promise.resolve(success({ values: [workLink] }))
        : name === 'listDecisionRelationshipEvidence'
          ? provider.promise
          : base(name, payload as never)) as typeof invoke);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show Jira relationships' }));
    await screen.findByText('Loading Jira relationship evidence…');
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    const valid: RelationshipEvidencePage = {
      source: {
        id: '10001',
        key: 'IMP-1',
        summary: 'Fictional old viewer observation',
        statusName: 'Open',
        projectKey: 'IMP',
      },
      values: [],
      coverage: {
        processingState: 'complete',
        visibilityCoverage: 'current-viewer',
        globalCoverage: 'not-verifiable',
      },
      partial: false,
      limitations: [],
    };
    await act(async () => {
      provider.resolve(success(valid));
    });
    expect(
      screen.queryByRole('heading', { name: 'Observed Jira relationships' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Observed Jira relationships')).not.toBeInTheDocument();
    await act(async () => {
      host.resolve({ ...oldContext, accountId: 'new-viewer' } as Awaited<
        ReturnType<typeof view.getContext>
      >);
    });
    await screen.findByRole('button', { name: 'View details' });
    expect(
      screen.queryByRole('heading', { name: 'Observed Jira relationships' }),
    ).not.toBeInTheDocument();
  });
  it('clears actual prepared browser retry on viewer change while same-viewer observation retains it', async () => {
    resolverMock();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => {
        throw Error('Local browser failure');
      }),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', {
        name: 'Data and lifecycle',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    await screen.findByRole('button', { name: 'Retry download' });
    const host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    expect(screen.queryByRole('button', { name: 'Retry download' })).toBeNull();
    await act(async () => host.resolve(oldContext as Awaited<ReturnType<typeof view.getContext>>));
    expect(await screen.findByRole('button', { name: 'Retry download' })).toBeInTheDocument();
    vi.mocked(view.getContext).mockResolvedValue({
      ...oldContext,
      installationId: 'different-installation',
    } as unknown as Awaited<ReturnType<typeof view.getContext>>);
    fireEvent(window, new Event('focus'));
    await screen.findByRole('button', { name: 'View details' });
    expect(screen.queryByRole('button', { name: 'Retry download' })).toBeNull();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });
  it('holds old mutation feedback and clears the actual edit form on a changed viewer', async () => {
    resolverMock();
    const base = mockedInvoke.getMockImplementation()!;
    const mutation = deferred<unknown>(),
      host = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    mockedInvoke.mockImplementation(((name: string, payload: unknown) =>
      name === 'updateDecision'
        ? mutation.promise
        : base(name, payload as never)) as typeof invoke);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    await screen.findByRole('heading', { name: 'Audit history' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Prior viewer private draft' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    vi.mocked(view.getContext).mockReturnValue(host.promise);
    fireEvent(window, new Event('focus'));
    await act(async () =>
      mutation.resolve({
        ok: false,
        error: { code: 'CONFLICT', message: 'Prior viewer mutation feedback' },
      }),
    );
    expect(screen.queryByText('Prior viewer mutation feedback')).toBeNull();
    await act(async () =>
      host.resolve({ ...oldContext, accountId: 'different-actor' } as Awaited<
        ReturnType<typeof view.getContext>
      >),
    );
    await screen.findByRole('button', { name: 'View details' });
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(screen.queryByText('Prior viewer mutation feedback')).toBeNull();
  });
  it('ignores out-of-order host responses and clears the actual App when identity is missing', async () => {
    resolverMock();
    render(<App />);
    await screen.findByRole('button', { name: 'View details' });
    const older = deferred<Awaited<ReturnType<typeof view.getContext>>>(),
      newer = deferred<Awaited<ReturnType<typeof view.getContext>>>();
    vi.mocked(view.getContext)
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    fireEvent(window, new Event('focus'));
    fireEvent(window, new Event('focus'));
    await act(async () => newer.resolve({} as Awaited<ReturnType<typeof view.getContext>>));
    await screen.findByRole('alert');
    await act(async () => older.resolve(oldContext as Awaited<ReturnType<typeof view.getContext>>));
    expect(screen.queryByRole('button', { name: 'View details' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry viewer context' })).toBeInTheDocument();
  });
});

describe('R-G03C.1 decision register consistency', () => {
  const second: Decision = {
    ...decision,
    id: 'decision_22222222222222222222222222222222',
    title: 'Second selected decision',
  };
  const oldAudit = {
    ...detail.auditEvents[0],
    id: 'audit_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    action: 'decision.stale-audit-canary',
    decisionVersion: 0,
  };
  const forDecision = (value: Decision): DecisionDetail => ({
    ...detail,
    decision: value,
    auditEvents: detail.auditEvents.map((event) => ({ ...event, decisionId: value.id })),
    auditNextCursor: 'older-' + value.id,
  });
  function configure(
    override: (
      name: string,
      payload: Record<string, unknown>,
    ) => Promise<unknown> | undefined = () => undefined,
  ) {
    mockedInvoke.mockImplementation(
      (name, payload) =>
        override(name, (payload ?? {}) as Record<string, unknown>) ??
        Promise.resolve(
          success(
            name === 'listDecisions'
              ? { values: [decision, second] }
              : name === 'getDecision'
                ? forDecision(
                    (payload as { decisionId: string }).decisionId === second.id
                      ? second
                      : decision,
                  )
                : name === 'listDecisionChanges'
                  ? { values: [], coverage: 'bounded-observation', hasMore: false, complete: false }
                  : { values: [] },
          ),
        ),
    );
  }
  const panel = () => within(screen.getByLabelText('Decision details'));
  async function select(index = 0) {
    const buttons = await screen.findAllByRole('button', { name: 'View details' });
    fireEvent.click(buttons[index]);
    await panel().findByRole('heading', { name: 'Audit history' });
  }
  beforeEach(() => {
    mockedInvoke.mockReset();
    vi.mocked(view.getContext).mockResolvedValue({
      accountId: 'account-owner',
      cloudId: '11111111-1111-4111-8111-111111111111',
    } as never);
  });
  afterEach(cleanup);

  it('A: continues an empty initial page and multiple empty pages without terminal messaging or automatic reads', async () => {
    let calls = 0;
    configure((name) =>
      name === 'listDecisions'
        ? Promise.resolve(
            success(
              ++calls < 3 ? { values: [], nextCursor: 'page-' + calls } : { values: [decision] },
            ),
          )
        : undefined,
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'No matching decisions on this page' });
    expect(screen.queryByRole('heading', { name: 'No decisions yet' })).toBeNull();
    expect(calls).toBe(1);
    const more = screen.getByRole('button', { name: 'Load more' });
    more.focus();
    fireEvent.click(more);
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(more).toBeEnabled());
    expect(more).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'No decisions yet' })).toBeNull();
    fireEvent.click(more);
    await screen.findByRole('heading', { name: decision.title });
    expect(calls).toBe(3);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Decision register results' })).toHaveFocus();
  });
  for (const moved of [false, true]) {
    it(`A: restores a blurred continuation without stealing moved focus (${moved})`, async () => {
      const page = deferred<unknown>();
      configure((name, payload) =>
        name === 'listDecisions'
          ? payload.cursor
            ? page.promise
            : Promise.resolve(success({ values: [], nextCursor: 'page-1' }))
          : undefined,
      );
      render(<App />);
      const more = await screen.findByRole('button', { name: 'Load more' });
      more.focus();
      fireEvent.click(more);
      more.blur();
      const other = screen.getByRole('button', { name: 'Create decision' });
      if (moved) other.focus();
      await act(async () => page.resolve(success({ values: [], nextCursor: 'page-2' })));
      expect(moved ? other : more).toHaveFocus();
    });
  }
  it('A: distinguishes a genuinely exhausted empty continuation', async () => {
    let calls = 0;
    configure((name) =>
      name === 'listDecisions'
        ? Promise.resolve(
            success(++calls === 1 ? { values: [], nextCursor: 'next-empty' } : { values: [] }),
          )
        : undefined,
    );
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByRole('heading', { name: 'No decisions yet' });
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(calls).toBe(2);
  });
  for (const outcome of ['resolve', 'reject'] as const) {
    it(`B: discards ${outcome} of A audit after B completes selection`, async () => {
      const old = deferred<unknown>(),
        selectedB = deferred<unknown>();
      configure((name, p) =>
        name === 'listDecisionAudit'
          ? old.promise
          : name === 'getDecision' && p.decisionId === second.id
            ? selectedB.promise
            : undefined,
      );
      render(<App />);
      await select();
      fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
      await waitFor(() =>
        expect(mockedInvoke.mock.calls.some(([n]) => n === 'listDecisionAudit')).toBe(true),
      );
      fireEvent.click(screen.getAllByRole('button', { name: 'View details' })[1]);
      await act(async () => selectedB.resolve(success(forDecision(second))));
      await panel().findByRole('heading', { name: second.title });
      await act(async () => {
        if (outcome === 'resolve') old.resolve(success({ values: [oldAudit] }));
        else old.reject(new Error('Obsolete A audit error'));
      });
      expect(panel().getByRole('heading', { name: second.title })).toBeInTheDocument();
      expect(screen.queryByText('stale-audit-canary')).toBeNull();
      expect(screen.queryByText('Obsolete A audit error')).toBeNull();
    });
  }
  it('B: close invalidates an outstanding audit and restores the opener focus', async () => {
    const old = deferred<unknown>();
    configure((name) => (name === 'listDecisionAudit' ? old.promise : undefined));
    render(<App />);
    await select();
    fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
    const opener = screen.getAllByRole('button', { name: 'View details' })[0];
    fireEvent.click(screen.getByRole('button', { name: 'Close decision details' }));
    expect(opener).toHaveFocus();
    await act(async () => old.resolve(success({ values: [oldAudit] })));
    expect(panel().getByRole('heading', { name: 'Select a decision' })).toBeInTheDocument();
    expect(screen.queryByText('stale-audit-canary')).toBeNull();
  });
  for (const outcome of ['resolve', 'reject'] as const) {
    it(`B: same-decision refresh rejects an older audit ${outcome}`, async () => {
      const old = deferred<unknown>();
      let gets = 0;
      configure((name) =>
        name === 'listDecisionAudit'
          ? old.promise
          : name === 'getDecision'
            ? Promise.resolve(
                success({
                  ...forDecision(decision),
                  auditNextCursor: ++gets === 1 ? 'old-cursor' : 'fresh-cursor',
                }),
              )
            : undefined,
      );
      render(<App />);
      await select();
      fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
      await select();
      await act(async () => {
        if (outcome === 'resolve') old.resolve(success({ values: [oldAudit] }));
        else old.reject(new Error('Old refresh error'));
      });
      expect(panel().getByRole('button', { name: 'Load older events' })).toBeEnabled();
      expect(screen.queryByText('stale-audit-canary')).toBeNull();
      expect(screen.queryByText('Old refresh error')).toBeNull();
    });
  }
  it('B: obsolete completion cannot clear a newer audit pending state', async () => {
    const old = deferred<unknown>(),
      current = deferred<unknown>();
    configure((name, p) =>
      name === 'listDecisionAudit'
        ? p.decisionId === decision.id
          ? old.promise
          : current.promise
        : undefined,
    );
    render(<App />);
    await select();
    fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
    await select(1);
    fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
    await act(async () => old.resolve(success({ values: [oldAudit] })));
    await waitFor(() =>
      expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisionAudit')).toHaveLength(2),
    );
    expect(panel().getByRole('button', { name: 'Loading…' })).toBeDisabled();
    await act(async () => current.resolve(success({ values: [] })));
    expect(panel().queryByRole('button', { name: 'Loading…' })).toBeNull();
  });
  it('B: deduplicates overlapping clicks and repeated audit IDs while current pagination succeeds', async () => {
    const page = deferred<unknown>();
    configure((name) => (name === 'listDecisionAudit' ? page.promise : undefined));
    render(<App />);
    await select();
    const button = panel().getByRole('button', { name: 'Load older events' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() =>
      expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisionAudit')).toHaveLength(1),
    );
    await act(async () =>
      page.resolve(success({ values: [detail.auditEvents[0], oldAudit, oldAudit] })),
    );
    expect(screen.getAllByText('stale-audit-canary')).toHaveLength(1);
    expect(panel().queryByRole('button', { name: 'Load older events' })).toBeNull();
  });
  it('B: viewer invalidation rejects delayed audit content', async () => {
    const old = deferred<unknown>();
    configure((name) => (name === 'listDecisionAudit' ? old.promise : undefined));
    render(<App />);
    await select();
    fireEvent.click(panel().getByRole('button', { name: 'Load older events' }));
    vi.mocked(view.getContext).mockResolvedValue({
      accountId: 'another-viewer',
      cloudId: '11111111-1111-4111-8111-111111111111',
    } as never);
    fireEvent(window, new Event('focus'));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Audit history' })).toBeNull(),
    );
    await act(async () => old.resolve(success({ values: [oldAudit] })));
    expect(screen.queryByText('stale-audit-canary')).toBeNull();
  });
  it('C: uses applied filters for pagination, restarts changed filters and ignores obsolete pages', async () => {
    const old = deferred<unknown>(),
      newQuery = deferred<unknown>();
    configure((name, p) => {
      if (name !== 'listDecisions') return;
      if (p.cursor) return old.promise;
      if (p.status === 'approved') return newQuery.promise;
      return Promise.resolve(
        success({
          values: [decision],
          nextCursor: p.status === 'draft' ? 'draft-page' : undefined,
        }),
      );
    });
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    const more = await screen.findByRole('button', { name: 'Load more' });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'approved' } });
    fireEvent.click(more);
    await waitFor(() =>
      expect(mockedInvoke).toHaveBeenCalledWith('listDecisions', {
        status: 'draft',
        cursor: 'draft-page',
        limit: 20,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.queryByRole('heading', { name: decision.title })).toBeNull();
    await act(async () =>
      old.resolve(
        success({
          values: [{ ...decision, title: 'Obsolete draft result' }],
          nextCursor: 'wrong-page',
        }),
      ),
    );
    await act(async () => newQuery.resolve(success({ values: [second] })));
    await screen.findByRole('heading', { name: second.title });
    expect(screen.queryByRole('heading', { name: 'Obsolete draft result' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisions').at(-1)?.[1]).toEqual({
      status: 'approved',
      limit: 20,
    });
  });
  it('C: retry retains the applied query despite edited draft inputs', async () => {
    let drafts = 0;
    configure((name, p) =>
      name === 'listDecisions'
        ? p.status === 'draft' && ++drafts === 1
          ? Promise.reject(new Error('Retry applied draft'))
          : Promise.resolve(success({ values: [decision] }))
        : undefined,
    );
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'draft' } });
    fireEvent.click(
      within(screen.getByRole('form', { name: 'Decision filters' })).getByLabelText('Owned by me'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await screen.findByText('listDecisions · UNAVAILABLE');
    expect(screen.getByRole('alert')).toHaveTextContent('Owned by me on');
    fireEvent.click(
      within(screen.getByRole('form', { name: 'Decision filters' })).getByLabelText('Owned by me'),
    );
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'approved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { name: decision.title });
    expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisions').at(-1)?.[1]).toEqual({
      ownedByMe: true,
      status: 'draft',
      limit: 20,
    });
  });
  it('C: successful mutation refresh retains applied criteria, not edited draft filters', async () => {
    configure((name) =>
      name === 'transitionDecision'
        ? Promise.resolve(
            success({
              decision: { ...decision, version: 2, status: 'proposed' },
              duplicate: false,
            }),
          )
        : undefined,
    );
    render(<App />);
    await screen.findByRole('heading', { name: decision.title });
    fireEvent.change(
      within(screen.getByRole('form', { name: 'Decision filters' })).getByLabelText('Project key'),
      { target: { value: 'imp' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(screen.queryByText('Loading decisions…')).toBeNull());
    await select();
    fireEvent.change(
      within(screen.getByRole('form', { name: 'Decision filters' })).getByLabelText('Project key'),
      { target: { value: 'other' } },
    );
    fireEvent.click(panel().getByRole('button', { name: 'Move to Proposed' }));
    await waitFor(() =>
      expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisions')).toHaveLength(3),
    );
    expect(mockedInvoke.mock.calls.filter(([n]) => n === 'listDecisions').at(-1)?.[1]).toEqual({
      projectKey: 'IMP',
      limit: 20,
    });
  });
});
