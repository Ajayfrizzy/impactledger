import { Buffer } from 'node:buffer';
import { digest } from '../changes/records.mjs';
const kinds = {
  'impactledger-dependency-workspace': 'workspace',
  'impactledger-dependency-membership': 'membership',
  'impactledger-commitment': 'commitment',
  'impactledger-decision': 'decision',
};
export function dependencyProof(operations, relationships = [], enrollments = []) {
  const references = [
    ...new Map(
      operations.map((o) => {
        const version = o.conditions.filters().find((f) => f.property === 'version')?.values?.[0];
        const reference = {
          kind: kinds[o.entityName],
          id: o.key,
          ...(version === undefined ? {} : { version }),
        };
        return [o.entityName + ':' + o.key, reference];
      }),
    ).values(),
  ].sort((a, b) => (a.kind + ':' + a.id).localeCompare(b.kind + ':' + b.id));
  relationships = relationships
    .slice()
    .sort((a, b) =>
      (a.dependentId + ':' + a.prerequisiteId).localeCompare(
        b.dependentId + ':' + b.prerequisiteId,
      ),
    );
  const proof = {
    schemaVersion: 1,
    digest: digest({ references, relationships, enrollments }),
    references,
    relationships,
    enrollments,
  };
  validateDependencyProof(proof);
  return proof;
}
export function validateDependencyProof(proof) {
  const prefixes = {
    workspace: 'dependencyworkspace',
    membership: 'dependencymember',
    commitment: 'commitment',
    decision: 'decision',
  };
  const reject = () => {
    throw new Error('Invalid historical dependency proof');
  };
  if (
    !proof ||
    Object.keys(proof).sort().join() !==
      'digest,enrollments,references,relationships,schemaVersion' ||
    proof.schemaVersion !== 1 ||
    !Array.isArray(proof.references) ||
    proof.references.length < 1 ||
    proof.references.length > 43 ||
    proof.digest !==
      digest({
        references: proof.references,
        relationships: proof.relationships,
        enrollments: proof.enrollments,
      }) ||
    Buffer.byteLength(JSON.stringify(proof)) > 16384
  )
    reject();
  const keys = new Set();
  for (const ref of proof.references) {
    if (
      !ref ||
      !Object.hasOwn(prefixes, ref.kind) ||
      !new RegExp(`^${prefixes[ref.kind]}_[a-f0-9]{32}$`).test(ref.id) ||
      Object.keys(ref).sort().join() !==
        (ref.kind === 'membership' ? 'id,kind' : 'id,kind,version') ||
      (ref.kind !== 'membership' && (!Number.isInteger(ref.version) || ref.version < 1)) ||
      keys.has(ref.kind + ':' + ref.id)
    )
      reject();
    keys.add(ref.kind + ':' + ref.id);
  }
  for (const [kind, maximum] of [
    ['workspace', 3],
    ['membership', 15],
    ['commitment', 12],
    ['decision', 13],
  ])
    if (proof.references.filter((r) => r.kind === kind).length > maximum) reject();
  if (
    !Array.isArray(proof.enrollments) ||
    proof.enrollments.length > 3 ||
    new Set(proof.enrollments.map((e) => e.commitmentId)).size !== proof.enrollments.length
  )
    reject();
  for (const e of proof.enrollments) {
    if (
      !e ||
      Object.keys(e).sort().join() !== 'commitmentId,membershipId,workspaceId' ||
      !/^commitment_[a-f0-9]{32}$/.test(e.commitmentId) ||
      !proof.references.some((r) => r.kind === 'workspace' && r.id === e.workspaceId) ||
      !proof.references.some((r) => r.kind === 'membership' && r.id === e.membershipId)
    )
      reject();
  }
  if (!Array.isArray(proof.relationships) || proof.relationships.length > 12) reject();
  const pairs = new Set();
  for (const r of proof.relationships) {
    if (
      !r ||
      Object.keys(r).sort().join() !==
        'dependentId,edgeId,prerequisiteId,prerequisiteVersion,workspaceId,workspaceVersion' ||
      !/^commitment_[a-f0-9]{32}$/.test(r.dependentId) ||
      !/^dependencyedge_[a-f0-9]{32}$/.test(r.edgeId) ||
      !proof.references.some(
        (v) => v.kind === 'workspace' && v.id === r.workspaceId && v.version === r.workspaceVersion,
      ) ||
      !proof.references.some(
        (v) =>
          v.kind === 'commitment' &&
          v.id === r.prerequisiteId &&
          v.version === r.prerequisiteVersion,
      ) ||
      !proof.enrollments.some(
        (e) => e.commitmentId === r.dependentId && e.workspaceId === r.workspaceId,
      ) ||
      pairs.has(r.dependentId + ':' + r.prerequisiteId)
    )
      reject();
    pairs.add(r.dependentId + ':' + r.prerequisiteId);
  }
  return proof;
}
