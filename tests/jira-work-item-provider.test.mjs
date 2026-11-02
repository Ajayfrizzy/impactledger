import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { JiraWorkItemProvider } from '../src/work-links/jira-work-item-provider.mjs';

function apiWith(response) {
  return {
    asUser() {
      return { requestJira: async () => response };
    },
  };
}

function apiSequence(responses, calls = []) {
  return {
    asUser() {
      return {
        requestJira: async (endpoint) => {
          calls.push(String(endpoint));
          return responses.shift();
        },
      };
    },
  };
}

function issue(id, key, summary, issueLinks = []) {
  return {
    id,
    key,
    fields: {
      summary,
      status: { name: 'In Progress' },
      project: { key: 'IMP' },
      issuelinks: issueLinks,
    },
  };
}

function ok(body) {
  return { ok: true, status: 200, json: async () => body };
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

  test('makes forbidden and missing Jira items publicly indistinguishable', async () => {
    const forbidden = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 403 }),
      routeBuilder,
    });
    const hidden = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 404 }),
      routeBuilder,
    });

    const errors = [];
    for (const provider of [forbidden, hidden]) {
      try {
        await provider.getVisibleWorkItem('IMP-1');
        assert.fail('Expected the Jira item to be unavailable.');
      } catch (error) {
        errors.push({ code: error.code, message: error.message });
      }
    }

    assert.deepEqual(errors, [
      {
        code: 'WORK_ITEM_UNAVAILABLE',
        message: 'The Jira work item is unavailable or not visible to you.',
      },
      {
        code: 'WORK_ITEM_UNAVAILABLE',
        message: 'The Jira work item is unavailable or not visible to you.',
      },
    ]);
  });

  test('maps provider and malformed-response failures to safe errors', async () => {
    const unavailable = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 503 }),
      routeBuilder,
    });
    const rateLimited = new JiraWorkItemProvider({
      apiClient: apiWith({ ok: false, status: 429 }),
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
      rateLimited.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_PROVIDER_ERROR' && !error.message.includes('429'),
    );
    await assert.rejects(
      malformed.getVisibleWorkItem('IMP-1'),
      (error) => error.code === 'WORK_ITEM_PROVIDER_ERROR',
    );
  });

  test('preserves Jira end labels, deduplicates observations, and rechecks target visibility', async () => {
    const calls = [];
    const relationship = {
      id: '90001',
      type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: '10002', key: 'IMP-2', fields: { summary: 'Untrusted copy' } },
    };
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence(
        [
          ok(issue('10001', 'IMP-1', 'Source', [relationship, relationship])),
          ok(issue('10002', 'IMP-2', 'Permission-checked target')),
        ],
        calls,
      ),
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001', { limit: 10 });
    assert.equal(page.values.length, 1);
    assert.equal(page.values[0].end, 'inward');
    assert.equal(page.values[0].label, 'is blocked by');
    assert.equal(page.values[0].target.summary, 'Permission-checked target');
    assert.equal(page.partial, false);
    assert.deepEqual(page.coverage, {
      processingState: 'complete',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    });
    assert.deepEqual(page.limitations, []);
    assert.equal(calls.length, 2);
    assert.match(calls[0], /issuelinks/);
    assert.equal(page.values[0].target.description, undefined);
  });

  for (const [status, availability, scenario] of [
    [403, 'unavailable', 'permission denial'],
    [404, 'unavailable', 'ambiguous not-found response'],
    [503, 'provider-unavailable', 'provider failure'],
  ]) {
    test(`removes all protected relationship data after ${scenario}`, async () => {
      const relationship = {
        id: 'protected-relationship-90002',
        type: {
          id: 'protected-type-10000',
          name: 'Privileged dependency',
          inward: 'is privately blocked by',
          outward: 'privately blocks',
        },
        outwardIssue: { id: '10003', key: 'SECRET-1' },
      };
      const provider = new JiraWorkItemProvider({
        apiClient: apiSequence([
          ok(issue('10001', 'IMP-1', 'Source', [relationship])),
          { ok: false, status },
        ]),
        routeBuilder,
      });

      const page = await provider.listVisibleRelationships('10001');
      assert.deepEqual(page.values, [{ availability }]);
      assert.equal(page.partial, true);
      assert.equal(page.coverage.processingState, 'partial');
      assert.equal(page.coverage.globalCoverage, 'not-verifiable');
      assert.deepEqual(page.limitations, ['one-or-more-related-items-unavailable']);
      assert.doesNotMatch(
        JSON.stringify(page.values),
        /protected|Privileged|privately|outward|10003|SECRET-1/,
      );
    });
  }

  test('makes forbidden and missing relationship targets publicly indistinguishable and partial', async () => {
    const relationship = {
      id: 'protected-relationship-90002',
      type: {
        id: 'protected-type-10000',
        name: 'Privileged dependency',
        inward: 'is privately blocked by',
        outward: 'privately blocks',
      },
      outwardIssue: { id: '10003', key: 'SECRET-1' },
    };
    const results = [];
    for (const status of [403, 404]) {
      const provider = new JiraWorkItemProvider({
        apiClient: apiSequence([
          ok(issue('10001', 'IMP-1', 'Source', [relationship])),
          { ok: false, status },
        ]),
        routeBuilder,
      });
      results.push(await provider.listVisibleRelationships('10001'));
    }

    assert.deepEqual(results[0], results[1]);
    assert.equal(results[0].partial, true);
    assert.deepEqual(results[0].coverage, {
      processingState: 'partial',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    });
    assert.doesNotMatch(
      JSON.stringify(results),
      /403|404|protected|Privileged|privately|outward|10003|SECRET-1/,
    );
  });

  test('omits malformed relationship records and reports a safe partial result', async () => {
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence([
        ok(
          issue('10001', 'IMP-1', 'Source', [
            { id: 'bad-link', type: { name: 'Blocks' }, outwardIssue: { key: 'SECRET-1' } },
          ]),
        ),
      ]),
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001');
    assert.deepEqual(page.values, []);
    assert.equal(page.partial, true);
    assert.equal(page.coverage.processingState, 'partial');
    assert.deepEqual(page.limitations, ['malformed-relationships-omitted']);
  });

  test('treats a genuinely empty returned collection as processed but globally unverifiable', async () => {
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence([ok(issue('10001', 'IMP-1', 'Source', []))]),
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001');
    assert.deepEqual(page.values, []);
    assert.equal(page.partial, false);
    assert.deepEqual(page.coverage, {
      processingState: 'complete',
      visibilityCoverage: 'current-viewer',
      globalCoverage: 'not-verifiable',
    });
  });

  test('does not claim global coverage when Jira returns only a viewer-visible subset', async () => {
    const visibleRelationship = {
      id: 'visible-relationship',
      type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: { id: '10002' },
    };
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence([
        ok(issue('10001', 'IMP-1', 'Source', [visibleRelationship])),
        ok(issue('10002', 'WEB-1', 'Visible target')),
      ]),
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001');
    assert.equal(page.values.length, 1);
    assert.equal(page.coverage.processingState, 'complete');
    assert.equal(page.coverage.visibilityCoverage, 'current-viewer');
    assert.equal(page.coverage.globalCoverage, 'not-verifiable');
  });

  test('marks missing and non-array requested relationship fields incomplete', async () => {
    const results = [];
    for (const issuelinks of [undefined, { unexpected: 'shape' }]) {
      const response = issue('10001', 'IMP-1', 'Source');
      if (issuelinks === undefined) delete response.fields.issuelinks;
      else response.fields.issuelinks = issuelinks;
      const provider = new JiraWorkItemProvider({
        apiClient: apiSequence([ok(response)]),
        routeBuilder,
      });
      results.push(await provider.listVisibleRelationships('10001'));
    }

    for (const page of results) {
      assert.deepEqual(page.values, []);
      assert.equal(page.partial, true);
      assert.equal(page.coverage.processingState, 'partial');
      assert.equal(page.coverage.globalCoverage, 'not-verifiable');
      assert.deepEqual(page.limitations, ['relationship-collection-unavailable']);
    }
  });

  test('uses bounded cursor pagination for relationship observations', async () => {
    const links = Array.from({ length: 12 }, (_, index) => ({
      id: String(91000 + index),
      type: { id: '10001', name: 'Relates', inward: 'relates to', outward: 'relates to' },
      outwardIssue: { id: String(11000 + index) },
    }));
    const responses = [
      ok(issue('10001', 'IMP-1', 'Source', links)),
      ...links
        .slice(0, 10)
        .map((_, index) =>
          ok(issue(String(11000 + index), `IMP-${index + 2}`, `Target ${index + 1}`)),
        ),
      ok(issue('10001', 'IMP-1', 'Source', links)),
      ...links
        .slice(10)
        .map((_, index) =>
          ok(issue(String(11010 + index), `IMP-${index + 12}`, `Target ${index + 11}`)),
        ),
    ];
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence(responses),
      routeBuilder,
    });
    const first = await provider.listVisibleRelationships('10001', { limit: 10 });
    const second = await provider.listVisibleRelationships('10001', {
      cursor: first.nextCursor,
      limit: 10,
    });
    assert.equal(first.values.length, 10);
    assert.ok(first.nextCursor);
    assert.equal(first.coverage.globalCoverage, 'not-verifiable');
    assert.equal(second.values.length, 2);
    assert.equal(second.nextCursor, undefined);
  });

  test('marks collections beyond the discovery bound processing-partial', async () => {
    const links = Array.from({ length: 201 }, (_, index) => ({
      id: String(93000 + index),
      type: { id: '10001', name: 'Relates', inward: 'relates to', outward: 'relates to' },
      outwardIssue: { id: String(13000 + index) },
    }));
    const provider = new JiraWorkItemProvider({
      apiClient: apiSequence([
        ok(issue('10001', 'IMP-1', 'Source', links)),
        ...links
          .slice(0, 10)
          .map((_, index) =>
            ok(issue(String(13000 + index), `IMP-${index + 2}`, `Target ${index + 1}`)),
          ),
      ]),
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001', { limit: 10 });
    assert.equal(page.values.length, 10);
    assert.equal(page.partial, true);
    assert.equal(page.coverage.processingState, 'partial');
    assert.equal(page.coverage.globalCoverage, 'not-verifiable');
    assert.ok(page.limitations.includes('relationship-discovery-limit-reached'));
  });

  test('bounds concurrent target hydration calls', async () => {
    const links = Array.from({ length: 10 }, (_, index) => ({
      id: String(92000 + index),
      type: { id: '10001', name: 'Relates', inward: 'relates to', outward: 'relates to' },
      outwardIssue: { id: String(12000 + index) },
    }));
    let activeTargetReads = 0;
    let maximumTargetReads = 0;
    const provider = new JiraWorkItemProvider({
      apiClient: {
        asUser() {
          return {
            async requestJira(endpoint) {
              if (String(endpoint).includes('issuelinks')) {
                return ok(issue('10001', 'IMP-1', 'Source', links));
              }
              const targetId = String(endpoint).match(/issue\/([^?]+)/)?.[1];
              activeTargetReads += 1;
              maximumTargetReads = Math.max(maximumTargetReads, activeTargetReads);
              await delay(0);
              activeTargetReads -= 1;
              return ok(issue(targetId, `IMP-${targetId}`, 'Visible target'));
            },
          };
        },
      },
      routeBuilder,
    });

    const page = await provider.listVisibleRelationships('10001', { limit: 10 });
    assert.equal(page.values.length, 10);
    assert.equal(maximumTargetReads, 3);
  });
});
