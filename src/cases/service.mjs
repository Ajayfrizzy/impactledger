import { memberId as dependencyMemberId } from '../dependencies/records.mjs';
import { observeCaseHealth } from './health.mjs';
import { consistencyOperation } from '../dependencies/consistency.mjs';
import { dependencyProof } from '../dependencies/historical-proof.mjs';
import { mergeOperations, dependencyGuard } from '../dependencies/enforcement.mjs';
import { RESPONSE_ACTIONS, nominate, respond } from '../negotiation/participation.mjs';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { trustedContext } from '../decisions/service.mjs';
import { requestId, cursor as validateCursor } from '../decisions/validation.mjs';
import { toResolverResult } from '../decisions/errors.mjs';
import { validCommitted, CHANGE_ENTITY } from '../changes/records.mjs';
import { COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { CASE, AUDIT, RECEIPT, MEMBERSHIP } from './schema.mjs';
import {
  id,
  hash,
  fail,
  exact,
  domain,
  version,
  text,
  manager,
  active,
  committedMarkers,
  validRecord,
  publicCase,
  bytes,
  accepted,
} from './records.mjs';
import { guarded, ownership } from './repository.mjs';
import { verifyEvidence } from './evidence.mjs';
import { closureProof } from './closure.mjs';
const eq = C.equalTo;
const common = ['decisionId', 'expectedDecisionVersion', 'clientRequestId'];
const authored = ['title', 'description', 'proposedResolution'];
const actions = {
  assess: [],
  edit: authored,
  join: ['expectedParticipantVersion', 'consentGeneration'],
  nominate: ['participantAccountId', 'expectedParticipantVersion', 'required', 'reason'],
  acknowledge: ['expectedParticipantVersion', 'consentGeneration'],
  challenge: ['expectedParticipantVersion', 'consentGeneration', 'reason'],
  decline: ['expectedParticipantVersion', 'consentGeneration', 'reason'],
  'request-revision': ['expectedParticipantVersion', 'consentGeneration', 'reason'],
  'accept-responsibility': ['expectedParticipantVersion', 'consentGeneration'],
  withdraw: ['expectedParticipantVersion', 'consentGeneration', 'reason'],
  agree: [],
  'start-execution': [],
  resolve: ['expectedCommitmentVersions'],
  cancel: ['reason'],
  reopen: ['reason'],
};
export function createCaseService({
  admission,
  repository,
  decisions,
  changes,
  provider,
  now = () => new Date().toISOString(),
  onLedger = () => {},
  negotiation,
}) {
  [repository, decisions, changes, provider] = protectDependencies('cases', admission, [
    repository,
    decisions,
    changes,
    provider,
  ]);
  function run(method, request) {
    if (method === 'actImpactCase' && request.payload?.action === 'join') {
      try {
        exact(request.payload, [
          ...common,
          'caseId',
          'expectedVersion',
          'action',
          'expectedParticipantVersion',
          'consentGeneration',
        ]);
        if (
          !Number.isSafeInteger(request.payload.expectedParticipantVersion) ||
          request.payload.expectedParticipantVersion < 0
        )
          fail();
        version(request.payload.consentGeneration);
      } catch {
        return Promise.resolve({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid participation request.' },
        });
      }
      if (!negotiation)
        return Promise.resolve({
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Request participation through the approval workflow.',
          },
        });
      return negotiation.createImpactProposal({
        ...request,
        payload: {
          decisionId: request.payload.decisionId,
          expectedDecisionVersion: request.payload.expectedDecisionVersion,
          caseId: request.payload.caseId,
          expectedVersion: request.payload.expectedVersion,
          clientRequestId: request.payload.clientRequestId,
          kind: 'participation',
          terms: {},
        },
      });
    }
    return toResolverResult(
      async () => {
        const { actorAccountId: actor, installationKey: tenant } = trustedContext(request);
        const input = { ...request.payload };
        const isCreate = method === 'createImpactCase',
          isAct = method === 'actImpactCase',
          isLink = method === 'linkImpactCaseCommitment',
          mutation = isCreate || isAct || isLink;
        const allowed = isCreate
          ? [...common, 'candidate', ...authored]
          : isAct
            ? [...common, 'caseId', 'expectedVersion', 'action', ...(actions[input?.action] ?? [])]
            : isLink
              ? [
                  ...common,
                  'caseId',
                  'expectedVersion',
                  'commitmentId',
                  'expectedCommitmentVersion',
                ]
              : method === 'listImpactCases'
                ? ['decisionId', 'cursor']
                : method === 'listImpactCaseAudit'
                  ? ['decisionId', 'caseId', 'cursor']
                  : ['decisionId', 'caseId'];
        exact(
          input,
          allowed,
          allowed.filter((k) => k !== 'cursor'),
        );
        const decisionId = domain(input.decisionId, 'decision');
        if (input.caseId !== undefined) domain(input.caseId, 'impactcase');
        if (input.cursor !== undefined) validateCursor(input.cursor);
        if (mutation) {
          input.clientRequestId = requestId(input.clientRequestId);
          if (isCreate || (isAct && input.action === 'edit'))
            for (const key of authored) input[key] = text(input[key], key === 'title' ? 200 : 4000);
          if (isAct && input.action === 'nominate')
            input.participantAccountId = text(input.participantAccountId, 200);
          if (isAct && Object.hasOwn(input, 'reason')) input.reason = text(input.reason, 1000);
          version(input.expectedDecisionVersion);
          if (!isCreate) version(input.expectedVersion);
        }
        const ledger = {
          storageReads: 0,
          jiraCalls: 0,
          graphCalls: 0,
          rawNodes: 0,
          graphBytes: 0,
          writes: 0,
          claims: 0,
          transactions: 0,
        };
        Object.defineProperty(ledger, 'deadline', { value: Date.now() + 20000 });
        const read = async (fn) => {
          if (
            ++ledger.storageReads >
              (mutation
                ? input.action === 'resolve'
                  ? 73
                  : 32
                : method === 'getImpactCase'
                  ? 512
                  : 24) ||
            Date.now() > ledger.deadline
          )
            fail();
          return fn();
        };
        try {
          // Capture before ANY evidence covered by the fence; never refresh this snapshot in-place.
          const closureFence =
            input.action === 'resolve' || method === 'getImpactCase'
              ? await read(() => repository.dependencyConsistency(tenant))
              : undefined;
          const parent = await read(() => decisions.getDecision(tenant, decisionId));
          if (!parent || parent.id !== decisionId) fail('NOT_FOUND');
          const readCase = async (key) => {
            const c = await read(() => repository.get(CASE, key));
            if (!c || c.decisionId !== decisionId) fail('NOT_FOUND');
            return c;
          };
          if (method === 'listImpactCases') {
            const page = await read(() => repository.page(CASE, decisionId, input.cursor));
            return {
              ...page,
              values: page.values.filter((v) => v.decisionId === decisionId).map(publicCase),
              exclusions: ['private-provider-references', 'reservations'],
            };
          }
          if (method === 'listImpactCaseAudit') {
            await readCase(input.caseId);
            const page = await read(() => repository.page(AUDIT, input.caseId, input.cursor));
            return {
              ...page,
              values: page.values
                .filter((v) => v.decisionId === decisionId && v.aggregateId === input.caseId)
                .map((v) =>
                  Object.fromEntries(
                    [
                      'id',
                      'aggregateId',
                      'aggregateVersion',
                      'actorAccountId',
                      'action',
                      'occurredAt',
                      'changes',
                    ].map((k) => [k, v[k]]),
                  ),
                ),
            };
          }
          if (method === 'getImpactCase') {
            const current = await readCase(input.caseId);
            let evidence = { availability: 'unavailable' },
              health = 'unavailable';
            try {
              evidence = (
                await verifyEvidence({
                  ref: current.evidenceRef,
                  decision: parent,
                  cloud: request.context.cloudId,
                  tenant,
                  actor,
                  read,
                  decisions,
                  provider,
                  ledger,
                })
              ).display;
            } catch {
              /* Authored outcomes survive current provider denial. */
            }
            const observedHealth = await observeCaseHealth({
              current,
              parent,
              read,
              repository,
              tenant,
              cloud: request.context.cloudId,
              changes,
              consistencyAvailable: Boolean(closureFence),
            });
            health = observedHealth.state;
            const finalFence = await read(() => repository.dependencyConsistency(tenant));
            if (
              !isDeepStrictEqual(finalFence, closureFence) ||
              hash(await read(() => decisions.getDecision(tenant, decisionId))) !== hash(parent) ||
              hash(await read(() => repository.get(CASE, current.id))) !== hash(current)
            ) {
              health = 'unavailable';
              observedHealth.reasons.push('current-observation-stale');
            }
            return {
              case: publicCase(current),
              evidence,
              resolutionHealth: health,
              reassessmentReasons: observedHealth.reasons,
              capabilities: {
                canManage:
                  manager(parent, actor) &&
                  current.ownerAccountId === actor &&
                  !Object.hasOwn(parent, 'deletionState') &&
                  ['draft', 'proposed', 'approved'].includes(parent.status),
                canParticipate:
                  !Object.hasOwn(parent, 'deletionState') &&
                  ['draft', 'proposed', 'approved'].includes(parent.status) &&
                  !['resolved', 'cancelled'].includes(current.state),
              },
            };
          }
          const receiptId = id('m3mutation', [tenant, actor, input.clientRequestId]);
          const fingerprint = hash([method, actor, input]);
          let receipt = await read(() => repository.get(RECEIPT, receiptId));
          const recovering = Boolean(receipt);
          const rawReceipt = receipt
            ? undefined
            : await read(() => repository.raw(RECEIPT, receiptId));
          if (rawReceipt !== undefined) fail();
          if (receipt) {
            if (receipt.actorAccountId !== actor) fail('FORBIDDEN');
            if (
              receipt.fingerprint !== fingerprint ||
              receipt.operation !== method ||
              receipt.decisionId !== decisionId
            )
              fail('IDEMPOTENCY_CONFLICT');
            if (receipt.state === 'completed') {
              await readCase(receipt.aggregateId);
              return { case: receipt.result, duplicate: true, historical: true };
            }
          }
          active(parent, input.expectedDecisionVersion);
          const self = isAct && RESPONSE_ACTIONS.includes(input.action);
          if (!self && !manager(parent, actor)) fail('FORBIDDEN');
          let current, next, caseId, verification, change;
          if (isCreate) {
            const candidate = input.candidate;
            exact(candidate, [
              'schemaVersion',
              'decisionId',
              'decisionVersion',
              'changeId',
              'generation',
              'edgeId',
              'pathId',
              'evidenceRef',
            ]);
            if (
              candidate.schemaVersion !== 'impactledger.resolution-candidate.v2' ||
              candidate.decisionId !== decisionId ||
              candidate.decisionVersion !== parent.version ||
              !['generation', 'edgeId', 'pathId'].every((k) => /^[a-f0-9]{64}$/.test(candidate[k]))
            )
              fail('VALIDATION_ERROR');
            domain(candidate.changeId, 'decisionchange');
            change = await read(() => changes.get(tenant, candidate.changeId));
            if (
              !validCommitted(change, candidate.changeId) ||
              change.decisionId !== decisionId ||
              change.toVersion > parent.version
            )
              fail('FORBIDDEN');
            verification = await verifyEvidence({
              ref: candidate.evidenceRef,
              decision: parent,
              cloud: request.context.cloudId,
              tenant,
              actor,
              read,
              decisions,
              provider,
              ledger,
            });
            caseId = id('impactcase', [
              tenant,
              decisionId,
              candidate.changeId,
              verification.signature,
            ]);
            const existing = await read(() => repository.get(CASE, caseId));
            if (existing) {
              if (
                existing.decisionId !== decisionId ||
                existing.findingSignature !== verification.signature ||
                existing.changeId !== candidate.changeId
              )
                fail();
              return { case: publicCase(existing), duplicate: true, historical: false };
            }
            next = {
              id: caseId,
              decisionId,
              changeId: candidate.changeId,
              changeVersion: change.toVersion,
              findingSignature: verification.signature,
              evidenceRef: verification.ref,
              provenance: verification.ref.provider,
              title: text(input.title, 200),
              description: text(input.description, 4000),
              proposedResolution: text(input.proposedResolution, 4000),
              ownerAccountId: actor,
              state: 'identified',
              reviewStatus: 'unverified',
              consentGeneration: 1,
              participants: [],
              outstandingProposals: [],
              commitmentRefs: [],
              closureHistory: [],
              version: 1,
              createdAt: receipt?.createdAt ?? now(),
              updatedAt: receipt?.createdAt ?? now(),
              createdByAccountId: actor,
            };
          } else {
            current = await readCase(input.caseId);
            caseId = current.id;
            if (current.version !== input.expectedVersion) fail();
            if (!self && current.ownerAccountId !== actor) fail('FORBIDDEN');
            next = {
              ...structuredClone(current),
              version: version(current.version + 1),
              updatedAt: receipt?.createdAt ?? now(),
            };
          }
          if (receipt && receipt.aggregateId !== caseId) fail();
          receipt = receipt ?? {
            id: receiptId,
            decisionId,
            aggregateId: caseId,
            actorAccountId: actor,
            operation: method,
            fingerprint,
            state: 'reserved',
            expectedVersion: input.expectedVersion ?? 0,
            parentDecisionVersion: parent.version,
            createdAt: next.updatedAt,
            creationToken: randomBytes(32).toString('hex'),
          };
          if (isCreate) Object.assign(next, committedMarkers(receipt));
          const checks = [],
            claims = [];
          const changesEvent = { from: current?.state ?? 'unset', to: next.state };
          const invalidate = () => {
            next.consentGeneration = version(next.consentGeneration + 1);
            next.state = 'assessing';
            next.reviewStatus = 'unverified';
          };
          if (isLink) {
            if (
              !['assessing', 'agreed'].includes(current.state) ||
              current.commitmentRefs.length >= 3
            )
              fail();
            const childId = domain(input.commitmentId, 'commitment');
            version(input.expectedCommitmentVersion);
            if (current.commitmentRefs.some((c) => c.commitmentId === childId)) fail();
            const raw = await read(() => repository.raw(COMMITMENT_ENTITY, childId)),
              child = { ...raw, id: childId };
            if (
              !committed(child, 'commitment') ||
              child.decisionId !== decisionId ||
              child.version !== input.expectedCommitmentVersion ||
              child.status === 'cancelled'
            )
              fail();
            const membershipId = id('casemembership', [tenant, childId]);
            const membership = {
              id: membershipId,
              ...committedMarkers(receipt),
              decisionId,
              caseId,
              commitmentId: childId,
              linkedVersion: child.version,
              createdAt: receipt.createdAt,
            };
            claims.push({ entity: MEMBERSHIP, key: membershipId });
            checks.push(
              guarded(MEMBERSHIP, membershipId, membership, ownership(membership, 'reserved')),
            );
            checks.push(
              guarded(
                COMMITMENT_ENTITY,
                childId,
                undefined,
                ownership(child)
                  .and('version', eq(child.version))
                  .and('decisionId', eq(decisionId))
                  .and('status', eq(child.status)),
              ),
            );
            next.commitmentRefs.push({
              commitmentId: childId,
              linkedVersion: child.version,
              membershipId,
            });
            invalidate();
            changesEvent.commitmentId = childId;
          }
          if (isAct) {
            const action = input.action;
            if (!Object.hasOwn(actions, action)) fail('VALIDATION_ERROR');
            if (['resolved', 'cancelled'].includes(current.state) && action !== 'reopen') fail();
            if (action === 'assess') {
              if (current.state !== 'identified') fail();
              next.state = 'assessing';
            } else if (action === 'edit') {
              if (!['identified', 'assessing'].includes(current.state)) fail();
              changesEvent.termsDelta = Object.fromEntries(
                authored
                  .filter((k) => current[k] !== input[k])
                  .map((k) => [k, { from: current[k], to: input[k] }]),
              );
              if (!Object.keys(changesEvent.termsDelta).length) fail();
              for (const k of authored) next[k] = text(input[k], k === 'title' ? 200 : 4000);
              invalidate();
            } else if (action === 'nominate') {
              changesEvent.participant = nominate({
                current,
                next,
                actor,
                input,
                at: receipt.createdAt,
                invalidate,
              });
            } else if (self) {
              changesEvent.participant = respond({
                current,
                next,
                actor,
                input,
                at: receipt.createdAt,
                invalidate,
              });
            } else if (action === 'agree') {
              if (current.state !== 'assessing' || !accepted(current)) fail();
              next.state = 'agreed';
            } else if (action === 'start-execution') {
              if (
                current.state !== 'agreed' ||
                !accepted(current) ||
                current.commitmentRefs.length === 0
              )
                fail();
              for (const ref of current.commitmentRefs) {
                const raw = await read(() => repository.raw(COMMITMENT_ENTITY, ref.commitmentId)),
                  child = { ...raw, id: ref.commitmentId };
                if (
                  !committed(child, 'commitment') ||
                  child.decisionId !== decisionId ||
                  child.status === 'cancelled'
                )
                  fail();
                checks.push(
                  guarded(
                    COMMITMENT_ENTITY,
                    child.id,
                    undefined,
                    ownership(child)
                      .and('version', eq(child.version))
                      .and('status', eq(child.status)),
                  ),
                );
              }
              next.state = 'executing';
            } else if (action === 'resolve') {
              if (current.state !== 'executing' || current.closureHistory.length >= 8) fail();
              exact(
                input.expectedCommitmentVersions,
                current.commitmentRefs.map((c) => c.commitmentId),
              );
              for (const v of Object.values(input.expectedCommitmentVersions)) version(v);
              const proof = await closureProof({
                current,
                parent,
                read,
                repository,
                expected: input.expectedCommitmentVersions,
              });
              checks.push(...proof.operations);
              const dependencyCache = new Map();
              const dependencyRead = async (entity, key) => {
                const cacheKey = entity + ':' + key;
                if (!dependencyCache.has(cacheKey))
                  dependencyCache.set(
                    cacheKey,
                    read(() => repository.raw(entity, key)),
                  );
                return dependencyCache.get(cacheKey);
              };
              const additionalDependencyChecks = [];
              const dependencyRelationships = [];
              const dependencyEnrollments = [];
              for (const ref of current.commitmentRefs) {
                const raw = await dependencyRead(COMMITMENT_ENTITY, ref.commitmentId);
                if (raw?.dependencyWorkspaceId)
                  additionalDependencyChecks.push(
                    ...(await dependencyGuard({
                      current: { ...raw, id: ref.commitmentId },
                      parent,
                      readRaw: dependencyRead,
                      tenant,
                    })),
                  );
              }
              for (const ref of current.commitmentRefs) {
                const child = await dependencyRead(COMMITMENT_ENTITY, ref.commitmentId);
                if (!child?.dependencyWorkspaceId) continue;
                dependencyEnrollments.push({
                  commitmentId: ref.commitmentId,
                  workspaceId: child.dependencyWorkspaceId,
                  membershipId: dependencyMemberId(tenant, ref.commitmentId),
                });
                const workspace = await dependencyRead(
                  'impactledger-dependency-workspace',
                  child.dependencyWorkspaceId,
                );
                for (const edge of workspace.edges.filter(
                  (e) => e.dependentId === ref.commitmentId,
                )) {
                  const prerequisite = await dependencyRead(COMMITMENT_ENTITY, edge.prerequisiteId);
                  dependencyRelationships.push({
                    workspaceId: child.dependencyWorkspaceId,
                    workspaceVersion: workspace.version,
                    edgeId: edge.edgeId,
                    dependentId: ref.commitmentId,
                    prerequisiteId: edge.prerequisiteId,
                    prerequisiteVersion: prerequisite.version,
                  });
                }
              }
              if (!closureFence) checks.push(...additionalDependencyChecks);
              if (closureFence) checks.push(consistencyOperation(tenant, closureFence));
              next.state = 'resolved';
              next.reviewStatus = 'verified';
              const closure = {
                caseVersion: next.version,
                consentGeneration: current.consentGeneration,
                caseParticipants: structuredClone(current.participants),
                commitments: proof.proofs,
                ...(additionalDependencyChecks.length
                  ? {
                      dependencyProof: dependencyProof(
                        additionalDependencyChecks,
                        dependencyRelationships,
                        dependencyEnrollments,
                      ),
                    }
                  : {}),
                closedBy: actor,
                closedAt: receipt.createdAt,
              };
              next.closureHistory.push(closure);
              changesEvent.closure = closure;
            } else if (action === 'cancel') {
              next.state = 'cancelled';
              next.reviewStatus = 'unverified';
              next.lastReason = text(input.reason, 1000);
              changesEvent.reason = next.lastReason;
            } else if (action === 'reopen') {
              if (!['resolved', 'cancelled'].includes(current.state)) fail();
              next.lastReason = text(input.reason, 1000);
              changesEvent.reason = next.lastReason;
              invalidate();
            }
          }
          changesEvent.to = next.state;
          const eventId = id('m3audit', [caseId, receiptId]);
          const event = {
            id: eventId,
            ...committedMarkers(receipt),
            decisionId,
            aggregateId: caseId,
            aggregateVersion: next.version,
            actorAccountId: actor,
            action: isCreate ? 'created' : isLink ? 'commitment-linked' : input.action,
            occurredAt: receipt.createdAt,
            changes: changesEvent,
          };
          claims.push({ entity: AUDIT, key: eventId });
          if (isCreate) claims.unshift({ entity: CASE, key: caseId });
          const completed = {
            ...receipt,
            state: 'completed',
            completedAt: receipt.createdAt,
            result: publicCase(next),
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
            .and('decisionId', eq(decisionId))
            .and('aggregateId', eq(caseId))
            .and('parentDecisionVersion', eq(parent.version))
            .and('expectedVersion', eq(input.expectedVersion ?? 0));
          let operations = [
            guarded('impactledger-decision', decisionId, undefined, parentCondition),
            guarded(
              CASE,
              caseId,
              next,
              isCreate
                ? ownership(next, 'reserved')
                : ownership(current)
                    .and('version', eq(current.version))
                    .and('decisionId', eq(decisionId)),
            ),
            guarded(AUDIT, eventId, event, ownership(event, 'reserved')),
            guarded(RECEIPT, receiptId, completed, receiptCondition),
            ...checks,
          ];
          if (verification)
            operations.push(
              guarded(
                'impactledger-work-link',
                verification.link.id,
                undefined,
                new Filter()
                  .and('version', eq(verification.link.version))
                  .and('status', eq('active'))
                  .and('decisionId', eq(decisionId))
                  .and('jiraIssueId', eq(verification.link.jiraIssueId)),
              ),
            );
          if (change)
            operations.push(
              guarded(
                CHANGE_ENTITY,
                input.candidate.changeId,
                undefined,
                new Filter()
                  .and('state', eq('committed'))
                  .and('decisionId', eq(decisionId))
                  .and('toVersion', eq(change.toVersion)),
              ),
            );
          // Build and validate the full distinct-key wire before claiming any durable key.
          operations = mergeOperations(operations);
          ledger.plannedTransactionItems = operations.length;
          if (operations.length > 25) fail('DEPENDENCY_BUDGET');
          repository.prepare(operations);
          for (const [entity, value, key] of [
            [CASE, next, caseId],
            [AUDIT, event, eventId],
            [RECEIPT, completed, receiptId],
          ])
            if (
              !validRecord(
                entity,
                (() => {
                  const v = { ...value };
                  delete v.id;
                  return v;
                })(),
                key,
              )
            )
              fail();
          if (!recovering) {
            await repository.claimReceipt(receipt);
            ledger.claims++;
            ledger.writes++;
          }
          for (const claim of claims) {
            const raw = await read(() => repository.raw(claim.entity, claim.key));
            await repository.claim(claim.entity, claim.key, receipt, raw);
            if (raw === undefined) {
              ledger.claims++;
              ledger.writes++;
            }
          }
          ledger.transactions++;
          try {
            await repository.execute(operations);
            ledger.writes += operations.filter((o) => Object.hasOwn(o, 'value')).length;
          } catch {
            const done = await read(() => repository.get(RECEIPT, receiptId));
            if (
              done?.state === 'completed' &&
              done.fingerprint === fingerprint &&
              done.actorAccountId === actor &&
              done.aggregateId === caseId
            ) {
              await readCase(caseId);
              return { case: done.result, duplicate: true, historical: true };
            }
            fail();
          }
          return { case: publicCase(next), duplicate: false, historical: false };
        } finally {
          onLedger({ ...ledger });
        }
      },
      { operationId: `cases.${method}` },
    ).then((result) =>
      bytes(result) <= 524288
        ? result
        : {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Resolution case response is unavailable.' },
          },
    );
  }
  return protectService(
    'cases',
    Object.fromEntries(
      [
        'createImpactCase',
        'listImpactCases',
        'getImpactCase',
        'actImpactCase',
        'linkImpactCaseCommitment',
        'listImpactCaseAudit',
      ].map((method) => [method, (request) => run(method, request)]),
    ),
    admission,
  );
}
