import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { ProductShell, Feature, type Screen } from './ProductShell';
import { screens } from './navigation';
import { invoke } from '@forge/bridge';
vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  view: {
    getContext: vi.fn(async () => ({ accountId: 'owner' })),
    theme: { enable: vi.fn(async () => {}) },
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function Journey() {
  const [page, setPage] = useState<Screen>('decisions');
  return (
    <ProductShell
      screen={page}
      select={setPage}
      selected={{ id: 'decision_1', title: 'Real selected decision', version: 3 }}
      decisions={[]}
      onSelectDecision={vi.fn()}
    >
      <Feature screens={['decisions']}>
        <label>
          Unsaved decision rationale
          <input defaultValue="Authored draft" />
        </label>
      </Feature>
      <Feature screens={['cases']}>
        <a href="#commitments-heading">Linked commitments</a>
      </Feature>
      <Feature screens={['commitments']}>
        <h2 id="commitments-heading">Commitment source</h2>
        <a href="#dependency-workspaces-heading">Dependency workspace source</a>
      </Feature>
      <Feature screens={['dependencies']}>
        <h2 id="dependency-workspaces-heading">Workspace source</h2>
      </Feature>
    </ProductShell>
  );
}
it('all nine screens have explicit navigation,selected context and owned focus;drafts survive cross-feature navigation without fan-out', () => {
  render(<Journey />);
  const nav = within(screen.getByRole('navigation', { name: 'Primary navigation' }));
  expect(nav.getAllByRole('button')).toHaveLength(9);
  fireEvent.change(screen.getByLabelText('Unsaved decision rationale'), {
    target: { value: 'Keep my work' },
  });
  for (const label of Object.values(screens)) {
    fireEvent.click(nav.getByRole('button', { name: label }));
    expect(screen.getByRole('heading', { level: 1, name: label })).toHaveFocus();
    expect(nav.getByRole('button', { name: label })).toHaveAttribute('aria-current', 'page');
  }
  fireEvent.click(nav.getByRole('button', { name: 'Resolution cases' }));
  fireEvent.click(screen.getByRole('link', { name: 'Linked commitments' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Commitments' })).toHaveFocus();
  fireEvent.click(screen.getByRole('link', { name: 'Dependency workspace source' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Dependency workspaces' })).toHaveFocus();
  fireEvent.click(nav.getByRole('button', { name: 'Decisions' }));
  expect(screen.getByLabelText('Unsaved decision rationale')).toHaveValue('Keep my work');
  expect(screen.getByLabelText('Selected decision')).toHaveValue('decision_1');
  expect(invoke).not.toHaveBeenCalled();
});
it('native mobile disclosure closes after keyboard-operable navigation and skip target is focusable', () => {
  render(<Journey />);
  const disclosure = screen.getByText('Navigate ImpactLedger').closest('details')!;
  disclosure.open = true;
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Mobile navigation' })).getByRole('button', {
      name: 'My work',
    }),
  );
  expect(disclosure.open).toBe(false);
  expect(screen.getByRole('heading', { level: 1, name: 'My work' })).toHaveFocus();
  fireEvent.click(screen.getByRole('link', { name: 'Skip to page content' }));
  expect(screen.getByRole('heading', { level: 1, name: 'My work' })).toHaveFocus();
});
