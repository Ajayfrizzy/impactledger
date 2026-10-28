export class DecisionError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'DecisionError';
    this.code = code;
    this.fieldErrors = options.fieldErrors;
  }
}

export function toResolverResult(operation) {
  return Promise.resolve()
    .then(operation)
    .then((data) => ({ ok: true, data }))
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
