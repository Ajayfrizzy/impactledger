import { Buffer } from 'node:buffer';
import { DecisionError } from '../decisions/errors.mjs';
import { getText } from '../get-text.mjs';
import { evaluateAdmission } from './policy.mjs';
import { productionAdmitted, invokeHosted, operatorHosted } from './forge-admission.mjs';
import {
  currentScope,
  assertDependency,
  enterService,
  charge,
  metric,
  phase,
} from './request-scope.mjs';
import { RESOLVER_CLASSES, SERVICE_OPERATIONS } from './registry.mjs';

export const UNAVAILABLE_MESSAGE = 'ImpactLedger operations are temporarily unavailable.';
const capabilities = new WeakMap();
const deny = () => ({ ok: false, error: { code: 'INTERNAL_ERROR', message: UNAVAILABLE_MESSAGE } });

// Explicit backend test-construction capability, never read from an invocation or production
// configuration. No permissive fixture values live here. Copies/objects/callbacks cannot mint it.
function copyData(value, depth = 0) {
  if (depth > 8) throw new Error('Invalid admission data');
  if (
    value === undefined ||
    value === null ||
    ['string', 'number', 'boolean'].includes(typeof value)
  )
    return value;
  if (typeof value !== 'object') throw new Error('Invalid admission data');
  const array = Array.isArray(value);
  if (array && Object.getPrototypeOf(value) !== Array.prototype)
    throw new Error('Invalid admission data');
  if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw new Error('Invalid admission data');
  const keys = Reflect.ownKeys(value).filter((k) => !(array && k === 'length'));
  if (keys.length > 32 || (array && keys.length !== value.length))
    throw new Error('Invalid admission data');
  const copy = array ? [] : Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !Object.hasOwn(descriptor, 'value'))
      throw new Error('Invalid admission data');
    Object.defineProperty(copy, key, {
      value: copyData(descriptor.value, depth + 1),
      enumerable: true,
    });
  }
  return Object.freeze(copy);
}
export function createLocalTestAdmission(input) {
  const capability = Object.freeze({});
  try {
    if (
      !input ||
      typeof input !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
      Reflect.ownKeys(input).length !== 4
    )
      throw new Error('Invalid local fixture');
    for (const key of ['control', 'identity', 'buildIdentity', 'now'])
      if (!Object.hasOwn(Object.getOwnPropertyDescriptor(input, key) ?? {}, 'value'))
        throw new Error('Invalid local fixture');
    const { now } = input;
    if (typeof now !== 'function') throw new Error('Invalid clock');
    const snapshot = copyData({
      control: input.control,
      identity: input.identity,
      buildIdentity: input.buildIdentity,
    });
    capabilities.set(capability, () => evaluateAdmission({ ...snapshot, now: now() }));
  } catch {
    capabilities.set(capability, () => false);
  }
  return capability;
}
function admitted(capability, operation) {
  if (
    operation !== 'planDecisionDeletion' &&
    (!Object.hasOwn(RESOLVER_CLASSES, operation) || operation === 'getText')
  )
    return false;
  try {
    return capability === undefined
      ? productionAdmitted()
      : capabilities.get(capability)?.() === true;
  } catch {
    return false;
  }
}
// Per-construction facades preserve class private-field receivers and never mutate a shared
// repository/provider. Recheck before each service-to-dependency phase, including claims/execute.
export function protectDependencies(kind, admission, dependencies) {
  const operation = Object.values(SERVICE_OPERATIONS[kind] ?? {})[0];
  return dependencies.map(
    (target) =>
      target &&
      new Proxy(target, {
        get(object, key) {
          const value = Reflect.get(object, key, object);
          if (typeof value !== 'function') return value;
          return (...args) => {
            if (currentScope()) {
              const cap = assertDependency(kind);
              charge('phases');
              if (['prepareCreate', 'prepareMutation', 'prepare'].includes(key)) {
                const result = Reflect.apply(value, object, args);
                cap.dynamic?.adoptPlan(result, args[0]);
                return result;
              }
              return phase(() =>
                cap.check().then(async () => {
                  const type = {
                    requireBrowsePermission: 'projectKeys',
                    getVisibleWorkItem: 'jiraReferences',
                    listVisibleRelationships: 'jiraReferences',
                    jiraSource: 'jiraReferences',
                    query: 'graphSources',
                  }[key];
                  if (
                    type &&
                    !(key === 'requireBrowsePermission' && args[0] === undefined) &&
                    !(cap.dynamic
                      ? cap.dynamic.provider(type, key === 'query' ? args[1] : args[0])
                      : cap.scope.providers[type].includes(
                          key === 'query' ? args[1] : String(args[0]),
                        ))
                  )
                    throw new DecisionError('INTERNAL_ERROR', UNAVAILABLE_MESSAGE);
                  if (!type) return Reflect.apply(value, object, args);
                  try {
                    metric('providerPhases');
                    const result = await Reflect.apply(value, object, args);
                    cap.dynamic?.providerResult(key, result);
                    charge('business', Buffer.byteLength(JSON.stringify(result) ?? ''));
                    await cap.check();
                    return result;
                  } catch (error) {
                    // Jira's acknowledged hidden-or-missing response completes this read.
                    // Ambiguous provider failures still retain the lease for reconciliation.
                    if (!(
                      ['getVisibleWorkItem', 'listVisibleRelationships'].includes(key) &&
                      error instanceof DecisionError &&
                      error.code === 'WORK_ITEM_UNAVAILABLE'
                    ))
                      cap.uncertain = true;
                    throw error;
                  }
                }),
              )();
            }
            if (!operation || !admitted(admission, operation))
              throw new DecisionError('INTERNAL_ERROR', UNAVAILABLE_MESSAGE);
            return Reflect.apply(value, object, args);
          };
        },
      }),
  );
}

export function protectService(kind, service, admission) {
  const mapping = SERVICE_OPERATIONS[kind];
  return Object.fromEntries(
    Object.entries(service).map(([method, fn]) => [
      method,
      (...args) => {
        const operation = mapping && Object.hasOwn(mapping, method) ? mapping[method] : undefined;
        if (currentScope()) {
          if (!operation) return Promise.resolve(deny());
          return enterService(kind, operation, () => fn(...args), args[0]);
        }
        if (!operation || !admitted(admission, operation)) {
          if (kind === 'inventory')
            return Promise.reject(new DecisionError('INTERNAL_ERROR', UNAVAILABLE_MESSAGE));
          return Promise.resolve(deny());
        }
        return fn(...args);
      },
    ]),
  );
}
export function createAdmittedResolver(resolver, admission) {
  return {
    define(name, fn) {
      if (name === 'getText') {
        if (fn !== getText) throw new Error('The public diagnostic must remain pure.');
        resolver.define(name, getText);
      } else
        resolver.define(name, (...args) => {
          if (name === 'admissionOperator') return operatorHosted(args[0]);
          if (admission === undefined)
            return invokeHosted(name, args[0], (request) => fn(request, ...args.slice(1)));
          return admitted(admission, name) ? fn(...args) : deny();
        });
      return this;
    },
    getDefinitions() {
      const handler = resolver.getDefinitions();
      // Reject unclassified dispatch before SDK lookup as well as before registered callbacks.
      return (...args) => {
        const name = args[0]?.call?.functionKey;
        if (typeof name !== 'string' || !Object.hasOwn(RESOLVER_CLASSES, name))
          return Promise.resolve(deny());
        return handler(...args);
      };
    },
  };
}
