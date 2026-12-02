import { evidenceRef, fail, hash } from './records.mjs';
import { canonicalRef } from '../teamwork-graph/map.mjs';
export async function verifyEvidence({
  ref,
  decision,
  cloud,
  tenant,
  actor,
  read,
  decisions,
  provider,
  ledger,
}) {
  evidenceRef(ref);
  if (typeof cloud !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cloud))
    fail('FORBIDDEN');
  const link = await read(() => decisions.getWorkLink(tenant, ref.workLinkId));
  if (
    !link ||
    link.decisionId !== decision.id ||
    link.status !== 'active' ||
    !/^\d+$/.test(link.jiraIssueId) ||
    !Number.isSafeInteger(link.version)
  )
    fail('FORBIDDEN');
  const source = await provider.jiraSource(link.jiraIssueId, ledger);
  const issueAri = `ari:cloud:jira:${cloud}:issue/${source.id}`;
  const projectAri = `ari:cloud:jira:${cloud}:project/${source.projectId}`;
  let label,
    target,
    sourceType,
    targetType,
    proof = structuredClone(ref);
  if (ref.provider === 'jira-rest') {
    if (ref.kind === 'explicit-link') {
      if (ref.sourceId !== decision.id || ref.targetId !== source.id) fail('FORBIDDEN');
      label = `${source.key} · ${source.summary}`;
      sourceType = 'decision';
      targetType = 'work-item';
    } else {
      if (ref.sourceId !== source.id) fail('FORBIDDEN');
      const relationship = source.relationships.find(
        (r) =>
          r.id === ref.targetId &&
          r.direction === ref.direction &&
          r.typeId === ref.relationshipType &&
          r.relationshipId === ref.relationshipId,
      );
      if (!relationship) fail('FORBIDDEN');
      target = await provider.jiraSource(ref.targetId, ledger);
      label = `${target.key} · ${target.summary}`;
      sourceType = 'work-item';
      targetType = 'work-item';
    }
  } else {
    const query = async (kind, root) => {
      const result = await provider.query(kind, root, cloud, ledger);
      if (!result || !['observed', 'partial'].includes(result.coverage)) fail('FORBIDDEN');
      return result.nodes;
    };
    let nodes;
    if (ref.kind === 'issue-goal') {
      if (ref.sourceId !== issueAri) fail('FORBIDDEN');
      nodes = await query('goals', issueAri);
      sourceType = 'work-item';
      targetType = 'goal';
    } else if (ref.kind === 'space-team') {
      if (ref.sourceId !== projectAri) fail('FORBIDDEN');
      nodes = await query('teams', projectAri);
      sourceType = 'space';
      targetType = 'team';
    } else {
      if (ref.firstHopTeamId !== ref.sourceId) fail('FORBIDDEN');
      const teams = await query('teams', projectAri);
      if (!teams.some((n) => n.id === ref.sourceId)) fail('FORBIDDEN');
      nodes = await query('spaces', ref.sourceId);
      sourceType = 'team';
      targetType = 'space';
    }
    target = nodes.find((n) => n.id === ref.targetId);
    if (!target) fail('FORBIDDEN');
    label = target.label;
  }
  const binding = hash([tenant, cloud]);
  const sourceId = canonicalRef(sourceType, ref.sourceId, cloud, binding).id;
  const targetId = canonicalRef(targetType, ref.targetId, cloud, binding).id;
  // Source association establishes authority but is not stable finding identity: equivalent paths
  // must converge to the same case. Relationship ID/type/direction remain identity-bearing.
  const signature = hash([
    ref.provider,
    ref.kind,
    sourceId,
    targetId,
    ref.direction ?? null,
    ref.relationshipType ?? null,
    ref.relationshipId ?? null,
  ]);
  if (!actor) fail('FORBIDDEN');
  return {
    ref: proof,
    signature,
    link,
    display: {
      availability: 'available',
      provider: ref.provider,
      kind: ref.kind,
      source: `${source.key} · ${source.summary}`,
      target: label,
      observedAt: new Date().toISOString(),
      classification: 'present-relationship-observation',
    },
  };
}
