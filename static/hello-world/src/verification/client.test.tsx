import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createVerificationClient, PRODUCT_SCENARIOS, FIXTURE } from './client';
import workflowFixture from './workflow.fixture.json';
import { HOSTED_VERIFICATION_CLIENT_MODE } from './config';
import { VerificationClient } from './VerificationClient';
const mock = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../bridge', () => ({ invoke: mock.invoke }));
beforeEach(() => {
  mock.invoke.mockReset();
});
afterEach(cleanup);
test('verification presentation is disabled in the shipped build', () =>
  expect(HOSTED_VERIFICATION_CLIENT_MODE).toBe(false));
for (const name of Object.keys(PRODUCT_SCENARIOS) as (keyof typeof PRODUCT_SCENARIOS)[]) {
  test(`finite native invocation scenario: ${name}`, async () => {
    mock.invoke.mockResolvedValue({ ok: true, data: { secret: 'do not publish' } });
    const r = await createVerificationClient().product(name);
    expect(mock.invoke).toHaveBeenCalledWith(
      PRODUCT_SCENARIOS[name].resolver,
      PRODUCT_SCENARIOS[name].payload,
    );
    expect(r).toEqual({ status: 'PASS' });
    expect(mock.invoke.mock.calls[0][1]).not.toHaveProperty('accountId');
  });
}
test('operator uses observed generation and only fixed primitive payload', async () => {
  const client = createVerificationClient();
  expect(() => client.operator('close')).toThrow('Inspect');
  mock.invoke
    .mockResolvedValueOnce({ ok: true, data: { generation: 7 } })
    .mockResolvedValue({ ok: true });
  await client.operator('inspect');
  await client.operator('verify-supported-primitives');
  expect(mock.invoke.mock.calls[1][1]).toMatchObject({
    action: 'run-maintenance',
    expectedGeneration: 7,
    fixtureVersion: 1,
    operation: 'verify-supported-primitives',
  });
  await client.operator('admit-test');
  expect(mock.invoke.mock.calls[2][1]).toMatchObject({ testPlanDigest: FIXTURE.testPlanDigest });
});
test('rejects unknown execution choices and concurrent submission', async () => {
  const c = createVerificationClient();
  expect(() => c.product('arbitrary' as never)).toThrow();
  expect(() => c.operator('force-unlock' as never)).toThrow();
  let resolve!: (v: unknown) => void;
  mock.invoke.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const first = c.operator('inspect');
  await expect(c.operator('inspect')).rejects.toThrow('already running');
  resolve({ ok: true, data: { generation: 1 } });
  await first;
});
test('manual client renders redacted denial and never invokes on mount', async () => {
  mock.invoke.mockResolvedValue({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'protected' },
    data: { raw: 'secret' },
  });
  render(<VerificationClient />);
  expect(mock.invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'inspect' }));
  await waitFor(() => expect(screen.getByText('inspect: DENIED (INTERNAL_ERROR)')).toBeTruthy());
  expect(screen.queryByText('secret')).toBeNull();
  expect(screen.queryByText('protected')).toBeNull();
});
test('installed Bridge metadata envelope is validated without exposing its body', async () => {
  mock.invoke.mockResolvedValue({
    body: { ok: true, data: { generation: 4, raw: 'secret' } },
    metadata: { rateLimitProperties: { rateLimitRemaining: 1 } },
  });
  expect(await createVerificationClient().operator('inspect')).toEqual({
    status: 'PASS',
    generation: 4,
  });
});
test('malformed response and generation on denial cannot establish operator generation', async () => {
  const c = createVerificationClient();
  mock.invoke.mockResolvedValueOnce({ metadata: {} });
  await expect(c.operator('inspect')).rejects.toThrow('Invalid verification response');
  mock.invoke.mockResolvedValue({ ok: false, data: { generation: 99 } });
  await c.operator('inspect');
  expect(() => c.operator('close')).toThrow('Inspect');
});

test('finite Graph case workflow validates actual synthetic service envelopes and fixed requests', async () => {
  const c = createVerificationClient();
  expect(() => c.workflow('Observe Graph candidate')).toThrow('history');
  const steps = [
    ['Read fixture history', workflowFixture.history],
    ['Observe Graph candidate', workflowFixture.context],
    ['Create Graph-derived case', workflowFixture.caseResult],
    ['Refresh case evidence', workflowFixture.refreshed],
    ['Assess fixture case', workflowFixture.assessed],
    ['Read case consequences', workflowFixture.timeline],
  ] as const;
  for (const [action, envelope] of steps) {
    mock.invoke.mockResolvedValueOnce(envelope);
    expect((await c.workflow(action)).status).toBe('PASS');
  }
  expect(mock.invoke.mock.calls.map(([name]) => name)).toEqual([
    'listDecisionChanges',
    'getDecisionGraphContext',
    'createImpactCase',
    'getImpactCase',
    'actImpactCase',
    'listConsequenceTimeline',
  ]);
  expect(mock.invoke.mock.calls[2][1]).toMatchObject({
    clientRequestId: '00000303-1111-4111-8111-111111111111',
    candidate: { evidenceRef: { provider: 'teamwork-graph' } },
  });
  expect(() => c.workflow('Assess fixture case')).toThrow('already applied');
});
test('malformed current-user Graph result cannot establish a case candidate', async () => {
  const c = createVerificationClient();
  mock.invoke.mockResolvedValueOnce(workflowFixture.history);
  await c.workflow('Read fixture history');
  mock.invoke.mockResolvedValueOnce({ ok: true, data: {} });
  await expect(c.workflow('Observe Graph candidate')).rejects.toThrow();
  expect(() => c.workflow('Create Graph-derived case')).toThrow('candidate');
});
