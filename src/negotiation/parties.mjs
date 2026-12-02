import { PARTICIPANT_ENTITY } from '../commitments/schema.mjs';
import { participantId } from '../commitments/service.mjs';
import { committed } from '../commitments/storage-shapes.mjs';
import { requiredParticipants } from './participation.mjs';
import { fail, hash, manager } from '../cases/records.mjs';
import { guarded, ownership } from '../cases/repository.mjs';
import { FilterConditions as C } from '@forge/kvs';
export async function partiesFor({ current, parent, child, read, repository }) {
  if (!manager(parent, current.ownerAccountId)) fail('FORBIDDEN');
  const parties = new Map(),
    checks = [];
  const add = (actor, binding) => {
    if (!parties.has(actor)) parties.set(actor, { actor, bindings: [] });
    parties.get(actor).bindings.push(binding);
  };
  add(current.ownerAccountId, { role: 'manager', version: 0, generation: 0 });
  const required = requiredParticipants(current);
  if (!required.length) fail();
  for (const p of required) {
    if (
      p.state === 'withdrawn' ||
      p.state === 'declined' ||
      p.generation !== current.consentGeneration
    )
      fail();
    add(p.accountId, { role: 'affected', version: p.version, generation: p.generation });
  }
  if (child) {
    for (const role of ['assignee', ...(child.reviewerAccountId ? ['reviewer'] : [])]) {
      const account = child[`${role}AccountId`],
        key = participantId(child.id, account, role),
        raw = await read(() => repository.raw(PARTICIPANT_ENTITY, key)),
        p = { ...raw, id: key };
      if (
        !committed(p, 'participant') ||
        p.decisionId !== parent.id ||
        p.commitmentId !== child.id ||
        p.accountId !== account ||
        p.role !== role ||
        p.state !== 'accepted' ||
        p.consentCycle !== child[`${role}ConsentCycle`]
      )
        fail();
      add(account, { role, version: p.version, generation: p.consentCycle });
      checks.push(
        guarded(
          PARTICIPANT_ENTITY,
          key,
          undefined,
          ownership(p)
            .and('version', C.equalTo(p.version))
            .and('consentCycle', C.equalTo(p.consentCycle))
            .and('state', C.equalTo('accepted')),
        ),
      );
    }
  }
  return { parties: [...parties.values()].sort((a, b) => a.actor.localeCompare(b.actor)), checks };
}
export function sameParties(a, b) {
  if (hash(a) !== hash(b)) fail();
}
