# R-G02.A requirements and decision register

2026-11-28, Africa/Lagos. Requirements/research/architecture only, ready for independent review.
Approved commit `1f509e291f12a341d67b5fc0317059399a91ea3e` and tree
`146a8d03ea69b1fb9e6638e598f081fa09043fcc` match develop. Existing uncommitted artifacts preserved.

Deliverables: [architecture](../architecture/R-G02A-portability-and-data-lifecycle.md),
[privacy policy](../security/R-G02A-privacy-and-lifecycle-policy.md),
[implementation plan](../plans/R-G02-implementation-plan.md). No implementation authorized.

## Accessibility sequencing amendment

Owner-supplied observations supplement, but do not rewrite, the historical
[R-G01.K preparation report](R-G01K-human-accessibility-evidence.md), whose all-not-executed
statement describes its earlier handoff. Preserve the original evidence and missing metadata.

| Observation         | Preserved owner report; limited scope                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K-H01               | Forward/reverse keyboard navigation, visible focus, no observed trap                                                                                     |
| K-H02               | Enter, Space, Escape and focus restoration in review scenario                                                                                            |
| K-H03               | Creation cancellation in populated and empty scenarios                                                                                                   |
| K-H04               | Edit cancellation in draft-edit and proposed-edit                                                                                                        |
| K-H05               | Successful exact edits, version2, audit event and success-status focus; refresh reset is fictional fixture behavior, not production persistence evidence |
| K-H06               | Validation errors, retained input, keyboard accessibility and cancellation                                                                               |
| K-H07 through K-H20 | Each deferred/not executed until final system verification                                                                                               |

No additional subcase completion is inferred. Incomplete subcases remain incomplete; absent session
date/operator/browser/AT/viewport metadata remains absent. These are supplied observations, not new
agent execution or comprehensive PASS. R-G01 incomplete; F10 PARTIAL, M24-42 NOT RUN. No gate waived.

## Decisions for approval

All entries below remain proposals/unresolved; no existing ADR/RP/OD disposition is overwritten.

| ID      | Recommendation / alternatives                                                                                       | Decision authority and dependency                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| G02-D01 | Separate bounded follow-through v1; preserve v2 byte/output behavior; snapshots deferred                            | Owner/privacy/security; ADR-05 / M24-53 unresolved                        |
| G02-D02 | Owner/creator bulk export; subject-access separate; do not broaden raw receipt access                               | Owner/privacy/security; CR-03 preserved                                   |
| G02-D03 | Approve measured call/row/byte allocation before implementation; observed-only completeness                         | Engineering/security; platform limits must be reverified before execution |
| G02-D04 | Select per-category retention, holds, subject-request and audit-minimization rules; no duration selected            | Owner/privacy/legal; ADR-07 / RP-04/05/08/09 remain open                  |
| G02-D05 | Preserve reservations/receipts; evaluate registry/provider inventory with complete source and writer/backfill proof | Security/platform/owner; RP-06/07 preserved, RP-14 blocked                |
| G02-D06 | Recovery without automatic takeover; assess trusted administrator alternatives and unavailable managers             | Owner/security/privacy; RP-10 unresolved/blocked                          |
| G02-D07 | Keep OD-04 OBSERVE deferred; compare denial, separately designed read allowlist, approved request-handling process  | Owner/security/privacy/financial; production BLOCKED                      |
| G02-D08 | Defer comprehensive remaining human checks to final verification, preserving supplied observations and gaps         | Owner sequencing direction only; no accessibility/security waiver         |

## Requirements traceability and limits

Export scope/privacy/limits/errors/download assessment and category coverage are in architecture;
retention/subject access/erasure/holds/freeze/replay/reservations/recovery are in policy;
raw/inbound/historical/participant/receipt discovery alternatives and prospective contracts are in
architecture; implementation dependencies, acceptance and schema change stops are in plan.
No global completeness, lawful erasure readiness or supported provider raw inventory is claimed.
No new provider capability or legal assertion is relied upon: this is a local source-based proposal;
current official platform limits/pricing and legal applicability must be independently verified at
the relevant approval checkpoint. ADR-05/07/08/09/10, E-G01/M24-46, E-G02/M24-48 and platform/security
release gates retain their existing unresolved/partial dispositions.

## Verification scope

Targeted Prettier, relative-link and whitespace checks apply to these four new files. Root
format:check is run separately; no full regression, dependency audit, Forge operation or accessibility
server work is needed for this documentation-only checkpoint. Historical tests remain historical.
No manifest/schema/index/dependency/lockfile/source changes; no commit/push/PR/merge, deployment,
installation, activation, live Jira operation or spending. Stop for independent review and owner
approval before implementation.

## R-G02.C implementation addendum

Owner accepted independent B review for progression with final-parent-read ordering, canonical
comparison and actual query/direct-read accounting refinements. Separate bounded authored export,
owner/creator access, zero Jira/receipt discovery and planned 28th resolver are approved and locally
implemented. Historical A proposals above retain their provenance; they are not blanket privacy,
legal, retention, erasure, inventory or platform approval. See
[R-G02.C report](R-G02C-implementation-report.md). Production remains BLOCKED; OD-04 OBSERVE deferred;
F10 PARTIAL and M24-42 NOT RUN. No new human accessibility execution.

## Hosted development reconciliation — 4 December 2026

The owner accepted the bounded 3.2.0 development exercise and its CLOSED final state. See [the scoped hosted closure](hosted-development-3.2-closure.md). This establishes selected genuine integration and multi-account functional evidence, not independent human acceptance or full-product staging. F10 remains PARTIAL; M24-42 remains NOT RUN; production remains BLOCKED. The development dependency exception has ended.
