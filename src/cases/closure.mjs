import { enrollmentGuard } from '../dependencies/metadata.mjs';
import { FilterConditions as C } from '@forge/kvs';
import { committed } from '../commitments/storage-shapes.mjs';
import { participantId } from '../commitments/service.mjs';
import { stableId } from '../decisions/service.mjs';
import { COMMITMENT_ENTITY, PARTICIPANT_ENTITY, AUDIT_ENTITY } from '../commitments/schema.mjs';
import { MEMBERSHIP } from './schema.mjs';
import { accepted, fail, manager, validRecord } from './records.mjs';
import { guarded, ownership } from './repository.mjs';
const eq = C.equalTo;
export async function closureProof({ current, parent, read, repository, expected }) {
  if (!accepted(current) || current.commitmentRefs.length < 1 || current.commitmentRefs.length > 3)
    fail();
  const operations = [],
    proofs = [];
  for (const ref of current.commitmentRefs) {
    const childRaw = await read(() => repository.raw(COMMITMENT_ENTITY, ref.commitmentId));
    const child = { ...childRaw, id: ref.commitmentId };
    if (
      !committed(child, 'commitment') ||
      child.decisionId !== parent.id ||
      child.status !== 'fulfilled' ||
      !child.submittedAt ||
      !child.reviewedAt ||
      !child.reviewedByAccountId ||
      child.reviewedByAccountId === child.submittedByAccountId ||
      child.submittedByAccountId !== child.assigneeAccountId ||
      (expected && expected[child.id] !== child.version)
    )
      fail();
    operations.push(
      guarded(
        COMMITMENT_ENTITY,
        child.id,
        undefined,
        enrollmentGuard(
          ownership(child)
            .and('version', eq(child.version))
            .and('status', eq('fulfilled'))
            .and('decisionId', eq(parent.id)),
          child,
        ),
      ),
    );
    const participants = [];
    for (const role of [
      'assignee',
      ...(manager(parent, child.reviewedByAccountId) ? [] : ['reviewer']),
    ]) {
      const account = role === 'assignee' ? child.assigneeAccountId : child.reviewerAccountId;
      if (role === 'reviewer' && account !== child.reviewedByAccountId) fail();
      const pid = participantId(child.id, account, role),
        raw = await read(() => repository.raw(PARTICIPANT_ENTITY, pid)),
        p = { ...raw, id: pid };
      if (
        !committed(p, 'participant') ||
        p.decisionId !== parent.id ||
        p.commitmentId !== child.id ||
        p.accountId !== account ||
        p.role !== role ||
        p.state !== 'accepted' ||
        p.consentCycle !== child[`${role}ConsentCycle`]
      )
        fail();
      operations.push(
        guarded(
          PARTICIPANT_ENTITY,
          pid,
          undefined,
          ownership(p)
            .and('version', eq(p.version))
            .and('consentCycle', eq(p.consentCycle))
            .and('state', eq('accepted')),
        ),
      );
      participants.push({
        role,
        accountId: account,
        version: p.version,
        consentCycle: p.consentCycle,
      });
    }
    const auditId = stableId(
      'commitmentaudit',
      child.id,
      String(child.version),
      'commitment.completion-accepted',
    );
    const raw = await read(() => repository.raw(AUDIT_ENTITY, auditId)),
      audit = { ...raw, id: auditId };
    if (
      !committed(audit, 'audit') ||
      audit.commitmentId !== child.id ||
      audit.decisionId !== parent.id ||
      audit.commitmentVersion !== child.version ||
      audit.actorAccountId !== child.reviewedByAccountId ||
      audit.occurredAt !== child.reviewedAt ||
      audit.action !== 'commitment.completion-accepted'
    )
      fail();
    operations.push(
      guarded(
        AUDIT_ENTITY,
        auditId,
        undefined,
        ownership(audit)
          .and('commitmentVersion', eq(child.version))
          .and('actorAccountId', eq(child.reviewedByAccountId))
          .and('action', eq('commitment.completion-accepted')),
      ),
    );
    const membership = await read(() => repository.get(MEMBERSHIP, ref.membershipId));
    if (
      !membership ||
      !validRecord(
        MEMBERSHIP,
        (() => {
          const v = { ...membership };
          delete v.id;
          return v;
        })(),
        ref.membershipId,
      ) ||
      membership.caseId !== current.id ||
      membership.commitmentId !== child.id ||
      membership.decisionId !== parent.id
    )
      fail();
    operations.push(
      guarded(
        MEMBERSHIP,
        ref.membershipId,
        undefined,
        ownership(membership).and('caseId', eq(current.id)).and('commitmentId', eq(child.id)),
      ),
    );
    proofs.push({
      commitmentId: child.id,
      version: child.version,
      reviewActor: child.reviewedByAccountId,
      reviewedAt: child.reviewedAt,
      auditId,
      participants,
    });
  }
  return { operations, proofs };
}
