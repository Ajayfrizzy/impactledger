import assert from 'node:assert/strict';
import { deferred } from './fault-plan.mjs';

export const routeBuilder = (strings, ...values) =>
  strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');

export function jiraIssue(overrides = {}) {
  return {
    id: '10001',
    key: 'OPS-1',
    fields: {
      summary: 'Fictional visible work',
      status: { name: 'Backlog' },
      project: { key: 'OPS' },
      issuelinks: [],
    },
    ...structuredClone(overrides),
  };
}

export function jiraResponse(body = jiraIssue(), status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) };
}

export const jiraHttpFailure = (status) => {
  assert.ok([403, 404, 429, 500, 503].includes(status));
  return jiraResponse({ private: 'PROTECTED_PROVIDER_BODY' }, status);
};
export const jiraJsonFailure = (error = new SyntaxError('PROTECTED_JSON')) => ({
  ok: true,
  status: 200,
  json: async () => {
    throw error;
  },
});
export const jiraRequestFailure =
  (error = new Error('PROTECTED_TRANSPORT')) =>
  async () => {
    throw error;
  };
export const invalidJiraShapes = () => [null, {}, { fields: null }, { id: [], fields: {} }];
export const invalidRelationshipCollections = () => [undefined, null, {}, 'PROTECTED_COLLECTION'];
export const malformedRelationships = () => [
  null,
  {},
  { id: 'PROTECTED_LINK' },
  { id: 'PROTECTED_LINK', type: {}, outwardIssue: { id: 'PROTECTED_TARGET' } },
  {
    id: 'PROTECTED_LINK',
    type: { id: '1', name: 'PROTECTED_TYPE', inward: 'in', outward: 'out' },
    inwardIssue: { id: '1' },
    outwardIssue: { id: '2' },
  },
];

// Steps may be responses, rejected operations, or controlled promises. Exhaustion fails locally.
export function jiraSequence(steps = []) {
  const queue = [...steps];
  const calls = [];
  const waiters = [];
  let active = 0;
  let maximum = 0;
  let asUserCalls = 0;
  return {
    calls,
    get active() {
      return active;
    },
    get maximum() {
      return maximum;
    },
    get asUserCalls() {
      return asUserCalls;
    },
    waitForCalls(count) {
      if (calls.length >= count) return Promise.resolve();
      const gate = deferred();
      waiters.push({ count, gate });
      return gate.promise;
    },
    apiClient: {
      asUser() {
        asUserCalls += 1;
        return {
          async requestJira(endpoint) {
            assert.ok(queue.length, 'Jira fixture exhausted; no live fallback is permitted.');
            const step = queue.shift();
            calls.push(String(endpoint));
            active += 1;
            maximum = Math.max(maximum, active);
            for (const waiter of waiters) if (calls.length >= waiter.count) waiter.gate.resolve();
            try {
              return await (typeof step === 'function' ? step(endpoint) : step);
            } finally {
              active -= 1;
            }
          },
        };
      },
    },
  };
}
