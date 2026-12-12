# R-G03B hosted admission implementation report

2026-12-01, Africa/Lagos. Controlled admission and maintenance infrastructure is implemented locally.
The review artifact remains disabled. Production is **BLOCKED**, F10 **PARTIAL**, M24-42 **NOT RUN**.
Stop for independent review before repository consolidation or hosted operations.

## Candidate and preserved baseline

Repository `~/Desktop/impactledger`, branch `develop`. Approved HEAD remains
`1f509e291f12a341d67b5fc0317059399a91ea3e`, tree `146a8d03ea69b1fb9e6638e598f081fa09043fcc`.
Accepted R-G04A ZIP SHA-256 is
`bb0861731b161543eae08bc97f192a397176d284ad1fb14e2c384921cc757b88`; its verified copy under `/tmp`
was used because the Desktop copy is absent. Initial maintained source matched that archive before work.
All cumulative code/contracts/tests and accepted raw historical evidence are retained. No stash, reset,
commit, branch promotion, push, PR, merge, deployment, installation, activation, Sharing or billing change.
The existing Forge app ID, Node 24 runtime, Custom UI React/Vite resource and provider scopes remain.
Lockfile hashes are unchanged. Final status, hashes, assets and exact inventory are in R-G03B evidence.

**Implemented inventory: 20 entities, 28 indexes, 53 resolvers.** Add only private admission-control and
admission-lease entities, no indexes, and one authenticated `admissionOperator` resolver. No new provider
scope, dependency, competitive feature, external infrastructure or paid service was introduced.

Compiled release digest: `8439b9581879d8dbbadddd6b0f8bac1080979833bd9de7d8e08711f55b9b3cef`.
The release input inventory includes source/build configuration and separately excludes authorization
and its own stamp. Configuration has a distinct digest. This is not a self-referential ZIP hash.
The complete source inventory hash is separately recorded in final-candidate.json and the review ZIP.

## Implementation decisions and authority

`authorization.mjs` contains exactly `{enabled:false}`, and release verification enforces that shape.
There are no real operators, installations, financial approvals or test-opening artifacts in this build.
Enabled profiles exist only in isolated synthetic test factories. Production opening is unconditionally
denied regardless of configuration. No payload flag, environment/Forge variable, web trigger, generic
storage console or remote arbitrary executor can open it.

The installed API 8.4.0 supplies supported app/environment/installation/version/invocation identity.
The installed Resolver 2.0.2 overwrites the actor from its backend principal; a direct SDK test proves
claimed context actors cannot override that principal. Missing or contradictory identity denies before
storage. Browser ARIs/site IDs/admin claims/digests never establish authority. Existing domain ownership,
case consent, independent review, freeze and current-user provider checks remain authoritative.

One installation-stable control key and exactly two invocation slot keys prevent releases multiplying
lease capacity. Release and configuration are positive fields, not parallel namespaces. Foreign or
malformed actual records deny without takeover. Generation invalidates admission; separate revision
serializes accounting. Business fences exclude budget revision so parallel reservations coexist.

A request-local AsyncLocalStorage capability binds the exact resolver, actor, runtime, generation,
owned lease, read-only compiled scope and resource reservation. No mutable active request is stored on
singleton repositories. The only nested service edge is case join -> participation proposal with matching
identity/decision. Read authorization cannot grant a mutation, including direct SDK writes. Stateful
query/transaction handles cannot be borrowed by another request. Sealed/finished continuations cannot
resume protected work; unawaited issued phases retain the lease instead of being hidden by outer success.

Compiled fictional roots, exact keys, partitions and provider references enforce data isolation.
Deterministic dynamic keys must be precomputed in the approved plan. Unknown keys deny before SDK access;
unknown query rows deny the page before its cursor is exposed. Four installation-wide resolvers remain
intentionally denied in TEST: listDecisions, listMyCommitments, listDependencyWorkspaces and
getConsequenceOverview. Thus this is not a general public/judge UI activation mechanism. A separately
approved authenticated scoped client and fixture plan are prerequisites to hosted execution.

Operator actions are exactly inspect, close, enter-maintenance, run-maintenance and admit-test.
Finance/drain/plan digests select compiled reviewed evidence, not browser-provided proof. Windows are
server-bounded, with the 30-second allowance inside the ten-minute limit. No automatic renewal, refund,
TTL cleanup, force unlock or reset. One approved artifact pool is granted once, shared by maintenance
and TEST; close/reopen cannot refresh it. Emergency close remains possible after financial expiry.

Each phase checks the actual consistency authority identity as well as control and lease; missing
identity cannot re-enable legacy compatibility. The final SDK business transaction appends exactly one
positive control condition while retaining all original guards. All six physical caller paths and all
writer families are covered. Standalone claims can remain private after close, never public completion.
Definitive completion releases only the exact lease owner; unknown outcomes remain occupied unless
exact positive completion proof exists. No abandoned-lease recovery or cross-artifact rebind is approved.

## Maintenance and measured resources

The old twelve-key proposal is superseded by 23 fixed probe keys: 21 shape records plus actual foreign
and malformed sentinels, separate from invocation slots. Caller keys/values/conditions/code are never
accepted. Native SDK proof executes actual 21/22-key shapes and a rejected 22-key transaction with no
partial changes. First proof measures 110 reads, 25 claim attempts and three transaction attempts, within
128/32/8 limits. Output is redacted counts and hashes. No maintenance Jira/Graph call exists.
Initialization requires a maintenance lease, stored successful proof, exact installation, current
compiled finance/drain evidence and the existing quiescent-cutover contract. It never resets authority.

Native captures verify maximum closure **20+1=21 keys /48,387 bytes** and four-prerequisite fulfillment
**21+1=22 keys /19,013 bytes**, preserving all original participants. The fixtures add 860 wire bytes;
25-key/512KiB checks include the new condition. Authored capacities remain unchanged. Current-user
provider contracts and all three export formats retain their business budgets and privacy rules.

The architecture lead's monitoring reconciliation is recorded: historical M3.6 was 1301+14=1315;
current M3.7/R-G04A is **1304+14=1318**, now accepted. Business runtime 1664 and analytical 1426 remain.
The same maximum fixture under admission separately measures **4277 metadata reads +2 transactions =
4279 additional SDK requests**, for **5597 total SDK requests**, 5628 returned read rows and 4,107,860
accounting bytes. Business writes/providers remain zero; control acquisition/release writes three records.
Do not describe that as zero total writes, confuse SDK requests with participants, or infer billed dollars.
Denials/recovery/retention and operator traffic also cost resources. Request caps and alerts do not prove
an enforceable zero-personal-charge guarantee. All financial evidence remains unestablished.

Expiry rejects new work and later checked phases but cannot revoke an already-submitted transaction.
A dedicated test demonstrates a commit can complete after expiry. Only a successfully ordered close
before the final transaction causes the positive control condition to reject that commit. Already-issued
reads/provider requests and standalone claims require drain; UI cancellation or a timer is not proof.

## Actual complete verification

All commands below have working-directory, actual exit and duration receipts plus raw logs. Complete
suites have no test-name/file filters. Counts are single runs, never sums of overlapping targeted runs.
Backend fixture generation completed before frontend typecheck/build. There are 42 maintained backend
files and 18 frontend files. All 67 App tests ran; final frontend remains 203 tests.

| Check                 | Actual command                                                                                                                                                       | Exit | Seconds | Result                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------- | ---------------------------------------------------------------------- |
| Complete backend      | `npm test`                                                                                                                                                           | 0    | 5.276   | 1352 passed;0 failed/cancelled/skipped/todo                            |
| Complete frontend     | `npm test -- --reporter=default --reporter=json --outputFile=/Users/oluwaseun/Desktop/impactledger/docs/reports/evidence/R-G03B/frontend-release-final-results.json` | 0    | 8.856   | 203 passed across18files;all67App tests;0 failed/skipped               |
| Formatting            | `npm run format:check`                                                                                                                                               | 0    | 6.944   | PASS LOCAL                                                             |
| Backend lint          | `npm run lint`                                                                                                                                                       | 0    | 4.365   | PASS LOCAL                                                             |
| Frontend lint         | `npm run lint`                                                                                                                                                       | 0    | 6.892   | PASS LOCAL                                                             |
| Typecheck             | `npm run typecheck`                                                                                                                                                  | 0    | 5.335   | PASS LOCAL                                                             |
| Production build      | `npm run build`                                                                                                                                                      | 0    | 2.324   | PASS LOCAL;500kBwarning retained                                       |
| Release configuration | `npm run verify:release-config`                                                                                                                                      | 0    | 0.145   | 20entities/28indexes/53resolvers;disabled authorization;stamp verified |
| Browser compatibility | `node tests/rg04a-browser-harness/browser.mjs`                                                                                                                       | 0    | 4.79    | PASS LOCAL;synthetic services/providers;not hosted admission           |

Backend total is **1,352 passing**, versus accepted 1,266: 59 new capability/identity/concurrency cases,
24 writer-family cases, two admitted maximum cases and one additional operator-classification iteration.
All old regression purposes remain. Approved schema/resolver counts and the two declaration fingerprints
were amended for the explicit R-G03B additions; the original M2.3B.16 and R-G03A fixtures remain intact.
Initial and targeted failures are retained with their actual exits. No assertion family was deleted,
skipped or rewritten to hide an implementation failure. Early synthetic test synchronization needed
correction because an atomic CAS loser never entered the held body; the separate race still asserts
no overspend. One early targeted process was terminated after that test gate stalled; final suites
have zero cancelled/skipped/todo cases.

The first frontend run exposed an existing timing race: a heading could mount before its list effect
invoked the bridge. The test now awaits that exact invocation while retaining its loading/status
assertions. No frontend production behavior changed. Browser compatibility initially attempted navigation
while ViewerBoundary correctly hid pending-context UI; the driver now waits for verified context and
visible navigation. The existing real App/service harness then passed all screens/journeys/viewport
checks. Providers and host identities are explicit synthetic fixtures, not hosted acceptance or new
human accessibility evidence. Earlier R-G01/R-G04A human and browser evidence is preserved.

Fresh official-registry audit: root zero findings, exit 0; frontend five HIGH findings, exit 1. No upgrade,
exact-pin override, downgrade, suppression or exception was applied. Production assets retain relative
references and no ProseMirror/editor implementation markers. Main bundle remains 515.69kB /142.97kB gzip;
the existing 500kB warning remains. No feature removal or cosmetic chunk warning adjustment.

## Forge lint provenance and held tracks

Owner-provided earlier CLI 15.0.0 result is recorded separately: zero errors, zero warnings, one
MAJOR_VERSION_RULE approval for a default-environment scope modification. It applies to the earlier
candidate; preserve separate upgrade approval. It is not a fabricated Codex terminal transcript and
not validation of the changed R-G03B manifest.

Actual new-candidate default-runner lint fails at Keychain access. A read-only attempt through the
existing owner credential environment starts the linter and then fails with `fetch failed`. No successful
new-manifest Forge lint is claimed. Optional verbose diagnostics did not execute: automatic permission
review timed out twice before process creation. The permission-result JSON records NOT RUN, not a fake
CLI log. Owner must supply exact-candidate successful lint from a normal valid CLI/network environment;
no login/reset/credential extraction, CLI upgrade, deploy or install was performed here.

Local format/lints/types/build/release and critical suites pass. Hosted primitives/index readiness,
all-version termination,actual runtime/context/expiry races,financial eligibility,genuine Jira/Graph
permissions and Preview behavior,hosted performance,real multi-user acceptance and human accessibility
remain separately gated. F10 stays PARTIAL and M24-42 NOT RUN. TEST's unsafe wide selectors, unknown lease
recovery and cross-artifact rebind remain deliberate deny boundaries, not hidden activation paths.

## Deliverables and stop point

The finalized executable contract, complete resolver/service/writer matrix, transition/recovery matrix,
exact JSON/native-wire resource ledgers, updated R-G03 runbook, financial/judge checklist, R-G04A updates,
new exact inventory, test discovery and raw execution receipts accompany this report. See
R-G03B-remaining-release-gates.md for concrete resolution paths and owner actions.

The cumulative review ZIP preserves repository-relative source/tests/contracts/reports/evidence and
verified baseline patches. Its inventory records the delta from accepted R-G04A and all per-file SHA-256
hashes. Reconstruction is performed against the approved baseline in an isolated temporary tree; it
never changes repository Git state or reruns tests. Dependencies, generated builds, credentials and
real authorization/provider data are excluded. Exact ZIP bytes/count/SHA are returned separately to
avoid a self-hash cycle. Stop for independent review before repository consolidation or hosted operations.
