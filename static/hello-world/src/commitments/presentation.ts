import type { Commitment } from './types';
export function statusLabel(c: Commitment) {
  if (c.status === 'cancelled')
    return c.cancellationDisposition === 'unverified-closure'
      ? 'Closed without independent verification — not fulfilled.'
      : 'Cancelled — not fulfilled.';
  if (c.status === 'submitted') return 'Submitted — independent review pending; not fulfilled.';
  return {
    assigned: 'Assigned — acceptance pending',
    open: 'Open',
    fulfilled: 'Fulfilled — independently reviewed',
  }[c.status];
}
export function overdue(c: Commitment, now = new Date()) {
  return (
    !!c.dueDate &&
    ['assigned', 'open', 'submitted'].includes(c.status) &&
    c.dueDate < now.toISOString().slice(0, 10)
  );
}
export const messageFrom = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'The request could not be verified. Reload or explicitly retry the same request.';
