import api, { route } from '@forge/api';

import { DecisionError } from './errors.mjs';

export class JiraProjectAuthorizer {
  constructor({ apiClient = api, routeBuilder = route } = {}) {
    this.apiClient = apiClient;
    this.routeBuilder = routeBuilder;
  }

  async requireBrowsePermission(projectKey) {
    if (!projectKey) return;

    const endpoint = this.routeBuilder`/rest/api/3/project/${projectKey}`;
    const response = await this.apiClient.asUser().requestJira(endpoint, {
      headers: { Accept: 'application/json' },
    });
    if (response.ok) return;
    if (response.status === 403 || response.status === 404) {
      throw new DecisionError(
        'FORBIDDEN',
        'You do not have permission to associate this Jira project.',
      );
    }
    throw new DecisionError(
      'PROJECT_VALIDATION_UNAVAILABLE',
      'ImpactLedger could not verify the Jira project. Try again later.',
    );
  }
}

export class AllowProjectAuthorizer {
  async requireBrowsePermission() {}
}
