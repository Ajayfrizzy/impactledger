# R-G00 evidence and decision matrix

## Provenance and status rules

As of 2026-11-19, local baseline `aa67a9fe49efb5acd4f548a1b1a32d6e82adbb0e`,
tree `1f9c96170746fd6ba59eb1e799db0f4ea5f29aee`; preflight clean develop and empty index.
No classification is newly marked PASS. [Architecture](../architecture/R-G00-release-gate-closure-architecture.md)
and [plan](../plans/R-G00-release-gate-closure-plan.md) are proposals only.

Sources: [M2.4 architecture](../architecture/M2.4-decision-follow-through.md),
[security](../security/M2.4-authorization-and-data-lifecycle.md),
[test matrix](../testing/M2.4-test-matrix.md),
[M2.4E report](M2.4E-implementation-report.md),
[E-G01A](../architecture/E-G01A-commitment-deletion-inventory.md),
[E-G01B](E-G01B-implementation-report.md), [E-G01C](E-G01C-integrated-verification-report.md),
[E-G02A](../architecture/E-G02A-zero-spend-activation-architecture.md),
[E-G02B](E-G02B-local-admission-implementation-report.md).
Older M2.4E descriptions of missing inventory/default-deny are historical: B/C added bounded
inventory and E-G02B added denial, but neither closed global completeness or financial assurance.

## Full gate traceability

| Item                    | Retained status             | Existing evidence/source                                                                        | Missing evidence                                                                                    | Proposed resolution and exact acceptance                                                                                               | Dependency/change/owner                                     | Local closure and stop condition                                            |
| ----------------------- | --------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| ADR-05 / M24-53         | UNRESOLVED / PARTIAL        | M2.4 architecture and M2.4E report; v2 compatibility/disclosure locally verified                | Versioned follow-through export and privacy acceptance                                              | Approve separate schema, categories, auth/redaction and bounded completeness; v2 identical; owner/privacy approval                     | R-G02; new export contract proposed                         | No; privacy/product evidence; stop on hidden omission                       |
| ADR-07                  | UNRESOLVED                  | E-G01A policy; B/C bounded non-destructive inventory verified locally                           | Retention, erasure, holds, administrator proof, recovery and completeness                           | Approve policy then prove all writer/backfill/race/idempotency coverage; never infer erasure from UI cancellation                      | R-G02; policy/schema changes separately reviewed            | No; privacy/legal/provider; stop without lawful approved policy             |
| ADR-08                  | UNRESOLVED                  | B01 SDK/local transaction tests, Forge lint and E-G01C models                                   | Installed schema/index readiness, tenancy, conditions, lag, lost acknowledgements, real permissions | Authorized no-charge platform protocol with raw evidence for each assumption                                                           | R-G03; preserve supported SDK contracts                     | No; provider/platform required; stop if cost eligibility unknown            |
| ADR-09 / E-G02 / M24-48 | UNRESOLVED / PARTIAL        | E-G02B local BLOCKED and service boundary coverage; 1,020 backend/113 frontend historical tests | App-specific financial entitlement and installed-version inventory                                  | Written coverage of every meter/environment/residual invocation; exact evidence lifetime and shutdown acceptance                       | R-G03; no activation path authorized                        | No; owner/provider financial evidence; remain BLOCKED                       |
| ADR-10 / M24-47         | UNRESOLVED / AUDIT FAILURES | Fresh five frontend highs each graph; automated semantic tests                                  | Remediation/risk review and actual AT/host evidence                                                 | Independent security disposition plus manual procedures with failures resolved or explicitly dispositioned                             | R-G01 then R-G03; dependency changes need approval          | Partly; manual/platform essential; stop on unresolved release-blocking risk |
| E-G01 / M24-46          | PARTIAL                     | E-G01B/C: four added/five legacy categories, bounds and failure tests                           | Raw unindexed reservations and inbound completeness                                                 | Prove supported inventory including historical data and all writers; safeToDelete stays false until separately approved erasure design | R-G02 then R-G03; possible registry/index/backfill proposal | No; provider/admin/privacy required; stop on truncation or unknown coverage |
| F10 / M24-42            | PARTIAL / NOT RUN           | M2.3B.16 59 local PASS + F10 PARTIAL; JSDOM only                                                | Physical keyboard, AT, contrast, zoom and embedded behavior                                         | Execute architecture procedures with versioned transcripts and independent accessibility review                                        | R-G01 local; R-G03 embedded                                 | No automated closure; manual essential; stop on traps/inaccessible actions  |

M2.4E accounting remains 48 LOCAL PASS, three PARTIAL (46/48/53), one AUDIT FAILURES (47),
one NOT RUN (42), total 53. No reassignment of IDs or statuses. M24-53 additionally requires
owner/privacy acceptance of portability disclosure and integrated release gates, not just an export
snapshot. Existing 20 EG01-46 mappings and EG02-01–26 remain scoped to their source reports;
OBSERVE cases 10–14 and native flag case 22 are not executed implementations. Local admission
assertions cannot close provider eligibility case 23. Optional M2.3B.16 checkpoint E remains skipped
without live validation. F10 stays PARTIAL.

## Owner decision register

The A register retains its historical classifications; B implementation approval supplies only the
narrow OD-03 local-control direction. No other owner approval is inferred.

| ID    | Current disposition           | Scope/missing decision                                                                         | Acceptance/evidence required                                                                                             | Checkpoint  |
| ----- | ----------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------- |
| OD-01 | RECOMMENDED                   | Continue non-deployment                                                                        | Owner reaffirms safeguard; no activation inferred                                                                        | R-G03       |
| OD-02 | BLOCKED                       | No-charge eligibility                                                                          | Provider exact exemption/cap coverage and owner financial review                                                         | R-G03       |
| OD-03 | LOCAL IMPLEMENTATION REVIEWED | Default-BLOCKED control implemented in E-G02B; original A recommendation retained historically | Independent boundary compatibility evidence preserved; not financial closure                                             | R-G01/R-G03 |
| OD-04 | UNRESOLVED                    | OBSERVE availability                                                                           | Owner/privacy choose domain blackout versus authorized reads; separate architecture approval before implementation       | R-G02       |
| OD-05 | UNRESOLVED                    | Optional flags veto                                                                            | Owner/security decide omit or separately approve native dependency/config; never source of authority                     | R-G03       |
| OD-06 | UNRESOLVED                    | Prospective shutdown only                                                                      | Owner/security accept in-flight boundary under verified no-charge coverage                                               | R-G03       |
| OD-07 | UNRESOLVED                    | Operator authority and evidence lifetime                                                       | Owner name accountable roles, escalation, revalidation and resume review; no role assignment here                        | R-G03       |
| OD-08 | BLOCKED                       | Installation/Space/usage unknown                                                               | Dated owner read-only inventory and provider review covering old versions and residual usage                             | R-G03       |
| OD-09 | UNRESOLVED                    | Authoritative document synchronization                                                         | Independent approved change control reconciles old A proposals with B implementation without retroactive policy approval | R-G04       |
| OD-10 | BLOCKED                       | Release readiness                                                                              | Explicit disposition of every ADR/scenario/audit/manual/financial gate                                                   | R-G04       |

For every OD: owner disposition is essential; local tests alone cannot supply policy authority.
Stop if the named evidence or separate change approval is absent. OD-01 preserves a safeguard,
not release completion; OD-03 requires no new schema. OD-04/05/06/07/09 may require separately
approved architecture/configuration changes; OD-02/08/10 cannot be waived by a code change.

## Fresh dependency evidence

Executed read-only `npm audit --json` and `npm audit --omit=dev --json` at root and with
`--prefix static/hello-world`. Root full/production: zero findings (exit 0). Frontend full/production:
five high package findings each (exit 1); no network error in captured JSON. Raw temporary evidence
`/tmp/rg00-{root,front}-{full,prod}.json`; no package/lock changes. Counts are registry observations,
not proof of remediation. Installed lock graph:

| Package                        | Installed version      | Affected dependency path                                |
| ------------------------------ | ---------------------- | ------------------------------------------------------- |
| @forge/bridge                  | 7.2.1                  | frontend direct → adf-schema                            |
| @atlaskit/adf-schema           | 56.7.3                 | bridge → schema → editor-prosemirror / schema-generator |
| @atlaskit/adf-schema-generator | 4.0.4                  | schema → generator → editor-prosemirror                 |
| @atlaskit/editor-prosemirror   | 8.0.3 and nested 9.0.0 | both editor paths → prosemirror-view                    |
| prosemirror-view               | 1.41.5                 | vulnerable paste-handler leaf (<1.42.3)                 |

- `@atlaskit/adf-schema`: audit affected range `>=26.4.1`; upstream fix and compatibility assessment required.
- `@atlaskit/adf-schema-generator`: audit affected range `>=1.7.5`; upstream fix and compatibility assessment required.
- `@atlaskit/editor-prosemirror`: audit affected range `*`; upstream fix and compatibility assessment required.
- `@forge/bridge`: audit affected range `5.6.1-next.0 - 5.7.0-next.9-experimental-04e7c02 || >=5.8.1-next.0`; upstream fix and compatibility assessment required.
- `prosemirror-view`: audit affected range `<1.42.3`; upstream fix and compatibility assessment required.

One underlying current advisory propagates through five package nodes. The suggested bridge 5.8.0
major downgrade is not accepted. See architecture for patched leaf candidate and reachability limits.
Historical 17 full-graph highs remain separately recorded in E-G01C/E-G02B: the five above plus
@typescript-eslint/eslint-plugin, parser, type-utils, typescript-estree, utils (all in that namespace),
@vitejs/plugin-react, fdir, picomatch, tinyglobby, typescript-eslint, vite and vitest.
Historical GHSA-fc5q-39xc-vjpf is not proven remediated merely because current registry output omits
those twelve tooling nodes. No suppression, override or dependency installation performed.

## Platform evidence provenance and unresolved collection

Official public documentation consulted on 2026-11-19:
[pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/),
[limits](https://developer.atlassian.com/platform/forge/platform-quotas-and-limits/),
[CES transactions](https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/),
[storage visibility](https://developer.atlassian.com/platform/forge/view-app-storage/).
Pricing is generic eligibility information, not app-specific billing evidence. Transaction docs
provide conditional atomic semantics, not execution evidence for installed SDK/schema/tenancy.
Console storage visibility does not establish raw Custom Entity inventory completeness. No account
login or live endpoint used. Owner checklist and financial stop conditions are in architecture.

## R-G00 verification record

Only the three named R-G00 Markdown documents are deliverables. No runtime suite was executed:
1,020 backend/113 frontend passes are retained historical B evidence. Documentation checks are
recorded at handoff. No commit/push/PR, live Forge/Jira, billing, erasure or activation occurred.
Final release remains BLOCKED pending policy, manual, provider and security evidence.
