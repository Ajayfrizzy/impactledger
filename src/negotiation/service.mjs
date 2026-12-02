import { randomBytes } from 'node:crypto';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { trustedContext } from '../decisions/service.mjs';
import { requestId, cursor } from '../decisions/validation.mjs';
import { toResolverResult } from '../decisions/errors.mjs';
import { lifecycleInput } from '../commitments/lifecycle-validation.mjs';
import { MUTATION_ENTITY, COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { validReceipt, committed } from '../commitments/storage-shapes.mjs';
import { CASE, AUDIT, RECEIPT, MEMBERSHIP } from '../cases/schema.mjs';
import {
  exact,
  domain,
  version,
  text,
  hash,
  id,
  fail,
  active,
  manager,
  publicCase,
  committedMarkers,
  bytes,
} from '../cases/records.mjs';
import { guarded, ownership } from '../cases/repository.mjs';
import { PROPOSAL } from './schema.mjs';
import { digest, publicProposal, validateProposal } from './records.mjs';
import { approved, nominate } from './participation.mjs';
import { partiesFor, sameParties } from './parties.mjs';
import { commitmentApplication } from './application.mjs';
const eq = C.equalTo;
const methods = [
  'createImpactProposal',
  'getImpactProposal',
  'listImpactProposals',
  'actImpactProposal',
  'applyImpactProposal',
];
const common = [
  'decisionId',
  'caseId',
  'expectedDecisionVersion',
  'expectedVersion',
  'clientRequestId',
];
export function createNegotiationService({
  admission,
  repository,
  decisions,
  lifecycleRepository,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [repository, decisions, lifecycleRepository] = protectDependencies('negotiation', admission, [
    repository,
    decisions,
    lifecycleRepository,
  ]);
  const run = (method, request) =>
    toResolverResult(
      async () => {
        const { actorAccountId: actor, installationKey: tenant } = trustedContext(request),
          input = { ...request.payload };
        const create = method === 'createImpactProposal',
          act = method === 'actImpactProposal',
          apply = method === 'applyImpactProposal',
          mutation = create || act || apply;
        const allowed = create
          ? [
              ...common,
              'kind',
              'terms',
              'targetId',
              'expectedTargetVersion',
              'predecessorId',
              'expectedPredecessorVersion',
            ]
          : mutation
            ? [
                ...common,
                'proposalId',
                'expectedProposalVersion',
                'termsDigest',
                ...(act ? ['action', 'reason'] : []),
              ]
            : method === 'getImpactProposal'
              ? ['decisionId', 'caseId', 'proposalId']
              : ['decisionId', 'caseId', 'cursor'];
        const optional = [
          'targetId',
          'expectedTargetVersion',
          'predecessorId',
          'expectedPredecessorVersion',
          'reason',
          'cursor',
        ];
        exact(
          input,
          allowed,
          allowed.filter((k) => !optional.includes(k)),
        );
        domain(input.decisionId, 'decision');
        domain(input.caseId, 'impactcase');
        if (input.proposalId !== undefined) domain(input.proposalId, 'impactproposal');
        if (input.cursor !== undefined) cursor(input.cursor);
        if (mutation) {
          version(input.expectedDecisionVersion);
          version(input.expectedVersion);
          input.clientRequestId = requestId(input.clientRequestId);
          if (!create) {
            version(input.expectedProposalVersion);
            if (!/^[a-f0-9]{64}$/.test(input.termsDigest)) fail('VALIDATION_ERROR');
          }
        }
        if (create) {
          if (!['participation', 'case', 'commitment'].includes(input.kind))
            fail('VALIDATION_ERROR');
          if (input.kind === 'case') {
            exact(input.terms, ['proposedResolution']);
            input.terms = { proposedResolution: text(input.terms.proposedResolution, 4000) };
          } else if (input.kind === 'participation') {
            exact(input.terms, []);
          } else {
            exact(input.terms, ['title', 'description', 'dueDate'], []);
            input.terms = lifecycleInput(
              {
                decisionId: input.decisionId,
                commitmentId: input.targetId,
                expectedDecisionVersion: input.expectedDecisionVersion,
                expectedVersion: input.expectedTargetVersion,
                clientRequestId: input.clientRequestId,
                patch: input.terms,
              },
              'update',
            ).patch;
          }
        }
        if (act && ['reject', 'withdraw', 'approve-participation'].includes(input.action))
          input.reason = text(input.reason, 1000);
        if (act && input.action === 'accept' && Object.hasOwn(input, 'reason'))
          fail('VALIDATION_ERROR');
        let reads = 0,
          claims = 0,
          transaction;
        const read = (fn) => {
          if (++reads > (mutation ? 33 : 8)) fail();
          return fn();
        };
        try {
          const parent = await read(() => decisions.getDecision(tenant, input.decisionId));
          if (!parent || parent.id !== input.decisionId) fail('NOT_FOUND');
          const current = await read(() => repository.get(CASE, input.caseId));
          if (!current || current.decisionId !== parent.id) fail('NOT_FOUND');
          const getProposal = async (key) => {
            const p = await read(() => repository.get(PROPOSAL, key));
            if (!p || p.caseId !== current.id || p.decisionId !== parent.id) fail('NOT_FOUND');
            return p;
          };
          const applicable = async (p) => {
            if (
              Object.hasOwn(parent, 'deletionState') ||
              !['draft', 'proposed', 'approved'].includes(parent.status)
            )
              return { applicable: false };
            let child;
            if (p.kind === 'participation')
              return {
                applicable:
                  p.state === 'proposed' && !['resolved', 'cancelled'].includes(current.state),
              };
            if (
              p.caseGeneration !== current.consentGeneration ||
              ['resolved', 'cancelled'].includes(current.state)
            )
              return { applicable: false };
            if (p.kind === 'commitment') {
              const raw = await read(() => repository.raw(COMMITMENT_ENTITY, p.targetId));
              child = { ...raw, id: p.targetId };
              if (
                !committed(child, 'commitment') ||
                child.decisionId !== parent.id ||
                child.version !== p.targetVersion ||
                !['assigned', 'open'].includes(child.status)
              )
                return { applicable: false };
            }
            try {
              const actual = await partiesFor({ current, parent, child, read, repository });
              sameParties(actual.parties, p.parties);
              return { applicable: true, child, checks: actual.checks };
            } catch {
              return { applicable: false };
            }
          };
          if (!mutation) {
            if (method === 'listImpactProposals') {
              const page = await read(() => repository.page(PROPOSAL, current.id, input.cursor));
              return {
                ...page,
                values: page.values
                  .filter((p) => p.caseId === current.id && p.decisionId === parent.id)
                  .map(publicProposal),
              };
            }
            const p = await getProposal(input.proposalId);
            const status = await applicable(p);
            return {
              proposal: publicProposal(p),
              applicable: status.applicable,
              limitations: [
                'present-authority-only',
                'pre-M34-authored-history-may-be-unavailable',
              ],
            };
          }
          const rid = id('m3mutation', [tenant, actor, input.clientRequestId]),
            fingerprint = hash([method, actor, input]);
          let receipt = await read(() => repository.get(RECEIPT, rid));
          const recovering = Boolean(receipt);
          if (!receipt && (await read(() => repository.raw(RECEIPT, rid))) !== undefined) fail();
          const verifyReplay = async (r) => {
            const stored = await getProposal(r.proposalResult.id);
            if (method === 'applyImpactProposal') {
              const app = r.proposalResult.application;
              if (
                !app ||
                app.mutationId !== r.id ||
                stored.state !== 'applied' ||
                hash(stored.application) !== hash(app)
              )
                fail();
              if (app.commitmentMutationId) {
                const raw = await read(() =>
                  repository.raw(MUTATION_ENTITY, app.commitmentMutationId),
                );
                const legacy = { ...raw, id: app.commitmentMutationId };
                const normalized = lifecycleInput(
                  {
                    decisionId: parent.id,
                    commitmentId: app.targetId,
                    expectedDecisionVersion: r.parentDecisionVersion,
                    expectedVersion: r.proposalResult.targetVersion,
                    clientRequestId: input.clientRequestId,
                    patch: r.proposalResult.terms,
                  },
                  'update',
                );
                const expectedFingerprint = hash([
                  'proposal-application',
                  r.id,
                  r.proposalResult.id,
                  app.acceptedVersion,
                  r.proposalResult.termsDigest,
                  actor,
                  normalized,
                ]);
                if (
                  !validReceipt(legacy) ||
                  legacy.operation !== 'commitment.update' ||
                  legacy.actorAccountId !== actor ||
                  legacy.decisionId !== parent.id ||
                  legacy.expectedVersion + 1 !== app.resultVersion ||
                  legacy.fingerprint !== expectedFingerprint ||
                  legacy.state !== 'completed' ||
                  legacy.commitmentId !== app.targetId ||
                  legacy.resultCommitment.version !== app.resultVersion ||
                  !Object.entries(app.values).every(
                    ([k, v]) => (legacy.resultCommitment[k] ?? null) === v,
                  )
                )
                  fail();
              }
            }
          };
          const result = (r) => ({
            case: r.result,
            proposal: r.proposalResult,
            duplicate: true,
            historical: true,
          });
          const equivalent = (r) => {
            if (r.actorAccountId !== actor) fail('FORBIDDEN');
            if (
              r.operation !== method ||
              r.fingerprint !== fingerprint ||
              r.aggregateId !== current.id ||
              r.decisionId !== parent.id
            )
              fail('IDEMPOTENCY_CONFLICT');
          };
          if (receipt) {
            equivalent(receipt);
            if (receipt.state === 'completed') {
              await verifyReplay(receipt);
              return result(receipt);
            }
          }
          active(parent, input.expectedDecisionVersion);
          if (
            current.version !== input.expectedVersion ||
            ['resolved', 'cancelled'].includes(current.state)
          )
            fail();
          const isManager = manager(parent, actor) && current.ownerAccountId === actor;
          const required = current.participants.find(
            (p) =>
              p.accountId === actor &&
              approved(p) &&
              p.state !== 'withdrawn' &&
              p.generation === current.consentGeneration,
          );
          const at = receipt?.createdAt ?? now();
          let next = {
              ...structuredClone(current),
              version: current.version + 1,
              updatedAt: at,
              outstandingProposals: structuredClone(current.outstandingProposals ?? []),
            },
            proposal,
            previous,
            child,
            checks = [],
            extraClaims = [],
            requestOnly = false;
          const invalidate = () => {
            next.consentGeneration++;
            next.state = 'assessing';
            next.reviewStatus = 'unverified';
          };
          if (create) {
            if (input.kind !== 'participation' && !isManager && !required) fail('FORBIDDEN');
            if (
              input.kind !== 'commitment' &&
              (input.targetId !== undefined || input.expectedTargetVersion !== undefined)
            )
              fail('VALIDATION_ERROR');
            if (
              input.kind === 'participation' &&
              (input.predecessorId !== undefined ||
                current.participants.some((p) => p.accountId === actor))
            )
              fail();
            let before = {},
              targetId =
                input.kind === 'case'
                  ? current.id
                  : input.kind === 'participation'
                    ? actor
                    : domain(input.targetId, 'commitment'),
              targetVersion = input.kind === 'case' ? current.version : 0;
            if (input.kind === 'commitment') {
              version(input.expectedTargetVersion);
              const raw = await read(() => repository.raw(COMMITMENT_ENTITY, targetId));
              child = { ...raw, id: targetId };
              const ref = current.commitmentRefs.find((c) => c.commitmentId === targetId);
              if (
                !ref ||
                !committed(child, 'commitment') ||
                child.decisionId !== parent.id ||
                child.version !== input.expectedTargetVersion ||
                !['assigned', 'open'].includes(child.status)
              )
                fail();
              targetVersion = child.version;
              const membership = await read(() => repository.get(MEMBERSHIP, ref.membershipId));
              if (
                !membership ||
                membership.caseId !== current.id ||
                membership.commitmentId !== child.id
              )
                fail();
              checks.push(
                guarded(
                  MEMBERSHIP,
                  membership.id,
                  undefined,
                  ownership(membership).and('caseId', eq(current.id)),
                ),
              );
              checks.push(
                guarded(
                  COMMITMENT_ENTITY,
                  child.id,
                  undefined,
                  ownership(child).and('version', eq(child.version)),
                ),
              );
              before = Object.fromEntries(
                Object.keys(input.terms).map((k) => [k, child[k] ?? null]),
              );
            } else if (input.kind === 'case')
              before = { proposedResolution: current.proposedResolution };
            if (hash(before) === hash(input.terms) && input.kind !== 'participation') fail();
            const proof =
              input.kind === 'participation'
                ? { parties: [], checks: [] }
                : await partiesFor({ current, parent, child, read, repository });
            checks.push(...proof.checks);
            proposal = {
              id: id(
                'impactproposal',
                input.kind === 'participation'
                  ? [tenant, current.id, actor, 'participation']
                  : [tenant, current.id, actor, input.clientRequestId],
              ),
              decisionId: parent.id,
              caseId: current.id,
              kind: input.kind,
              version: 1,
              state: 'proposed',
              createdByAccountId: actor,
              createdAt: at,
              updatedAt: at,
              caseGeneration: current.consentGeneration,
              caseVersion: current.version,
              targetId,
              targetVersion,
              terms: input.terms,
              before,
              parties: proof.parties,
              acceptances: [],
            };
            proposal.termsDigest = digest(proposal);
            if (input.predecessorId !== undefined) {
              domain(input.predecessorId, 'impactproposal');
              version(input.expectedPredecessorVersion);
              previous = await getProposal(input.predecessorId);
              if (
                previous.kind !== input.kind ||
                previous.targetId !== targetId ||
                previous.version !== input.expectedPredecessorVersion ||
                !['proposed', 'accepted'].includes(previous.state) ||
                !next.outstandingProposals.some((p) => p.proposalId === previous.id)
              )
                fail();
              proposal.predecessorId = previous.id;
              next.outstandingProposals = next.outstandingProposals.filter(
                (p) => p.proposalId !== previous.id,
              );
            } else if (input.expectedPredecessorVersion !== undefined) fail('VALIDATION_ERROR');
            if (input.kind === 'participation') {
              requestOnly = true;
              next = structuredClone(current);
            } else {
              if (
                next.outstandingProposals.length >= 4 ||
                next.outstandingProposals.some((p) => p.targetId === targetId)
              )
                fail();
              next.outstandingProposals.push({ proposalId: proposal.id, targetId });
            }
          } else {
            previous = await getProposal(input.proposalId);
            if (
              previous.version !== input.expectedProposalVersion ||
              previous.termsDigest !== input.termsDigest
            )
              fail();
            proposal = {
              ...structuredClone(previous),
              version: previous.version + 1,
              updatedAt: at,
            };
            if (!['proposed', 'accepted'].includes(previous.state)) fail();
            if (
              previous.kind !== 'participation' &&
              !next.outstandingProposals.some(
                (p) => p.proposalId === previous.id && p.targetId === previous.targetId,
              )
            )
              fail();
            const action = apply ? 'apply' : input.action;
            if (previous.kind === 'participation') {
              requestOnly = action !== 'approve-participation';
              if (requestOnly) next = structuredClone(current);
              if (action === 'approve-participation') {
                if (!isManager) fail('FORBIDDEN');
                nominate({
                  current,
                  next,
                  actor,
                  input: {
                    participantAccountId: previous.createdByAccountId,
                    expectedParticipantVersion:
                      current.participants.find((p) => p.accountId === previous.createdByAccountId)
                        ?.version ?? 0,
                    required: true,
                    reason: input.reason,
                  },
                  at,
                  invalidate,
                });
                proposal.state = 'applied';
              } else if (action === 'reject') {
                if (!isManager) fail('FORBIDDEN');
                proposal.state = 'rejected';
              } else if (action === 'withdraw') {
                if (previous.createdByAccountId !== actor) fail('FORBIDDEN');
                proposal.state = 'withdrawn';
              } else fail('VALIDATION_ERROR');
              proposal.reason = input.reason;
            } else if (action === 'reject' || action === 'withdraw') {
              if (action === 'reject' ? !isManager : previous.createdByAccountId !== actor)
                fail('FORBIDDEN');
              proposal.state = action === 'reject' ? 'rejected' : 'withdrawn';
              proposal.reason = input.reason;
              next.outstandingProposals = next.outstandingProposals.filter(
                (p) => p.proposalId !== proposal.id,
              );
            } else {
              const status = await applicable(previous);
              if (!status.applicable) fail();
              child = status.child;
              checks.push(...status.checks);
              if (act && input.action === 'accept' && child)
                checks.push(
                  guarded(
                    COMMITMENT_ENTITY,
                    child.id,
                    undefined,
                    ownership(child)
                      .and('version', eq(child.version))
                      .and('decisionId', eq(parent.id))
                      .and('status', eq(child.status)),
                  ),
                );
              if (action === 'accept') {
                const party = previous.parties.find((p) => p.actor === actor);
                if (
                  !party ||
                  previous.acceptances.some((a) => a.actor === actor) ||
                  previous.state !== 'proposed'
                )
                  fail('FORBIDDEN');
                proposal.acceptances.push({
                  actor,
                  termsDigest: previous.termsDigest,
                  proposalVersion: previous.version,
                  acceptedAt: at,
                  bindings: party.bindings,
                });
                if (proposal.acceptances.length === proposal.parties.length)
                  proposal.state = 'accepted';
              } else if (action === 'apply') {
                if (
                  !isManager ||
                  previous.state !== 'accepted' ||
                  previous.acceptances.length !== previous.parties.length
                )
                  fail('FORBIDDEN');
                next.outstandingProposals = next.outstandingProposals.filter(
                  (p) => p.proposalId !== proposal.id,
                );
                invalidate();
                proposal.state = 'applied';
              } else fail('VALIDATION_ERROR');
            }
          }
          receipt = receipt ?? {
            id: rid,
            decisionId: parent.id,
            aggregateId: current.id,
            actorAccountId: actor,
            operation: method,
            fingerprint,
            state: 'reserved',
            expectedVersion: input.expectedVersion,
            parentDecisionVersion: parent.version,
            createdAt: at,
            creationToken: randomBytes(32).toString('hex'),
          };
          if (create) Object.assign(proposal, committedMarkers(receipt));
          if (apply) {
            if (proposal.kind === 'case')
              next.proposedResolution = proposal.terms.proposedResolution;
            else if (proposal.kind === 'commitment') {
              const ref = current.commitmentRefs.find((r) => r.commitmentId === child.id);
              if (!ref) fail();
              const membership = await read(() => repository.get(MEMBERSHIP, ref.membershipId));
              if (
                !membership ||
                membership.caseId !== current.id ||
                membership.commitmentId !== child.id
              )
                fail();
              checks.push(
                guarded(
                  MEMBERSHIP,
                  membership.id,
                  undefined,
                  ownership(membership)
                    .and('caseId', eq(current.id))
                    .and('commitmentId', eq(child.id)),
                ),
              );
              const legacy = await commitmentApplication({
                input,
                proposal: previous,
                parent,
                child,
                actor,
                receipt,
                read,
                repository,
                lifecycleRepository,
                tenant,
              });
              checks.push(...legacy.operations);
              extraClaims.push(...legacy.claims);
              proposal.application = { commitmentMutationId: legacy.legacyResult.mutationId };
            } else fail();
            proposal.application = {
              ...proposal.application,
              proposalId: proposal.id,
              acceptedVersion: previous.version,
              termsDigest: proposal.termsDigest,
              targetId: proposal.targetId,
              resultVersion: child ? child.version + 1 : next.version,
              values: proposal.terms,
              mutationId: rid,
              appliedBy: actor,
              appliedAt: at,
            };
          }
          validateProposal(publicProposal(proposal));
          const eventId = id('m3audit', [current.id, rid]),
            changesEvent = { from: current.state, to: next.state, proposalId: proposal.id };
          if (input.reason) changesEvent.reason = input.reason;
          if (apply && proposal.kind === 'case')
            changesEvent.termsDelta = {
              proposedResolution: { from: current.proposedResolution, to: next.proposedResolution },
            };
          const event = {
            id: eventId,
            ...committedMarkers(receipt),
            decisionId: parent.id,
            aggregateId: current.id,
            aggregateVersion: next.version,
            actorAccountId: actor,
            action: create
              ? 'proposal-created'
              : apply
                ? 'proposal-applied'
                : `proposal-${input.action === 'approve-participation' ? 'accept' : input.action}`,
            occurredAt: at,
            changes: changesEvent,
          };
          const completed = {
            ...receipt,
            state: 'completed',
            completedAt: at,
            result: publicCase(next),
            proposalResult: publicProposal(proposal),
          };
          const parentCondition = new Filter()
            .and('version', eq(parent.version))
            .and('status', eq(parent.status))
            .and('ownerAccountId', eq(parent.ownerAccountId))
            .and('createdByAccountId', eq(parent.createdByAccountId))
            .and('deletionState', C.notExists());
          const receiptCondition = new Filter()
            .and('state', eq('reserved'))
            .and('creationToken', eq(receipt.creationToken))
            .and('fingerprint', eq(fingerprint))
            .and('actorAccountId', eq(actor))
            .and('operation', eq(method))
            .and('aggregateId', eq(current.id))
            .and('decisionId', eq(parent.id))
            .and('expectedVersion', eq(current.version))
            .and('parentDecisionVersion', eq(parent.version));
          const operations = [
            guarded('impactledger-decision', parent.id, undefined, parentCondition),
            guarded(
              CASE,
              current.id,
              requestOnly ? undefined : next,
              ownership(current)
                .and('version', eq(current.version))
                .and('consentGeneration', eq(current.consentGeneration)),
            ),
            guarded(
              PROPOSAL,
              proposal.id,
              proposal,
              create
                ? ownership(proposal, 'reserved')
                : ownership(previous)
                    .and('version', eq(previous.version))
                    .and('state', eq(previous.state))
                    .and('termsDigest', eq(previous.termsDigest)),
            ),
            guarded(AUDIT, eventId, event, ownership(event, 'reserved')),
            guarded(RECEIPT, rid, completed, receiptCondition),
            ...checks,
          ];
          if (create && previous) {
            const superseded = {
              ...previous,
              state: 'superseded',
              version: previous.version + 1,
              updatedAt: at,
            };
            operations.push(
              guarded(
                PROPOSAL,
                previous.id,
                superseded,
                ownership(previous)
                  .and('version', eq(previous.version))
                  .and('state', eq(previous.state)),
              ),
            );
          }
          if (
            operations.some(
              (o) => o.entityName === COMMITMENT_ENTITY && o.value?.dependencyWorkspaceId,
            )
          ) {
            const fenceWrite = await read(() => repository.dependencyConsistencyWrite(tenant));
            if (fenceWrite) operations.push(fenceWrite);
          }
          repository.prepare(operations);
          if (!recovering) {
            await repository.claimReceipt(receipt);
            claims++;
          }
          const targets = [
            ...(create ? [{ entity: PROPOSAL, key: proposal.id }] : []),
            { entity: AUDIT, key: eventId },
          ];
          for (const target of targets) {
            const raw = await read(() => repository.raw(target.entity, target.key));
            await repository.claim(target.entity, target.key, receipt, raw);
            if (raw === undefined) claims++;
          }
          for (const target of extraClaims) {
            if (target.isReceipt) {
              if (target.existing === undefined) {
                const value = { ...target.receipt };
                delete value.id;
                await repository.claimLegacyReceipt(target.key, value);
                claims++;
              }
            } else {
              const raw = await read(() => repository.raw(target.entity, target.key));
              await repository.claim(target.entity, target.key, target.receipt, raw);
              if (raw === undefined) claims++;
            }
          }
          transaction = { items: operations.length };
          try {
            await repository.execute(operations);
          } catch {
            const done = await read(() => repository.get(RECEIPT, rid));
            if (done?.state === 'completed') {
              equivalent(done);
              await verifyReplay(done);
              return result(done);
            }
            fail();
          }
          return {
            case: publicCase(next),
            proposal: publicProposal(proposal),
            duplicate: false,
            historical: false,
          };
        } finally {
          onLedger({ storageReads: reads, claims, transaction });
        }
      },
      { operationId: `negotiation.${method}` },
    ).then((result) =>
      bytes(result) <= 524288
        ? result
        : {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Negotiation response unavailable.' },
          },
    );
  return protectService(
    'negotiation',
    Object.fromEntries(methods.map((method) => [method, (request) => run(method, request)])),
    admission,
  );
}
