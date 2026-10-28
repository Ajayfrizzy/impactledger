import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { JiraProjectAuthorizer } from '../src/decisions/project-authorizer.mjs';

function authorizer(response) {
  const requests = [];
  const instance = new JiraProjectAuthorizer({
    apiClient: {
      asUser: () => ({
        requestJira: async (endpoint) => {
          requests.push(endpoint);
          return response;
        },
      }),
    },
    routeBuilder: (strings, value) => `${strings[0]}${value}${strings[1]}`,
  });
  return { instance, requests };
}

describe('Jira project authorization', () => {
  test('uses the current user and accepts a browsable project', async () => {
    const { instance, requests } = authorizer({ ok: true, status: 200 });

    await instance.requireBrowsePermission('IMP');

    assert.deepEqual(requests, ['/rest/api/3/project/IMP']);
  });

  test('fails closed without disclosing whether a forbidden project exists', async () => {
    for (const status of [403, 404]) {
      const { instance } = authorizer({ ok: false, status });
      await assert.rejects(
        instance.requireBrowsePermission('SECRET'),
        (error) => error.code === 'FORBIDDEN' && !error.message.includes('SECRET'),
      );
    }
  });

  test('reports transient Jira validation failures without storing data', async () => {
    const { instance } = authorizer({ ok: false, status: 503 });

    await assert.rejects(
      instance.requireBrowsePermission('IMP'),
      (error) => error.code === 'PROJECT_VALIDATION_UNAVAILABLE',
    );
  });
});
