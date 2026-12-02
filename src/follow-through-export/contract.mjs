import { isDeepStrictEqual } from 'node:util';
import { Buffer } from 'node:buffer';
import { DecisionError } from '../decisions/errors.mjs';
import { payload, trustedContext } from '../decisions/service.mjs';
import { decisionId, rejectUnknownFields } from '../decisions/validation.mjs';
import { publicCommitment, publicParticipant, publicAudit } from '../commitments/service.mjs';

export const SCHEMA_VERSION = 'impactledger.follow-through-export.v1';
export const LIMITS = Object.freeze({ operations: 18, rawRows: 203, samples: 3, bytes: 524288 });
export function exportRequest(request) {
  const identity = trustedContext(request);
  const input = payload(request);
  rejectUnknownFields(input, ['decisionId']);
  return { ...identity, decisionId: decisionId(input.decisionId) };
}
export function authorize(parent, actor) {
  if (!parent) throw new DecisionError('NOT_FOUND', 'Decision not found.');
  if (parent.ownerAccountId !== actor && parent.createdByAccountId !== actor)
    throw new DecisionError('FORBIDDEN', 'Only the decision owner or original creator can export.');
}
// Public projectors validate committed shapes; relationship checks precede projection.
export function projectRecord(kind, value, parentId, childId) {
  if (!value || value.decisionId !== parentId) return undefined;
  if (kind !== 'commitment' && value.commitmentId !== childId) return undefined;
  const project = {
    commitment: publicCommitment,
    participant: publicParticipant,
    audit: publicAudit,
  }[kind];
  return project?.(value);
}
export function requireStable(before, after) {
  if (!before || !after || !isDeepStrictEqual(before, after))
    throw new DecisionError('EXPORT_CHANGED', 'Data changed during export. Start a new export.');
}
export function envelopeBytes(data) {
  return Buffer.byteLength(JSON.stringify({ ok: true, data }), 'utf8');
}
