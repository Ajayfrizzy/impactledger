import { Buffer } from 'node:buffer';
import { createHash, createHmac } from 'node:crypto';
import { committedDecision, validAuditIdentity } from '../decisions/ownership.mjs';
import { committed, validReceipt } from '../commitments/storage-shapes.mjs';
import { validRecord, id as m3id, hash as domainHash } from '../cases/records.mjs';
import { validDependency, WORKSPACE, MEMBER, EDGE } from '../dependencies/records.mjs';
import {
  CONSISTENCY,
  consistencyIdentity,
  validateConsistency,
} from '../dependencies/consistency.mjs';
import { validCommitted, changeKey } from '../changes/records.mjs';
import { canonical, fail, hash } from './hosted-records.mjs';
const stableId = (prefix, ...parts) =>
  prefix + '_' + createHash('sha256').update(parts.join('\u001f')).digest('hex').slice(0, 32);
const prefixes = {
  'impactledger-decision': 'decision',
  'impactledger-mutation': 'mutation',
  'impactledger-audit-event': 'audit',
  'impactledger-work-link': 'worklink',
  'impactledger-decision-change': 'decisionchange',
  'impactledger-commitment': 'commitment',
  'impactledger-commitment-audit': 'commitmentaudit',
  'impactledger-commitment-mutation': 'commitmentmutation',
  'impactledger-commitment-participant': 'commitmentparticipant',
  'impactledger-m3-case': 'impactcase',
  'impactledger-m3-audit': 'm3audit',
  'impactledger-m3-mutation': 'm3mutation',
  'impactledger-m3-case-membership': 'casemembership',
  'impactledger-m3-proposal': 'impactproposal',
  [WORKSPACE]: 'dependencyworkspace',
  [MEMBER]: 'dependencymember',
  [EDGE]: 'dependencyedge',
  [CONSISTENCY]: 'dependencyconsistency',
};
const receiptEntities = new Set([
  'impactledger-mutation',
  'impactledger-commitment-mutation',
  'impactledger-m3-mutation',
]);
const globalResolvers = new Set([
  'listDecisions',
  'listMyCommitments',
  'listDependencyWorkspaces',
  'getConsequenceOverview',
]);
const indexFields = {
  'by-decision-updated': ['decisionId'],
  'by-decision-time': ['decisionId'],
  'by-decision-created': ['decisionId'],
  'by-decision-version': ['decisionId'],
  'by-decision-status-updated': ['decisionId', 'status'],
  'by-decision-state-created': ['decisionId', 'state'],
  'by-commitment-time': ['commitmentId'],
  'by-commitment-updated': ['commitmentId'],
  'by-case-created': ['caseId'],
  'by-aggregate-time': ['aggregateId'],
  'by-workspace-created': ['workspaceId'],
  'by-status-updated': ['status'],
  'by-project-updated': ['projectKey'],
  'by-owner-updated': ['ownerAccountId'],
  'by-assignee-updated': ['assigneeAccountId'],
  'by-updated': [],
  'by-due-date': [],
};
const indexes = {
  'impactledger-decision': [
    'by-updated',
    'by-status-updated',
    'by-project-updated',
    'by-owner-updated',
  ],
  'impactledger-audit-event': ['by-decision-time'],
  'impactledger-work-link': ['by-decision-status-updated'],
  'impactledger-mutation': ['by-decision-state-created'],
  'impactledger-decision-change': ['by-decision-version'],
  'impactledger-commitment': [
    'by-decision-updated',
    'by-decision-status-updated',
    'by-assignee-updated',
    'by-due-date',
  ],
  'impactledger-commitment-audit': ['by-decision-time', 'by-commitment-time'],
  'impactledger-commitment-mutation': ['by-decision-state-created'],
  'impactledger-commitment-participant': ['by-commitment-updated'],
  'impactledger-m3-case': ['by-decision-updated', 'by-updated'],
  'impactledger-m3-audit': ['by-aggregate-time', 'by-decision-time'],
  'impactledger-m3-mutation': ['by-decision-state-created'],
  'impactledger-m3-case-membership': ['by-decision-created'],
  'impactledger-m3-proposal': ['by-case-created', 'by-decision-created'],
  [WORKSPACE]: ['by-updated'],
  [MEMBER]: ['by-workspace-created'],
  [EDGE]: ['by-workspace-created', 'by-decision-created'],
};
export function createJudgingScope(cap, payload, context) {
  const roots = new Set(),
    related = new Set(),
    workspaces = new Set(),
    observed = new Map(),
    known = new Map(),
    receipts = new Set(),
    jira = new Set(),
    graph = new Set();
  const root = payload.decisionId,
    actor = cap.identity.actor,
    tenant = cap.identity.installationId;
  const ownIds = [
    stableId('mutation', actor, payload.clientRequestId),
    stableId('commitmentmutation', actor, payload.clientRequestId),
    m3id('m3mutation', [tenant, actor, payload.clientRequestId]),
  ];
  const keyId = (entity, key) => canonical([entity, key]);
  const add = (entity, key) => {
    if (!known.has(entity)) known.set(entity, new Set());
    known.get(entity).add(key);
    if ([...known.values()].reduce((n, s) => n + s.size, 0) > 8192) fail();
  };
  for (const [n, entity] of [
    'impactledger-mutation',
    'impactledger-commitment-mutation',
    'impactledger-m3-mutation',
  ].entries())
    add(entity, ownIds[n]);
  if (cap.resolver === 'createDecision')
    add('impactledger-decision', stableId('decision', actor, payload.clientRequestId));
  const syntactic = (entity, key) => {
    if (
      !prefixes[entity] ||
      typeof key !== 'string' ||
      !new RegExp(
        '^' + prefixes[entity] + '_[a-f0-9]{' + (entity === CONSISTENCY ? '64' : '32') + '}$',
      ).test(key)
    )
      fail();
  };
  function parentAllowed(v) {
    return (
      typeof v.decisionId === 'string' &&
      (roots.has(v.decisionId) ||
        related.has(v.decisionId) ||
        (cap.resolver === 'createDecision' &&
          v.decisionId === stableId('decision', actor, payload.clientRequestId)))
    );
  }
  function learn(entity, key, v) {
    add(entity, key);
    observed.set(keyId(entity, key), v);
    if (v.creationReceiptId) receipts.add(v.creationReceiptId);
    if (entity === 'impactledger-decision') roots.add(key);
    if (entity === WORKSPACE) {
      workspaces.add(key);
      for (const n of v.nodes) {
        related.add(n.decisionId);
        add('impactledger-commitment', n.commitmentId);
      }
      for (const x of [...v.edges, ...v.pending.map((edgeId) => ({ edgeId }))]) add(EDGE, x.edgeId);
    }
    if (entity === 'impactledger-commitment') {
      add('impactledger-m3-case-membership', m3id('casemembership', [tenant, key]));
      add(MEMBER, m3id('dependencymember', [tenant, key]));
    }
    if (entity === 'impactledger-m3-proposal' && cap.resolver === 'applyImpactProposal') {
      const legacy = m3id('commitmentmutation', [tenant, actor, ownIds[2], key]);
      ownIds.push(legacy);
      add('impactledger-commitment-mutation', legacy);
    }
    if (entity === 'impactledger-commitment' && v.dependencyWorkspaceId)
      workspaces.add(v.dependencyWorkspaceId);
    if (entity === 'impactledger-work-link' && /^\d+$/.test(v.jiraIssueId)) jira.add(v.jiraIssueId);
    if (entity === 'impactledger-m3-case')
      for (const ref of v.commitmentRefs ?? []) {
        add('impactledger-commitment', ref.commitmentId);
        add('impactledger-m3-case-membership', ref.membershipId);
      }
  }
  function publicRecord(entity, key, v, global = false) {
    if (!v || typeof v !== 'object') return false;
    if (entity === 'impactledger-decision') {
      const d = committedDecision(v),
        allowed = [
          'title',
          'description',
          'rationale',
          'status',
          'ownerAccountId',
          'createdByAccountId',
          'createdAt',
          'updatedAt',
          'id',
          'version',
          'projectKey',
          'supersededByDecisionId',
          'deletionState',
          'deletionRequestedAt',
          'deletionRequestedByAccountId',
        ];
      return Boolean(
        d &&
        Object.keys(d).every((k) => allowed.includes(k)) &&
        [
          'title',
          'description',
          'rationale',
          'ownerAccountId',
          'createdByAccountId',
          'createdAt',
          'updatedAt',
        ].every((k) => typeof d[k] === 'string' && d[k].length) &&
        ['draft', 'proposed', 'approved', 'superseded', 'archived'].includes(d.status) &&
        Number.isInteger(d.version) &&
        d.version > 0 &&
        (!d.id || d.id === key) &&
        (global || key === root || related.has(key) || roots.has(key)),
      );
    }
    if (entity === WORKSPACE)
      return (
        validDependency(entity, v, key) &&
        v.installationBinding === domainHash(tenant) &&
        (global ||
          workspaces.has(key) ||
          key === payload.workspaceId ||
          known.get(WORKSPACE)?.has(key))
      );
    if (entity === MEMBER || entity === EDGE)
      return (
        validDependency(entity, v, key) &&
        v.installationBinding === domainHash(tenant) &&
        (workspaces.has(v.workspaceId) || parentAllowed(v))
      );
    if (!global && !parentAllowed(v)) return false;
    if (entity === 'impactledger-commitment') return committed({ ...v, id: key }, 'commitment');
    if (entity === 'impactledger-commitment-audit') return committed({ ...v, id: key }, 'audit');
    if (entity === 'impactledger-commitment-participant')
      return committed({ ...v, id: key }, 'participant');
    if (entity === 'impactledger-decision-change') return validCommitted(v, key);
    if (entity === 'impactledger-audit-event') return validAuditIdentity(v, key);
    if (entity === 'impactledger-work-link') {
      return (
        /^\d+$/.test(v.jiraIssueId) &&
        Number.isInteger(v.version) &&
        v.version > 0 &&
        ['active', 'removed'].includes(v.status) &&
        (v.creationFingerprint === undefined ||
          (/^[a-f0-9]{64}$/.test(v.creationFingerprint) &&
            typeof v.creationActorAccountId === 'string' &&
            key === stableId('worklink', v.decisionId, v.jiraIssueId)))
      );
    }
    return validRecord(entity, v, key);
  }
  function beforeGet(entity, key) {
    syntactic(entity, key);
    if (entity === CONSISTENCY && key !== consistencyIdentity(tenant).key) fail();
  }
  function afterGet(entity, key, v) {
    if (v === undefined) return v; // Absence is not a grant; writes still need deterministic intent.
    if (entity === CONSISTENCY) {
      validateConsistency(v, tenant);
      return v;
    }
    if (receiptEntities.has(entity)) {
      if (!ownIds.includes(key) && !receipts.has(key)) fail();
      if (
        !parentAllowed(v) &&
        !(
          cap.resolver === 'createDecision' && known.get('impactledger-decision')?.has(v.decisionId)
        )
      )
        fail();
      if (ownIds.includes(key) && v.actorAccountId !== actor) fail();
      if (entity === 'impactledger-m3-mutation' && !validRecord(entity, v, key)) fail();
      if (
        !['reserved', 'completed'].includes(v.state) ||
        typeof v.actorAccountId !== 'string' ||
        typeof v.operation !== 'string' ||
        !/^[a-f0-9]{64}$/.test(v.fingerprint)
      )
        fail();
      if (entity === 'impactledger-commitment-mutation' && !validReceipt({ ...v, id: key })) fail();
      add(entity, key);
      if (v.aggregateId) {
        for (const [e, prefix] of Object.entries(prefixes))
          if (v.aggregateId.startsWith(prefix + '_')) add(e, v.aggregateId);
      }
      return v;
    }
    if (entity === 'impactledger-work-link' && v.status === 'reserved') {
      if (
        v.reservationMutationId !== ownIds[0] ||
        v.reservationActorAccountId !== actor ||
        !known.get(entity)?.has(key)
      )
        fail();
      return v;
    }
    if (v.creationState === 'reserved') {
      if (!ownIds.includes(v.creationReceiptId) || !known.get(entity)?.has(key)) fail();
      return v;
    }
    if (!publicRecord(entity, key, v)) fail();
    learn(entity, key, v);
    return v;
  }
  function beforeWrite(entity, key, v) {
    syntactic(entity, key);
    const op = cap.resolver;
    const allowed = [
      'createDecision',
      'updateDecision',
      'transitionDecision',
      'requestDecisionDeletion',
      'cancelDecisionDeletion',
    ].includes(op)
      ? [
          'impactledger-decision',
          'impactledger-audit-event',
          'impactledger-mutation',
          'impactledger-decision-change',
          CONSISTENCY,
        ]
      : ['createDecisionWorkLink', 'removeDecisionWorkLink'].includes(op)
        ? [
            'impactledger-work-link',
            'impactledger-audit-event',
            'impactledger-mutation',
            CONSISTENCY,
          ]
        : op.includes('Commitment') && !op.includes('Impact') && !op.includes('Dependency')
          ? [
              'impactledger-commitment',
              'impactledger-commitment-audit',
              'impactledger-commitment-mutation',
              'impactledger-commitment-participant',
              CONSISTENCY,
            ]
          : op.includes('Dependency')
            ? [
                WORKSPACE,
                MEMBER,
                EDGE,
                'impactledger-m3-audit',
                'impactledger-m3-mutation',
                'impactledger-commitment',
                CONSISTENCY,
              ]
            : [
                'impactledger-m3-case',
                'impactledger-m3-audit',
                'impactledger-m3-mutation',
                'impactledger-m3-case-membership',
                'impactledger-m3-proposal',
                'impactledger-commitment',
                'impactledger-commitment-audit',
                'impactledger-commitment-mutation',
                'impactledger-commitment-participant',
                CONSISTENCY,
              ];
    if (!allowed.includes(entity)) fail();
    if (!cap.resolver.startsWith('get') && !cap.resolver.startsWith('list')) {
      if (entity === CONSISTENCY) {
        validateConsistency(v, tenant);
        if (key !== consistencyIdentity(tenant).key) fail();
        return;
      }
      if (receiptEntities.has(entity)) {
        if (!ownIds.includes(key) || v.actorAccountId !== actor) fail();
        if (
          !parentAllowed(v) &&
          !(
            cap.resolver === 'createDecision' &&
            v.decisionId === stableId('decision', actor, payload.clientRequestId)
          )
        )
          fail();
        receipts.add(key);
        if (entity === 'impactledger-mutation')
          for (const action of cap.resolver === 'removeDecisionWorkLink'
            ? ['decision.work-link.removed']
            : cap.resolver === 'createDecisionWorkLink'
              ? ['decision.work-link.created']
              : [])
            add(
              'impactledger-audit-event',
              stableId('audit', 'impactledger.audit.v2', key, action),
            );
        add(entity, key);
        for (const [e, k] of [
          ['impactledger-decision', v.decisionId],
          ['impactledger-commitment', v.commitmentId],
          ['impactledger-m3-case', v.aggregateId],
          [WORKSPACE, v.aggregateId],
        ])
          if (k && prefixes[e] && k.startsWith(prefixes[e] + '_')) add(e, k);
        if (v.aggregateId) add('impactledger-m3-audit', m3id('m3audit', [v.aggregateId, key]));
        return;
      }
      if (entity === 'impactledger-decision-change') {
        if (
          key !== changeKey(ownIds[0]) ||
          v.mutationId !== ownIds[0] ||
          v.actorAccountId !== actor ||
          (!parentAllowed(v) && !known.get('impactledger-decision')?.has(v.decisionId))
        )
          fail();
        add(entity, key);
        add('impactledger-audit-event', v.auditId);
        return;
      }
      if (v.creationState === 'reserved') {
        if (!receipts.has(v.creationReceiptId) || !known.get(entity)?.has(key)) fail();
        return;
      }
      if (!parentAllowed(v) && entity !== 'impactledger-decision' && entity !== WORKSPACE) fail();
      if (
        entity === 'impactledger-decision' &&
        !roots.has(key) &&
        key !== stableId('decision', actor, payload.clientRequestId)
      )
        fail();
      if (!known.get(entity)?.has(key) && !observed.has(keyId(entity, key))) {
        // New domain records are tied to this exact immutable intent, never a prefix grant.
        if (!receipts.has(v.creationReceiptId)) fail();
        if (
          entity === 'impactledger-commitment' &&
          key !== stableId('commitment', root, actor, payload.clientRequestId)
        )
          fail();
        if (
          entity === 'impactledger-work-link' &&
          key !== stableId('worklink', root, v.jiraIssueId)
        )
          fail();
        if (entity === MEMBER && key !== m3id('dependencymember', [tenant, v.commitmentId])) fail();
        if (
          entity === 'impactledger-m3-case-membership' &&
          key !== m3id('casemembership', [tenant, v.commitmentId])
        )
          fail();
      }
      add(entity, key);
      return;
    }
    fail();
  }
  function query(entity, index, partition, limit) {
    const globalEntities = {
      listDecisions: ['impactledger-decision'],
      listMyCommitments: ['impactledger-commitment'],
      listDependencyWorkspaces: [WORKSPACE],
      getConsequenceOverview: [
        'impactledger-decision',
        'impactledger-commitment',
        'impactledger-m3-case',
        WORKSPACE,
      ],
    };
    if (globalEntities[cap.resolver] && !globalEntities[cap.resolver].includes(entity)) fail();
    if (
      globalEntities[cap.resolver] &&
      limit >
        (['listDecisions', 'listMyCommitments'].includes(cap.resolver)
          ? Math.min(51, (payload.limit ?? 20) + 1)
          : 20)
    )
      fail();
    if (!indexes[entity]?.includes(index) || !Number.isInteger(limit) || limit < 1 || limit > 100)
      fail();
    const fields = indexFields[index];
    if (!fields || fields.length !== (partition?.length ?? 0)) fail();
    if (index === 'by-assignee-updated' && partition[0] !== actor) fail();
    if (index === 'by-owner-updated' && partition[0] !== actor) fail();
    if (
      [
        'by-updated',
        'by-due-date',
        'by-status-updated',
        'by-project-updated',
        'by-owner-updated',
        'by-assignee-updated',
      ].includes(index) &&
      !globalResolvers.has(cap.resolver)
    )
      fail();
    for (let n = 0; n < fields.length; n++) {
      const f = fields[n],
        v = partition[n];
      if (f === 'decisionId' && !roots.has(v) && !related.has(v)) fail();
      if (f === 'workspaceId' && !workspaces.has(v)) fail();
      if (
        ['commitmentId', 'aggregateId', 'caseId'].includes(f) &&
        ![...known.values()].some((s) => s.has(v))
      )
        fail();
      if (
        f === 'status' &&
        ![
          'draft',
          'proposed',
          'approved',
          'archived',
          'superseded',
          'active',
          'removed',
          'assigned',
          'open',
          'submitted',
          'fulfilled',
          'cancelled',
        ].includes(v)
      )
        fail();
      if (f === 'state' && !['reserved', 'completed'].includes(v)) fail();
      if (
        f === 'projectKey' &&
        v !==
          String(payload.projectKey ?? '')
            .trim()
            .toUpperCase()
      )
        fail();
    }
    return { entity, index, partition: partition ?? [], limit, fields };
  }
  function queryRow(plan, row) {
    try {
      syntactic(plan.entity, row.key);
      if (!plan.fields.every((f, n) => row.value?.[f] === plan.partition[n])) return false;
      if (!publicRecord(plan.entity, row.key, row.value, globalResolvers.has(cap.resolver)))
        return false;
      if (plan.index === 'by-assignee-updated' && row.value.assigneeAccountId !== actor)
        return false;
      if (row.value.decisionId) related.add(row.value.decisionId);
      learn(plan.entity, row.key, row.value);
      return true;
    } catch {
      return false;
    }
  }
  function provider(type, reference) {
    if (type === 'projectKeys')
      return (
        reference === undefined ||
        reference === payload.projectKey ||
        [...observed.values()].some((v) => v.projectKey === reference)
      );
    if (type === 'jiraReferences')
      return (
        jira.has(String(reference)) ||
        (cap.resolver === 'createDecisionWorkLink' &&
          roots.has(root) &&
          String(reference) === String(payload.jiraIssue))
      );
    return graph.has(reference);
  }
  function providerResult(method, result) {
    if (method === 'jiraSource')
      for (const r of result?.relationships ?? []) if (/^\d+$/.test(r.id)) jira.add(r.id);
    if (method === 'getVisibleWorkItem' && /^\d+$/.test(result?.id)) {
      jira.add(result.id);
      if (root) add('impactledger-work-link', stableId('worklink', root, result.id));
    }
    if (
      method === 'jiraSource' &&
      /^\d+$/.test(result?.id) &&
      /^\d+$/.test(result?.projectId) &&
      /^[a-f0-9-]{36}$/i.test(context.cloudId ?? '')
    ) {
      graph.add(`ari:cloud:jira:${context.cloudId}:issue/${result.id}`);
      graph.add(`ari:cloud:jira:${context.cloudId}:project/${result.projectId}`);
      for (const r of result.relationships ?? []) if (/^\d+$/.test(r.id)) jira.add(r.id);
    }
    if (method === 'query')
      for (const n of result?.nodes ?? [])
        if (typeof n.id === 'string' && /^ari:cloud:identity::team\//.test(n.id)) graph.add(n.id);
  }
  function cursor(value, plan, decode = false) {
    const binding = hash([
      cap.identity.binding,
      actor,
      cap.control.generation,
      cap.resolver,
      plan,
      Object.fromEntries(Object.entries(payload).filter(([k]) => k !== 'cursor')),
    ]);
    const sign = (v) =>
      createHmac('sha256', cap.control.authority)
        .update(canonical([binding, v]))
        .digest('base64url');
    if (decode) {
      let x;
      try {
        x = JSON.parse(Buffer.from(value, 'base64url').toString());
      } catch {
        fail();
      }
      if (!x || typeof x.v !== 'string' || x.s !== sign(x.v)) fail();
      return x.v;
    }
    const encoded = Buffer.from(JSON.stringify({ v: value, s: sign(value) })).toString('base64url');
    if (encoded.length > 2000) fail();
    return encoded;
  }
  function adoptPlan(operations, bundle) {
    const receipt = bundle?.receipt;
    if (
      receipt &&
      (!ownIds.includes(receipt.id) ||
        receipt.actorAccountId !== actor ||
        !(roots.has(bundle.parent?.id) || related.has(bundle.parent?.id)))
    )
      fail();
    if (!Array.isArray(operations) && Array.isArray(bundle)) operations = bundle;
    if (!Array.isArray(operations)) return;
    for (const o of operations) {
      if (!o.value) continue;
      syntactic(o.entityName, o.key);
      const v = o.value;
      if (
        o.entityName !== CONSISTENCY &&
        o.entityName !== WORKSPACE &&
        o.entityName !== 'impactledger-decision' &&
        !parentAllowed(v)
      )
        fail();
      if (receiptEntities.has(o.entityName) && !ownIds.includes(o.key)) fail();
      if (
        v.creationReceiptId &&
        !ownIds.includes(v.creationReceiptId) &&
        !observed.has(keyId(o.entityName, o.key))
      )
        fail();
      add(o.entityName, o.key);
    }
  }
  return Object.freeze({
    adoptPlan,
    beforeGet,
    afterGet,
    beforeWrite,
    query,
    queryRow,
    provider,
    providerResult,
    cursor,
    rootAllowed: (v) => v === root || roots.has(v) || related.has(v),
  });
}
