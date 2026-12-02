import {
  scenarioNames,
  fixtureActor,
  snapshot,
  type Scenario,
  reviewScripts,
  decisionScripts,
} from './scenarios';
export let scenario: Scenario = 'populated';
export let state = snapshot(scenario);
export let actor = 'fictional-owner';
let generation = 0;
const pending: Array<{ generation: number; release: () => void; reject: (e: Error) => void }> = [];
export const ledger: Array<{ name: string; payload: unknown }> = [];
export function reset(next: Scenario) {
  if (!scenarioNames.includes(next)) throw Error('Unsupported scenario');
  for (const item of pending.splice(0)) item.reject(Error('Harness session reset'));
  generation++;
  scenario = next;
  state = snapshot(next);
  actor = fixtureActor(next);
  ledger.length = 0;
  consumed.clear();
}
export async function deliver<T>(value: T, hold = false): Promise<T> {
  const copy = structuredClone(value);
  if (!hold) return Promise.resolve(copy);
  return new Promise((resolve, reject) =>
    pending.push({ generation, release: () => resolve(copy), reject }),
  );
}
export function release() {
  for (const item of pending.splice(0)) if (item.generation === generation) item.release();
}
export function context() {
  if (scenario === 'identity-failure')
    return Promise.reject(Error('Fictional identity unavailable'));
  return deliver({ accountId: actor });
}

// Exact fixture matching deliberately has no authorization, consent, lifecycle or receipt algorithm.
const consumed = new Set<string>();
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
};
export function scriptedMutation(name: string, payload: Record<string, unknown>) {
  const { clientRequestId, ...input } = payload;
  const step = [...reviewScripts, ...decisionScripts].find(
    (s) =>
      s.scenario === scenario &&
      s.operation === name &&
      s.actor === actor &&
      canonical(s.payload) === canonical(input) &&
      canonical(s.before) === canonical(state),
  );
  if (!step || consumed.has(step.id))
    throw Error('Unsupported harness contextual transition: no exact unconsumed scenario step.');
  // Bind the request once; no retries, historical receipts or ownership decisions are simulated.
  consumed.add(step.id);
  ledger.push({ name, payload: structuredClone({ ...input, clientRequestId }) });
  state = structuredClone(step.after);
  return structuredClone(step.response);
}
