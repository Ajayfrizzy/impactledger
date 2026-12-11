import {
  bindingFor,
  controlData,
  controlKey,
  hash,
  identity,
  leaseKey,
  validateControl,
} from './hosted-records.mjs';

// Review-only building block. This is not registered as a resolver and grants no recovery authority.
// The caller must supply a reviewed, immutable policy; no browser payload may supply this policy.
export async function inspectPartialBootstrap({ storage, getRuntime, request, policy }) {
  const actual = identity(request, getRuntime());
  if (
    actual.environmentType !== 'DEVELOPMENT' ||
    policy.identity.environmentType !== 'DEVELOPMENT' ||
    !policy.operators.includes(actual.actor) ||
    Object.entries(policy.identity).some(([key, value]) => actual[key] !== value)
  )
    throw new Error('Bootstrap evidence unavailable');
  const binding = bindingFor(actual);
  const record = await storage.entity('impactledger-admission-control').get(controlKey(binding));
  if (!record) throw new Error('Bootstrap evidence unavailable');
  validateControl(record, binding);
  const data = controlData(record);
  if (
    record.state !== 'CLOSED' ||
    record.generation !== 1 ||
    record.revision !== 1 ||
    record.openedAt !== record.expiresAt ||
    record.release !== policy.predecessorRelease ||
    record.configurationDigest !== policy.predecessorConfigurationDigest ||
    data.last !== null ||
    data.initialized ||
    data.budgetGranted ||
    data.primitive !== '' ||
    Object.values(data.remaining).some(Boolean) ||
    !data.resourceRemaining ||
    Object.values(data.resourceRemaining).some(Boolean) ||
    (data.resourceDebt && Object.values(data.resourceDebt).some(Boolean)) ||
    Object.values(data.rate.current).some(Boolean) ||
    Object.values(data.rate.previous).some(Boolean)
  )
    throw new Error('Bootstrap evidence unavailable');
  const leases = [];
  for (let slot = 0; slot < 2; slot++) {
    const lease = await storage.entity('impactledger-admission-lease').get(leaseKey(binding, slot));
    // The deployed predecessor did not create a valid nonempty idle record. A
    // present record has no proven provenance; do not classify it as ours.
    if (lease !== undefined) throw new Error('Bootstrap evidence unavailable');
    leases.push('missing');
  }
  return Object.freeze({
    binding,
    predecessorRelease: record.release,
    predecessorConfigurationDigest: record.configurationDigest,
    authorityDigest: hash(record.authority),
    controlDigest: hash(record),
    generation: record.generation,
    revision: record.revision,
    leases,
  });
}
