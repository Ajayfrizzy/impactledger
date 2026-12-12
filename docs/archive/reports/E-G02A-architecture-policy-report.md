# E-G02.A — Architecture and policy analysis report

Date: 2026-11-18. **LOCAL DOCUMENTATION PREPARED FOR INDEPENDENT REVIEW. ACTIVE ZERO-SPEND
ELIGIBILITY NOT ESTABLISHED; DEPLOYMENT/ACTIVATION BLOCKED.** No application control was implemented.

## Baseline and exact scope

Preflight verified local `develop` commit `5508b9ddef4a5fd2dd59f95c9ce9230b3039b1cc`, tree
`48c50cf247ff85fb1fda27fa5566d717da8a0de0`; working tree and index were clean. Created the requested
`docs/eg02a-zero-spend-activation-architecture` branch directly from it. Current HEAD/tree remain
the same; no commit or publication. AGENTS.md was read; no supplied persistent skill applies to
this architecture/documentation task. No subagents were used.

Exact three new/untracked maintained files:

1. `docs/architecture/E-G02A-zero-spend-activation-architecture.md`
2. `docs/plans/E-G02-zero-spend-activation.md`
3. `docs/reports/E-G02A-architecture-policy-report.md`

All existing tracked files remain byte-identical to HEAD, including executable files, tests,
manifest/runtime/app ID/scopes/schema/indexes, CI/verifier requirements, dependencies and lockfiles.
The staging index is empty. Local develop/staging/main and remote references were not modified.
No fetch or live repository/service operation was needed for this local document baseline.

## Finding and recommendation

[Architecture](../architecture/E-G02A-zero-spend-activation-architecture.md) distinguishes feature
disablement, per-request bounds and a zero-dollar platform outcome. Only the first two can be
locally tested in application code; neither establishes the third. The present recommendation is
continued non-deployment of this milestone, with a separately approved pure backend default-deny
control as defense in depth. No verified active architecture currently satisfies the owner's
absolute rule for this specific app/account. This conclusion is a bounded evidence assessment,
not a claim that no provider exemption could exist.

Existing installed versions must not be assumed stopped: the repository has historical staging
installation/validation records, including source-attribution limits. Current app/Space/account,
all deployed versions/sites, usage, entitlements and billing settings were not accessed. Avoiding
new deployment adds no new runtime usage from this work but cannot certify an existing bill.

Alternatives A–E cover no deployment, default-disabled backend gate, read-only mode, native flags
and a verified provider no-charge arrangement/constraint. The last remains a gate, not an invented
API. The conditional sandbox provision in the public evidence requires account/site applicability
proof and no additional cost; no qualifying site or resources are assumed or acquired.

The [plan](../plans/E-G02-zero-spend-activation.md) proposes 26 deterministic scenarios, all **NOT RUN**,
and separate labels for local-control evidence, platform-eligibility evidence and owner activation
authorization. E-G02.B was not begun. No policy recommendation is recorded as accepted owner direction.

## Source verification and evidence handling

Official Atlassian documentation was opened and checked on 2026-11-18. The architecture's EV-01–13
ledger links pricing, usage alerts/metrics, native flags overview/server API/environment separation,
Developer Space billing, platform limits, environments/versions, AppContext, compute guidance and
provider suspension, with displayed update dates where available. No unofficial discussion was
used to establish a capability or entitlement. Source summaries are limited and distinguish facts,
local findings, design inferences and missing account-specific evidence.

Pricing evidence is a dated snapshot, not a perpetual allowance promise. Monitoring examples
include older default-memory wording, while the actual manifest configures 256 MB. Billing wording
about Space aggregation and per-app allowances is recorded as an evidence-reconciliation item,
not silently converted into a larger entitlement. No guessed customer forecast is used.

Unsupported/incorrect URLs encountered while navigating official documentation were not used as
supporting sources; canonical linked pages supplied the ledger. Public web documentation review
was the only external research. No Developer Console, payment method, usage alert, flag, app
runtime or Jira state was viewed or changed, and no support ticket/email/message was sent.

## Repository inspection and resolver/resource reconciliation

Read the M2.4 architecture, plan and security policy, M2.4E assessment, E-G01.A amendment/plan,
E-G01.B implementation report, E-G01.C integrated verification report, M1.7 release process and
M2.0/M2.3B.15C release/gate records. Inspected actual manifest, src/index.js, observation registrations,
getText, decision/work-link/commitment/lifecycle/observation/export/impact service paths, Forge
repository adapters, validators/diagnostics and installed SDK AppContext declarations.

The architecture inventory contains each of the **27** actual registered resolver names exactly
once; its classes follow hidden downstream effects. In particular, legacy work-link completed replay
hydrates Jira, so a broad mutation-family replay exception would bypass a no-Jira shutdown. Decision
project association may also call Jira. Export is not an authored-only read. getText is a pure fixed
legacy response but still uses a function. The internal admin inventory remains unregistered.

Proposed BLOCKED denial happens without domain IO; candidate OBSERVE requires service-specific
completed-only classification, original authorization and no added probes/transactions. ACTIVE means
existing behavior only in explicitly admitted contexts, not any new mutation authority. A future
control would bind trusted getAppContext app/environment/installation identity and an owner-reviewed
artifact, not payload IDs or an environment-name fallback. No new environment setting or flag exists.

The accounting model covers allocated compute×duration, storage/read/write/log bytes, empty reads,
query materialization, UI repetition, evidence/impact/export fan-out, four B01 claims/eight record
writes, lifecycle recovery, historical receipts and all environments. Existing 9-read/7-key mutation,
14-call/600-row/3-child inventory, 256 KiB new envelopes and 512 KiB export limits are preserved.
No new aggregate monthly count or platform byte/financial guarantee is inferred from those bounds.

## Threat, failure and compatibility conclusions

Missing/invalid/stale configuration, unknown runtime scope, absent owner approval or budget evidence
must not grant ACTIVE. Proposed denial returns the existing error-envelope shape and retains the
literal getText compatibility exception. No new error/status resolver or paid observer is proposed.
Frontend hiding, a payment omission, a receipt reservation, stored usage counter or fallback flag
cannot grant activation. Failed/blocked requests should add no application denial logs/IO, while
platform compute/log residuals remain outside application control.

OBSERVE is explicitly an unresolved availability choice, not the affordability fallback. It may
preserve authored reads and valid completed historical receipts only if separately accepted and
implemented within existing budgets. It denies Jira-hydrated legacy replay/export/provider paths
instead of changing their responses. BLOCKED can temporarily deny domain reads without deleting
anything; owner/privacy approval must address that availability tradeoff.

In-flight atomic work may finish despite a concurrent external shutdown. Known denied boundaries
stop further claims/execute where possible; retain exact reservations and original intent on failure.
No compensation, expiry, erasure, reassignment, receipt completion or fake rollback. Reopening must
preserve actual parent freeze/version/status, consent, independent review, private ownership and
historical idempotency. A demand for instantaneous distributed stop is not satisfied by a code gate
or delayed flag; that deployment remains blocked rather than adding transaction schema casually.

No new proposed control changes existing M2.4 contracts in A. B's availability/control contract
needs independent approval first. Other architecture/security/test-matrix/release/index updates are
listed as later synchronization, not performed. Obtain separate scope approval before editing them.
No new fields, entities, indexes, paid resources, scopes, workers or external infrastructure are needed
for the proposed local gate; if B finds otherwise, stop for change control.

## Owner decisions and platform requirements

The ten-entry OD-01–10 register in the architecture is authoritative for this proposal:

| IDs               | Current disposition             | What must happen next                                                                                                           |
| ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| OD-01/03          | RECOMMENDED, not owner-approved | Independent review of non-deployment and exact pure backend admission contract before B                                         |
| OD-02/08          | BLOCKED                         | Exact app/Space/site/version/usage/entitlement evidence and provider no-charge constraint/coverage; no unsupported substitute   |
| OD-04/05/06/07/09 | UNRESOLVED                      | Owner/privacy availability choice, optional flags, in-flight boundary, operators/evidence lifetime and synchronization approval |
| OD-10             | BLOCKED                         | Independent release disposition across retained security/privacy/accessibility/platform/cost gates                              |

No no-charge guarantee or activation approval is claimed. A future platform assessment needs actual
scope, beneficiary, resource/environment/site coverage, term/expiry/change handling, current usage,
all installed versions and in-flight/rejected-call coverage. Evidence collection itself cannot
implicitly permit metered test invocations, billing changes or a paid sandbox/plan.

## Documentation verification actually performed

| Check / command                                                                                | Exit / outcome | Meaning                                                                              |
| ---------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------ |
| Git HEAD/tree/branch/status/index preflight                                                    | 0 / PASS       | Exact clean approved local baseline                                                  |
| Local documentation branch creation                                                            | 0              | No remote reference or protected branch change                                       |
| `./node_modules/.bin/prettier --write` on exactly the three new Markdown files                 | 0              | Local formatter; no package fetch, source formatter run or historical doc changes    |
| `./node_modules/.bin/prettier --check` on exactly those files                                  | 0 / PASS       | All new document formatting checked                                                  |
| Relative link/path/anchor, Markdown fence/table/heading and terminology consistency inspection | 0 / PASS       | Cross-document links/structure and declared control/scenario/register scopes agree   |
| Actual resolver names vs architecture table                                                    | 0 / PASS       | Exact27 names, no missing/duplicate/public inventory resolver                        |
| Proposed scenario/register ID checks                                                           | 0 / PASS       | EG02-01–26 specified NOT RUN; OD-01–10 present; original53 families remain unchanged |
| Exact changed-file scope and tracked-content comparison to HEAD, empty index                   | 0 / PASS       | Only three new docs; all executable/manifest/test/CI/dependency/lockfiles unchanged  |
| `git diff --check` plus untracked-document trailing-whitespace/newline check                   | 0 / PASS       | Includes all three untracked documents, not just tracked diff                        |

An initial resolver-extraction diagnostic regex excluded classes containing the word optional;
review confirmed the two rows were present, and the final exact-name/table check includes all27.
That was a verification-script matching issue, not a missing application resolver or source change.
No executable behavior changed: backend/frontend tests, builds, audits, Forge lint and live checks
were **not rerun** in A and are not newly claimed PASS. Prior C evidence remains historical:
903 backend and 113 frontend PASS; 48 LOCAL PASS/3 PARTIAL/1 AUDIT FAILURES/1 NOT RUN of the53
M2.4 families. Proposed E-G02 cases have no execution result.

## Preserved gates, exact non-actions and handoff

E-G01/M24-46 PARTIAL; ADR-07 raw/inbound completeness/retention/erasure unresolved; ADR-05/08/09/10
and E-G02 remain open. F10 PARTIAL and 17 frontend full-graph/five production high dependency
findings are retained, not re-audited or waived. M2.4E stays PARTIAL; historical60 scenarios remain
59 local PASS + F10 PARTIAL. No owner/privacy/security risk decision is inferred from documentation.

No executable/test/manifest/schema/index/dependency/lockfile/CI/runtime/permission change; no B
implementation, Git staging/commit/push/PR/merge, develop/staging/main update/promotion, deployment,
installation/upgrade/tunnel, live Forge/Jira storage/provider request, billing/Console/flag/usage-alert/
environment change, paid service/payment method/trial, erasure/cleanup/retention implementation,
external hosted infrastructure, worker, new app, support contact or live verification occurred.

Return these three documents for independent architecture review. The stopping condition is
unchanged: without verified zero-charge evidence, no remote activation is authorized or recommended.
