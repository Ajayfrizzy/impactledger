import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';

function apiWith(response) {
  return {
    asUser() {
      return { requestJira: async () => response };
    },
  };
}

function routeBuilder(strings, ...values) {
  return strings.reduce((result, part, index) => result + part + (values[index] ?? ''), '');
}

describe('Jira work-item provider', () => {
  test('hydrates only the selected visible metadata through asUser', async () => {
    const provider = new JiraWorkItemProvider({
      apiClient: apiWith({
        ok: true,
        status: 200,
        json: async () => ({
          id: '10001',
          key: 'IMP-1',
          fields: {
            summary: 'Visible summary',
            description: 'Must not be returned',
            status: { name: 'In Progress' },
            project: { key: 'IMP' },
          },
        }),
      }),
      routeBuilder,
    });

    const result = await provider.getVisibleWorkItem('IMP-1');
    assert.deepEqual(result, {
      id: '10001',
      key: 'IMP-1',
      summary: 'Visible summary',
      statusName: 'In Progress',
      projectKey: 'IMP',
    });
    assert.equal(result.description, undefined);
  });

  test('distinguishes explicit permission denial from hidden or missing items', async () => {
    const forbidden = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 403 }),
      routeBuilder,
    });
    const hidden = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 404 }),
      routeBuilder,
    });

    await assert.rejects(
      forbidden.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_FORBIDDEN',
    );
    await assert.rejects(
      hidden.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_NOT_FOUND_OR_HIDDEN',
    );
  });

  test('maps provider and malformed-response failures to safe errors', async () => {
    const unavailable = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 503 }),
      routeBuilder,
    });
    const malformed = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: true, status: 200, json: async () => ({ id: '10001' }) }),
      routeBuilder,
    });

    await assert.rejects(
      unavailable.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_PROVIDER_ERROR',
    );
    await assert.rejects(
      malformed.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_PROVIDER_ERROR',
    );
  });
});
