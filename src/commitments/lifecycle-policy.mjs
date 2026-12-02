import { DecisionError } from '../decisions/errors.mjs';
import { stableId } from '../decisions/service.mjs';
import { committed, creationMarkers } from './storage-shapes.mjs';
import { invalid, positiveVersion } from './validation.mjs';
import { participantId } from './service.mjs';

export function denied() {
  throw new DecisionError('FORBIDDEN', 'This operation is not permitted.');
}
export function changed() {
  throw new DecisionError('CONFLICT', 'This record changed. Reload before trying again.');
}
const manager = (parent, actor) =>
  [parent.ownerAccountId, parent.createdByAccountId].includes(actor);
const increment = (value) => positiveVersion(value + 1);
const clear = (value, fields) => {
  for (const field of fields) delete value[field];
};
const provenance = [
  'completionNote',
  'submittedByAccountId',
  'submittedAt',
  'reviewedByAccountId',
  'reviewedAt',
  'evidenceWorkLinkId',
];

// One policy path implements the closed FC-02 table; readers never confer mutation authority.
export async function planLifecycle({
  input,
  kind,
  parent,
  current,
  actor,
  receipt,
  readParticipant,
  readLink,
}) {
  if (Object.hasOwn(parent, 'deletionState'))
    throw new DecisionError(
      'DELETION_PENDING',
      'This decision is frozen while deletion review is pending.',
    );
  if (parent.version !== input.expectedDecisionVersion || current.version !== input.expectedVersion)
    changed();
  const isManager = manager(parent, actor);
  const active = ['draft', 'proposed', 'approved'].includes(parent.status);
  if (!active && !['archived', 'superseded'].includes(parent.status)) invalid('decisionId');
  const action = kind === 'update' ? 'edit' : input.action;
  if (['fulfilled', 'cancelled'].includes(current.status) && action !== 'reopen') invalid('action');
  if (
    !active &&
    (['edit', 'reassign', 'reopen'].includes(action) ||
      (kind === 'participation' &&
        input.role === 'assignee' &&
        ['offer', 'confirm'].includes(action)))
  )
    invalid('action');
  const next = structuredClone(current);
  next.version = increment(current.version);
  next.updatedAt = receipt.createdAt;
  const participants = new Map();
  const effects = [];
  let expectedPreviousParticipant = null;
  let link;
  let auditAction;
  async function get(account, role) {
    const id = participantId(current.id, account, role);
    if (participants.has(id)) return participants.get(id);
    const raw = await readParticipant(id);
    const before = raw && committed(raw, 'participant') ? raw : undefined;
    if (
      before &&
      (before.accountId !== account ||
        before.role !== role ||
        before.commitmentId !== current.id ||
        before.decisionId !== parent.id)
    )
      denied();
    const item = { id, before, next: undefined, raw, account, role };
    participants.set(id, item);
    return item;
  }
  function expected(item) {
    const version = item.before?.version ?? 0;
    const cycle = item.before?.consentCycle ?? 0;
    if (input.expectedParticipationVersion !== version || input.expectedConsentCycle !== cycle)
      changed();
  }
  function write(item, state, cycle, cause) {
    const before = item.before;
    item.next = {
      ...(before ?? {
        ...creationMarkers(receipt, 'committed'),
        id: item.id,
        decisionId: parent.id,
        commitmentId: current.id,
        accountId: item.account,
        role: item.role,
        createdAt: receipt.createdAt,
      }),
      state,
      version: increment(before?.version ?? 0),
      consentCycle: cycle,
      updatedAt: receipt.createdAt,
    };
    if (state === 'confirmed') item.next.confirmedByAccountId = actor;
    if (state === 'offered') delete item.next.confirmedByAccountId;
    effects.push({
      participantAccountId: item.account,
      role: item.role,
      fromState: before?.state ?? 'unset',
      toState: state,
      fromVersion: before?.version ?? 0,
      toVersion: item.next.version,
      fromConsentCycle: before?.consentCycle ?? 0,
      toConsentCycle: cycle,
      cause,
    });
  }
  async function consent(role, states = ['accepted']) {
    const item = await get(actor, role);
    expected(item);
    const account = role === 'assignee' ? current.assigneeAccountId : current.reviewerAccountId;
    const binding =
      role === 'assignee' ? current.assigneeConsentCycle : current.reviewerConsentCycle;
    if (
      account !== actor ||
      !item.before ||
      !states.includes(item.before.state) ||
      item.before.consentCycle !== binding
    )
      denied();
    return item;
  }
  async function evidence(id) {
    if (!id) return;
    link = await readLink(id);
    if (!link || link.decisionId !== parent.id || link.status !== 'active')
      invalid('evidenceWorkLinkId');
    next.evidenceWorkLinkId = id;
  }
  if (kind === 'participation') {
    const account = ['confirm', 'revoke'].includes(action) ? input.participantAccountId : actor;
    const item = await get(account, input.role);
    expected(item);
    const state = item.before?.state;
    const binding =
      input.role === 'assignee' ? current.assigneeConsentCycle : current.reviewerConsentCycle;
    const selected =
      input.role === 'assignee' ? current.assigneeAccountId : current.reviewerAccountId;
    if (['confirm', 'revoke'].includes(action) && !isManager) denied();
    if (action === 'offer') {
      if (input.role === 'assignee' && !['assigned', 'open'].includes(current.status))
        invalid('action');
      if (
        state &&
        !['withdrawn', 'revoked'].includes(state) &&
        selected === actor &&
        binding === item.before.consentCycle
      )
        invalid('action');
      write(item, 'offered', increment(item.before?.consentCycle ?? 0), 'offer');
      auditAction = 'commitment.participation.offered';
    } else if (action === 'confirm') {
      if (!item.before) invalid('participantAccountId');
      if (input.role === 'assignee') {
        if (input.reason) invalid('reason');
        if (state !== 'offered' || !['assigned', 'open'].includes(current.status))
          invalid('action');
        write(item, 'confirmed', item.before.consentCycle, 'confirm');
        if (account === current.assigneeAccountId)
          next.assigneeConsentCycle = item.before.consentCycle;
        auditAction = 'commitment.participation.confirmed';
      } else {
        if (account === current.submittedByAccountId) denied();
        if (!['offered', 'confirmed', 'accepted'].includes(state)) invalid('action');
        const replacement = Boolean(current.reviewerAccountId) || state !== 'offered';
        if (replacement && !input.reason) invalid('reason');
        if (!replacement && input.reason) invalid('reason');
        if (current.reviewerAccountId === account)
          expectedPreviousParticipant = {
            id: item.id,
            version: item.before.version,
            consentCycle: item.before.consentCycle,
          };
        if (current.reviewerAccountId && current.reviewerAccountId !== account) {
          const old = await get(current.reviewerAccountId, 'reviewer');
          if (
            !old.before ||
            !['confirmed', 'accepted'].includes(old.before.state) ||
            old.before.consentCycle !== current.reviewerConsentCycle
          )
            changed();
          // Exact previous nominee identity/version is server-resolved from the checked child.
          expectedPreviousParticipant = {
            id: old.id,
            version: old.before.version,
            consentCycle: old.before.consentCycle,
          };
          write(old, 'revoked', old.before.consentCycle, 'reviewer-replacement');
        }
        const cycle =
          state === 'offered' ? item.before.consentCycle : increment(item.before.consentCycle);
        write(item, 'confirmed', cycle, replacement ? 'reviewer-replacement' : 'confirm');
        next.reviewerAccountId = account;
        next.reviewerConsentCycle = cycle;
        auditAction = replacement
          ? 'commitment.participation.reviewer-replaced'
          : 'commitment.participation.confirmed';
      }
    } else if (action === 'accept-review') {
      if (input.role !== 'reviewer' || actor === current.submittedByAccountId) denied();
      await consent('reviewer', ['confirmed']);
      write(item, 'accepted', item.before.consentCycle, 'accept');
      auditAction = 'commitment.participation.accepted';
    } else {
      if (!item.before || !['offered', 'confirmed', 'accepted'].includes(state)) invalid('action');
      write(
        item,
        action === 'withdraw' ? 'withdrawn' : 'revoked',
        item.before.consentCycle,
        action,
      );
      auditAction = `commitment.participation.${action === 'withdraw' ? 'withdrawn' : 'revoked'}`;
      if (input.role === 'reviewer' && current.reviewerAccountId === account)
        clear(next, ['reviewerAccountId', 'reviewerConsentCycle']);
    }
  } else if (action === 'edit') {
    if (!isManager) denied();
    if (!['assigned', 'open'].includes(current.status)) invalid('action');
    for (const [key, value] of Object.entries(input.patch)) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    if (input.patch.evidenceWorkLinkId) await evidence(input.patch.evidenceWorkLinkId);
    if (Object.keys(input.patch).every((field) => current[field] === next[field])) invalid('patch');
    auditAction = 'commitment.updated';
  } else if (['accept', 'decline', 'submit'].includes(action)) {
    const p = await consent('assignee', action === 'submit' ? ['accepted'] : ['confirmed']);
    if (current.status !== (action === 'submit' ? 'open' : 'assigned')) invalid('action');
    if (action === 'submit') {
      next.status = 'submitted';
      next.completionNote = input.completionNote;
      next.submittedByAccountId = actor;
      next.submittedAt = receipt.createdAt;
      clear(next, ['evidenceWorkLinkId', 'reviewedByAccountId', 'reviewedAt']);
      await evidence(input.evidenceWorkLinkId);
      auditAction = 'commitment.submitted';
    } else {
      write(
        p,
        action === 'accept' ? 'accepted' : 'withdrawn',
        p.before.consentCycle,
        action === 'accept' ? 'accept' : 'decline',
      );
      next.status = action === 'accept' ? 'open' : 'cancelled';
      if (action === 'decline') next.cancellationDisposition = 'ordinary';
      auditAction = `commitment.participation.${action === 'accept' ? 'accepted' : 'declined'}`;
    }
  } else if (['accept-completion', 'reject-completion'].includes(action)) {
    if (current.status !== 'submitted') invalid('action');
    if (current.submittedByAccountId === actor) denied();
    if (!isManager) await consent('reviewer');
    else if (
      Object.hasOwn(input, 'expectedParticipationVersion') ||
      Object.hasOwn(input, 'expectedConsentCycle')
    )
      invalid('expectedParticipationVersion');
    if (action === 'accept-completion') {
      next.status = 'fulfilled';
      next.reviewedByAccountId = actor;
      next.reviewedAt = receipt.createdAt;
    } else {
      next.status = 'open';
      clear(next, [
        'completionNote',
        'submittedByAccountId',
        'submittedAt',
        'reviewedByAccountId',
        'reviewedAt',
        'evidenceWorkLinkId',
      ]);
    }
    auditAction = `commitment.${action === 'accept-completion' ? 'completion-accepted' : 'completion-rejected'}`;
  } else {
    if (!isManager) denied();
    if (action === 'cancel') {
      if (!['assigned', 'open', 'submitted'].includes(current.status)) invalid('action');
      if (
        input.cancellationDisposition !==
        (current.status === 'submitted' ? 'unverified-closure' : 'ordinary')
      )
        invalid('cancellationDisposition');
      next.status = 'cancelled';
      next.cancellationDisposition = input.cancellationDisposition;
      clear(next, ['reviewedByAccountId', 'reviewedAt']);
      auditAction = 'commitment.cancelled';
    } else if (action === 'reassign') {
      if (!['assigned', 'open'].includes(current.status)) invalid('action');
      if (current.reviewerAccountId) {
        const old = await get(current.reviewerAccountId, 'reviewer');
        if (!old.before || old.before.consentCycle !== current.reviewerConsentCycle) changed();
        expectedPreviousParticipant = {
          id: old.id,
          version: old.before.version,
          consentCycle: old.before.consentCycle,
        };
      }
      const target = await get(input.assigneeAccountId, 'assignee');
      expected(target);
      if (!target.before || !['confirmed', 'accepted'].includes(target.before.state))
        invalid('assigneeAccountId');
      const cycle = increment(target.before.consentCycle);
      write(target, 'confirmed', cycle, 'reassign');
      next.assigneeAccountId = input.assigneeAccountId;
      next.assigneeConsentCycle = cycle;
      next.status = 'assigned';
      clear(next, [...provenance, 'reviewerAccountId', 'reviewerConsentCycle']);
      auditAction = 'commitment.reassigned';
    } else if (action === 'reopen') {
      if (!['fulfilled', 'cancelled'].includes(current.status)) invalid('action');
      clear(next, [
        ...provenance,
        'cancellationDisposition',
        'assigneeConsentCycle',
        'reviewerConsentCycle',
        'reviewerAccountId',
      ]);
      next.status = 'assigned';
      if (actor === current.assigneeAccountId) {
        const p = await get(actor, 'assignee');
        const cycle = increment(p.before?.consentCycle ?? 0);
        write(p, 'confirmed', cycle, 'reopen');
        next.assigneeConsentCycle = cycle;
      }
      auditAction = 'commitment.reopened';
    } else invalid('action');
  }
  if (input.reason) next.lastReason = input.reason;
  const changes = {};
  for (const key of new Set([...Object.keys(current), ...Object.keys(next)])) {
    if (
      key === 'id' ||
      key === 'version' ||
      key === 'updatedAt' ||
      key.startsWith('creation') ||
      key.startsWith('dependency')
    )
      continue;
    if (current[key] === next[key]) continue;
    if (key === 'evidenceWorkLinkId') changes.evidenceChanged = true;
    else changes[key] = { from: current[key] ?? 'unset', to: next[key] ?? 'unset' };
  }
  if (effects.length) changes.participantEffects = effects;
  if (effects.length > 2) throw new Error('Participant budget exceeded');
  const event = {
    ...creationMarkers(receipt, 'committed'),
    id: stableId('commitmentaudit', current.id, String(next.version), auditAction),
    decisionId: parent.id,
    commitmentId: current.id,
    action: auditAction,
    actorAccountId: actor,
    occurredAt: receipt.createdAt,
    commitmentVersion: next.version,
    parentDecisionVersion: parent.version,
    changes,
  };
  return {
    current,
    next,
    participants: [...participants.values()],
    event,
    link,
    expectedPreviousParticipant,
  };
}
