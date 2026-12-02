import { localAdmission } from './helpers/local-admission.mjs';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DecisionError, toResolverResult, withInternalStage } from '../src/decisions/errors.mjs';
import { createDecisionService } from '../src/decisions/service.mjs';

const SECRET_VALUES = [
  'Confidential acquisition decision',
  'account-secret-123',
  'SECRET-42',
  'fingerprint-secret',
  'token-secret',
];

function unexpectedError(code = 'INVALID_ENTITY_VALUE') {
  const error = new Error(SECRET_VALUES.join(' '));
  error.code = code;
  error.stack = `${error.stack} ${SECRET_VALUES.join(' ')}`;
  return error;
}

describe('privacy-safe internal diagnostics', () => {
  test('classifies storage stages without logging exception or customer content', async () => {
    const records = [];
    const result = await toResolverResult(
      () =>
        withInternalStage('storage.mutation.reserve', async () => {
          throw unexpectedError();
        }),
      { operationId: 'decision.create', diagnosticLogger: (record) => records.push(record) },
    );

    assert.deepEqual(result, {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'ImpactLedger could not complete the request.',
      },
    });
    assert.deepEqual(records, [
      {
        event: 'impactledger.unexpected_error',
        operation: 'decision.create',
        stage: 'storage.mutation.reserve',
        category: 'storage_reservation',
        platformCode: 'INVALID_ENTITY_VALUE',
      },
    ]);
    const serialized = JSON.stringify(records);
    for (const secret of SECRET_VALUES) assert.equal(serialized.includes(secret), false);
  });

  test('distinguishes read, transaction, Jira, and serialization failures', async () => {
    const cases = [
      ['storage.receipt.read', 'storage_read'],
      ['storage.decision.create.transaction', 'storage_transaction'],
      ['jira.project.authorize', 'jira_authorization'],
    ];

    for (const [stage, category] of cases) {
      const records = [];
      await toResolverResult(
        () =>
          withInternalStage(stage, async () => {
            throw unexpectedError('RATE_LIMIT_EXCEEDED');
          }),
        { operationId: 'decision.create', diagnosticLogger: (record) => records.push(record) },
      );
      assert.equal(records[0].category, category);
      assert.equal(records[0].stage, stage);
      assert.equal(records[0].platformCode, 'RATE_LIMIT_EXCEEDED');
    }

    const serializationRecords = [];
    const serializationResult = await toResolverResult(async () => ({ unsupported: 1n }), {
      operationId: 'decision.create',
      diagnosticLogger: (record) => serializationRecords.push(record),
    });
    assert.equal(serializationResult.error.code, 'INTERNAL_ERROR');
    assert.equal(serializationRecords[0].category, 'serialization');
    assert.equal(serializationRecords[0].stage, 'resolver.response.serialize');
  });

  test('never logs uppercase customer-controlled values that resemble platform codes', async () => {
    const lookalikeCodes = [
      'CUSTOMER_SECRET_42',
      'ACCOUNT_SECRET_123',
      'INVALID_ENTITY_VALUE_CUSTOMER',
      'RATE_LIMIT_EXCEEDED_FOR_SECRET_TENANT',
    ];

    for (const code of lookalikeCodes) {
      const records = [];
      const result = await toResolverResult(
        async () => {
          throw unexpectedError(code);
        },
        { operationId: 'decision.create', diagnosticLogger: (record) => records.push(record) },
      );

      assert.equal(result.error.code, 'INTERNAL_ERROR');
      assert.equal(records[0].platformCode, 'UNCLASSIFIED');
      assert.equal(JSON.stringify(records).includes(code), false);
    }
  });

  test('does not report expected validation or authorization failures as server errors', async () => {
    const records = [];
    const result = await toResolverResult(
      async () => {
        throw new DecisionError('FORBIDDEN', 'Not permitted.');
      },
      { operationId: 'decision.create', diagnosticLogger: (record) => records.push(record) },
    );

    assert.equal(result.error.code, 'FORBIDDEN');
    assert.deepEqual(records, []);
  });

  test('classifies an unexpected Jira project authorizer failure through the create path', async () => {
    const records = [];
    const service = createDecisionService({
      admission: localAdmission(),
      repository: {
        async getMutation() {
          return undefined;
        },
      },
      projectAuthorizer: {
        async requireBrowsePermission() {
          throw unexpectedError('RATE_LIMIT_EXCEEDED');
        },
      },
      diagnosticLogger: (record) => records.push(record),
      now: () => '2026-10-30T12:00:00.000Z',
    });

    const result = await service.createDecision({
      context: { accountId: 'account-secret-123', installationId: 'installation-secret' },
      payload: {
        title: 'Confidential acquisition decision',
        description: 'Description',
        rationale: 'Rationale',
        projectKey: 'SECRET',
        clientRequestId: '11111111-1111-4111-8111-111111111111',
      },
    });

    assert.equal(result.error.code, 'INTERNAL_ERROR');
    assert.equal(records[0].stage, 'jira.project.authorize');
    assert.equal(records[0].category, 'jira_authorization');
    const serialized = JSON.stringify(records);
    for (const secret of SECRET_VALUES) assert.equal(serialized.includes(secret), false);
    assert.equal(serialized.includes('installation-secret'), false);
  });
});
