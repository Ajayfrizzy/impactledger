export class DecisionError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'DecisionError';
    this.code = code;
    this.fieldErrors = options.fieldErrors;
  }
}

const SAFE_PLATFORM_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

export class InternalOperationError extends Error {
  constructor(stage, platformCode) {
    super('An internal operation failed.');
    this.name = 'InternalOperationError';
    this.stage = stage;
    this.platformCode = sanitizePlatformCode(platformCode);
  }
}

function sanitizePlatformCode(code) {
  return typeof code === 'string' && SAFE_PLATFORM_CODE.test(code) ? code : 'UNCLASSIFIED';
}

function errorCategory(stage) {
  if (stage === 'storage.receipt.read') return 'storage_read';
  if (stage === 'storage.mutation.reserve') return 'storage_reservation';
  if (stage === 'storage.decision.create.transaction') return 'storage_transaction';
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
