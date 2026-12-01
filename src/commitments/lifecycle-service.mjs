import { consistencyOperation } from '../dependencies/consistency.mjs';
import { reviewProof, dependencyGuard } from '../dependencies/enforcement.mjs';
import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { randomBytes } from 'node:crypto';
import { toResolverResult, DecisionError } from '../decisions/errors.mjs';
import { mutationFingerprint, stableId, trustedContext, payload } from '../decisions/service.mjs';
import { lifecycleInput } from './lifecycle-validation.mjs';
import { planLifecycle, changed } from './lifecycle-policy.mjs';
import { committed, ownedReservation, validReceipt, creationMarkers } from './storage-shapes.mjs';
import { publicCommitment, publicParticipant } from './service.mjs';
import { enforceBudget } from './validation.mjs';

export function createCommitmentLifecycleService({
  admission,
  repository,
  decisions,
  now = () => new Date().toISOString(),
  diagnosticLogger = console.error,
}) {
  [repository, decisions] = protectDependencies('lifecycle', admission, [repository, decisions]);
  const methods = {
    updateDecisionCommitment: 'update',
    actOnDecisionCommitment: 'act',
    manageCommitmentParticipation: 'participation',
  };
  const service = Object.fromEntries(
    Object.entries(methods).map(([name, kind]) => [
      name,
      (request) =>
        toResolverResult(
          async () => {
            const { actorAccountId: actor, installationKey: installation } =
              trustedContext(request);
            const input = lifecycleInput(payload(request), kind);
            let reads = 0;
            let readLimit = 9;
            // Each storage read is charged before execution; exceeding the approved cap fails closed.
            const read = async (operation) => {
              if (++reads > readLimit) throw new Error('Read budget exhausted');
              return operation();
            };
            const parent = await read(() => decisions.getDecision(installation, input.decisionId));
            const current = await read(() =>
              repository.getCommitment(installation, input.commitmentId),
            );
            if (input.action === 'accept-completion' && current)
              readLimit = current.dependencyWorkspaceId ? 32 : 10;
            if (!parent || !current || current.decisionId !== parent.id)
              throw new DecisionError('NOT_FOUND', 'Commitment or decision not found.');
            const operation = `commitment.${kind}`;
            const receipt = {
              id: stableId('commitmentmutation', actor, input.clientRequestId),
              decisionId: parent.id,
              commitmentId: current.id,
              actorAccountId: actor,
              operation,
              fingerprint: mutationFingerprint({ operation, actorAccountId: actor, ...input }),
              state: 'reserved',
              createdAt: now(),
              parentDecisionVersion: input.expectedDecisionVersion,
              expectedVersion: input.expectedVersion,
              creationToken: randomBytes(32).toString('hex'),
            };
            const existing = await read(() => repository.getReceipt(installation, receipt.id));
            // Private operation context uses the approved operation-specific any snapshot field.
            // It binds the server-resolved previous nominee versions without adding payload fields.
            const intentFingerprint = (previous) =>
              mutationFingerprint({
                operation,
                actorAccountId: actor,
                ...input,
                ...(previous ? { expectedPreviousParticipant: previous } : {}),
              });
            const storedPrevious = existing?.resultParticipation?.expectedPreviousParticipant;
            receipt.resultParticipation = storedPrevious
              ? { expectedPreviousParticipant: storedPrevious }
              : {};
            receipt.fingerprint = intentFingerprint(
              receipt.resultParticipation.expectedPreviousParticipant,
            );
            function equivalent(value) {
              if (value.actorAccountId !== actor)
                throw new DecisionError('FORBIDDEN', 'This request is not available.');
              for (const key of [
                'operation',
                'decisionId',
                'commitmentId',
                'fingerprint',
                'parentDecisionVersion',
                'expectedVersion',
              ])
                if (value[key] !== receipt[key])
                  throw new DecisionError(
                    'IDEMPOTENCY_CONFLICT',
                    'This request ID was already used.',
                  );
              if (!validReceipt(value)) changed();
            }
            function output(value, historical) {
              const result = {
                commitment: publicCommitment({
                  ...value.resultCommitment,
                  ...creationMarkers(value, 'committed'),
                }),
                duplicate: historical,
                historical,
              };
              if (kind === 'participation') {
                const snapshot = value.resultParticipation;
                result.participation = snapshot.participation;
                result.participantEffects = snapshot.participantEffects;
              }
              return enforceBudget({ ok: true, data: result }, 'response').data;
            }
            if (existing) {
              equivalent(existing);
              if (existing.state === 'completed') return output(existing, true);
              receipt.creationToken = existing.creationToken;
              receipt.createdAt = existing.createdAt;
            }
            if (!validReceipt(receipt)) throw new Error('Invalid receipt');
            const plan = await planLifecycle({
              input,
              kind,
              parent,
              current,
              actor,
              receipt,
              readParticipant: async (id) => {
                const raw = await read(() => repository.getRawParticipant(installation, id));
                if (
                  raw !== undefined &&
                  !committed({ ...raw, id }, 'participant') &&
                  !ownedReservation(raw, receipt)
                )
                  changed();
                return raw === undefined || ownedReservation(raw, receipt) ? raw : { ...raw, id };
              },
              readLink: (id) => read(() => decisions.getWorkLink(installation, id)),
            });
            const rawRead = (entity, key) => read(() => repository.getRawStorage(entity, key));
            plan.dependencyChecks = await reviewProof({ plan, readRaw: rawRead });
            if (input.action === 'accept-completion' && current.dependencyWorkspaceId) {
              plan.dependencyExpanded = true;
              plan.dependencyChecks.push(
                ...(await dependencyGuard({
                  current,
                  parent,
                  readRaw: rawRead,
                  tenant: installation,
                })),
              );
            }
            if (current.dependencyWorkspaceId) {
              readLimit++;
              const revision = await read(() => repository.dependencyConsistency(installation));
              if (revision)
                plan.consistencyWrite = consistencyOperation(installation, revision, true);
            }
            const previous = plan.expectedPreviousParticipant;
            const plannedFingerprint = intentFingerprint(previous);
            if (existing && plannedFingerprint !== receipt.fingerprint) changed();
            receipt.fingerprint = plannedFingerprint;
            receipt.resultParticipation = previous ? { expectedPreviousParticipant: previous } : {};
            plan.event.creationFingerprint = plannedFingerprint;
            for (const p of plan.participants)
              if (!p.before && p.next) p.next.creationFingerprint = plannedFingerprint;
            const primary = plan.participants.find(
              (p) =>
                p.next &&
                p.account === (input.participantAccountId ?? actor) &&
                p.role === input.role,
            );
            const completed = {
              ...receipt,
              state: 'completed',
              completedAt: receipt.createdAt,
              resultCommitment: publicCommitment(plan.next),
              resultParticipation: {
                ...(previous ? { expectedPreviousParticipant: previous } : {}),
                ...(kind === 'participation'
                  ? {
                      participation: publicParticipant(primary?.next),
                      participantEffects: plan.event.changes.participantEffects ?? [],
                    }
                  : {}),
              },
            };
            if (!validReceipt(completed)) throw new Error('Invalid mutation snapshot');
            const bundle = { parent, plan, receipt: completed };
            repository.prepareMutation(bundle);
            output(completed, false);
            if (!existing) {
              try {
                await repository.reserveReceipt(installation, receipt);
              } catch (error) {
                const raced = await read(() => repository.getReceipt(installation, receipt.id));
                if (raced) {
                  equivalent(raced);
                  if (raced.state === 'completed') return output(raced, true);
                }
                throw error;
              }
            }
            await repository.claimMutation(installation, bundle, Boolean(existing), (id) =>
              read(() => repository.getRawAudit(installation, id)),
            );
            try {
              await repository.mutateWithAudit(installation, bundle);
            } catch (error) {
              const recovered = await read(() => repository.getReceipt(installation, receipt.id));
              if (recovered) {
                equivalent(recovered);
                if (recovered.state === 'completed') {
                  const finalParent = await read(() =>
                    decisions.getDecision(installation, parent.id),
                  );
                  const finalChild = await read(() =>
                    repository.getCommitment(installation, current.id),
                  );
                  if (!finalParent || !finalChild || finalChild.decisionId !== finalParent.id)
                    throw new DecisionError('NOT_FOUND', 'Commitment or decision not found.');
                  return output(recovered, true);
                }
              }
              throw error;
            }
            return output(completed, false);
          },
          { operationId: `commitment.${kind}`, diagnosticLogger },
        ),
    ]),
  );
  return protectService('lifecycle', service, admission);
}
