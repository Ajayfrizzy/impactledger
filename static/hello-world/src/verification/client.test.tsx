import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createVerificationClient, PRODUCT_SCENARIOS, FIXTURE } from './client';
import workflowFixture from './workflow.fixture.json';
import { HOSTED_VERIFICATION_CLIENT_MODE } from './config';
import { VerificationClient } from './VerificationClient';
const mock = vi.hoisted(() => ({ invoke: vi.fn(), getContext: vi.fn() }));
vi.mock('../bridge', () => ({ invoke: mock.invoke, view: { getContext: mock.getContext } }));
beforeEach(() => {
  mock.invoke.mockReset();
  mock.getContext.mockReset();
  mock.getContext.mockResolvedValue({ accountId: FIXTURE.operatorAccountId });
});
afterEach(cleanup);
test('verification presentation is disabled in the shipped build', () =>
  expect(HOSTED_VERIFICATION_CLIENT_MODE).toBe(false));
for (const name of Object.keys(PRODUCT_SCENARIOS) as (keyof typeof PRODUCT_SCENARIOS)[]) {
  test(`finite native invocation scenario: ${name}`, async () => {
    const data =
      name === 'Discover current-user graph context'
        ? workflowFixture.context.data
        : name === 'Link reviewed Jira fixture'
          ? {
              link: { decisionId: FIXTURE.decisionId, status: 'active' },
              workItem: { availability: 'available', key: FIXTURE.jiraIssue },
            }
          : { secret: 'do not publish' };
    mock.invoke.mockResolvedValue({ ok: true, data });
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
    .mockResolvedValue({ ok: false });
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

test('emergency close dispatches during a pending scenario and inspect projects only bounded counters', async () => {
  const c = createVerificationClient();
  mock.invoke.mockResolvedValueOnce({
    ok: true,
    data: {
      generation: 2,
      state: 'TEST',
      activeLeases: 1,
      idleLeases: 1,
      missingLeases: 0,
      controlInitialized: true,
      secret: 'private',
    },
  });
  expect((await c.operator('inspect')).inspection).toEqual({
    state: 'TEST',
    activeLeases: 1,
    idleLeases: 1,
    missingLeases: 0,
    controlInitialized: true,
  });
  let finish!: (v: unknown) => void;
  mock.invoke.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = c.product('Read fixture decision');
  mock.invoke.mockResolvedValueOnce({ ok: true, data: { generation: 3 } });
  expect((await c.operator('close')).generation).toBe(3);
  finish({ ok: false });
  await pending;
});

test('maintenance evidence is validated and redacted', async () => {
  const c = createVerificationClient();
  mock.invoke.mockResolvedValueOnce({ ok: true, data: { generation: 1 } });
  await c.operator('inspect');
  const counts = { reads: 10, claims: 4, transactions: 3, bytes: 512, private: 'hidden' };
  const shapes = [
    { distinctKeys: 21, bytes: 100, invalid: false, rejected: false },
    { distinctKeys: 22, bytes: 200, invalid: false, rejected: false },
    { distinctKeys: 22, bytes: 200, invalid: true, rejected: true },
  ];
  const digests = Array.from({ length: 23 }, (_, probe) => ({
    probe,
    before: 'a'.repeat(64),
    after: 'b'.repeat(64),
    secret: 'hidden',
  }));
  mock.invoke.mockResolvedValueOnce({
    ok: true,
    data: {
      operation: 'verify-supported-primitives',
      verified: true,
      fixtureVersion: 1,
      fixtureKeys: 23,
      counts,
      shapes,
      digests,
      secret: 'hidden',
    },
  });
  const result = await c.operator('verify-supported-primitives');
  expect(result.maintenance?.fixtureKeys).toBe(23);
  expect(JSON.stringify(result)).not.toContain('hidden');
  mock.invoke.mockResolvedValueOnce({
    ok: true,
    data: {
      operation: 'verify-supported-primitives',
      verified: true,
      fixtureVersion: 1,
      fixtureKeys: 23,
      counts,
      shapes: [],
      digests,
    },
  });
  await expect(c.operator('verify-supported-primitives')).rejects.toThrow(
    'Invalid maintenance evidence',
  );
  mock.invoke.mockResolvedValueOnce({
    ok: true,
    data: {
      operation: 'initialize-consistency',
      verified: true,
      revision: 1,
      authorityDigest: 'a'.repeat(64),
      primitiveProof: 'b'.repeat(64),
      counts,
    },
  });
  expect((await c.operator('initialize-consistency')).maintenance?.revision).toBe(1);
});

test('inspection projects reviewed counters and distinguishes missing leases', async () => {
  const remaining = {
    sdkRequests: 1,
    readUnits: 2,
    writeUnits: 3,
    readBytes: 4,
    writeBytes: 5,
    computeGBMillis: 6,
    logBytes: 7,
    retainedBytes: 8,
    secret: 'hidden',
  };
  mock.invoke.mockResolvedValue({
    ok: true,
    data: {
      generation: 0,
      state: 'CLOSED',
      activeLeases: 0,
      idleLeases: 0,
      missingLeases: 2,
      controlInitialized: false,
      resourceRemaining: remaining,
    },
  });
  const result = await createVerificationClient().operator('inspect');
  expect(result.inspection?.missingLeases).toBe(2);
  expect(result.inspection?.controlInitialized).toBe(false);
  expect(result.inspection?.remaining).toContain('sdkRequests=1');
  expect(JSON.stringify(result)).not.toContain('hidden');
});

test('bounded participant actions validate results and preserve exact replay payloads', async () => {
  const c = createVerificationClient();
  const base = workflowFixture.assessed.data.case;
  const person = {
    accountId: FIXTURE.participantAccountId,
    state: 'joined',
    version: 1,
    generation: 2,
    required: true,
    approvedBy: 'manager',
    approvedAt: base.createdAt,
  };
  const nominated = {
    ok: true,
    data: {
      case: {
        ...base,
        id: FIXTURE.caseId,
        version: 3,
        consentGeneration: 2,
        participants: [person],
      },
      duplicate: false,
      historical: false,
    },
  };
  mock.invoke
    .mockResolvedValueOnce(nominated)
    .mockResolvedValueOnce(nominated)
    .mockResolvedValueOnce({ ok: false, error: { code: 'FORBIDDEN' } });
  expect((await c.participant('Nominate participant')).status).toBe('PASS');
  expect((await c.participant('Nominate participant')).status).toBe('PASS');
  expect(mock.invoke.mock.calls[0][1]).toEqual(mock.invoke.mock.calls[1][1]);
  await expect(c.participant('Check non-manager denial')).rejects.toThrow('assigned account');
  mock.getContext.mockResolvedValue({ accountId: FIXTURE.participantAccountId });
  expect(await c.participant('Check non-manager denial')).toEqual({
    status: 'DENIED',
    code: 'FORBIDDEN',
  });
  mock.invoke.mockResolvedValueOnce({ ok: false, error: { code: 'INTERNAL_ERROR' } });
  expect((await c.participant('Check non-manager denial')).status).toBe('INCOMPLETE');
  mock.invoke.mockResolvedValueOnce({
    ok: true,
    data: {
      ...nominated.data,
      case: {
        ...nominated.data.case,
        version: 4,
        participants: [{ ...person, state: 'accepted', version: 2, acceptedAt: base.createdAt }],
      },
    },
  });
  expect((await c.participant('Accept responsibility')).status).toBe('PASS');
  expect(mock.invoke.mock.calls[4][1]).toMatchObject({
    clientRequestId: '00000306-1111-4111-8111-111111111111',
    consentGeneration: 2,
  });
});
