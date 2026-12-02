// A bounded observation of the complete DAG, separate from direct fulfillment policy.
// Memoization visits each node once; no storage/provider calls or lifecycle writes occur here.
export function chainHealth({ workspace, health, nodes, edges, unavailable }) {
  const direct = new Map(health.map((h) => [h.commitmentId, h]));
  const current = new Map(nodes.map((n) => [n.commitmentId, n]));
  const incoming = new Map(workspace.nodes.map((n) => [n.commitmentId, []]));
  for (const e of workspace.edges) incoming.get(e.dependentId).push(e.prerequisiteId);
  for (const ids of incoming.values()) ids.sort();
  const complete = !unavailable && edges.length === workspace.edges.length;
  const cache = new Map();
  const visiting = new Set();
  const visit = (id) => {
    if (cache.has(id)) return cache.get(id);
    if (visiting.has(id)) throw new Error('Invalid dependency cycle');
    visiting.add(id);
    const own = direct.get(id);
    let missing = !complete || !own || own.state === 'unavailable';
    const risks = new Set();
    for (const prerequisite of incoming.get(id)) {
      const upstream = visit(prerequisite);
      if (upstream.state === 'unavailable') missing = true;
      if (['blocked', 'reassessment-needed'].includes(direct.get(prerequisite)?.state))
        risks.add(prerequisite);
      for (const risk of upstream.upstreamRiskIds) risks.add(risk);
    }
    const directState =
      !own || own.state === 'unavailable'
        ? 'unavailable'
        : ['blocked', 'reassessment-needed'].includes(own.state)
          ? 'blocked'
          : 'satisfied';
    const result = {
      commitmentId: id,
      directState,
      historicalFulfillment: current.get(id)?.status === 'fulfilled',
      state: missing
        ? 'unavailable'
        : directState === 'blocked'
          ? 'direct-blocked'
          : risks.size
            ? 'upstream-risk'
            : 'no-observed-risk',
      upstreamRiskIds: [...risks].sort(),
    };
    visiting.delete(id);
    cache.set(id, result);
    return result;
  };
  return workspace.nodes.map((n) => visit(n.commitmentId));
}
