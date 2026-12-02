import { RESOLVER_CLASSES } from './registry.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Buffer } from 'node:buffer';
import { fail } from './hosted-records.mjs';
const storage = new AsyncLocalStorage(),
  capabilities = new WeakSet();
export const currentScope = () => storage.getStore();
export function runRequest(capability, fn) {
  capabilities.add(capability);
  return storage.run({ capability, services: [] }, fn);
}
export function assertScope() {
  const s = currentScope();
  if (!s || !capabilities.has(s.capability) || s.capability.finished) fail();
  return s;
}
export function charge(kind, bytes = 0, operations = 1) {
  const { capability: c } = assertScope();
  c.meter[kind] = (c.meter[kind] ?? 0) + operations;
  c.meter.bytes += bytes;
  if (
    c.meter.bytes > c.limits.bytes ||
    c.meter.control + c.meter.business + c.meter.phases + c.meter.projection > c.limits.operations
  )
    fail();
}
export async function enterService(kind, operation, fn, request) {
  const s = assertScope(),
    c = s.capability,
    parent = s.services.at(-1);
  if (
    request?.context?.accountId !== c.identity.actor ||
    request?.context?.installationId !== c.identity.installationId
  )
    fail();
  assertRoot(request.payload);
  const root = s.services.length === 0 && operation === c.resolver;
  const composed =
    s.services.length === 1 &&
    c.resolver === 'actImpactCase' &&
    parent.operation === 'actImpactCase' &&
    parent.action === 'join' &&
    operation === 'createImpactProposal' &&
    request.payload?.kind === 'participation' &&
    request.payload?.decisionId === parent.decisionId;
  if (!root && !composed) fail();
  await c.check();
  if (c.sealed) fail();
  return storage.run(
    {
      ...s,
      services: [
        ...s.services,
        {
          kind,
          operation,
          action: request.payload?.action,
          decisionId: request.payload?.decisionId,
        },
      ],
    },
    fn,
  );
}

export function assertDependency(kind) {
  const s = assertScope();
  if (s.services.at(-1)?.kind !== kind) fail();
  return s.capability;
}
export function assertKey(entity, key, options) {
  const { capability: c } = assertScope();
  if (c.dynamic) {
    if (options?.write !== undefined) c.dynamic.beforeWrite(entity, key, options.write);
    else c.dynamic.beforeGet(entity, key);
    return;
  }
  if (!c.scope.keys[entity]?.includes(key)) fail();
}
export function assertRoot(payload) {
  const { capability: c } = assertScope();
  if (
    payload?.decisionId !== undefined &&
    !(c.dynamic
      ? c.dynamic.rootAllowed(payload.decisionId)
      : c.scope.roots.includes(payload.decisionId))
  )
    fail();
}
export function responseBytes(value) {
  charge('projection', Buffer.byteLength(JSON.stringify(value) ?? ''));
}

export function metric(field, n = 1) {
  const { capability: c } = assertScope();
  if (!Object.hasOwn(c.meter.detail, field)) fail();
  c.meter.detail[field] += n;
}

export function assertWrite() {
  const { capability: c } = assertScope();
  if (!RESOLVER_CLASSES[c.resolver]?.startsWith('mutation/')) fail();
  if (c.uncertain) fail();
}

// Count issued asynchronous work independently of whether its caller awaits the returned promise.
// An outer handler cannot free its lease while a protected continuation is still outstanding.
export function phase(fn) {
  return (...args) => {
    if (!currentScope()) return fn(...args);
    const { capability: c } = assertScope();
    if (c.sealed) fail();
    c.inFlight++;
    return Promise.resolve()
      .then(() => {
        if (c.sealed || c.finished) fail();
        return fn(...args);
      })
      .finally(() => {
        c.inFlight--;
      });
  };
}
