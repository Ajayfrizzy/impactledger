import { chainHealth } from './chain-health.mjs';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Filter, FilterConditions as C } from '@forge/kvs';
import { protectService, protectDependencies } from '../admission/boundary.mjs';
import { trustedContext } from '../decisions/service.mjs';
import {
  DecisionError,
  toResolverResult,
  withInternalStage,
  logInternalFailure,
} from '../decisions/errors.mjs';
import { requestId, cursor } from '../decisions/validation.mjs';
import { COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { AUDIT, RECEIPT } from '../cases/schema.mjs';
import {
  exact,
  domain,
  version,
  text,
  hash,
  id,
  fail,
  manager,
  active,
  committedMarkers,
  bytes,
} from '../cases/records.mjs';
import { guarded, ownership } from '../cases/repository.mjs';
import { WORKSPACE, MEMBER, EDGE, memberId, publicDependency, workspaceShape } from './records.mjs';
import { MARKER, enrollmentGuard, validProof } from './metadata.mjs';
import { mergeOperations } from './enforcement.mjs';
const eq = C.equalTo,
  methods = [
    'createDependencyWorkspace',
    'listDependencyWorkspaces',
    'getDependencyWorkspace',
    'enrollDependencyCommitment',
    'mutateDependencyEdge',
    'listDependencyHistory',
  ];
const common = ['decisionId', 'expectedDecisionVersion', 'clientRequestId'];
const binding = (child, parent) => ({
  commitmentId: child.id,
  decisionId: child.decisionId,
  version: child.version,
  assigneeCycle: child.assigneeConsentCycle ?? 0,
  reviewerCycle: child.reviewerConsentCycle ?? 0,
  parentVersion: parent.version,
  parentStatus: parent.status,
});
export function createDependencyService({
  admission,
  repository,
  decisions,
  now = () => new Date().toISOString(),
  onLedger = () => {},
}) {
  [repository, decisions] = protectDependencies('dependencies', admission, [repository, decisions]);
  const run = (method, request) =>
    toResolverResult(
      async () => {
        const { actorAccountId: actor, installationKey: tenant } = trustedContext(request),
          input = { ...request.payload };
        const create = method === 'createDependencyWorkspace',
          enroll = method === 'enrollDependencyCommitment',
          edgeCommand = method === 'mutateDependencyEdge',
          mutation = create || enroll || edgeCommand;
        const allowed = create
          ? [...common, 'title', 'description']
          : enroll
            ? [
                ...common,
                'workspaceId',
                'expectedVersion',
                'commitmentId',
                'expectedCommitmentVersion',
              ]
            : edgeCommand
              ? [
                  ...common,
                  'workspaceId',
                  'expectedVersion',
                  'action',
                  'edgeId',
                  'expectedEdgeVersion',
                  'prerequisiteId',
                  'dependentId',
                  'rationale',
                  'parentVersions',
                  'reason',
                ]
              : method === 'listDependencyWorkspaces'
                ? ['cursor']
                : method === 'listDependencyHistory'
                  ? ['workspaceId', 'cursor', 'kind']
                  : ['workspaceId'];
        const optional = [
          'cursor',
          'kind',
          ...(edgeCommand
            ? [
                'edgeId',
                'expectedEdgeVersion',
                'prerequisiteId',
                'dependentId',
                'rationale',
                'reason',
              ]
            : []),
        ];
        exact(
          input,
          allowed,
          allowed.filter((k) => !optional.includes(k)),
        );
        if (input.workspaceId !== undefined) domain(input.workspaceId, 'dependencyworkspace');
        if (input.cursor !== undefined) cursor(input.cursor);
        if (mutation) {
          domain(input.decisionId, 'decision');
          version(input.expectedDecisionVersion);
          input.clientRequestId = requestId(input.clientRequestId);
          if (!create) version(input.expectedVersion);
        }
        if (create) {
          input.title = text(input.title, 200);
          input.description = text(input.description, 4000);
        }
        if (edgeCommand) {
          if (
            ![
              'propose',
              'approve',
              'activate',
              'reject',
              'withdraw',
              'propose-removal',
              'approve-removal',
              'remove',
            ].includes(input.action)
          )
            fail('VALIDATION_ERROR');
          if (input.action === 'propose') {
            domain(input.prerequisiteId, 'commitment');
            domain(input.dependentId, 'commitment');
            input.rationale = text(input.rationale, 1000);
            if (
              input.edgeId !== undefined ||
              input.expectedEdgeVersion !== undefined ||
              input.reason !== undefined
            )
              fail('VALIDATION_ERROR');
          } else {
            domain(input.edgeId, 'dependencyedge');
            version(input.expectedEdgeVersion);
            if (
              input.prerequisiteId !== undefined ||
              input.dependentId !== undefined ||
              input.rationale !== undefined
            )
              fail('VALIDATION_ERROR');
            if (['reject', 'withdraw', 'propose-removal'].includes(input.action))
              input.reason = text(input.reason, 1000);
            else if (input.reason !== undefined) fail('VALIDATION_ERROR');
          }
        }
        let reads = 0,
          claims = 0;
        const read = async (fn) => {
          const limit = mutation
            ? 41
            : method === 'getDependencyWorkspace'
              ? 138
              : method === 'listDependencyHistory'
                ? 2
                : 1;
          if (++reads > limit) {
            if (method === 'getDependencyWorkspace')
              throw new DecisionError(
                'CONFLICT',
                'Dependency observation exceeded its read bound.',
              );
            fail();
          }
          return fn();
        };
        try {
          const observationFence =
            method === 'getDependencyWorkspace'
              ? await read(() => repository.dependencyConsistency(tenant))
              : undefined;
          if (method === 'listDependencyWorkspaces') {
            const p = await read(() =>
              repository.pageDependencies(WORKSPACE, undefined, input.cursor),
            );
            return {
              ...p,
              values: p.values
                .filter((w) => w.installationBinding === hash(tenant))
                .map((w) => publicDependency(WORKSPACE, w)),
            };
          }
          let current = create
            ? undefined
            : await read(() => repository.get(WORKSPACE, input.workspaceId));
          if (!create && (!current || current.installationBinding !== hash(tenant)))
            fail('NOT_FOUND');
          if (method === 'listDependencyHistory') {
            if (input.kind !== undefined && !['edges', 'audit'].includes(input.kind))
              fail('VALIDATION_ERROR');
            if (input.kind !== 'edges') {
              const p = await read(() => repository.page(AUDIT, current.id, input.cursor));
              return {
                ...p,
                values: p.values
                  .filter((v) => v.aggregateId === current.id && v.action.startsWith('dependency.'))
                  .map((v) =>
                    Object.fromEntries(
                      [
                        'id',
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
            const p = await read(() => repository.edgeHistory(current.id, input.cursor));
            return {
              ...p,
              values: p.values
                .filter((e) => e.workspaceId === current.id)
                .map((e) => publicDependency(EDGE, e)),
            };
          }
          if (method === 'getDependencyWorkspace') {
            const observation = await observeWorkspace({
              workspace: current,
              read,
              repository,
              tenant,
              cloud: request.context.cloudId,
            });
            const finalFence = await read(() => repository.dependencyConsistency(tenant));
            if (!isDeepStrictEqual(observationFence, finalFence))
              throw new DecisionError(
                'CONFLICT',
                'Dependency consistency changed during observation.',
              );
            if (!observationFence) {
              observation.complete = false;
              observation.limitations.push('consistency-not-initialized');
              observation.chainHealth = observation.chainHealth.map((h) => ({
                ...h,
                state: 'unavailable',
              }));
            }
            return observation;
          }
          const parent = await read(() => decisions.getDecision(tenant, input.decisionId));
          if (!parent || parent.id !== input.decisionId) fail('NOT_FOUND');
          const operation = create
              ? 'dependency.create'
              : enroll
                ? 'dependency.enroll'
                : 'dependency.edge',
            rid = id('m3mutation', [tenant, actor, input.clientRequestId]),
            fingerprint = hash([method, actor, input]);
          let receipt = await read(() => repository.get(RECEIPT, rid));
          const recovering = Boolean(receipt);
          if (!receipt && (await read(() => repository.raw(RECEIPT, rid))) !== undefined) fail();
          if (receipt) {
            if (
              receipt.actorAccountId !== actor ||
              receipt.operation !== operation ||
              receipt.fingerprint !== fingerprint ||
              receipt.decisionId !== parent.id
            )
              fail('IDEMPOTENCY_CONFLICT');
            if (receipt.state === 'completed') {
              const surviving = await read(() => repository.get(WORKSPACE, receipt.aggregateId));
              if (!surviving) fail('NOT_FOUND');
              return { workspace: receipt.result, duplicate: true, historical: true };
            }
          }
          active(parent, input.expectedDecisionVersion);
          const at = receipt?.createdAt ?? now();
          if (!create && current.version !== input.expectedVersion) fail();
          const workspaceId = create
            ? id('dependencyworkspace', [tenant, actor, input.clientRequestId])
            : current.id;
          let next = create
            ? {
                id: workspaceId,
                version: 1,
                title: input.title,
                description: input.description,
                createdByAccountId: actor,
                createdAt: at,
                updatedAt: at,
                nodes: [],
                edges: [],
                pending: [],
              }
            : { ...structuredClone(current), version: current.version + 1, updatedAt: at };
          receipt = receipt ?? {
            id: rid,
            decisionId: parent.id,
            aggregateId: workspaceId,
            actorAccountId: actor,
            operation,
            fingerprint,
            state: 'reserved',
            expectedVersion: input.expectedVersion ?? 0,
            parentDecisionVersion: parent.version,
            createdAt: at,
            creationToken: randomBytes(32).toString('hex'),
          };
          if (receipt.aggregateId !== workspaceId) fail();
          if (create)
            Object.assign(next, committedMarkers(receipt), { installationBinding: hash(tenant) });
          const ops = [],
            targets = [];
          if (create) {
            if (!manager(parent, actor)) fail('FORBIDDEN');
            targets.push({ entity: WORKSPACE, key: workspaceId });
          }
          const parentGuard = (p) =>
            guarded(
              'impactledger-decision',
              p.id,
              undefined,
              new Filter()
                .and('version', eq(p.version))
                .and('status', eq(p.status))
                .and('ownerAccountId', eq(p.ownerAccountId))
                .and('createdByAccountId', eq(p.createdByAccountId))
                .and('deletionState', C.notExists()),
            );
          ops.push(parentGuard(parent));
          if (enroll) {
            if (!manager(parent, actor)) fail('FORBIDDEN');
            domain(input.commitmentId, 'commitment');
            version(input.expectedCommitmentVersion);
            const raw = await read(() => repository.raw(COMMITMENT_ENTITY, input.commitmentId)),
              child = { ...raw, id: input.commitmentId };
            if (
              !committed(child, 'commitment') ||
              child.decisionId !== parent.id ||
              child.version !== input.expectedCommitmentVersion ||
              child[MARKER] !== undefined ||
              next.nodes.some((n) => n.commitmentId === child.id)
            )
              fail();
            next.nodes.push({ commitmentId: child.id, decisionId: child.decisionId });
            const key = memberId(tenant, child.id),
              member = {
                id: key,
                ...committedMarkers(receipt),
                installationBinding: hash(tenant),
                version: 1,
                workspaceId,
                commitmentId: child.id,
                decisionId: parent.id,
                createdAt: at,
              };
            targets.push({ entity: MEMBER, key });
            ops.push(
              guarded(MEMBER, key, member, ownership(member, 'reserved')),
              guarded(
                COMMITMENT_ENTITY,
                child.id,
                { ...child, [MARKER]: workspaceId },
                enrollmentGuard(
                  ownership(child)
                    .and('version', eq(child.version))
                    .and('decisionId', eq(parent.id))
                    .and('status', eq(child.status)),
                  child,
                ),
              ),
            );
          }
          let edge;
          if (edgeCommand) {
            let before;
            if (input.action !== 'propose') {
              before = await read(() => repository.get(EDGE, input.edgeId));
              if (
                !before ||
                before.workspaceId !== workspaceId ||
                before.version !== input.expectedEdgeVersion
              )
                fail();
            }
            const prerequisiteId = before?.prerequisiteId ?? input.prerequisiteId,
              dependentId = before?.dependentId ?? input.dependentId;
            if (prerequisiteId === dependentId) fail('VALIDATION_ERROR');
            const endpoints = {},
              bindings = {};
            for (const [role, key] of [
              ['prerequisite', prerequisiteId],
              ['dependent', dependentId],
            ]) {
              const n = current.nodes.find((n) => n.commitmentId === key);
              if (!n) fail('FORBIDDEN');
              const raw = await read(() => repository.raw(COMMITMENT_ENTITY, key)),
                child = { ...raw, id: key };
              if (
                !committed(child, 'commitment') ||
                child.decisionId !== n.decisionId ||
                child[MARKER] !== workspaceId
              )
                fail();
              const p =
                child.decisionId === parent.id
                  ? parent
                  : await read(() => decisions.getDecision(tenant, child.decisionId));
              if (
                !p ||
                !['draft', 'proposed', 'approved', 'archived', 'superseded'].includes(p.status) ||
                Object.hasOwn(p, 'deletionState')
              )
                fail('DELETION_PENDING');
              const m = await read(() => repository.get(MEMBER, memberId(tenant, key)));
              if (
                !m ||
                m.installationBinding !== hash(tenant) ||
                m.workspaceId !== workspaceId ||
                m.commitmentId !== key ||
                m.decisionId !== p.id
              )
                fail();
              endpoints[role] = { child, parent: p };
              bindings[role] = binding(child, p);
              ops.push(
                parentGuard(p),
                guarded(
                  COMMITMENT_ENTITY,
                  key,
                  undefined,
                  enrollmentGuard(
                    ownership(child)
                      .and('version', eq(child.version))
                      .and('decisionId', eq(p.id))
                      .and('status', eq(child.status)),
                    child,
                  ),
                ),
                guarded(
                  MEMBER,
                  m.id,
                  undefined,
                  ownership(m).and('workspaceId', eq(workspaceId)).and('commitmentId', eq(key)),
                ),
              );
            }
            if (!Object.values(endpoints).some((v) => v.parent.id === input.decisionId))
              fail('VALIDATION_ERROR');
            exact(input.parentVersions, [
              ...new Set(Object.values(endpoints).map((v) => v.parent.id)),
            ]);
            for (const { parent: p } of Object.values(endpoints))
              if (input.parentVersions[p.id] !== p.version) fail();
            const roles = Object.keys(endpoints).filter((role) =>
              manager(endpoints[role].parent, actor),
            );
            if (!roles.length) fail('FORBIDDEN');
            if (input.action === 'propose') {
              if (
                next.pending.length >= 8 ||
                next.edges.some(
                  (e) => e.prerequisiteId === prerequisiteId && e.dependentId === dependentId,
                )
              )
                fail();
              edge = {
                id: id('dependencyedge', [tenant, workspaceId, actor, input.clientRequestId]),
                ...committedMarkers(receipt),
                installationBinding: hash(tenant),
                workspaceId,
                decisionId: endpoints.prerequisite.parent.id,
                prerequisiteId,
                dependentId,
                prerequisiteDecisionId: endpoints.prerequisite.parent.id,
                dependentDecisionId: endpoints.dependent.parent.id,
                rationale: input.rationale,
                state: 'proposed',
                version: 1,
                createdByAccountId: actor,
                createdAt: at,
                updatedAt: at,
                bindings,
                approvals: [],
              };
              next.pending.push(edge.id);
              targets.push({ entity: EDGE, key: edge.id });
            } else {
              edge = { ...structuredClone(before), version: before.version + 1, updatedAt: at };
              const removing = ['approve-removal', 'remove'].includes(input.action),
                context = removing ? edge.removal : edge;
              if (
                (['approve', 'activate'].includes(input.action) && edge.state !== 'proposed') ||
                (['propose-removal', 'approve-removal', 'remove'].includes(input.action) &&
                  edge.state !== 'active')
              )
                fail();
              if (
                ['approve', 'activate', 'approve-removal', 'remove'].includes(input.action) &&
                (!context || hash(context.bindings) !== hash(bindings))
              )
                fail('CONFLICT');
              if (['approve', 'approve-removal'].includes(input.action)) {
                if (context.approvals.some((p) => p.actor === actor)) fail();
                const uncovered = roles.filter(
                  (role) => !context.approvals.some((a) => a.roles.includes(role)),
                );
                if (!uncovered.length) fail();
                context.approvals.push({ actor, roles: uncovered, at });
              } else if (input.action === 'activate') {
                if (
                  !['prerequisite', 'dependent'].every((role) =>
                    context.approvals.some((a) => a.roles.includes(role)),
                  )
                )
                  fail('FORBIDDEN');
                next.edges.push({ edgeId: edge.id, prerequisiteId, dependentId });
                next.pending = next.pending.filter((k) => k !== edge.id);
                edge.state = 'active';
              } else if (['reject', 'withdraw'].includes(input.action)) {
                if (
                  edge.state !== 'proposed' ||
                  (input.action === 'withdraw' && actor !== edge.createdByAccountId)
                )
                  fail('FORBIDDEN');
                edge.state = input.action === 'reject' ? 'rejected' : 'withdrawn';
                edge.reason = input.reason;
                next.pending = next.pending.filter((k) => k !== edge.id);
              } else if (input.action === 'propose-removal') {
                if (edge.removal) {
                  if (hash(edge.removal.bindings) === hash(bindings)) fail();
                  edge.removalHistory = [
                    ...(edge.removalHistory ?? []),
                    structuredClone(edge.removal),
                  ];
                  if (edge.removalHistory.length > 4) fail();
                }
                edge.removal = {
                  reason: input.reason,
                  bindings,
                  approvals: [],
                  proposedBy: actor,
                  at,
                };
              } else if (input.action === 'remove') {
                if (
                  !['prerequisite', 'dependent'].every((role) =>
                    context.approvals.some((a) => a.roles.includes(role)),
                  )
                )
                  fail('FORBIDDEN');
                next.edges = next.edges.filter((e) => e.edgeId !== edge.id);
                edge.state = 'removed';
                edge.reason = edge.removal.reason;
              }
              ops.push(
                guarded(
                  EDGE,
                  edge.id,
                  edge,
                  ownership(before)
                    .and('version', eq(before.version))
                    .and('state', eq(before.state)),
                ),
              );
            }
            if (input.action === 'propose')
              ops.push(guarded(EDGE, edge.id, edge, ownership(edge, 'reserved')));
          }
          workspaceShape(publicDependency(WORKSPACE, next));
          const eventId = id('m3audit', [workspaceId, rid]),
            changes = {
              workspaceVersion: next.version,
              command: create ? 'create' : enroll ? 'enroll' : input.action,
              ...(edge ? { edgeId: edge.id } : {}),
              ...(enroll ? { commitmentId: input.commitmentId } : {}),
              ...(input.reason ? { reason: input.reason } : {}),
            };
          const event = {
            id: eventId,
            ...committedMarkers(receipt),
            decisionId: parent.id,
            aggregateId: workspaceId,
            aggregateVersion: next.version,
            actorAccountId: actor,
            action: `dependency.${changes.command}`,
            occurredAt: at,
            changes,
          };
          targets.push({ entity: AUDIT, key: eventId });
          const complete = {
            ...receipt,
            state: 'completed',
            completedAt: at,
            result: publicDependency(WORKSPACE, next),
          };
          ops.push(
            guarded(
              WORKSPACE,
              workspaceId,
              next,
              create
                ? ownership(next, 'reserved')
                : ownership(current).and('version', eq(current.version)),
            ),
            guarded(AUDIT, eventId, event, ownership(event, 'reserved')),
            guarded(
              RECEIPT,
              rid,
              complete,
              new Filter()
                .and('state', eq('reserved'))
                .and('creationToken', eq(receipt.creationToken))
                .and('fingerprint', eq(fingerprint))
                .and('actorAccountId', eq(actor))
                .and('operation', eq(operation))
                .and('aggregateId', eq(workspaceId))
                .and('expectedVersion', eq(receipt.expectedVersion)),
            ),
          );
          const fenceWrite = await read(() => repository.dependencyConsistencyWrite(tenant));
          const operations = mergeOperations([...ops, ...(fenceWrite ? [fenceWrite] : [])]);
          repository.prepare(operations);
          if (!recovering) {
            await withInternalStage('storage.workspace.receipt.reserve', () =>
              repository.claimReceipt(receipt),
            );
            claims++;
          }
          for (const target of targets) {
            const raw = await read(() => repository.raw(target.entity, target.key));
            await withInternalStage('storage.workspace.target.reserve', () =>
              repository.claim(target.entity, target.key, receipt, raw),
            );
            if (raw === undefined) claims++;
          }
          try {
            await repository.execute(operations);
          } catch (error) {
            const r = await read(() => repository.get(RECEIPT, rid));
            if (
              r?.state === 'completed' &&
              r.fingerprint === fingerprint &&
              r.actorAccountId === actor &&
              r.aggregateId === workspaceId
            )
              return { workspace: r.result, duplicate: true, historical: true };
            if (create)
              logInternalFailure(
                'dependencies.createDependencyWorkspace',
                'storage.workspace.transaction',
                error,
              );
            fail();
          }
          return {
            workspace: publicDependency(WORKSPACE, next),
            duplicate: false,
            historical: false,
          };
        } finally {
          onLedger({ storageReads: reads, claims });
        }
      },
      { operationId: `dependencies.${method}` },
    ).then((result) =>
      bytes(result) <= 524288
        ? result
        : {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'Dependency observation unavailable.' },
          },
    );
  return protectService(
    'dependencies',
    Object.fromEntries(methods.map((method) => [method, (request) => run(method, request)])),
    admission,
  );
}
export async function observeWorkspace({ workspace, read, repository, tenant, cloud }) {
  const nodes = [],
    children = new Map(),
    parents = new Map();
  let unavailable = false;
  for (const n of workspace.nodes) {
    const raw = await read(() => repository.raw(COMMITMENT_ENTITY, n.commitmentId)),
      c = { ...raw, id: n.commitmentId };
    const m = await read(() => repository.get(MEMBER, memberId(tenant, n.commitmentId)));
    if (
      !committed(c, 'commitment') ||
      c.decisionId !== n.decisionId ||
      c[MARKER] !== workspace.id ||
      !m ||
      m.installationBinding !== hash(tenant) ||
      m.workspaceId !== workspace.id ||
      m.commitmentId !== c.id ||
      m.decisionId !== n.decisionId
    ) {
      unavailable = true;
      nodes.push({ ...n, availability: 'unavailable' });
      continue;
    }
    if (!parents.has(c.decisionId))
      parents.set(
        c.decisionId,
        await read(() => repository.raw('impactledger-decision', c.decisionId)),
      );
    if (!parents.get(c.decisionId) || !Number.isInteger(parents.get(c.decisionId).version)) {
      unavailable = true;
      nodes.push({ ...n, availability: 'unavailable' });
      continue;
    }
    children.set(c.id, c);
    nodes.push({
      ...n,
      availability: 'available',
      title: c.title,
      status: c.status,
      version: c.version,
      parentVersion: parents.get(c.decisionId)?.version ?? 0,
    });
  }
  const health = nodes.map((n) => {
    const c = children.get(n.commitmentId);
    let state = 'ready';
    const reasons = [];
    const ownParent = c && parents.get(c.decisionId);
    if (
      !c ||
      !ownParent ||
      !Number.isInteger(ownParent.version) ||
      Object.hasOwn(ownParent, 'deletionState')
    )
      state = 'unavailable';
    else
      for (const edge of workspace.edges.filter((e) => e.dependentId === c.id)) {
        const prerequisite = children.get(edge.prerequisiteId),
          p = prerequisite && parents.get(prerequisite.decisionId);
        if (!prerequisite || !p || Object.hasOwn(p, 'deletionState')) {
          state = 'unavailable';
          reasons.push('Prerequisite authority unavailable');
          break;
        }
        if (!validProof(prerequisite)) {
          state = prerequisite.status === 'fulfilled' ? 'unavailable' : 'blocked';
          reasons.push(
            prerequisite.status === 'cancelled'
              ? 'Cancelled prerequisite is not fulfillment'
              : 'Prerequisite is not currently independently verified',
          );
        }
      }
    if (c?.status === 'fulfilled')
      state =
        state === 'ready'
          ? 'fulfilled-historically'
          : state === 'blocked'
            ? 'reassessment-needed'
            : state;
    return { commitmentId: n.commitmentId, state, reasons };
  });
  const edges = [];
  for (const edge of workspace.edges) {
    const e = await read(() => repository.get(EDGE, edge.edgeId));
    if (
      !e ||
      e.workspaceId !== workspace.id ||
      e.state !== 'active' ||
      e.prerequisiteId !== edge.prerequisiteId ||
      e.dependentId !== edge.dependentId
    ) {
      unavailable = true;
      continue;
    }
    edges.push(
      Object.fromEntries(
        [
          'id',
          'workspaceId',
          'prerequisiteId',
          'dependentId',
          'rationale',
          'state',
          'version',
          'approvals',
        ].map((k) => [k, e[k]]),
      ),
    );
  }
  const final = await read(() => repository.get(WORKSPACE, workspace.id));
  if (!final || !isDeepStrictEqual(final, workspace))
    throw new DecisionError('CONFLICT', 'Dependency workspace changed during observation.');
  return {
    workspace: publicDependency(WORKSPACE, workspace),
    binding: hash([tenant, cloud ?? 'no-site']),
    nodes,
    edges,
    health,
    chainHealth: chainHealth({ workspace, health, nodes, edges, unavailable }),
    coverage: 'bounded-authoritative-workspace',
    complete: !unavailable && !health.some((h) => h.state === 'unavailable'),
    limitations: [
      'point-in-time-observation',
      'historical-fulfillment-not-rewritten',
      'legacy-proof-may-be-unavailable',
    ],
  };
}
