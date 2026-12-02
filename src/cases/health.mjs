import { validCommitted, validatedAudit, digest } from '../changes/records.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { COMMITMENT_ENTITY } from '../commitments/schema.mjs';
import { accepted, hash } from './records.mjs';
import { closureProof } from './closure.mjs';

// Authored health only: no provider traversal, writes or implicit pagination.
export async function observeCaseHealth({
  current,
  parent,
  read,
  repository,
  tenant,
  cloud,
  changes,
  decisionChanges,
  consistencyAvailable,
}) {
  const reasons = new Set();
  const historical = current.closureHistory.at(-1);
  if (parent.version > current.changeVersion) {
    let history = decisionChanges;
    if (!history && changes) {
      history = [];
      const page = await read(() => changes.page(tenant, parent.id));
      for (const candidate of page.values) {
        const record = await read(() => changes.get(tenant, candidate.id));
        if (!validCommitted(record, candidate.id) || record.decisionId !== parent.id) continue;
        try {
          const audit = await read(() => changes.audit(tenant, record.auditId));
          const delta = validatedAudit(record, audit);
          if (
            digest({
              auditId: record.auditId,
              changes: delta,
              actor: audit.actorAccountId,
              version: audit.decisionVersion,
            }) === record.evidenceDigest
          )
            history.push(record);
        } catch {
          /* Missing history never supplies before-values. */
        }
      }
    }
    if (
      history?.some(
        (r) =>
          r.toVersion > current.changeVersion && !['administrative', 'baseline'].includes(r.kind),
      )
    )
      reasons.add('changed-decision-context');
    const versions = new Set((history ?? []).map((r) => r.toVersion));
    if (
      parent.version - current.changeVersion > 20 ||
      Array.from(
        { length: Math.min(20, parent.version - current.changeVersion) },
        (_, i) => current.changeVersion + i + 1,
      ).some((v) => !versions.has(v))
    )
      reasons.add('decision-context-historical-gap');
  }

  let unavailable = false;
  if (Object.hasOwn(parent, 'deletionState')) reasons.add('parent-deletion-freeze');
  if (!accepted(current)) reasons.add('responsibility-acceptance-invalidated');
  for (const p of current.participants) {
    if (p.state === 'challenged') reasons.add('outstanding-challenge');
    if (p.state === 'declined') reasons.add('participant-declined');
    if (p.state === 'withdrawn' && p.required) reasons.add('participant-withdrawn');
    if (p.generation !== current.consentGeneration) reasons.add('case-terms-or-consent-changed');
  }
  if (current.outstandingProposals?.length) reasons.add('unresolved-negotiation');
  if (
    historical &&
    (current.consentGeneration !== historical.consentGeneration ||
      current.version !== historical.caseVersion ||
      current.state !== 'resolved')
  )
    reasons.add('case-terms-or-consent-changed');
  const observations = new Map();
  const observedChildren = new Map();
  for (const ref of current.commitmentRefs) {
    const raw = await read(() => repository.raw(COMMITMENT_ENTITY, ref.commitmentId));
    const child = { ...raw, id: ref.commitmentId };
    observedChildren.set(ref.commitmentId, raw);
    if (!committed(child, 'commitment') || child.decisionId !== parent.id) {
      unavailable = true;
      reasons.add('current-commitment-unavailable');
      continue;
    }
    const past = historical?.commitments.find((c) => c.commitmentId === child.id);
    if (child.version !== (past?.version ?? ref.linkedVersion))
      reasons.add('linked-commitment-version-changed');
    if (child.status === 'cancelled') reasons.add('linked-work-cancelled');
    if (past && child.status !== 'fulfilled') reasons.add('linked-work-reopened');
    if (child.dependencyWorkspaceId) {
      if (consistencyAvailable !== true) {
        unavailable = true;
        reasons.add('dependency-consistency-unavailable');
      }
      try {
        if (!observations.has(child.dependencyWorkspaceId))
          observations.set(
            child.dependencyWorkspaceId,
            repository.dependencyObservation(child.dependencyWorkspaceId, { read, tenant, cloud }),
          );
        const observation = await observations.get(child.dependencyWorkspaceId);
        const chain = observation.chainHealth.find((h) => h.commitmentId === child.id);
        if (!chain || chain.state === 'unavailable') {
          unavailable = true;
          reasons.add('dependency-evidence-unavailable');
        } else if (chain.state === 'direct-blocked') reasons.add('direct-prerequisite-blocker');
        else if (chain.state === 'upstream-risk') reasons.add('indirect-upstream-risk');
        const pastWorkspace = historical?.dependencyProof?.references.find(
          (r) => r.kind === 'workspace' && r.id === child.dependencyWorkspaceId,
        );
        if (pastWorkspace && pastWorkspace.version !== observation.workspace.version)
          reasons.add('dependency-workspace-context-changed');
        if (historical?.dependencyProof) {
          const pastEdges = historical.dependencyProof.relationships
            .filter((r) => r.dependentId === child.id)
            .map((r) => [r.edgeId, r.prerequisiteId])
            .sort();
          const currentEdges = observation.workspace.edges
            .filter((e) => e.dependentId === child.id)
            .map((e) => [e.edgeId, e.prerequisiteId])
            .sort();
          if (JSON.stringify(pastEdges) !== JSON.stringify(currentEdges))
            reasons.add('dependency-relationships-changed');
          for (const reference of historical.dependencyProof.references) {
            if (reference.kind === 'commitment') {
              const currentNode = observation.nodes.find((n) => n.commitmentId === reference.id);
              if (currentNode && currentNode.version !== reference.version)
                reasons.add('dependency-prerequisite-version-changed');
            } else if (reference.kind === 'decision') {
              const currentNode = observation.nodes.find((n) => n.decisionId === reference.id);
              if (currentNode && currentNode.parentVersion !== reference.version)
                reasons.add('dependency-parent-context-changed');
            }
          }
        }
        if (historical && !historical.dependencyProof) reasons.add('dependency-historical-gap');
      } catch {
        unavailable = true;
        reasons.add('dependency-evidence-unavailable');
      }
    }
  }
  if (historical && reasons.size === 0) {
    try {
      const proof = await closureProof({ current, parent, read, repository });
      if (hash(proof.proofs) !== hash(historical.commitments))
        reasons.add('independent-review-evidence-changed');
    } catch {
      reasons.add('independent-review-evidence-unavailable');
      unavailable = true;
    }
  }
  for (const [key, before] of observedChildren) {
    const final = await read(() => repository.raw(COMMITMENT_ENTITY, key));
    if (JSON.stringify(final) !== JSON.stringify(before)) {
      unavailable = true;
      reasons.add('current-evidence-changed');
    }
  }
  return {
    state: unavailable
      ? 'unavailable'
      : !historical
        ? 'unavailable'
        : reasons.size
          ? 'reassessment-needed'
          : 'healthy',
    historicalVerified: Boolean(historical),
    reasons: [...reasons].sort(),
    historicalDependencyProof: historical?.dependencyProof
      ? 'recorded'
      : historical
        ? 'historical-gap'
        : 'not-applicable',
  };
}
