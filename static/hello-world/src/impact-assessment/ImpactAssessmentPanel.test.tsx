import { invoke } from '@forge/bridge';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImpactAssessmentPanel } from './ImpactAssessmentPanel';
import type { ImpactAssessment } from './types';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(invoke);

function assessment(decisionId: string, targetKey = 'WEB-204'): ImpactAssessment {
  return {
    decision: { id: decisionId, title: 'Fictional decision', status: 'approved', version: 3 },
    generatedAt: '2026-10-29T14:00:00.000Z',
    explicitAssociations: [
      {
        link: {
          id: 'worklink_11111111111111111111111111111111',
          relationshipIntent: 'implements',
          creatorAccountId: 'account-owner',
          createdAt: '2026-10-29T12:00:00.000Z',
          updatedAt: '2026-10-29T12:00:00.000Z',
          version: 1,
        },
        workItem: {
          availability: 'available',
          id: '10001',
          key: 'OPS-101',
          summary: 'Roll out the shared incident workflow',
          statusName: 'In Progress',
          projectKey: 'OPS',
        },
        evidence: {
          id: 'evidence_11111111111111111111111111111111',
          decisionId,
          predicate: 'implements',
          evidenceClass: 'explicit-link',
          source: 'impactledger',
          observedAt: '2026-10-29T12:00:00.000Z',
          availability: 'available',
          requiresConfirmation: false,
        },
        explanation:
          'This decision is explicitly associated with OPS-101 using the “implements” intent.',
      },
    ],
    relatedWorkItems: [
      {
        classification: 'potential-review-candidate',
        workItem: {
          id: '10002',
          key: targetKey,
          summary: `Review ${targetKey}`,
          statusName: 'To Do',
          projectKey: 'WEB',
        },
        evidencePaths: [
          {
            sourceWorkItem: {
              id: '10001',
              key: 'OPS-101',
              summary: 'Roll out the shared incident workflow',
              statusName: 'In Progress',
              projectKey: 'OPS',
            },
            relationship: { direction: 'outward', label: 'blocks', typeName: 'Blocks' },
            evidence: {
              id: 'evidence_22222222222222222222222222222222',
              decisionId,
              predicate: 'blocks',
              evidenceClass: 'observed-product-relationship',
              source: 'jira-rest',
              observedAt: '2026-10-29T14:00:00.000Z',
              availability: 'available',
              requiresConfirmation: false,
              direction: 'outward',
              sourceRelationshipType: 'Blocks',
            },
            explanation: `This decision is explicitly associated with OPS-101. Jira reports that OPS-101 blocks ${targetKey}. ${targetKey} may warrant review. This relationship does not establish that the decision caused a change to ${targetKey}.`,
          },
        ],
      },
    ],
    projects: [
      {
        key: 'OPS',
        items: [
          {
            workItem: {
              id: '10001',
              key: 'OPS-101',
              summary: 'Roll out the shared incident workflow',
              statusName: 'In Progress',
              projectKey: 'OPS',
            },
            appearanceTypes: ['explicit-association'],
          },
        ],
      },
      {
        key: 'WEB',
        items: [
          {
            workItem: {
              id: '10002',
              key: targetKey,
              summary: `Review ${targetKey}`,
              statusName: 'To Do',
              projectKey: 'WEB',
            },
            appearanceTypes: ['potential-review-candidate'],
          },
        ],
      },
    ],
    completeness: {
      processingState: 'partial',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
      state: 'partial',
      limitations: [
        'Jira relationships provide context for review. They do not establish causation.',
        'One or more Jira relationships are unavailable to this viewer.',
      ],
      processedExplicitLinks: 1,
      limits: {
        explicitWorkLinks: 5,
        relationshipPagesPerLink: 1,
        relationshipsPerLink: 10,
        concurrentSources: 2,
        targetHydrationConcurrencyPerSource: 3,
        maximumConcurrentJiraRequests: 6,
        relatedWorkItems: 40,
        maximumJiraCalls: 55,
      },
    },
  };
}

describe('Impact assessment panel', () => {
  beforeEach(() => mockedInvoke.mockReset());
  afterEach(() => cleanup());

  it('renders explicit evidence, review candidates, project groups, and uncertainty', async () => {
    mockedInvoke.mockResolvedValue({ ok: true, data: assessment('decision_one') });
    render(<ImpactAssessmentPanel decisionId="decision_one" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));

    expect(await screen.findByText('Review WEB-204')).toBeInTheDocument();
    expect(screen.getByText(/OPS-101 blocks WEB-204/)).toBeInTheDocument();
    expect(screen.getByText(/does not establish that the decision caused/)).toBeInTheDocument();
    expect(screen.getByText(/Partial assessment/)).toBeInTheDocument();
    expect(screen.getByText(/available to your current account/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'OPS' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'WEB' })).toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledWith('generateDecisionImpactAssessment', {
      decisionId: 'decision_one',
    });
  });

  it('shows viewer-scoped coverage without a processing warning for complete returned evidence', async () => {
    const complete = assessment('decision_one');
    complete.completeness = {
      ...complete.completeness,
      processingState: 'complete',
      state: 'complete',
      limitations: [
        'Jira relationships provide context for review. They do not establish causation.',
      ],
    };
    mockedInvoke.mockResolvedValue({ ok: true, data: complete });
    render(<ImpactAssessmentPanel decisionId="decision_one" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));

    expect(await screen.findByText(/available to your current account/)).toBeInTheDocument();
    expect(screen.queryByText(/Partial assessment/)).not.toBeInTheDocument();
    expect(screen.getByText(/do not establish that this decision caused/)).toBeInTheDocument();
  });

  it('surfaces resolver errors and supports retry', async () => {
    mockedInvoke
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'WORK_ITEM_PROVIDER_ERROR', message: 'Assessment temporarily unavailable.' },
      })
      .mockResolvedValueOnce({ ok: true, data: assessment('decision_one') });
    render(<ImpactAssessmentPanel decisionId="decision_one" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry assessment' }));
    expect(await screen.findByText('Review WEB-204')).toBeInTheDocument();
  });

  it('ignores a stale assessment after the selected decision changes', async () => {
    let resolveFirst: ((value: unknown) => void) | undefined;
    mockedInvoke
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ ok: true, data: assessment('decision_two', 'DATA-88') });
    const view = render(<ImpactAssessmentPanel decisionId="decision_one" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));
    view.rerender(<ImpactAssessmentPanel decisionId="decision_two" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));
    expect(await screen.findByText('Review DATA-88')).toBeInTheDocument();

    resolveFirst?.({ ok: true, data: assessment('decision_one', 'STALE-1') });
    await waitFor(() => expect(screen.queryByText('Review STALE-1')).not.toBeInTheDocument());
    expect(screen.getByText('Review DATA-88')).toBeInTheDocument();
  });
  it('F3/F10/F11: pending assessment blocks duplicates and explicit rejection recovery clears stale results', async () => {
    let reject!: (error: Error) => void;
    const pending = new Promise((_yes, no) => {
      reject = no;
    });
    mockedInvoke
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ ok: true, data: assessment('decision_one') })
      .mockRejectedValueOnce(new Error('Refresh unavailable'));
    render(<ImpactAssessmentPanel decisionId="decision_one" />);
    const generate = screen.getByRole('button', { name: 'Generate assessment' });
    generate.focus();
    fireEvent.click(generate);
    fireEvent.click(generate);
    expect(screen.getByRole('status')).toHaveTextContent('Generating a bounded');
    expect(screen.getByRole('button', { name: 'Assessing…' })).toBeDisabled();
    expect(mockedInvoke).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error('Assessment unavailable')));
    expect(screen.getByRole('alert')).toHaveTextContent('Assessment unavailable');
    const retry = screen.getByRole('button', { name: 'Retry assessment' });
    retry.focus();
    expect(retry).toHaveFocus();
    expect(retry.tagName).toBe('BUTTON');
    expect(retry).toHaveAttribute('type', 'button');
    fireEvent.click(retry);
    expect(await screen.findByText('Review WEB-204')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh assessment' })).toBeEnabled();
    const notes = screen.getAllByRole('note');
    expect(notes[0]).toHaveTextContent('available to your current account');
    expect(notes[1]).toHaveTextContent('do not establish');
    expect(screen.getByRole('status')).toHaveTextContent('Partial assessment');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh assessment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh unavailable');
    expect(screen.queryByText('Review WEB-204')).not.toBeInTheDocument();
    expect(mockedInvoke).toHaveBeenCalledTimes(3);
  });

  it('F5/F9: stale rejected assessment cannot overwrite a new viewer-scoped complete result', async () => {
    let rejectOld!: (error: Error) => void;
    mockedInvoke.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectOld = reject;
      }),
    );
    const view = render(<ImpactAssessmentPanel decisionId="old" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));
    view.rerender(<ImpactAssessmentPanel decisionId="new" />);
    const complete = assessment('new', 'NEW-1');
    complete.completeness.processingState = 'complete';
    complete.completeness.state = 'complete';
    complete.completeness.limitations = [complete.completeness.limitations[0]];
    mockedInvoke.mockResolvedValueOnce({ ok: true, data: complete });
    fireEvent.click(screen.getByRole('button', { name: 'Generate assessment' }));
    await screen.findByText('Review NEW-1');
    await act(async () => rejectOld(new Error('Old failure')));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Review NEW-1')).toBeInTheDocument();
    expect(screen.getAllByRole('note')[0]).toHaveTextContent(
      'absence of a relationship does not guarantee that none exists',
    );
  });

  it('F3/F11: successful gated assessment permits one request then reenables refresh', async () => {
    let resolve!: (value: unknown) => void;
    mockedInvoke.mockReturnValueOnce(
      new Promise((yes) => {
        resolve = yes;
      }),
    );
    render(<ImpactAssessmentPanel decisionId="decision_one" />);
    const generate = screen.getByRole('button', { name: 'Generate assessment' });
    fireEvent.click(generate);
    fireEvent.click(generate);
    expect(mockedInvoke).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Assessing…' })).toBeDisabled();
    await act(async () => resolve({ ok: true, data: assessment('decision_one') }));
    expect(screen.getByRole('button', { name: 'Refresh assessment' })).toBeEnabled();
    expect(screen.queryByText('Generating a bounded impact assessment…')).not.toBeInTheDocument();
  });
});
