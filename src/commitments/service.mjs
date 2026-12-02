import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { randomBytes } from 'node:crypto';
import { creationMarkers, validReceipt, committed } from './storage-shapes.mjs';
import { DecisionError, toResolverResult } from '../decisions/errors.mjs';
import {
  mutationFingerprint,
  payload,
  requireMutationAccess,
  stableId,
  trustedContext,
} from '../decisions/service.mjs';
import { cursor, decisionId, pageLimit, rejectUnknownFields } from '../decisions/validation.mjs';
import { COMMITMENT_ENTITIES } from './schema.mjs';
import {
  accountId,
  commitmentId,
  createInput,
  enforceBudget,
  invalid,
  status,
} from './validation.mjs';

const pick = (value, fields) =>
  Object.fromEntries(
    fields
      .filter((field) => Object.hasOwn(value, field))
      .map((field) => [field, structuredClone(value[field])]),
  );
const commitmentFields = ['id', ...Object.keys(COMMITMENT_ENTITIES[0].attributes)].filter(
  (field) =>
    field !== 'evidenceWorkLinkId' &&
    !field.startsWith('creation') &&
    !field.startsWith('dependency'),
);
const participantFields = ['id', ...Object.keys(COMMITMENT_ENTITIES[3].attributes)].filter(
  (field) => !field.startsWith('creation'),
);
export const publicCommitment = (value) =>
  committed(value, 'commitment') ? pick(value, commitmentFields) : undefined;
export const publicParticipant = (value) =>
  committed(value, 'participant') ? pick(value, participantFields) : undefined;
export const participantId = (id, actor, role) =>
  stableId('commitmentparticipant', id, actor, role);
const effectFields = [
  'participantAccountId',
  'role',
  'fromState',
  'toState',
  'fromVersion',
  'toVersion',
  'fromConsentCycle',
  'toConsentCycle',
  'cause',
];
const changeFields = [...commitmentFields.filter((field) => field !== 'id'), 'reviewerAccountId'];
export function publicAudit(event) {
  if (!committed(event, 'audit')) return undefined;
  const result = pick(event, [
    'id',
    'decisionId',
    'commitmentId',
    'action',
    'actorAccountId',
    'occurredAt',
    'commitmentVersion',
    'parentDecisionVersion',
  ]);
  const changes = {};
  for (const key of changeFields) {
    if (event.changes?.[key]) changes[key] = pick(event.changes[key], ['from', 'to']);
  }
  if (event.changes?.evidenceWorkLinkId || event.changes?.evidenceChanged)
    changes.evidenceChanged = true;
  if (Array.isArray(event.changes?.participantEffects))
    changes.participantEffects = event.changes.participantEffects
      .slice(0, 2)
      .map((effect) => pick(effect, effectFields));
  return { ...result, changes };
}
function missing() {
  throw new DecisionError('NOT_FOUND', 'Commitment or decision not found.');
}
function conflict() {
  throw new DecisionError('CONFLICT', 'This record changed. Reload it before trying again.');
}
function active(parent, expected) {
  if (Object.hasOwn(parent, 'deletionState'))
    throw new DecisionError(
      'DELETION_PENDING',
      'This decision is frozen while its deletion request is under review.',
    );
  if (parent.version !== expected) conflict();
  if (!['draft', 'proposed', 'approved'].includes(parent.status)) invalid('decisionId');
}
function equivalent(existing, receipt) {
  if (existing.actorAccountId !== receipt.actorAccountId)
    throw new DecisionError('FORBIDDEN', 'This request is not available.');
  for (const key of [
    'operation',
    'decisionId',
    'commitmentId',
    'fingerprint',
    'parentDecisionVersion',
  ]) {
    if (existing[key] !== receipt[key])
      throw new DecisionError('IDEMPOTENCY_CONFLICT', 'This request ID was already used.');
  }
  if (!validReceipt(existing))
    throw new DecisionError('CONFLICT', 'Creation cannot continue. Reload or contact support.');
}

export function createCommitmentService({
  admission,
  repository,
  decisions,
  now = () => new Date().toISOString(),
  diagnosticLogger = console.error,
}) {
  [repository, decisions] = protectDependencies('commitment', admission, [repository, decisions]);
  const resolve = (operationId, operation) =>
    toResolverResult(
      async () => enforceBudget({ ok: true, data: await operation() }, 'response').data,
      { operationId, diagnosticLogger },
    );
  const parentRead = async (installation, id) => {
    const parent = await decisions.getDecision(installation, id);
    if (!parent) missing();
    return parent;
  };
  const childRead = async (installation, parentId, id) => {
    const child = await repository.getCommitment(installation, id);
    if (!committed(child, 'commitment') || child.decisionId !== parentId) missing();
    return child;
  };
  async function replay(installation, receipt) {
    await parentRead(installation, receipt.decisionId);
    await childRead(installation, receipt.decisionId, receipt.commitmentId);
    if (
      !receipt.resultCommitment ||
      receipt.resultCommitment.id !== receipt.commitmentId ||
      receipt.resultCommitment.decisionId !== receipt.decisionId
    )
      throw new Error('Invalid receipt result');
    return {
      commitment: publicCommitment({
        ...receipt.resultCommitment,
        ...creationMarkers(receipt, 'committed'),
      }),
      duplicate: true,
      historical: true,
    };
  }
  const service = {
    createDecisionCommitment(request) {
      return resolve('commitment.create', async () => {
        const { actorAccountId, installationKey } = trustedContext(request);
        accountId(actorAccountId);
        const input = createInput(payload(request));
        const parent = await parentRead(installationKey, input.decisionId);
        const id = stableId('commitment', input.decisionId, actorAccountId, input.clientRequestId);
        const receiptId = stableId('commitmentmutation', actorAccountId, input.clientRequestId);
        const timestamp = now();
        if (typeof timestamp !== 'string' || new Date(timestamp).toISOString() !== timestamp)
          throw new Error('Invalid clock');
        const receipt = {
          id: receiptId,
          decisionId: parent.id,
          commitmentId: id,
          actorAccountId,
          operation: 'commitment.create',
          fingerprint: mutationFingerprint({
            operation: 'commitment.create',
            actorAccountId,
            ...input,
          }),
          parentDecisionVersion: input.expectedDecisionVersion,
          state: 'reserved',
          creationToken: randomBytes(32).toString('hex'),
          createdAt: timestamp,
        };
        const existing = await repository.getReceipt(installationKey, receiptId);
        if (existing) {
          equivalent(existing, receipt);
          if (existing.state === 'completed') return replay(installationKey, existing);
        }
        requireMutationAccess(parent, actorAccountId);
        active(parent, input.expectedDecisionVersion);
        if (input.assigneeAccountId !== actorAccountId)
          throw new DecisionError(
            'FORBIDDEN',
            'Initial assignment must be to the current manager.',
          );
        let link;
        if (input.evidenceWorkLinkId) {
          link = await decisions.getWorkLink(installationKey, input.evidenceWorkLinkId);
          if (!link || link.decisionId !== parent.id || link.status !== 'active')
            invalid('evidenceWorkLinkId');
        }
        // Reserved recovery preserves its original clock; it is never an age-based takeover.
        const createdAt = existing?.createdAt ?? timestamp;
        if (existing) receipt.creationToken = existing.creationToken;
        const markers = creationMarkers(existing ?? receipt, 'committed');
        const commitment = {
          ...markers,
          id,
          decisionId: parent.id,
          title: input.title,
          ...(input.description ? { description: input.description } : {}),
          assigneeAccountId: actorAccountId,
          createdByAccountId: actorAccountId,
          status: 'assigned',
          version: 1,
          assigneeConsentCycle: 1,
          createdAt,
          updatedAt: createdAt,
          ...(input.dueDate ? { dueDate: input.dueDate } : {}),
          ...(input.evidenceWorkLinkId ? { evidenceWorkLinkId: input.evidenceWorkLinkId } : {}),
        };
        const participant = {
          ...markers,
          id: participantId(id, actorAccountId, 'assignee'),
          decisionId: parent.id,
          commitmentId: id,
          accountId: actorAccountId,
          role: 'assignee',
          state: 'confirmed',
          confirmedByAccountId: actorAccountId,
          version: 1,
          consentCycle: 1,
          createdAt,
          updatedAt: createdAt,
        };
        const event = {
          ...markers,
          id: stableId('commitmentaudit', id, '1', 'commitment.created'),
          decisionId: parent.id,
          commitmentId: id,
          action: 'commitment.created',
          actorAccountId,
          occurredAt: createdAt,
          commitmentVersion: 1,
          parentDecisionVersion: parent.version,
          changes: {
            status: { from: 'unset', to: 'assigned' },
            title: { from: 'unset', to: commitment.title },
            ...(commitment.description
              ? { description: { from: 'unset', to: commitment.description } }
              : {}),
            ...(commitment.dueDate ? { dueDate: { from: 'unset', to: commitment.dueDate } } : {}),
            assigneeAccountId: { from: 'unset', to: actorAccountId },
            assigneeConsentCycle: { from: 'unset', to: 1 },
            ...(link ? { evidenceChanged: true } : {}),
            participantEffects: [
              {
                participantAccountId: actorAccountId,
                role: 'assignee',
                fromState: 'unset',
                toState: 'confirmed',
                fromVersion: 0,
                toVersion: 1,
                fromConsentCycle: 0,
                toConsentCycle: 1,
                cause: 'initial-self-offer',
              },
            ],
          },
        };
        const completed = {
          ...(existing ?? receipt),
          state: 'completed',
          completedAt: createdAt,
          resultCommitment: publicCommitment(commitment),
          resultParticipation: publicParticipant(participant),
        };
        enforceBudget(commitment, 'commitment');
        enforceBudget(participant, 'participant');
        enforceBudget(event, 'audit');
        enforceBudget(completed, 'receipt');
        enforceBudget(
          {
            ok: true,
            data: {
              commitment: publicCommitment(commitment),
              duplicate: false,
              historical: false,
            },
          },
          'response',
        );
        // Verify transaction-size budget before any durable reservation; adapter checks actual wire shape too.
        enforceBudget(
          {
            commitment,
            participant,
            event,
            receipt: completed,
            parent,
            ...(link ? { link: { id: link.id, version: link.version } } : {}),
          },
          'transaction',
        );
        repository.prepareCreate({
          commitment,
          participant,
          event,
          receipt: completed,
          parent,
          link,
        });
        if (!existing) {
          try {
            await repository.reserveReceipt(installationKey, receipt);
          } catch (error) {
            const raced = await repository.getReceipt(installationKey, receiptId);
            if (raced) {
              equivalent(raced, receipt);
              if (raced.state === 'completed') return replay(installationKey, raced);
            }
            // Ambiguous reservation is reported; only an explicit subsequent retry can execute it.
            throw error;
          }
        }
        const bundle = { commitment, participant, event, receipt: completed, parent, link };
        await repository.claimTargets(installationKey, bundle, Boolean(existing));
        try {
          await repository.createWithAudit(installationKey, {
            commitment,
            participant,
            event,
            receipt: completed,
            parent,
            link,
          });
        } catch (error) {
          const recovered = await repository.getReceipt(installationKey, receiptId);
          if (recovered) {
            equivalent(recovered, receipt);
            if (recovered.state === 'completed') return replay(installationKey, recovered);
          }
          throw error;
        }
        return { commitment: publicCommitment(commitment), duplicate: false, historical: false };
      });
    },
    listDecisionCommitments(request) {
      return resolve('commitment.list', async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'status', 'cursor', 'limit']);
        const id = decisionId(input.decisionId);
        const options = {
          cursor: cursor(input.cursor),
          limit: pageLimit(input.limit),
          ...(input.status !== undefined ? { status: status(input.status) } : {}),
        };
        await parentRead(installationKey, id);
        const page = await repository.listCommitments(installationKey, id, options);
        return {
          ...page,
          values: page.values
            .filter((c) => committed(c, 'commitment') && c.decisionId === id)
            .map(publicCommitment),
        };
      });
    },
    listMyCommitments(request) {
      return resolve('commitment.mine', async () => {
        const { installationKey, actorAccountId } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['cursor', 'limit']);
        const page = await repository.listMyCommitments(installationKey, actorAccountId, {
          cursor: cursor(input.cursor),
          limit: pageLimit(input.limit),
        });
        return {
          ...page,
          values: page.values
            .filter((c) => committed(c, 'commitment') && c.assigneeAccountId === actorAccountId)
            .map(publicCommitment),
        };
      });
    },
    getDecisionCommitment(request) {
      return resolve('commitment.get', async () => {
        const { installationKey } = trustedContext(request);
        const input = payload(request);
        rejectUnknownFields(input, ['decisionId', 'commitmentId']);
        const id = decisionId(input.decisionId);
        const childId = commitmentId(input.commitmentId);
        await parentRead(installationKey, id);
        const child = await childRead(installationKey, id, childId);
        // Lifecycle capabilities stay unavailable until their M2.4C endpoints are implemented.
        return { commitment: publicCommitment(child), capabilities: {} };
      });
    },
    listCommitmentAudit(request) {
      return listChildPage(request, 'audit');
    },
    listCommitmentParticipants(request) {
      return listChildPage(request, 'participants');
    },
  };
  return protectService('commitment', service, admission);
  function listChildPage(request, kind) {
    return resolve(`commitment.${kind}.list`, async () => {
      const { installationKey } = trustedContext(request);
      const input = payload(request);
      rejectUnknownFields(input, ['decisionId', 'commitmentId', 'cursor', 'limit']);
      const id = decisionId(input.decisionId);
      const childId = commitmentId(input.commitmentId);
      const options = { cursor: cursor(input.cursor), limit: pageLimit(input.limit) };
      await parentRead(installationKey, id);
      await childRead(installationKey, id, childId);
      const page = await repository[kind === 'audit' ? 'listAudit' : 'listParticipants'](
        installationKey,
        childId,
        options,
      );
      return {
        ...page,
        values: page.values
          .filter(
            (v) =>
              committed(v, kind === 'audit' ? 'audit' : 'participant') &&
              v.decisionId === id &&
              v.commitmentId === childId,
          )
          .map(kind === 'audit' ? publicAudit : publicParticipant),
      };
    });
  }
}
