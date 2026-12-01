import { committedDecision } from '../decisions/ownership.mjs';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { committed } from '../commitments/storage-shapes.mjs';
import { COMMITMENT_ENTITY, PARTICIPANT_ENTITY } from '../commitments/schema.mjs';
import { participantId } from '../commitments/service.mjs';
import { ownership, guarded } from '../cases/repository.mjs';
import { fail, hash } from '../cases/records.mjs';
import {
  WORKSPACE,
  MEMBER,
  memberId,
  workspaceShape,
  validDependency,
  publicDependency,
} from './records.mjs';
import { MARKER, PROOF, validProof, enrollmentGuard } from './metadata.mjs';
const eq = C.equalTo;
export async function dependencyGuard({ current, parent, readRaw, tenant }) {
  if (!current[MARKER]) return [];
  const get = async (entity, key) => {
    const raw = await readRaw(entity, key);
    if (!validDependency(entity, raw, key) || raw.installationBinding !== hash(tenant))
      fail('DEPENDENCY_UNAVAILABLE');
    return { ...raw, id: key };
  };
  const w = await get(WORKSPACE, current[MARKER]);
  workspaceShape(publicDependency(WORKSPACE, w));
  const own = await get(MEMBER, memberId(tenant, current.id));
  if (
    own.workspaceId !== w.id ||
    own.commitmentId !== current.id ||
    own.decisionId !== parent.id ||
    !w.nodes.some((n) => n.commitmentId === current.id && n.decisionId === parent.id)
  )
    fail('DEPENDENCY_UNAVAILABLE');
  const ops = [
    guarded(WORKSPACE, w.id, undefined, ownership(w).and('version', eq(w.version))),
    guarded(
      MEMBER,
      own.id,
      undefined,
      ownership(own).and('workspaceId', eq(w.id)).and('commitmentId', eq(current.id)),
    ),
  ];
  for (const edge of w.edges.filter((e) => e.dependentId === current.id)) {
    const raw = await readRaw(COMMITMENT_ENTITY, edge.prerequisiteId),
      child = { ...raw, id: edge.prerequisiteId };
    if (!committed(child, 'commitment') || !validProof(child) || child[MARKER] !== w.id)
      fail('DEPENDENCY_BLOCKED');
    const member = await get(MEMBER, memberId(tenant, child.id));
    if (
      member.workspaceId !== w.id ||
      member.commitmentId !== child.id ||
      member.decisionId !== child.decisionId ||
      !w.nodes.some((n) => n.commitmentId === child.id && n.decisionId === child.decisionId)
    )
      fail('DEPENDENCY_UNAVAILABLE');
    const p =
      child.decisionId === parent.id
        ? parent
        : await readRaw('impactledger-decision', child.decisionId);
    if (!committedDecision(p) || !Number.isInteger(p.version) || Object.hasOwn(p, 'deletionState'))
      fail('DEPENDENCY_UNAVAILABLE');
    ops.push(
      guarded(
        COMMITMENT_ENTITY,
        child.id,
        undefined,
        enrollmentGuard(
          ownership(child)
            .and('version', eq(child.version))
            .and('status', eq('fulfilled'))
            .and('decisionId', eq(child.decisionId)),
          child,
        ),
      ),
      guarded(
        MEMBER,
        member.id,
        undefined,
        ownership(member).and('workspaceId', eq(w.id)).and('commitmentId', eq(child.id)),
      ),
      guarded(
        'impactledger-decision',
        child.decisionId,
        undefined,
        new Filter()
          .and('version', eq(p.version))
          .and('status', eq(p.status))
          .and('deletionState', C.notExists()),
      ),
    );
  }
  return ops;
}
export async function reviewProof({ plan, readRaw }) {
  if (plan.event.action !== 'commitment.completion-accepted') {
    delete plan.next[PROOF];
    return [];
  }
  const c = plan.next,
    key = participantId(c.id, c.assigneeAccountId, 'assignee'),
    raw = await readRaw(PARTICIPANT_ENTITY, key),
    p = { ...raw, id: key };
  if (
    !committed(p, 'participant') ||
    p.commitmentId !== c.id ||
    p.decisionId !== c.decisionId ||
    p.accountId !== c.assigneeAccountId ||
    p.role !== 'assignee' ||
    p.state !== 'accepted' ||
    p.consentCycle !== c.assigneeConsentCycle ||
    c.submittedByAccountId !== c.assigneeAccountId ||
    c.reviewedByAccountId === c.submittedByAccountId
  ) {
    delete c[PROOF];
    return [];
  }
  c[PROOF] = {
    version: c.version,
    submittedBy: c.submittedByAccountId,
    reviewedBy: c.reviewedByAccountId,
    reviewedAt: c.reviewedAt,
    auditId: plan.event.id,
    assigneeCycle: c.assigneeConsentCycle ?? 0,
    reviewerCycle: c.reviewerConsentCycle ?? 0,
  };
  return [
    guarded(
      PARTICIPANT_ENTITY,
      key,
      undefined,
      ownership(p)
        .and('version', eq(p.version))
        .and('state', eq('accepted'))
        .and('consentCycle', eq(p.consentCycle)),
    ),
  ];
}
export function mergeOperations(ops) {
  const unique = new Map();
  for (const op of ops) {
    const key = op.entityName + ':' + op.key;
    if (!unique.has(key)) {
      unique.set(key, op);
      continue;
    }
    const existing = unique.get(key);
    if (Object.hasOwn(existing, 'value') && Object.hasOwn(op, 'value')) fail();
    if (Object.hasOwn(op, 'value')) existing.value = op.value;
    for (const f of op.conditions.filters()) {
      if (f.condition === 'NOT_EXISTS') existing.conditions.and(f.property, C.notExists());
      else if (f.condition === 'EQUAL_TO')
        existing.conditions.and(f.property, C.equalTo(f.values[0]));
      else {
        // SDK uses EQUAL for equality; keep a strict allowlist.
        if (!['EQUAL', 'EQ'].includes(f.condition)) fail();
        existing.conditions.and(f.property, C.equalTo(f.values[0]));
      }
    }
  }
  return [...unique.values()];
}
