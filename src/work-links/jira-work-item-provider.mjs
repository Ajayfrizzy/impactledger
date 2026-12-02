import api, { route } from '@forge/api';
import { Buffer } from 'node:buffer';

import { DecisionError } from '../decisions/errors.mjs';
import { evidenceCoverage } from './evidence-coverage.mjs';

function stringField(value, name) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new DecisionError(
      'WORK_ITEM_PROVIDER_ERROR',
      `Jira returned an invalid ${name}. Try again later.`,
    );
  }
  return value;
}

const MAX_RELATIONSHIPS_PER_PAGE = 10;
const MAX_DISCOVERED_RELATIONSHIPS = 200;
export const MAX_CONCURRENT_TARGET_READS = 3;

async function mapConcurrent(values, concurrency, operation) {
  const results = new Array(values.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      results[index] = await operation(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
  return results;
}

function optionalString(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function encodeCursor(offset) {
  return Buffer.from(JSON.stringify({ version: 1, offset }), 'utf8').toString('base64url');
}

function decodeCursor(value) {
  if (!value) return 0;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (parsed.version !== 1 || !Number.isSafeInteger(parsed.offset) || parsed.offset < 0) {
      throw new Error('invalid cursor');
    }
    return parsed.offset;
  } catch {
    throw new DecisionError('VALIDATION_ERROR', 'The Jira relationship cursor is invalid.');
  }
}

function availabilityFrom(error) {
  if (error instanceof DecisionError && error.code === 'WORK_ITEM_UNAVAILABLE') {
    return 'unavailable';
  }
  return 'provider-unavailable';
}

export class JiraWorkItemProvider {
  constructor({ apiClient = api, routeBuilder = route } = {}) {
    this.apiClient = apiClient;
    this.routeBuilder = routeBuilder;
  }

  async getVisibleWorkItem(reference) {
    const issue = await this.#getIssue(reference, 'summary,status,project');
    return this.#visibleMetadata(issue);
  }

  async listVisibleRelationships(reference, { cursor, limit = MAX_RELATIONSHIPS_PER_PAGE } = {}) {
    const safeLimit = Math.min(Math.max(limit, 1), MAX_RELATIONSHIPS_PER_PAGE);
    const offset = decodeCursor(cursor);
    const issue = await this.#getIssue(reference, 'summary,status,project,issuelinks');
    const source = this.#visibleMetadata(issue);
    const relationshipFieldAvailable = Array.isArray(issue?.fields?.issuelinks);
    // Jira was explicitly asked for issuelinks. A missing or non-array value is therefore an
    // incomplete provider response, not evidence that the issue has no relationships.
    const rawLinks = relationshipFieldAvailable ? issue.fields.issuelinks : [];
    const boundedLinks = rawLinks.slice(0, MAX_DISCOVERED_RELATIONSHIPS);
    const deduplicated = [];
    const seen = new Set();
    let malformedCount = 0;

    for (const rawLink of boundedLinks) {
      const normalized = this.#normalizeRelationship(rawLink);
      if (!normalized) {
        malformedCount += 1;
        continue;
      }
      const identity = `${normalized.id}:${normalized.end}:${normalized.targetId}`;
      if (!seen.has(identity)) {
        seen.add(identity);
        deduplicated.push(normalized);
      }
    }

    const page = deduplicated.slice(offset, offset + safeLimit);
    const values = await mapConcurrent(page, MAX_CONCURRENT_TARGET_READS, async (relationship) => {
      try {
        return {
          ...relationship,
          target: await this.getVisibleWorkItem(relationship.targetId),
          availability: 'available',
        };
      } catch (error) {
        // The source issue response may describe a relationship whose target
        // the current viewer cannot independently retrieve. In that case the
        // relationship itself is treated as protected: no link identifier,
        // type, label, direction, target reference, or copied metadata crosses
        // the provider boundary.
        return { availability: availabilityFrom(error) };
      }
    });
    const hasUnavailableTargets = values.some(
      (relationship) => relationship.availability !== 'available',
    );
    const nextOffset = offset + page.length;
    const partial =
      !relationshipFieldAvailable ||
      rawLinks.length > MAX_DISCOVERED_RELATIONSHIPS ||
      malformedCount > 0 ||
      hasUnavailableTargets;
    return {
      source,
      values,
      nextCursor: nextOffset < deduplicated.length ? encodeCursor(nextOffset) : undefined,
      coverage: evidenceCoverage(partial),
      // Backward-compatible alias: partial has always described known processing incompleteness.
      partial,
      limitations: [
        ...(!relationshipFieldAvailable ? ['relationship-collection-unavailable'] : []),
        ...(rawLinks.length > MAX_DISCOVERED_RELATIONSHIPS
          ? ['relationship-discovery-limit-reached']
          : []),
        ...(malformedCount > 0 ? ['malformed-relationships-omitted'] : []),
        ...(hasUnavailableTargets ? ['one-or-more-related-items-unavailable'] : []),
      ],
    };
  }

  async #getIssue(reference, fields) {
    const endpoint = this.routeBuilder`/rest/api/3/issue/${reference}?fields=${fields}`;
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

    if (response.status === 403 || response.status === 404) {
      // Jira can use either status for authorization-sensitive issue reads.
      // Collapse both outcomes before they cross the provider boundary so a
      // caller cannot compare responses to determine whether an issue exists.
      throw new DecisionError(
        'WORK_ITEM_UNAVAILABLE',
        'The Jira work item is unavailable or not visible to you.',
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

    return issue;
  }

  #visibleMetadata(issue) {
    return {
      id: stringField(issue?.id, 'work-item ID'),
      key: stringField(issue?.key, 'work-item key'),
      summary: stringField(issue?.fields?.summary, 'work-item summary'),
      statusName: stringField(issue?.fields?.status?.name, 'work-item status'),
      projectKey: stringField(issue?.fields?.project?.key, 'project key'),
    };
  }

  #normalizeRelationship(rawLink) {
    if (!rawLink || typeof rawLink !== 'object') return undefined;
    const id = optionalString(rawLink.id);
    const typeId = optionalString(rawLink.type?.id);
    const typeName = optionalString(rawLink.type?.name);
    const inward = optionalString(rawLink.type?.inward);
    const outward = optionalString(rawLink.type?.outward);
    const hasInward = rawLink.inwardIssue && typeof rawLink.inwardIssue === 'object';
    const hasOutward = rawLink.outwardIssue && typeof rawLink.outwardIssue === 'object';
    if (!id || !typeName || hasInward === hasOutward) return undefined;
    const end = hasInward ? 'inward' : 'outward';
    const targetId = optionalString(hasInward ? rawLink.inwardIssue?.id : rawLink.outwardIssue?.id);
    const label = hasInward ? inward : outward;
    if (!targetId || !label) return undefined;
    return { id, end, targetId, typeId, typeName, label };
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

  async listVisibleRelationships(reference) {
    const coverage = evidenceCoverage(false);
    return {
      source: await this.getVisibleWorkItem(reference),
      values: [],
      nextCursor: undefined,
      coverage,
      partial: false,
      limitations: [],
    };
  }
}
