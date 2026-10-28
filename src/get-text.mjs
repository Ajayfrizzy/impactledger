export const GET_TEXT_RESPONSE = 'Hello world!';

/**
 * Implements the existing resolver contract.
 *
 * The request is intentionally unused in this foundation milestone. Keeping
 * the function pure makes its output deterministic and avoids logging request
 * context that could later contain customer data.
 */
export function getText() {
  return GET_TEXT_RESPONSE;
}
