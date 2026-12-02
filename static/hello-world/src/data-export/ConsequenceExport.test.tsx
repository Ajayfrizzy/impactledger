import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { ConsequenceExport } from './ConsequenceExport';
import { validateConsequence } from './consequence-validation';
import fixture from './consequence.fixture.json';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
const id = fixture.data.decision.id;
function browser() {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:consequences'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}
it('validates the complete populated response,then initiates a cleaned-up bounded browser download', async () => {
  expect(validateConsequence(fixture, id).schemaVersion).toBe('impactledger.consequence-export.v1');
  browser();
  vi.mocked(invoke).mockResolvedValue(fixture);
  render(<ConsequenceExport decisionId={id} version={fixture.data.decision.version} capability />);
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Download consequences JSON' }));
  await screen.findByText(/Browser download initiated/);
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:consequences');
  expect(document.querySelector('a[download]')).toBeNull();
});
it('browser failure retains validated data only for local retry and does not recollect data', async () => {
  const click = browser().mockImplementationOnce(() => {
    throw Error('blocked');
  });
  vi.mocked(invoke).mockResolvedValue(fixture);
  render(<ConsequenceExport decisionId={id} capability />);
  fireEvent.click(screen.getByRole('button', { name: 'Download consequences JSON' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry consequence download' }));
  await screen.findByText(/Browser download initiated/);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(click).toHaveBeenCalledTimes(2);
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  expect(document.querySelector('a[download]')).toBeNull();
});
it('rejects unexpected/private nested fields,dangling relationships and false completeness before any Blob', async () => {
  browser();
  const bad = structuredClone(fixture) as unknown as { data: Record<string, unknown> };
  bad.data.creationIdentity = 'secret';
  vi.mocked(invoke).mockResolvedValue(bad);
  render(<ConsequenceExport decisionId={id} capability />);
  fireEvent.click(screen.getByRole('button', { name: 'Download consequences JSON' }));
  await screen.findByRole('alert');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  for (const mutate of [
    (v: typeof fixture) => {
      v.data.proposals[0].caseId = 'impactcase_' + 'f'.repeat(32);
    },
    (v: typeof fixture) => {
      (v.data.completeness as unknown as Record<string, unknown>).complete = true;
    },
    (v: typeof fixture) => {
      (v.data.cases[0] as unknown as Record<string, unknown>).evidenceRef = { source: 'protected' };
    },
  ]) {
    const value = structuredClone(fixture);
    mutate(value);
    expect(() => validateConsequence(value, id)).toThrow();
  }
});
it('selection,version and capability loss suppress stale downloads', async () => {
  browser();
  let finish!: (v: unknown) => void;
  vi.mocked(invoke).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const v = render(<ConsequenceExport decisionId={id} version={1} capability />);
  fireEvent.click(screen.getByRole('button', { name: 'Download consequences JSON' }));
  v.rerender(<ConsequenceExport decisionId={id} version={2} capability={false} />);
  finish(fixture);
  await Promise.resolve();
  await waitFor(() => expect(URL.createObjectURL).not.toHaveBeenCalled());
  expect(screen.getByRole('button', { name: 'Download consequences JSON' })).toBeDisabled();
});
