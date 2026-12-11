export class DecisionError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'DecisionError';
    this.code = code;
    this.fieldErrors = options.fieldErrors;
  }
}

// Only codes published by Forge storage documentation or emitted by the
// installed Forge KVS SDK are safe to repeat. Shape validation alone is not
// enough because an upstream error could copy customer-controlled text into a
// syntactically code-like value.
const SAFE_PLATFORM_CODES = new Set([
  'BAD_REQUEST',
  'INTERNAL_SERVER_ERROR',
  'INVALID_ENTITY_ATTRIBUTE',
  'INVALID_ENTITY_VALUE',
  'KEY_NOT_FOUND',
  'NOT_FOUND',
  'RATE_LIMIT_EXCEEDED',
  'STORAGE_LIMIT_EXCEEDED',
  'TOO_MANY_REQUESTS',
  'UNKNOWN_ERROR',
]);

export class InternalOperationError extends Error {
  constructor(stage, platformCode) {
    super('An internal operation failed.');
    this.name = 'InternalOperationError';
    this.stage = stage;
    this.platformCode = sanitizePlatformCode(platformCode);
  }
}

function sanitizePlatformCode(code) {
  return typeof code === 'string' && SAFE_PLATFORM_CODES.has(code) ? code : 'UNCLASSIFIED';
}

function errorCategory(stage) {
  if (stage === 'storage.workspace.receipt.reserve' || stage === 'storage.workspace.target.reserve')
    return 'storage_reservation';
  if (stage === 'storage.decision.register.query') return 'storage_query';
  if (stage === 'storage.receipt.read') return 'storage_read';
  if (stage === 'storage.mutation.reserve') return 'storage_reservation';
  if (stage === 'storage.workspace.transaction' || stage === 'storage.decision.create.transaction')
    return 'storage_transaction';
  if (stage === 'jira.project.authorize') return 'jira_authorization';
  if (stage === 'resolver.response.serialize') return 'serialization';
  return 'unclassified';
}

export async function withInternalStage(stage, operation) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof DecisionError || error instanceof InternalOperationError) throw error;
    throw new InternalOperationError(stage, error?.code);
  }
}

function diagnosticRecord(error, operationId) {
  const stage = error instanceof InternalOperationError ? error.stage : 'unclassified';
  return {
    event: 'impactledger.unexpected_error',
    operation: operationId,
    stage,
    category: errorCategory(stage),
    platformCode:
      error instanceof InternalOperationError
        ? error.platformCode
        : sanitizePlatformCode(error?.code),
  };
}

export function logInternalFailure(operation, stage, error) {
  console.error(diagnosticRecord(new InternalOperationError(stage, error?.code), operation));
}

export function toResolverResult(
  operation,
  { operationId = 'decision.unknown', diagnosticLogger = console.error } = {},
) {
  return Promise.resolve()
    .then(operation)
    .then((data) => {
      try {
        // Forge must serialize the complete resolver value. Checking the value
        // here gives serialization failures a distinct, privacy-safe stage.
        JSON.stringify(data);
      } catch (error) {
        throw new InternalOperationError('resolver.response.serialize', error?.code);
      }
      return { ok: true, data };
    })
    .catch((error) => {
      if (error instanceof DecisionError) {
        return {
          ok: false,
          error: {
            code: error.code,
            message: error.message,
            ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
          },
        };
      }

      // Only a fixed allowlist of fields reaches Forge logs. In particular,
      // never pass the exception, message, stack, request, or stored values to
      // the logger because any of those may contain customer-controlled data.
      diagnosticLogger(diagnosticRecord(error, operationId));

      // Resolver responses must not expose stack traces, storage details, or
      // payload contents. Unexpected errors are deliberately mapped to one
      // stable public result.
      return {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'ImpactLedger could not complete the request.',
        },
      };
    });
}
