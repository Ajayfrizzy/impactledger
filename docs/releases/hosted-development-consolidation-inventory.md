# Hosted development consolidation inventory

This is the review inventory for the current uncommitted working tree, not a staging instruction. Historical private predecessor bindings and the obsolete development activation handoff are retained under ignored `.forge/`, outside this inventory. The public predecessor fixture is synthetic and its classification explicitly disabled. The recovery writer is an unregistered local tool outside the Forge application source; it has no runtime handler or manifest entry. Review the tool separately before any future use.

Implementation and verification paths:

- `eslint.config.mjs`; `scripts/stamp-admission-release.mjs`; `scripts/verify-release-config.mjs`.
- `src/admission/forge-admission.mjs`, `hosted-controller.mjs`, `hosted-records.mjs`, `judging-configuration.mjs`, `release-identity.mjs`, `development-predecessors.json`, and `partial-bootstrap-evidence.mjs`.
- `src/teamwork-graph/provider.mjs`.
- `static/hello-world/src/verification/VerificationClient.tsx`, `client.ts`, `client.test.tsx`, and `config.ts` (default presentation disabled).
- `tests/helpers/fake-storage.mjs`, `tests/hosted-verification-client.test.mjs`, `tests/admission-release-stamp.test.mjs`, `tests/development-predecessors.test.mjs`, `tests/fenced-predecessor.test.mjs`, `tests/hosted-storage-compatibility.test.mjs`, `tests/partial-bootstrap-evidence.test.mjs`, and `tests/partial-bootstrap-recovery.test.mjs`.
- `tools/private-recovery/partial-bootstrap-recovery.mjs` is a generic local recovery implementation, not the private runner or runtime evidence.

Evidence and documentation paths: `docs/reports/evidence/development-test/{frontend-audit.json,root-audit.json,release-input-inventory.json,maintenance-primitives-ledger.json}`; `docs/reports/hosted-development-3.2-closure.md`; `docs/reports/R-G02A-requirements-and-decision-register.md`; `docs/releases/R-G03C-release-gate-matrix.md`; `docs/releases/hosted-product-staging-and-judging-plan.md`; and `docs/security/hosted-staging-dependency-disposition.md`.

Before any approved commit, independently review every file and the complete diff, verify no private identifiers, receipts or runtime evidence are included, check the disabled defaults and release identity, and explicitly stage only reviewed paths. Compare the staged paths and binary diff against that review; do not use a broad add. Commit, push, deployment, activation and distribution each remain subject to the owner's separate authorization. The old consolidation allowlist and hash snapshot predate these changes and cannot be used as current approval.

The historical `docs/reports/evidence/R-G03C/maintenance-primitives-ledger.json` is preserved exactly as in HEAD and is not a proposed staging change. The development-test ledger is the locally generated synthetic fixture ledger, not a hosted primitive receipt. The obsolete enabled-development verifier has been retired; a future staging candidate requires its own exact, independently reviewed validation contract.
