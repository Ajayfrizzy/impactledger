/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import { invoke } from '@forge/bridge';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import fixture from './dependency.fixture.json';
import type { Decision } from '../decisions/types';
import { DependencyWorkspaces } from './DependencyWorkspaces';
import { observation, workspace } from './api';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const mount = () =>
  render(
    <DependencyWorkspaces
      canManage
      decision={fixture.decision as Decision}
      onOpenCommitment={vi.fn()}
    />,
  );
function mock(fn: (name: string, input: Record<string, unknown>) => unknown) {
  vi.mocked(invoke).mockImplementation(((name: string, input: Record<string, unknown>) =>
    Promise.resolve(fn(name, input))) as typeof invoke);
}
async function select() {
  fireEvent.click(screen.getByRole('button', { name: 'Discover dependency workspaces' }));
  fireEvent.click(await screen.findByRole('button', { name: /Gateway cutover · v/ }));
  await screen.findByRole('article', { name: 'Dependency workspace detail' });
}
it('creates an authored workspace only after server confirmation with no initial provider calls', async () => {
  mock((name) => (name === 'createDependencyWorkspace' ? fixture.created : fixture.empty));
  mount();
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Workspace title'), {
    target: { value: 'Gateway cutover' },
  });
  fireEvent.change(screen.getByLabelText('Workspace description'), {
    target: { value: 'Coordinate prerequisite review before browser migration' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create dependency workspace' }));
  await screen.findByRole('article', { name: 'Dependency workspace detail' });
  expect(screen.getByText('Dependency command confirmed by the server.')).toBeTruthy();
  expect(vi.mocked(invoke).mock.calls.map((v) => v[0])).toEqual([
    'createDependencyWorkspace',
    'getDependencyWorkspace',
  ]);
});
it('enrolls actual existing commitment at exact child and workspace versions', async () => {
  let enrolled = false;
  mock((name, input) => {
    if (name === 'listDependencyWorkspaces') return fixture.list;
    if (name === 'listDecisionCommitments') return fixture.children;
    if (name === 'enrollDependencyCommitment') {
      expect(input.expectedCommitmentVersion).toBe(1);
      expect(input.expectedVersion).toBe(fixture.empty.data.workspace.version);
      enrolled = true;
      return fixture.enrolledA;
    }
    return enrolled ? fixture.oneNode : fixture.empty;
  });
  mount();
  await select();
  fireEvent.click(screen.getByRole('button', { name: 'Choose commitment from selected decision' }));
  fireEvent.change(await screen.findByLabelText('Commitment to enroll'), {
    target: { value: fixture.oneNode.data.nodes[0].commitmentId },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Enroll selected commitment' }));
  await screen.findByRole('button', { name: 'Inspect commitment Review gateway token issuer' });
});
it('renders genuine directed SVG/list parity and current blocked health with safe navigation', async () => {
  mock((name) => (name === 'listDependencyWorkspaces' ? fixture.list : fixture.active));
  const open = vi.fn();
  render(
    <DependencyWorkspaces
      canManage
      decision={fixture.decision as Decision}
      onOpenCommitment={open}
    />,
  );
  await select();
  const svg = screen.getByRole('group', { name: 'Prerequisite to dependent commitment map' });
  fireEvent.keyDown(
    within(svg).getByRole('button', {
      name: 'Inspect prerequisite dependency Gateway independent verification precedes browser cutover',
    }),
    { key: 'Enter' },
  );
  expect(screen.getByRole('region', { name: 'Dependency inspector' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Use dependency list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Migrate browser session · blocked' }));
  expect(screen.getByText(/Prerequisite is not currently independently verified/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open authorized commitment' }));
  expect(open).toHaveBeenCalledWith(fixture.decision.id, fixture.active.data.nodes[1].commitmentId);
  writeFileSync(
    '../../docs/reports/evidence/R-G03B/fictional-dependency-ui.html',
    '<!-- Fictional automated local fixture; no hosted observation -->\n' + document.body.innerHTML,
  );
});
it('proposes and approves exact endpoints through real server contracts without simulating activation', async () => {
  let stage: unknown = fixture.twoNodes;
  mock((name, input) => {
    if (name === 'listDependencyWorkspaces') return fixture.list;
    if (name === 'mutateDependencyEdge') {
      if (input.action === 'propose') {
        expect(input.prerequisiteId).toBe(fixture.twoNodes.data.nodes[0].commitmentId);
        expect(input.dependentId).toBe(fixture.twoNodes.data.nodes[1].commitmentId);
        stage = fixture.proposedObservation;
        return fixture.proposed;
      }
      if (input.action === 'approve') {
        stage = fixture.approvedObservation;
        return fixture.approved;
      }
    }
    if (name === 'listDependencyHistory') return fixture.proposalHistory;
    return stage;
  });
  mount();
  await select();
  fireEvent.change(screen.getByLabelText('Prerequisite commitment'), {
    target: { value: fixture.twoNodes.data.nodes[0].commitmentId },
  });
  fireEvent.change(screen.getByLabelText('Dependent commitment'), {
    target: { value: fixture.twoNodes.data.nodes[1].commitmentId },
  });
  fireEvent.change(screen.getByLabelText('Dependency rationale'), {
    target: { value: 'Gateway independent verification precedes browser cutover' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Submit dependency proposal' }));
  await waitFor(() =>
    expect(vi.mocked(invoke).mock.calls.some((v) => v[0] === 'mutateDependencyEdge')).toBe(true),
  );
  await screen.findByRole('button', { name: 'Load dependency proposals and relationships' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Load dependency proposals and relationships' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Approve my endpoint authority' }));
  await waitFor(() =>
    expect(
      vi
        .mocked(invoke)
        .mock.calls.some(
          (v) =>
            v[0] === 'mutateDependencyEdge' &&
            (v[1] as Record<string, unknown>).action === 'approve',
        ),
    ).toBe(true),
  );
  stage = fixture.active;
});
it('rejects private/malformed runtime shapes and presents fixed cycle rejection', async () => {
  expect(() =>
    workspace({ ...fixture.created.data.workspace, dependencyWorkspaceId: 'private' }),
  ).toThrow();
  const wrong = structuredClone(fixture.active.data);
  wrong.workspace.edges[0].dependentId = 'commitment_' + 'f'.repeat(32);
  expect(() => observation(wrong)).toThrow();
  mock(() => ({
    ok: false,
    error: { code: 'DEPENDENCY_CYCLE', message: 'private storage details' },
  }));
  mount();
  fireEvent.change(screen.getByLabelText('Workspace title'), { target: { value: 'Cycle' } });
  fireEvent.change(screen.getByLabelText('Workspace description'), {
    target: { value: 'Authored description' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create dependency workspace' }));
  expect((await screen.findByRole('alert')).textContent).toContain('directed cycle');
  expect(document.body.textContent).not.toContain('private storage details');
});
it('suppresses stale workspace response after decision navigation', async () => {
  let finish: (v: unknown) => void = () => {};
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }) as ReturnType<typeof invoke>,
  );
  const view = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Discover dependency workspaces' }));
  view.rerender(
    <DependencyWorkspaces
      canManage
      decision={{ ...fixture.decision, id: 'decision_' + 'f'.repeat(32) } as Decision}
      onOpenCommitment={vi.fn()}
    />,
  );
  finish(fixture.list);
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /Gateway cutover · v/ })).toBeNull(),
  );
});
it('activates an approved dependency and removes it only after explicit approval round', async () => {
  let current: unknown = fixture.approvedObservation,
    history: unknown = fixture.approvalHistory;
  mock((name, input) => {
    if (name === 'listDependencyWorkspaces') return fixture.list;
    if (name === 'listDependencyHistory') return history;
    if (name === 'mutateDependencyEdge') {
      if (input.action === 'activate') {
        current = fixture.active;
        return fixture.activated;
      }
      if (input.action === 'propose-removal') {
        history = fixture.removalProposedHistory;
        current = fixture.removalProposedObservation;
        return fixture.removalProposed;
      }
      if (input.action === 'approve-removal') {
        history = fixture.removalApprovedHistory;
        current = fixture.removalApprovedObservation;
        return fixture.removalApproved;
      }
      if (input.action === 'remove') {
        current = fixture.removedObservation;
        return fixture.removed;
      }
    }
    return current;
  });
  mount();
  await select();
  fireEvent.click(
    screen.getByRole('button', { name: 'Load dependency proposals and relationships' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Activate approved dependency' }));
  await screen.findByRole('button', {
    name: 'Inspect prerequisite dependency Gateway independent verification precedes browser cutover',
  });
  history = fixture.activeHistory;
  fireEvent.click(
    screen.getByRole('button', { name: 'Load dependency proposals and relationships' }),
  );
  await screen.findByRole('button', { name: 'Propose authorized dependency removal' });
  fireEvent.change(screen.getByLabelText('Dependency decision reason'), {
    target: { value: 'Cutover no longer requires this ordering' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Propose authorized dependency removal' }));
  await screen.findByRole('button', { name: 'Load dependency proposals and relationships' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Load dependency proposals and relationships' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Approve removal for my endpoint' }));
  await screen.findByRole('button', { name: 'Load dependency proposals and relationships' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Load dependency proposals and relationships' }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Remove approved dependency' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', {
        name: 'Inspect prerequisite dependency Gateway independent verification precedes browser cutover',
      }),
    ).toBeNull(),
  );
});
