// Explicit, isolated, deterministic test values only. Application source never imports this module.
import { createLocalTestAdmission } from '../../src/admission/boundary.mjs';
import { APP_ID } from '../../src/admission/policy.mjs';
export function admissionFixture() {
  const identity = {
    appId: APP_ID,
    environmentId: '11111111-1111-4111-8111-111111111111',
    environmentType: 'DEVELOPMENT',
    appVersion: '1.0.0',
    installationId: '22222222-2222-4222-8222-222222222222',
  };
  const buildIdentity = 'eg02b-local-fixture';
  const now = () => '2026-11-19T12:00:00.000Z';
  const control = {
    schemaVersion: 1,
    mode: 'ACTIVE',
    appId: APP_ID,
    environment: { id: identity.environmentId, type: identity.environmentType },
    buildId: buildIdentity,
    installationScope: { kind: 'EXACT', ids: [identity.installationId] },
    approval: {
      scope: 'LOCAL_TEST_ONLY',
      reference: 'local-owner-fixture',
      evidenceReference: 'not-platform-evidence',
      notBefore: '2026-11-19T11:00:00.000Z',
      expiresAt: '2026-11-19T13:00:00.000Z',
    },
  };
  return { control, identity, buildIdentity, now };
}
export function localAdmission() {
  return createLocalTestAdmission(admissionFixture());
}
