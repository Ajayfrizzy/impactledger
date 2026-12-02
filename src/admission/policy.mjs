// Pure structured-data evaluation. No SDK, environment variables, IO, logging or implicit defaults.
export const APP_ID = 'ari:cloud:ecosystem::app/4add4223-b8ce-4db0-a630-41e80e1a584f';
const uuid = (v) =>
  typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const text = (v) =>
  typeof v === 'string' && v.length > 0 && v.length <= 128 && /^[\x21-\x7e]+$/.test(v);
const types = ['DEVELOPMENT', 'STAGING', 'PRODUCTION'];
function shape(value, keys) {
  if (
    !value ||
    typeof value !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return false;
  const own = Reflect.ownKeys(value);
  return (
    own.length === keys.length &&
    own.every(
      (key) =>
        keys.includes(key) && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'),
    )
  );
}
const time = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString() === v;
export function evaluateAdmission(input) {
  try {
    if (!shape(input, ['control', 'identity', 'buildIdentity', 'now'])) return false;
    const { control: c, identity: i, buildIdentity, now } = input;
    if (
      !shape(c, [
        'schemaVersion',
        'mode',
        'appId',
        'environment',
        'buildId',
        'installationScope',
        'approval',
      ]) ||
      c.schemaVersion !== 1 ||
      c.mode !== 'ACTIVE' ||
      c.appId !== APP_ID
    )
      return false;
    if (
      !shape(i, ['appId', 'environmentId', 'environmentType', 'appVersion', 'installationId']) ||
      i.appId !== APP_ID ||
      !uuid(i.environmentId) ||
      !uuid(i.installationId) ||
      !types.includes(i.environmentType) ||
      !text(i.appVersion)
    )
      return false;
    if (
      !shape(c.environment, ['id', 'type']) ||
      !uuid(c.environment.id) ||
      !types.includes(c.environment.type) ||
      c.environment.id !== i.environmentId ||
      c.environment.type !== i.environmentType
    )
      return false;
    if (!text(c.buildId) || !text(buildIdentity) || c.buildId !== buildIdentity) return false;
    const scope = c.installationScope;
    if (
      !shape(scope, ['kind', 'ids']) ||
      scope.kind !== 'EXACT' ||
      !Array.isArray(scope.ids) ||
      Object.getPrototypeOf(scope.ids) !== Array.prototype ||
      scope.ids.length < 1 ||
      scope.ids.length > 32 ||
      Reflect.ownKeys(scope.ids).length !== scope.ids.length + 1 ||
      !Reflect.ownKeys(scope.ids).every(
        (key) =>
          key === 'length' ||
          (Object.hasOwn(Object.getOwnPropertyDescriptor(scope.ids, key), 'value') &&
            uuid(Object.getOwnPropertyDescriptor(scope.ids, key).value)),
      ) ||
      new Set(scope.ids).size !== scope.ids.length ||
      !scope.ids.includes(i.installationId)
    )
      return false;
    const a = c.approval;
    return (
      shape(a, ['scope', 'reference', 'evidenceReference', 'notBefore', 'expiresAt']) &&
      a.scope === 'LOCAL_TEST_ONLY' &&
      text(a.reference) &&
      text(a.evidenceReference) &&
      time(a.notBefore) &&
      time(a.expiresAt) &&
      time(now) &&
      a.notBefore < a.expiresAt &&
      a.notBefore <= now &&
      now < a.expiresAt
    );
  } catch {
    return false;
  }
}

// Project the actual installed SDK interface; never use request/payload context as activation data.
export function normalizeForgeContext(context) {
  try {
    const identity = {
      appId: `ari:cloud:ecosystem::app/${context.appAri.appId}`,
      environmentId: context.environmentAri.environmentId,
      environmentType: context.environmentType,
      appVersion: context.appVersion,
      installationId: context.installationAri.installationId,
    };
    if (
      identity.appId !== APP_ID ||
      !uuid(identity.environmentId) ||
      !uuid(identity.installationId) ||
      !types.includes(identity.environmentType) ||
      !text(identity.appVersion)
    )
      return undefined;
    return Object.freeze(identity);
  } catch {
    return undefined;
  }
}
