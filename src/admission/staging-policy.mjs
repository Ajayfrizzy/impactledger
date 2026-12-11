import { bindingFor, hash } from './hosted-records.mjs';
export const STAGING_FINANCIAL_BASIS = 'owner-approved-staging-controlled-spend';

export function acceptsFinancialBasis(config) {
  const basis = config.financial.basis;
  if (config.native) return basis === 'owner-approved-controlled-spend';
  if (basis === 'owner-confirmed-zero-and-no-card') return true;
  return (
    basis === STAGING_FINANCIAL_BASIS &&
    config.identity.environmentType === 'STAGING' &&
    config.staging?.approved === true &&
    config.judging?.approved === false
  );
}

export function resourceCeilings(c) {
  const staging =
    !c.native && c.financial?.basis === STAGING_FINANCIAL_BASIS && acceptsFinancialBasis(c);
  return {
    sdkRequests: 100000,
    readUnits: staging ? 125000 : 100000,
    writeUnits: 100000,
    readBytes: staging ? 250000000 : 80000000,
    writeBytes: 80000000,
    computeGBMillis: 150000000,
    logBytes: 500000000,
    retainedBytes: 64000000,
  };
}
export const STAGING_NO_WRITER = 'reviewed-staging-no-writer';
export function stagingDrainDigest(c) {
  return hash([
    STAGING_NO_WRITER,
    bindingFor(c.identity),
    c.identity.appVersion,
    c.release,
    c.approvalDigest,
    c.drain.sourceEvidenceDigest,
    c.drain.inventoryDigest,
    c.drain.expiresAt,
  ]);
}
export function reviewedStagingPredecessor(c) {
  return (
    !c.native &&
    c.financial.basis === STAGING_FINANCIAL_BASIS &&
    acceptsFinancialBasis(c) &&
    !c.judging.predecessor &&
    c.judging.initialization?.kind === STAGING_NO_WRITER &&
    c.identity.appVersion === '3.3.0' &&
    bindingFor(c.identity) === 'a6e953f9b45fe6e6dc8345a6900c7e293e9f7829d3d27e66d54a9d2eda95c396' &&
    c.drain.sourceEvidenceDigest ===
      '805ac4922995f08d3fe16a12ee5bee1a8bc7f3df1a411727c90dab83c2763c5e' &&
    c.drain.inventoryDigest ===
      'b6373c665f35ba1865eee4827f688a14b6ac39ade57b12c8d2b6d29432597f82' &&
    c.drain.digest === stagingDrainDigest(c)
  );
}
