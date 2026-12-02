import { FilterConditions as C } from '@forge/kvs';
import { fail, exact, version, text } from '../cases/records.mjs';
export const MARKER = 'dependencyWorkspaceId',
  PROOF = 'dependencyReviewProof';
export function enrollmentGuard(filter, before) {
  return filter.and(
    MARKER,
    before[MARKER] === undefined ? C.notExists() : C.equalTo(before[MARKER]),
  );
}
export function preserveEnrollment(before, next) {
  if (before[MARKER] === undefined) {
    if (next[MARKER] !== undefined) fail();
  } else if (next[MARKER] !== before[MARKER]) fail();
}
export function validProof(child) {
  try {
    const p = child[PROOF];
    exact(p, [
      'version',
      'submittedBy',
      'reviewedBy',
      'reviewedAt',
      'auditId',
      'assigneeCycle',
      'reviewerCycle',
    ]);
    version(p.version);
    text(p.submittedBy, 200);
    text(p.reviewedBy, 200);
    if (
      !Number.isFinite(Date.parse(p.reviewedAt)) ||
      new Date(p.reviewedAt).toISOString() !== p.reviewedAt ||
      p.assigneeCycle < 1 ||
      p.submittedBy !== child.assigneeAccountId ||
      child.status !== 'fulfilled' ||
      p.version !== child.version ||
      p.submittedBy === p.reviewedBy ||
      p.submittedBy !== child.submittedByAccountId ||
      p.reviewedBy !== child.reviewedByAccountId ||
      p.reviewedAt !== child.reviewedAt ||
      !/^commitmentaudit_[a-f0-9]{32}$/.test(p.auditId) ||
      p.assigneeCycle !== (child.assigneeConsentCycle ?? 0) ||
      p.reviewerCycle !== (child.reviewerConsentCycle ?? 0)
    )
      return false;
    return true;
  } catch {
    return false;
  }
}
