import { resourceCeilings, STAGING_NO_WRITER } from './staging-policy.mjs';
import { RESOLVER_CLASSES } from './registry.mjs';
import {
  exact,
  hex,
  utc,
  fail,
  bindingFor,
  integer,
  judgingWindowMillis,
} from './hosted-records.mjs';
import { validateResources } from './resource-window.mjs';
export function validateJudging(c) {
  const j = c.judging;
  exact(j, [
    'approved',
    'grantDigest',
    'validFrom',
    'validUntil',
    'initialization',
    'resourceBudget',
    'operationResources',
    ...(j.predecessor ? ['predecessor'] : []),
  ]);
  if (
    typeof j.approved !== 'boolean' ||
    !hex(j.grantDigest) ||
    !utc(j.validFrom) ||
    !utc(j.validUntil) ||
    j.validFrom < c.validFrom ||
    j.validUntil > c.validUntil ||
    j.validFrom >= j.validUntil ||
    Date.parse(j.validUntil) - Date.parse(j.validFrom) >
      judgingWindowMillis(Boolean(c.native) && c.identity.environmentType === 'PRODUCTION')
  )
    fail();
  const a = j.initialization;
  const fencedPredecessor = c.drain.kind === 'existing-fenced-predecessor';
  exact(a, [
    'kind',
    'binding',
    'release',
    'appVersion',
    'digest',
    'writerInventoryDigest',
    'expiresAt',
    ...(c.native
      ? ['baselineDigest']
      : fencedPredecessor
        ? ['fenceEvidenceDigest']
        : ['noPriorOrPendingWriters']),
  ]);
  if (
    !(c.native
      ? a.kind === 'native-clean-production' &&
        a.baselineDigest === c.native.baselineDigest &&
        a.writerInventoryDigest === c.native.baselineDigest &&
        a.digest === c.drain.digest &&
        a.expiresAt === c.drain.expiresAt
      : fencedPredecessor
        ? a.kind === c.drain.kind &&
          a.writerInventoryDigest === c.drain.inventoryDigest &&
          a.digest === c.drain.digest &&
          a.expiresAt === c.drain.expiresAt &&
          a.fenceEvidenceDigest === c.drain.sourceEvidenceDigest
        : ['existing-no-writer-capability', STAGING_NO_WRITER].includes(c.drain.kind)
          ? a.kind === c.drain.kind &&
            a.writerInventoryDigest === c.drain.inventoryDigest &&
            a.digest === c.drain.digest &&
            a.expiresAt === c.drain.expiresAt
          : ['new-installation', 'existing-drained'].includes(a.kind)) ||
    a.binding !== bindingFor(c.identity) ||
    a.release !== c.release ||
    a.appVersion !== c.identity.appVersion ||
    !hex(a.digest) ||
    !hex(a.writerInventoryDigest) ||
    !utc(a.expiresAt) ||
    (!c.native && !fencedPredecessor && a.noPriorOrPendingWriters !== true)
  )
    fail();
  validateResources(j.resourceBudget);
  const maximum = resourceCeilings(c);
  for (const [k, v] of Object.entries(j.resourceBudget)) if (v > maximum[k]) fail();
  for (const name of Object.keys(c.operations)) {
    const v = j.operationResources[name];
    if (RESOLVER_CLASSES[name]?.startsWith('mutation/') && v?.retainedBytes < v?.writeBytes) fail();
    if (
      !v ||
      v.sdkRequests < 16 ||
      v.readUnits < 16 ||
      v.writeUnits < 4 ||
      v.readBytes < 64000 ||
      v.writeBytes < 16000
    )
      fail();
    validateResources(v);
    if (
      !integer(v.sdkRequests, 2000) ||
      !integer(v.readUnits, 3500) ||
      !integer(v.writeUnits, 3000) ||
      v.readBytes > 16000000 ||
      v.writeBytes > 2000000 ||
      v.computeGBMillis < 16000 ||
      v.logBytes < 204800
    )
      fail();
  }
  if (j.predecessor) {
    const p = j.predecessor;
    exact(p, ['release', 'configurationDigest', 'authorityDigest', 'drainDigest', 'expiresAt']);
    if (
      ![p.release, p.configurationDigest, p.authorityDigest, p.drainDigest].every(hex) ||
      !utc(p.expiresAt)
    )
      fail();
  }
}
