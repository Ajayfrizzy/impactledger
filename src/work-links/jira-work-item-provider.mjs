import api, { route } from '@forge/api';

import { DecisionError } from '../decisions/errors.mjs';

function stringField(value, name) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new DecisionError(
      'WORK_ITEM_PROVIDER_ERROR',
      `Jira returned an invalid ${name}. Try again later.`,
    );
  }
  return value;
}

export class JiraWorkItemProvider {
  constructor({ apiClient = api, routeBuilder = route } = {}) {
    this.apiClient = apiClient;
    this.routeBuilder = routeBuilder;
  }

  async getVisibleWorkItem(reference) {
    const endpoint = this
      .routeBuilder`/rest/api/3/issue/${reference}?fields=summary,status,project`;
    let response;
    try {
      response = await this.apiClient.asUser().requestJira(endpoint, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new DecisionError(
        'WORK_ITEM_PROVIDER_ERROR',
        'ImpactLedger could not verify the Jira work item. Try again later.',
      );
    }

    if (response.status === 403) {
      throw new DecisionError(
        'WORK_ITEM_FORBIDDEN',
        'You do not have permission to view this Jira work item.',
      );
    }
    if (response.status === 404) {
      // Jira may deliberately use 404 for an item hidden by project or issue
      // security. Do not disclose whether a record exists behind that result.
      throw new DecisionError(
        'WORK_ITEM_NOT_FOUND_OR_HIDDEN',
        'The Jira work item does not exist or is not visible to you.',
      );
    }
    if (!response.ok) {
      throw new DecisionError(
        'WORK_ITEM_PROVIDER_ERROR',
        'ImpactLedger could not verify the Jira work item. Try again later.',
      );
    }

    let issue;
    try {
      issue = await response.json();
    } catch {
      throw new DecisionError(
        'WORK_ITEM_PROVIDER_ERROR',
        'Jira returned an invalid work-item response. Try again later.',
      );
    }

    return {
      id: stringField(issue?.id, 'work-item ID'),
      key: stringField(issue?.key, 'work-item key'),
      summary: stringField(issue?.fields?.summary, 'work-item summary'),
      statusName: stringField(issue?.fields?.status?.name, 'work-item status'),
      projectKey: stringField(issue?.fields?.project?.key, 'project key'),
    };
  }
}

export class AllowWorkItemProvider {
  constructor(items = new Map()) {
    this.items = items;
  }

  async getVisibleWorkItem(reference) {
    return (
      this.items.get(reference) ?? {
        id: reference.match(/^\d+$/) ? reference : '10001',
        key: reference.match(/^\d+$/) ? 'IMP-1' : reference,
        summary: 'Visible work item',
        statusName: 'To Do',
        projectKey: 'IMP',
      }
    );
  }
}
