# E-G02 — Zero-spend activation checkpoints

Date: 2026-11-18. **A documentation only is authorized. B is proposed and NOT RUN. No remote
activation, environment/flag change, billing operation or deployment is authorized.**

Baseline commit `5508b9ddef4a5fd2dd59f95c9ce9230b3039b1cc`, tree
`48c50cf247ff85fb1fda27fa5566d717da8a0de0`; documentation branch
`docs/eg02a-zero-spend-activation-architecture`. Authoritative proposal and OD-01–10 owner register:
[E-G02.A architecture](../architecture/E-G02A-zero-spend-activation-architecture.md).
Evidence and exact scope: [A report](../reports/E-G02A-architecture-policy-report.md).

## Checkpoint boundaries

| Checkpoint | Proposed work / prerequisites | Acceptance and stop |
| --- | --- | --- |
| E-G02.A | Verify clean baseline; inspect runtime/service/repository/release contracts; research official sources; compare controls and model consumption | Three documentation files only. Formatting/links/anchors/consistency/scope/whitespace pass; source unchanged. Record no proven active zero-dollar architecture. Stop for independent architecture review; do not implement B. |
| E-G02.B (separate authorization required) | After A review and OD-03 disposition, implement a pure default-BLOCKED admission policy and exact resolver/service coverage, tests with explicit local ACTIVE fixtures; no remote activation | All proposed local denial/compatibility/resource cases executed. No new schema, indexes, scopes, dependency, service, workers or budget increase. Preserve envelopes, getText literal, lifecycle/ownership/auth/freeze/replay. Stop if approved contract cannot fit existing ceilings. No deploy/flag/billing change; no financial guarantee from passing tests. |
| Future platform/activation decision (not a new authorized implementation checkpoint) | Owner/platform/billing evidence for OD-02/06/07/08, independent B review, all release/availability/privacy gates | Exact no-charge coverage and all current usage/deployed versions established before any remote activity. If unsupported or unknown, remain BLOCKED. No testing by incurring an overage; no sandbox creation/purchase, payment method, scope change or license trial. Any permissible read-only Console inspection still requires separate instruction. |

A does not close ADR-09 or E-G02. B may verify local behavior while deployment remains blocked; if the
owner requires B to prove a zero-dollar bill using application code alone, B cannot be accepted on
that basis. No forecast, counter, alert, feature flag or absent payment method substitutes for the
provider evidence gate described in the architecture.

## Required design acceptance before B

Approve OD-03's precise local control shape, trusted getAppContext binding, denial message using
existing error schema, getText compatibility exception, expiry/provenance and unknown-context behavior.
Specify source/build ledger binding without a self-referential hash or client authority. The artifact
is reviewed code/configuration in an eventual release, not an arbitrary environment toggle. Existing
backend @forge/api supplies context; no new package is needed for the recommended pure evaluator.

Resolve OD-04 explicitly before adding OBSERVE. Initially prefer BLOCKED in production-oriented code
and ACTIVE in deterministic test injection only, with no rollout authority. An implementation cannot
assume all methods named mutation are non-read-only: completed receipt replay is a branch, whereas
reserved recovery is a command. If OBSERVE is approved, reuse existing lookups and auth/equivalence
checks within each service's ceilings; legacy Jira-hydrated replay remains denied. Export v2 cannot
be changed into a no-Jira export to fit a shutdown mode.

Do not silently narrow installed-data access or alter legal/customer availability commitments.
Document that BLOCKED denies authored reads/history too, while retaining storage byte-for-byte.
The owner/privacy reviewer must accept that tradeoff; no purported emergency authorizes erasure,
manager impersonation, consent restoration, recovery rebasing or forceful rollback.

Optional native flags require OD-05 and separate dependency/configuration approval; they are excluded
from the recommended initial B. The architecture's EV ledger describes supporting public APIs only,
not permission to install packages or create flags. Do not add polling workers to monitor billing.

## Proposed deterministic local scenarios

All cases below are **NOT RUN** in A. New IDs EG02-01–26 supplement, never replace, the original
53 M2.4 families and 20 EG01-46 subcases. These are acceptance specifications, not new executable tests.
Local fakes can prove admission/side-effect behavior, not billing enforcement or real flag propagation.

| ID | B test stimulus / seam | Explicit expected result |
| --- | --- | --- |
| EG02-01 | Enumerate actual27 registrations, observation helper registrations, service entry points, getText and internal planner | Exhaustive class map; unknown/new name defaults deny; no newly exposed admin/activation resolver. Registry drift fails tests, not silent ACTIVE. |
| EG02-02 | Missing control, unknown schema/mode/key, mixed build, malformed shape | BLOCKED before domain IO; no per-denial KVS/Jira/log write. No initialization of optional flag source. |
| EG02-03 | Valid reviewed BLOCKED control with every domain operation and malformed payloads | Stable existing error-envelope shape, no success/absence result; zero storage/provider/transaction/claim calls; cheap validation cannot echo payload. |
| EG02-04 | getText in every mode, missing authentication and malformed unrelated data | Exact existing fixed non-sensitive literal, zero domain IO; no added activation/entitlement/status data; no claim that function compute is free. |
| EG02-05 | Trusted runtime app/environment ID/type/version mismatch, unknown/custom/missing context | Fail BLOCKED; never infer development or accept browser environment/tenant/role/payment/approval selectors. Existing local namespace fallback is not an activation identity. |
| EG02-06 | Approval/evidence/build reference absent, wrong scope, deadline expired; deterministic clock boundary | BLOCKED unless exact approved scope/time; no re-enable on current usage/month reset. A string is not proof of provider entitlement; external release review remains mandatory. |
| EG02-07 | Invoke service directly instead of resolver wrapper, omit local test policy | Same pure denial before IO; test seam cannot become production ACTIVE default. No repository read permits a bypass. |
| EG02-08 | ACTIVE under explicit local trusted fixture; all existing valid/invalid payloads | Existing auth/error precedence and public envelopes/results unchanged; no added storage/Jira/transaction keys, no budget increase. No simulated ACTIVE test is a runtime activation approval. |
| EG02-09 | Repeated UI calls, parallel tabs, explicit refresh/pagination while BLOCKED | Every domain request denied with zero domain IO; no automatic retry/poll or counter write; compute/invocation count remains outside zero-dollar proof. |
| EG02-10 | OBSERVE authored reads/progress (only if approved) | Existing identity/read authorization, committed-only projection, cursors and page/byte ceilings; zero writes/Jira. No bulk export or complete-inventory inference. |
| EG02-11 | OBSERVE new mutations and absent receipts (only if approved) | No claim/reservation/audit/transaction/receipt completion after bounded classification. Public input cannot choose the replay path. |
| EG02-12 | Completed equivalent decision/commitment receipt, reassignment/archive/freeze | Original authorized historical read, immutable redacted snapshot, no duplicate event/version; preserve each service's own access rules and existing read ceiling. BLOCKED still denies this domain lookup. |
| EG02-13 | Reserved, foreign, malformed, missing or conflicting receipt during OBSERVE | Cannot resume or disclose private record; no fabricated completion/claim takeover. Existing identity/equivalence/freeze/version failures preserved where admitted classification applies. |
| EG02-14 | Legacy work-link completed replay, link list/get, evidence, impact and export while OBSERVE | Deny every Jira-dependent path, including hidden hydration; no fake cached evidence/no-Jira v2 alteration. Existing asUser/403–404 privacy tests still pass in ACTIVE. |
| EG02-15 | Shutdown before first claim; after receipt/each actual-key claim before execute | Stop at known denied boundary without overwriting/deleting existing claims. Original token/fingerprint/receipt ownership survives interruption; no timers or cleanup. |
| EG02-16 | Shutdown immediately before/after conditional execute, lost acknowledgement | Preserve atomic publication if already submitted/committed; no compensating erasure or false rollback. Later explicit allowed historical replay only; cannot promise instantaneous distributed shutdown. |
| EG02-17 | Parent deletion wins vs child wins; cancellation/re-request; old consent cycle | Original parent status/version/freeze and participant cycle guards remain. No re-enable/OBSERVE policy can revive stale reserved work or authorize self-review. |
| EG02-18 | Storage/provider exception and giant/private canaries in control/request/error | Stable safe failure, no tokens/account/provider text in denied responses/logs; unexpected active errors retain existing diagnostics allowlist. No success fallback. |
| EG02-19 | Two local installation stores with equal keys/requests and forged selectors | No cross-store data or receipt recovery; control allowlist cannot choose storage namespace; live Forge isolation remains an external gate. |
| EG02-20 | Instrument claims, reads, transaction keys, queries, Jira hydration and full UTF-8 envelopes | Existing B/C/D/export/inventory bounds unchanged; denied gate adds zero IO; no hidden flag/config read charged outside the stated budget. |
| EG02-21 | Burst/error/log storm and exhausted/missing usage evidence | No per-denial app log, billing query, worker, paid metric or counter entity; record invocation/platform logging residual explicitly; do not assert a monthly cap. |
| EG02-22 | Old/stale true flag, missing flag/error/unknown environment, configuration refresh race (optional D only after approval) | Static default-deny cannot be overridden; false/unknown veto; stale true never proves zero-charge eligibility. Locally injected behavior is not a live propagation test. No package installed just to run this specification. |
| EG02-23 | Already-over-limit vs near-limit/missing delayed Console totals, month rollover | No live test needed: feed synthetic evidence states; remain blocked without provider proof, never waive past charges or auto-enable on date/alert. No arbitrary percentage declared safe. |
| EG02-24 | Retained completed/reserved/legacy records, interrupted operation, unavailable installation | Byte-identical data through denial/resumption fixtures; no expiry, erasure, account/admin transfer, reinstall recovery promise or destructive rollback. Actual uninstall NOT RUN. |
| EG02-25 | Full legacy/M2.4/E-G01 regressions, export snapshots, exact manifest/source/CI requirements | Preserve27 resolvers, app ID/runtime/scopes/8entities/14indexes/25–12–13–14 counts, export v2, original53 families and EG01-46 IDs. Audits/F10 unresolved, no weakened assertions/verifiers. |
| EG02-26 | Source/release provenance and unsupported hard-cap assumptions | Default artifact is BLOCKED; exact source/build ledger and owner/platform evidence gate required for rollout. Reject hypothetical spending API or entitlement inferred from license/card/tenant name. Local tests cannot mark the provider gate PASS. |

## B verification and bounded acceptance

After separate authorization, record exact base/head/tree and approved changed-file inventory. Run
existing root format/check/lint/all backend tests, frontend lint/typecheck/all tests/build, strict
release configuration/manifest/schema/resolver/asset checks, Forge lint from the recorded app root,
full and omit-dev dependency audits for both package boundaries, whitespace/scope checks and the new
local cases. Do not change CI requirements, limits or security assertions. Native flag changes are
not assumed compatible merely because the official API exists.

Record actual exits and counts, explicit mutation/read/byte instrumentation, disabled-path resource
costs and each scenario's executed/not-run scope. Retain audit nonzero exits. A further deployment
still requires explicit instructions, provider eligibility proof and independent source/release
review. No live API, billing or overage experiment is an acceptance shortcut.

Acceptance labels must separate:

- **LOCAL CONTROL VERIFIED:** executed denial/auth/compatibility/budget assertions only.
- **PLATFORM ELIGIBILITY VERIFIED:** exact provider coverage and owner evidence, separately reviewed;
  cannot be obtained from local mocks or simply attaching a usage screenshot.
- **ACTIVATION AUTHORIZED:** a distinct exact source/environment/site/operation instruction after
  financial, privacy, security, accessibility, recovery and schema gates; never implicit from Git.

## Required external evidence and decision owners

Owner/platform/billing reviewers must provide an app/Space/transaction-account and deployed-version
inventory, usage coverage across all environments/installations, allowance/exemption attribution,
remaining billing uncertainty, terms and validity, provider-enforced stopping/exemption behavior and
in-flight/rejected-call coverage. If relying on a linked-sandbox exemption, verify the actual site
relationship, eligibility and absence of additional cost without creating/purchasing resources.
A named development environment or missing payment method is insufficient. No evidence is collected
by live Console or Forge access during A.

Owner/security/privacy must disposition OD-04 availability and OD-06 shutdown boundary, OD-07
operators/review lifetime and OD-09 document synchronization. No named individual, new role/scope,
billing permission, retention period or monitoring subscription is chosen by this document.
Existing source/release policies still require reviewed develop→staging→main promotion separately
from any deployment; preserve the source/deployment evidence ledger and schema-compatible rollback.

## Required future document synchronization, not performed

After design approval, obtain explicit scope for M2.4 architecture ADR-09, M2.4 security shutdown/
replay availability, implementation plan and test matrix additions, and release policy entitlement/
source/version records. The ten-entry ADR register is not modified here. Keep the approved B01,
consent, cancellation, lifecycle and transaction contracts intact; if any must change, stop for
separate change control rather than treating E-G02 as authority.

## Preserved gates and stop

E-G01/M24-46 remain PARTIAL; ADR-07 raw/inbound completeness, retention and erasure remain unresolved.
ADR-05/08/09/10 and E-G02 activation remain open; F10 PARTIAL and 17 frontend full-graph/five
production high findings are not waived. M2.4E stays PARTIAL. Historical60 scenarios remain59 local
PASS + F10 PARTIAL; original53 M2.4 families are preserved.

Stop for a required paid plan/payment method, service/worker, schema/index/scope/dependency change,
unsupported billing primitive, larger technical limits, altered auth/consent/replay/ownership or
physical deletion. A does not implement a control; B local verification, publication, deployment,
installation, live Jira and billing/flag/environment changes each remain separately authorized.
