# R-G01.G accessibility harness implementation

## Disposition: STOPPED — NOT ACCEPTED

Invalid fixture contract triggers the explicit user stop condition. Negative probe
`invoke('listDecisions', {limit: -1})` receives `{ok:true,data:...}`. The adapter checks field names
but not all field value requirements. Probe exit1; log `/tmp/rg01g-contract.log`.
No claim of completed implementation, contract parity or accessibility acceptance. Further local
correction/review is needed. No existing frontend validator or assertion was weakened.

## Baseline and exact new inventory

Develop commit `c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`. Tracked worktree/index initially clean;
R-G01.A–F were pre-existing untracked review artifacts. Read approved authority/design and current
fixtures/API/entry/registry. No existing tracked file modified. New files this checkpoint:

- tests/accessibility-harness/index.html
- tests/accessibility-harness/main.tsx
- tests/accessibility-harness/vite.config.ts
- tests/accessibility-harness/bridge.ts
- tests/accessibility-harness/scenarios.ts
- tests/accessibility-harness/controller.ts
- tests/accessibility-harness/verify-isolation.mjs
- docs/testing/R-G01-local-accessibility-procedures.md
- docs/reports/R-G01G-accessibility-harness-implementation.md

No additional maintained verification file added. Negative probe is temporary only. Prior reports
were not edited. No branch, commit/push/PR/merge or production dependency/configuration change.

## Architecture and incomplete scope

Separate temporary HTML/config aliases exact bridge import; actual App/components/CSS copied into
`app`. Independent copied dependencies avoid source symlinks. Adapter offers invoke/getContext,
fictional snapshots and asynchronous deferred delivery; unsupported resolver/unknown field rejects.
Scenario selector and release/probe controls exist exclusively in harness entry, never production.
No real backend/provider import or production ACTIVE construction.

Current resolver handlers: list/get/audit decisions; create/update domain validation rejection;
deletion request/cancel conflict envelopes; work-link empty list; commitment list/my-work/detail,
participants/audit; unavailable evidence and bounded progress; export failure. Unsupported mutation
resolvers explicitly reject. Assignment/review snapshots render but submission/review/consent mutation
transitions are **not implemented**. Creation/edit corrected-success path, pagination continuation,
export v2 successful download, deletion success/cancel state transitions and complete input validation
remain incomplete. Scenario labels alone do not establish those coverage claims. Resolver allowlist
has not yet been exhaustively contract-tested against27-name registry. No generic success fallback.

Known verification gaps: isolation verifier compares two current source copies, rather than proving
both against immutable baseline source/config/admission hashes; registry assertion, complete fixture
contract tests, harness typecheck and no-external-request observation must be strengthened before
acceptance. These are incomplete design obligations, not approved deviations. Initial standalone
harness typecheck lacked CSS declarations; vite/client reference was added in maintained main but
full isolated typecheck was not rerun before the contract stop. Do not claim a clean harness typecheck.

## Isolation and real browser evidence

`node tests/accessibility-harness/verify-isolation.mjs` exit0. Workspace:
`/private/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/impactledger-harness-xoF9PY`.
Separate baseline/production/harness moduleParsed static/dynamic and emitted module graphs captured
in graph.json files. Both production graphs use installed bridge and contain no harness modules;
harness uses adapter and actual copied App. Same-environment baseline/production asset inventories
match. These are preliminary checks with the limitations above, not full fail-closed acceptance.

Local Vite binds127.0.0.1:5173 only. Chrome headless with isolated profile and3s virtual-time budget
renders “Fictional local decision” in actual App. Initial immediate snapshot showed real app loading;
settled DOM `/tmp/rg01g-dom-settled.html`, initial `/tmp/rg01g-dom.html`. No human keyboard/VoiceOver,
scenario interaction suite, review-flow interaction, external-request interception or local download
was executed. No assurance of zero external browser background requests is claimed; no observed
app provider access and no live Jira action was intentionally invoked. Browser default background
traffic was not audited. This remains an unmet acceptance requirement.

## Actual verification

Commands and exits captured `/tmp/rg01g-checks.json` and matching `/tmp/rg01g-*.log`:

| Command                                       | Exit/result                                                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| npm run format; npm run format:check          | 0; maintained harness files formatted, existing tracked files unchanged                                           |
| npm run lint                                  | 0                                                                                                                 |
| npm test                                      | 0;1020 backend tests,15 suites                                                                                    |
| npm run lint --prefix static/hello-world      | 0                                                                                                                 |
| npm run typecheck --prefix static/hello-world | 0; original frontend only                                                                                         |
| npm test --prefix static/hello-world          | 0;113 frontend tests,3 files                                                                                      |
| npm run build --prefix static/hello-world     | 0                                                                                                                 |
| npm run verify:release-config                 | 0; original invariants preserved                                                                                  |
| pwd then forge lint                           | 1; MAJOR_VERSION_RULE approval, scope modification relative to default environment;0 errors,0 warnings,1 approval |
| Root full/omit-dev npm audit                  | 0/0, no findings                                                                                                  |
| Frontend full/omit-dev npm audit              | 1/1;five highs each, unchanged classification                                                                     |
| Initial isolation verifier                    | 0, preliminary limitations above                                                                                  |
| Negative harness contract probe               | 1; unexpected success for negative limit; STOP                                                                    |

Forge lint output displayed; manifest remains unchanged. No deploy/upgrade or scope change attempted
to clear its environment-relative approval finding. Historical17 full-graph highs remain distinct
from current five; no dependency remediation or audit suppression. Existing admission remains BLOCKED,
27 resolver contracts,8entities/14indexes/export v2 and original app identity unchanged.

## Remaining evidence and stop

F10 PARTIAL; M24-42 NOT RUN. ADR-10/M24-47 remain unresolved. Human manual checks NOT EXECUTED;
Forge-hosted evidence BLOCKED. No release/financial assurance follows from these tests.
Stopped after invalid-contract evidence; no physical erasure, Forge deploy/install/upgrade/activation,
live Jira, billing/subscription/payment/paid-service change, or R-G02 work. Local server stopped.
Report and procedures formatted; Git whitespace/exact tracked-scope checks performed at handoff.

## R-G01.G.1 correction attempt — stopped on contract parity failure

Baseline remains c032c15b12ef93d71525612338d4b996b142c2b3 / tree
05aed2db742bc81fbc3b30a902c0829c9aeb19b1 on develop; no tracked or staged changes.
Read AGENTS/F design/G report, all existing assets and backend/frontend validation sources.
Earlier A–F documents unchanged. New test-only inventory additions explicitly justified:

- tests/accessibility-harness/validation.ts: isolate per-operation transport validation from fixture dispatch.
- tests/accessibility-harness/contract-check.mjs: executable adapter negative/positive and actual-backend validator parity probe; temporary transpilation only, no production alias or dependency.

Existing bridge.ts now validates before ledger writes/scenario permission/loading selection;
invalid requests return the public VALIDATION_ERROR envelope. Negative limits -1,0,0.5,51,'20',null
are rejected and limits1/20/50 accepted; missing required decisionId rejected:10 assertions passed.
This corrects the historical negative-limit defect but does not establish complete contract parity.

The new parity probe exits1: lifecycleInput rejects a4500-character commitment patch.description
(max4000), while harness validation accepts it (generic5000 limit). This is an invalid request
accepted by fixture validation and triggers the user's explicit G.1 stop condition. Earlier probe
also exposed over-rejection of valid nullable description clearing. Both are retained as failed
parity evidence, not silently classified PASS. Raw output `/tmp/rg01g1-contract.log`.

Stopped without fixture selection/success execution for the oversized probe. The independently
executed validation oracle is an actual backend validator, not a guessed API contract. Per-operation
limits/nullability must be corrected and complete positive/negative parity expanded under subsequent
correction authorization. Scenario transition completion, immutable-baseline verifier rewrite,
network inspection, complete harness typecheck, browser checks, new regression suite and baseline
Forge lint comparison NOT RUN in this correction attempt. Prior G command outcomes remain historical,
including Forge lint's nonzero approval finding; no claim that harness caused or cleared it.

Current attempt scope: bridge.ts modified within untracked harness assets, validation.ts and
contract-check.mjs new, this report appended. Other harness assets remain previous rejected scaffold.
No production source/config, dependencies/locks/manifest/scopes/schema/CI edits or architecture change.
Targeted formatting/whitespace checks only at handoff. No publication, live Forge/Jira, billing,
paid service, erasure or R-G02 work. F10 PARTIAL/M24-42 NOT RUN/ADR-10/M24-47 unresolved.

## R-G01.G.2 — differential correction and expanded local verification

### Baseline and change control

Tracked HEAD/tree remain the approved c032c15b12ef93d71525612338d4b996b142c2b3 /
05aed2db742bc81fbc3b30a902c0829c9aeb19b1 on develop, no tracked/index changes.
A–F reports/design unchanged. Historical G/G.1 failures above remain valid history; the following
results supersede only specific corrected assertions, not the original evidence.

This checkpoint modifies bridge.ts, validation.ts, contract-check.mjs and verify-isolation.mjs,
adds browser-check.mjs, and appends this report. All are test-only. The added browser-check.mjs is
explicitly justified as executable Chrome DevTools Protocol request interception/render evidence;
no package or dependency added. Overall package now consists of ten harness files (original seven
plus validation.ts, contract-check.mjs, browser-check.mjs), the procedures document and this report:
12 maintained additions relative to tracked baseline. Existing A–F review artifacts are outside this
implementation inventory and remain untouched.

### Authoritative validation matrix

Source of truth: src/decisions/{validation,service}.mjs,
src/commitments/{validation,lifecycle-validation,service,observation-service}.mjs,
src/work-links/service.mjs and src/export/service.mjs. Interfaces alone were not used as runtime rules.

| Harness operations                   | Authoritative validation and bounds                                                                                                                                                               | Differential coverage/limitations                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| listDecisions                        | Allowed status/projectKey/ownedByMe/cursor/limit; optional page size1–50 integer, cursor1–2048 no controls, boolean ownedByMe, normalized project key2–20; falsy status omitted by actual service | Malformed object/unknown fields; pageLimit oracle; status semantics inspected                              |
| getDecision / listDecisionAudit      | Required decision_[a-f0-9]{32}; audit optional cursor/limit                                                                                                                                       | Malformed required ID and common field negatives; backend primitive bounds inspected                       |
| createDecision                       | UUID clientRequestId; title1–120, description/rationale1–5000 trimmed, optional projectKey                                                                                                        | Required/unknown fields validated; fixtures intentionally do not prove backend storage/auth                |
| updateDecision                       | Required ID/version/request/patch; patch nonempty and only title/description/rationale/projectKey; per-field original limits                                                                      | Conflict/success scripted; actual service access check precedes some field normalization                   |
| deletion request/cancel              | ID, expectedVersion and request ID only                                                                                                                                                           | Scripted request/cancel increments parent version; stale version conflict                                  |
| listDecisionWorkLinks                | ID, active/removed status (nullish defaults active), cursor/limit                                                                                                                                 | Empty fixture page; live hydration not modeled                                                             |
| commitment list/my-work              | Parent ID for parent list; status assigned/open/submitted/fulfilled/cancelled if present; cursor/limit                                                                                            | Malformed fields and pageLimit differential; exact status-presence distinction corrected                   |
| commitment detail/participants/audit | Parent/child ID patterns; participants/audit page bounds                                                                                                                                          | Public shapes retained; no internal creation markers                                                       |
| progress/evidence                    | Parent ID, evidence child ID; no extra input fields                                                                                                                                               | Bounded progress arithmetic and unavailable evidence only; no provider calls                               |
| exportDecisionData                   | Only required parent ID                                                                                                                                                                           | Fictional v2 fixture and one-shot failure/retry; no new export schema                                      |
| updateDecisionCommitment             | Common IDs/positive versions/UUID; nonempty patch, title1–200, description1–4000 or null, optional dueDate/work-link ID or null                                                                   | Actual lifecycleInput oracle, exact description boundaries and nullable clearing, malformed nested values  |
| actOnDecisionCommitment              | Common IDs/versions/UUID; per-action allowlist, consent versions, reason1–1000, completion note1–2000, cancellation disposition ordinary/unverified-closure                                       | Differential action payload mutations; scripted authored transitions only, not backend authorization proof |
| manageCommitmentParticipation        | Common fields; offer/confirm/accept-review/withdraw/revoke, assignee/reviewer; offer zero-version exception; target account/reason rules                                                          | Differential participation payload mutations; no real identity confirmation                                |

The mismatch cause was a shared generic5000 text bound and missing field-specific null handling.
Commitment update description now matches lifecycleInput at3999/4000 accepted and4001/4500 rejected;
blank/whitespace/wrong type/undefined rejected, null accepted, absent field not treated as a value.
Earlier optional-version null fallback and status presence/default differences were identified by
matrix/source inspection and corrected without changing backend assertions. Unknown fields are
validated before permission/loading or ledger recording. Invalid requests use public error envelopes;
unknown operations remain rejected Promises. Harness safe error messages are not byte-identical
backend diagnostic wording; code/envelope shape is the compared contract, not private diagnostics.

Pure reuse assessment: decisions validation is browser-portable, but lifecycle's dependency closure
imports node:buffer and backend error/budget machinery. No backend services/storage/Forge code is
imported by browser adapter. Test-only contract checker imports real backend validators as Node
oracles. Current duplicated adapter checks require the maintained matrix/differential tests; no new
shared package or production architecture introduced. Exhaustive backend-service authorization,
receipt/storage behavior and all contextual error ordering are NOT established by these tests.

### Executed tests and fixture behavior

`node tests/accessibility-harness/contract-check.mjs` exit0:
10 adapter assertions +11 differential description cases +302 registry/field/differential matrix
assertions +10 scenario/reset/deferred assertions. Every implemented name is checked against the
27-name registry. Negative limits -1/0/fraction/51/wrong-type/null no longer succeed.
Tests cover malformed top-level requests across implemented resolvers and actual lifecycleInput
comparison for mutation field variants. This is representative coverage, not an exhaustive proof
for all valid/invalid backend requests or a successful full backend-service differential invocation.

Implemented scripted improvements: create/edit success, version conflict, one bounded continuation
page, assignment/review status/action snapshots, participation transitions, reassign/reopen cycle
reset, export v2 success and failure/retry, deletion request/cancel, held responses/release, obsolete
session rejection, deterministic identity/permission/transport failures. Real API modules are unchanged.
No generic unknown-resolver success. No backend auth/atomicity or independent-review guarantee is
claimed from scripted transitions. Remaining fixture limitations: creation of new commitments and
work-link/impact operations remain unsupported; complete consent/reviewer-replacement authorization
semantics, idempotent mutation replay and all stale UI interaction permutations need additional
contract/interaction coverage. Scenario transition tests are not full user journeys.

### Immutable baseline isolation

Verifier checks HEAD/tree and tracked production diff, extracts approved Git archive, builds its
frontend with equivalent installed tooling, and compares against normal current production build.
It explicitly selects each vite.config.ts, checks production src/main versus harness main entries,
real installed production bridge versus adapter in harness, actual copied App, parsed static/dynamic
imports and emitted chunk memberships. Missing graph/chunk evidence fails. No production artifacts
contain harness modules; no adapter in normal build. No symlinked frontend source.
Latest isolation command exit0; evidence workspace printed in `/tmp/rg01g2-latest-isolation.log`.
The verifier does not independently authenticate registry dependencies or enforce ignored/untracked
production-file absence beyond graph/artifact equality; these remain review limitations.

Approved baseline/current artifact hashes identical:

- index.html: fa0ee468137f887aca124d65aec90701a9af77667214481da39cf9d720b18470
- entry JS: bf058675365a70533da5585b35003153ba4d5398288f187d58dedecf44e66d31
- dynamic iframe-resizer JS:739c27ddf748ceb310df1493fdbfc20532d84740e7dc080f48dfb61d1f1d8286
- CSS:985c6a3b14f2f66ef658560b7b9e63fe11f71fcaffbe0e66e037a4b29f641f7b

### Browser and network scope

browser-check.mjs starts isolated local headless Chrome, attaches CDP Fetch interception before
navigation, permits exact127.0.0.1 origin plus data/blob local resources, fails/records external page
requests and fails if any are attempted. Actual App renders fictional decision. Initial render check
exit0; evidence `/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/harness-browser-61sXxh/evidence.json`:
loopback requests only, blocked[], rendered:true. This covers inspected page target during initial
render, NOT browser-global traffic, workers/popups or every scenario interaction. No human keyboard/
VoiceOver, full scenario browser journey, dialog or download observed; do not elevate F10 evidence.
Network containment of all future scenarios/targets remains an acceptance limitation.

### Regression and platform outcomes

G.2 full run: root formatting0, backend1020 tests/15 suites exit0, frontend113 tests/3 files exit0,
frontend lint/typecheck/build0, release config0. Initial root lint1 (browser checker Node globals)
corrected using explicit node:timers/globalThis; final root lint0. Standalone harness tsc with
--ignoreConfig/noEmit/skipLibCheck/react-jsx/bundler/esnext/es2022/esModuleInterop exit0.
Root full/production audits0, frontend full/production1 with five highs each; historical17 distinct.
No dependency/lock change or suppression. Actual logs `/tmp/rg01g-*.log`, final contract/type/lint/
isolation/browser outputs `/tmp/rg01g2-*.log`. No weakened original assertions.

Same installed Forge CLI15.0.0/default environment comparison: current app and immutable archive
baseline with normal generated assets both exit1,0 errors/0 warnings/1 approval:
MAJOR_VERSION_RULE — “This deployment triggers a major version upgrade in the default environment
because: Change due to scope modification.” Thus pre-existing environment-relative approval, not
harness-caused or PASS. Intermediate restricted-keychain error and missing-asset baseline attempt
were not accepted comparison evidence. No CLI/environment/manifest/scope change made to silence it.
Logs `/tmp/rg01g2-forge-{current,baseline}-final.log`.

### Review disposition

Description mismatch resolved with actual backend differential evidence; broader local checks
executed as above. Harness is **NOT claimed accepted**: representative parity, incomplete scripted
operations/consent semantics and limited browser-target/network interaction scope require independent
review and further correction before comprehensive accessibility verification. No new material
production architecture change was needed. F10 PARTIAL, M24-42 NOT RUN, ADR-10/M24-47 unresolved.
All operational/publication restrictions remain honored; no production changes, external provider
access, billing, erasure or R-G02 work. Local server stopped after verification.

## R-G01.G.3 — unresolved contextual security blocker

Preflight confirms approved develop HEAD/tree, clean tracked worktree/index and preserved A–F
artifacts. Read AGENTS/F/G, all12 package files and existing333 assertions. No production edits.

New targeted regression sets fictional reviewer participant state to revoked and supplies stale
expectedConsentCycle999 to accept-completion. The input is syntactically valid but contextually
unauthorized. Before containment, all333 prior assertions passed, then the new assertion failed:
harness returned ok:true/fulfilled. Command `node tests/accessibility-harness/contract-check.mjs`
exit1, evidence `/tmp/rg01g3-contextual-failure.log`. Actual backend lifecycle-policy.mjs consent()
requires exact participation version/cycle, accepted state, actor binding and current commitment
cycle; completion also rejects the submitter and requires submitted state. Existing input-validator
parity is insufficient to prove these contextual checks.

Cause: hand-written status-transition fixture does not reproduce contextual authorization, participant
state and consent checks. This is an unresolved contract/security blocker, not a production defect.
Per G.3 authorization, lifecycle simulation acceptance path marked **UNSUPPORTED**. Bridge now rejects
actOnDecisionCommitment, manageCommitmentParticipation and updateDecisionCommitment after input
validation but before recording/mutation, rather than permit misleading success. Existing positive
review assertion is intentionally preserved, not weakened; it now rejects with the unsupported
message, documenting that this path is no longer an accepted capability. A separate review of exact
scripted transitions/current consent snapshots or an approved pure-policy fixture generator is needed
before re-enabling. No production policy import, change or architecture redesign performed.

Affected journeys: assignment/participation mutation, submission/review, consent withdrawal/revocation/
replacement/renewal and cancellation/reopening are not accepted. Read-only snapshots may render but
are not end-to-end lifecycle evidence. Browser journeys/request coverage cannot validate fictional
success until this contextual mismatch is resolved. No new browser-wide/worker/frame/pop-up assurance.
New full regression, isolation, network journey, Forge comparison and audit runs NOT EXECUTED after
blocker; G.2 results remain historical with their recorded limitations/nonzero Forge approval.

This attempt changes exactly bridge.ts, contract-check.mjs, this report and the procedures document.
No new file, source/dependency/manifest/schema/index/scope/CI change. Formatting/whitespace and an
explicit unsupported-operation probe recorded at handoff. Prior333 assertions retained; the suite
is no longer green because lifecycle positive coverage is unsupported. No overall harness acceptance.
Stop under explicit unresolved-security-blocker condition; do not proceed to R-G02 or live tests.
F10 PARTIAL, M24-42 NOT RUN, ADR-10/M24-47 unresolved. No publication, Forge/Jira/billing or erasure.

## R-G01.G.4 — exact scripts; STOPPED on a second contextual contradiction

### Current disposition and unchanged baseline

**STOPPED / NOT ACCEPTED.** Reviewer correction has bounded deterministic evidence, but the
complete contract suite is now nonzero under containment. No full-suite PASS or harness acceptance
is claimed. Historical pagination/description failures, revoked-reviewer success and G.3 containment
above remain unchanged. This section records later evidence, not a rewrite of those observations.

Develop HEAD remains `c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`. Tracked worktree and index were clean at preflight;
all existing uncommitted harness work and A–F artifacts were preserved. No tracked implementation,
production configuration, manifest, schema, dependency, lockfile, scope or CI change was made.

### Authoritative path and why the old adapter failed

Read AGENTS, the complete F design/current G report, bridge/contract/validation/scenarios/controller,
production lifecycle service/policy/validator, and the existing commitment lifecycle and participant
matrix tests. The real route is index resolver `actOnDecisionCommitment` to
`createCommitmentLifecycleService`, `trustedContext`, `lifecycleInput`, scoped parent/current/receipt
reads, `planLifecycle`, then repository prepare/reserve/claim/atomic mutation. Admission still
controls production service access. Node-only tests do not authorize a live or active production path.

The former bridge used an action-to-status dictionary. After structural validation it checked only
commitment version/deletion marker and a simplified assignee independence condition. It neither
looked up the actor's reviewer participation nor checked accepted state, current nomination,
participation version, consent cycle or the commitment binding. Thus revoked participation with
cycle 999 still set status fulfilled. Input-validator parity could not detect that contextual defect.

Actual backend requirements and ordering:

- Trusted installation/account context, not a browser identity payload, selects actor and namespace.
  Missing parent/child or a cross-parent child returns NOT_FOUND before planning.
- A deletion marker freezes new planning with DELETION_PENDING. Parent/commitment expected versions
  must match, or CONFLICT. Terminal states reject non-reopen actions. Archived/superseded parents
  still permit resolution/reviewer consent: they must not be fabricated as unconditional review denials.
- Submit requires the current assignee's accepted participant, exact requested participant version
  and cycle, actor account binding and commitment assignee cycle, and an open commitment. Local
  evidence references are checked by the backend. Jira status never submits or fulfills work.
- Completion accept/reject requires submitted state and rejects the submitter as reviewer. A decision
  owner/original creator may independently review without participant consent fields; including those
  fields on that manager path is invalid. A non-manager must be the currently bound reviewer with
  an accepted committed participant and matching participant version/cycle and commitment reviewer
  cycle. Revoked/withdrawn/old/replaced consent cannot confer authority.
- `expected()` runs before the non-manager consent state/binding check. Missing reviewer plus expected
  version/cycle 1 yields CONFLICT (actual absence is 0/0). A revoked record with request cycle 999
  also yields CONFLICT, not an invented detailed revocation message. A matching revoked record
  yields the generic FORBIDDEN envelope. Private context never appears in these public messages.
- Receipt identity is actor/request-bound; equivalence also binds operation, decision, commitment,
  fingerprint, expected parent/child versions and server-resolved previous nominee context. A valid
  completed equivalent receipt can replay historically before new policy planning. Reservation
  ownership and atomic guards belong only to the production service/repository. No fixture receipt,
  retry, renewal, takeover or transaction algorithm was introduced.

Existing authoritative named evidence includes `M24-03/11/50: independent reviewer resolves
owner=creator work with explicit consent and no self-review`, `M24-49/50: reviewer replacement
atomically revokes old cycle with at most two effects and fresh consent`, all `M24-04/11/49 table`
role/state/action/actor combinations, `M24-08/51 archived` and `superseded` resolution tests,
`M24-15/49/52 withdraw`/`revoke` old-request tests, `M24-21 deletion freeze blocks` tests,
`M24-17/52 completed replay after reassignment, archive and freeze is read-only and sanitized`,
and the positive-ownership/participant-version/consent transaction guard tests. Full backend
regressions below executed those production tests unchanged.

### Replacement responsibilities and bounded contextual evidence

Removed all generic lifecycle/participation/update status algorithms from bridge.ts. Mutations
now go through exact `ScriptStep` matching: scenario, fictional actor, resolver name, validated
payload (apart from validated UUID), complete before snapshot, fixed envelope, exact after snapshot,
source-evidence description and expected frontend observation. A step is consumed once; UUID is
recorded with that call. Unknown contexts, changed payloads, unsupported operations and consumed
steps reject explicitly without changing state. No generic success fallback or dynamic authorization
calculation remains. Structural validation alone cannot admit a transition.

The browser adapter does not import backend policy/services. Only the Node contract test imports
actual `lifecycleInput`, `planLifecycle`, committed public projection and resolver error boundary
as an independent oracle. Fictional private creation markers are supplied only to that Node oracle
so the real committed-shape projection runs; no private marker is copied into browser responses.
The first oracle integration attempt omitted those markers and returned an undefined projection;
it failed, was corrected in the test setup and was rerun. No backend validator was relaxed.

| Exact fixture                                                   | Production policy result                 | Fictional state evidence                    |
| --------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------- |
| review, current independent accepted reviewer                   | ok:true; fulfilled v2 with reviewedBy/At | Exact approved after snapshot               |
| review-revoked, matching requested versions                     | FORBIDDEN                                | Entire before snapshot unchanged, submitted |
| review-withdrawn                                                | FORBIDDEN                                | Entire before snapshot unchanged, submitted |
| review-old-cycle, commitment binding 2 vs participant/request 1 | FORBIDDEN                                | Entire before snapshot unchanged, submitted |
| review-replaced, old revoked nominee/current replacement        | FORBIDDEN                                | Entire before snapshot unchanged, submitted |
| review-wrong-role, no reviewer record for actor                 | CONFLICT                                 | Entire before snapshot unchanged, submitted |
| review-not-independent, actor is submitter                      | FORBIDDEN                                | Entire before snapshot unchanged, submitted |
| review-stale-version, current v2/request v1                     | CONFLICT                                 | Entire before snapshot unchanged, submitted |
| review-frozen, parent deletion requested                        | DELETION_PENDING                         | Entire before snapshot unchanged, submitted |
| Original G.3 revoked fixture with request cycle 999             | CONFLICT                                 | Entire before snapshot unchanged, submitted |

All ten comparisons passed against complete public envelopes, not just status codes. The exact
original failing revoked-reviewer assertion remains in contract-check.mjs, unchanged and unskipped.
Nine additional unsupported/consumed-step checks passed, including unscripted commitment edits,
old request consent/version, unscripted rejection/participation/create and repeated completion.
The wrong-role fixture represents absence of the required reviewer role; it does not invent a
wrong-role-specific public error. These are isolated policy contexts, not evidence of reachable
persistent transitions, live trust, real permissions or transaction security.

Only the exact current-reviewer snapshot has a successful commitment mutation step. Submit,
assignment, participation, consent changes/replacement, reopen, cancel, generic edit/create, mutation
receipt replay and other contextual workflows remain unsupported and excluded from successful
workflow coverage. No second policy/lifecycle engine was implemented. Transport delivery/reset,
fictional state and observable UI remain harness responsibilities; all real authority remains backend.

### New material blocker and containment

During the required contextual review, production `src/decisions/service.mjs` updateDecision was
inspected. It explicitly rejects content edits to approved/superseded/archived decisions with
`INVALID_TRANSITION`, message `Approved, superseded, and archived decision content is immutable.`
However the unchanged G.2 positive test resets `populated` (decision.status approved) and expects
`updateDecision` with patch title `Fictional revised` to succeed. Earlier green contract evidence
therefore included another unsupported contextual success. This is a harness defect, not a newly
found production authorization defect.

This triggers the explicit G.4 stop conditions: a contextual outcome contradicts backend evidence,
and preserving the current success claim would require weakening/changing a required assertion.
No assertion was deleted, skipped, inverted or reclassified as PASS; no fixture status was silently
changed to draft to hide the contradiction. All decision-mutation success scripts were contained as
unsupported pending separate review. Existing decision update/deletion positive assertions remain
in the full suite. Final command exits1 on the first unsupported approved-decision update, before
later scenario assertions. Log `/tmp/rg01g4-contract-stopped.log`. Those later checks were green only
in the earlier, explicitly superseded pre-containment run; they are not a final complete-suite PASS.

Further implementation and broad verification stopped at this discovery. Correctly representing
legal draft-edit context, exact decision errors and request/receipt rules while retaining historical
assertions needs independent review. No production correction or architecture change is proposed.

### Executed verification and exact scope of evidence

Logs are local temporary artifacts; paths are not version-controlled evidence. Commands were run
before the new stop except final contract containment/scope/format/whitespace handoff checks.

| Command / scope                                                        | Exit / actual outcome                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node tests/accessibility-harness/contract-check.mjs`, pre-containment | 0: prior 333 grouped assertions, original revoked regression, ten contextual comparisons, nine unsupported/consumed checks; `/tmp/rg01g4-contract.log`                                                                                                                                        |
| Same command, after approved-decision containment                      | **1**: ten adapter + eleven description + 302 matrix checks pass, then original positive update rejects unsupported; later groups not reached                                                                                                                                                 |
| `node tests/accessibility-harness/verify-isolation.mjs`                | 0 before final containment; approved archive/current production asset hashes identical; normal graph uses real bridge, no harness, harness graph uses adapter/copied App                                                                                                                      |
| Harness tsc in generated harness directory                             | 0: `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop main.tsx bridge.ts controller.ts scenarios.ts validation.ts vite.config.ts`; `/tmp/rg01g4-harness-typecheck.log` |
| `npm run format`; `npm run format:check`                               | 0 before containment, tracked source unchanged; final targeted handoff formatting recorded below                                                                                                                                                                                              |
| `npm run lint`; `npm run lint --prefix static/hello-world`             | 0 / 0; `/tmp/rg01g4-quality-results.json`                                                                                                                                                                                                                                                     |
| `npm test`                                                             | 0: **1020 tests, 15 suites, 1020 PASS**, zero fail/skip/todo/cancel                                                                                                                                                                                                                           |
| `npm test --prefix static/hello-world`                                 | 0: **113 tests, three files PASS**                                                                                                                                                                                                                                                            |
| `npm run typecheck --prefix static/hello-world`                        | 0                                                                                                                                                                                                                                                                                             |
| `npm run build --prefix static/hello-world`                            | 0                                                                                                                                                                                                                                                                                             |
| `npm run verify:release-config`                                        | 0; invariant evidence unchanged; individual release components executed without reinstalling dependencies; aggregate verify:release (which runs npm ci) not invoked                                                                                                                           |
| `npm audit --json`; `npm audit --omit=dev --json`                      | 0 / 0, no vulnerabilities                                                                                                                                                                                                                                                                     |
| `npm audit --prefix static/hello-world --json`; same with `--omit=dev` | 1 / 1, **five high** in each, unresolved                                                                                                                                                                                                                                                      |
| `pwd` then current `forge lint`                                        | Existing MAJOR_VERSION_RULE, 0 errors/0 warnings/1 approval; CLI15.0.0 suggests15.1.0. Wrapper used cat and returned0; raw current CLI exit was not separately captured, so wrapper0 is **not a lint PASS**                                                                                   |
| Immutable app baseline lint, same Node24.22.1/CLI15.0.0                | **1**, identical MAJOR_VERSION_RULE/0 errors/0 warnings/1 approval; `/tmp/rg01g4-forge-baseline-final.log`                                                                                                                                                                                    |

Audit sandbox DNS failures were rerun with registry access; no dependency was installed/upgraded.
Current findings remain @forge/bridge, @atlaskit/adf-schema, @atlaskit/adf-schema-generator,
@atlaskit/editor-prosemirror and prosemirror-view, underlying GHSA-c8x8-7fp4-3x9w. Full/production
JSON evidence `/tmp/rg01g4-{root-full,root-prod,ui-full,ui-prod}-audit.json`; none suppressed.
The initial baseline Forge attempt selected Node25 and failed runtime support; it was not accepted
comparison evidence. The same-Node baseline run above retains the nonzero approval finding.
No scopes/environments/manifest or CLI versions were changed to clear it.

Isolation evidence workspace:
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/impactledger-harness-LcxxOL`.
Harness typecheck/isolation were not rerun after the final decision-script containment; they describe
the tested pre-containment package, not a newly accepted final package. Production bytes remain
unchanged at final handoff. Same-environment production artifacts matched:
index fa0ee468137f887aca124d65aec90701a9af77667214481da39cf9d720b18470;
entry JS bf058675365a70533da5585b35003153ba4d5398288f187d58dedecf44e66d31;
iframe JS 739c27ddf748ceb310df1493fdbfc20532d84740e7dc080f48dfb61d1f1d8286;
CSS 985c6a3b14f2f66ef658560b7b9e63fe11f71fcaffbe0e66e037a4b29f641f7b.

### Chrome journey and request evidence before stop

Loopback server command in generated harness: `node node_modules/vite/bin/vite.js --host 127.0.0.1
--port 5173`. `node tests/accessibility-harness/browser-check.mjs http://127.0.0.1:5173` final exit0
before decision containment. Real installed Chrome headless, CDP and real copied React UI were used,
not JSDOM. Eight journeys opened decision detail, follow-through and commitment detail:
current reviewer explicitly accepted (fulfilled v2); revoked, withdrawn, old-cycle, replaced,
wrong-role, self-review and frozen fixtures remained submitted. Ineligible controls were absent or
(freeze) fieldset-disabled; no mutation call was made in those seven cases. Current reviewer
acceptance was an actual UI action. Stale-version is policy/adapter-tested, not a completed Chrome
mutation journey. This is not a claim that hidden controls establish backend authorization.

Evidence `/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/harness-browser-dvctEp/evidence.json`:
eight journeys, 29 intercepted page HTTP requests, blocked external attempts `[]`. Fetch interception
was installed before navigation. No external application request was observed in that target.
This does not certify all browser background traffic/worker/pop-up/frame/WebSocket destinations or
unsupported journeys. No blanket browser-global network assurance is claimed. The first browser
run failed because the test driver used an obsolete button during React remount; driver now waits
for animation-frame remount/DOM conditions. It did not exercise an unauthorized mutation. Original
failure log `/tmp/rg01g4-browser.log`; passing run `/tmp/rg01g4-browser-final.log`.
Chrome and the loopback server were stopped. No physical keyboard, VoiceOver, zoom, measured
contrast or Forge host evidence was produced. All manual evidence remains incomplete.

### Exact G.4 file inventory and handoff

Seven files changed relative to the preserved uncommitted package; no new maintained file:

- tests/accessibility-harness/bridge.ts
- tests/accessibility-harness/scenarios.ts
- tests/accessibility-harness/controller.ts
- tests/accessibility-harness/contract-check.mjs
- tests/accessibility-harness/browser-check.mjs
- docs/testing/R-G01-local-accessibility-procedures.md
- docs/reports/R-G01G-accessibility-harness-implementation.md

validation.ts and all other harness assets remain intact. The overall untracked implementation
package still has ten harness files plus report/procedures (twelve files); A–F artifacts remain
outside this change inventory and unmodified. F architecture is not edited: the correction implements
its exact scripted-transition requirement. Added script metadata/Node differential comparisons and
expanded browser journeys are test-only evidence, not new product or authorization architecture.
The new contradiction prevents final acceptance; original assertions and failed historical evidence
remain available for independent review.

**F10 PARTIAL, M24-42 NOT RUN, ADR-10/M24-47 unresolved.** No R-G02, Git publication, production
change, deployment/install/upgrade/activation/tunnel, live Jira request, application-data or permission
mutation, billing or paid service. No harness workflow validates production security. Stop for
independent review of the blocker and local correction package.

Final containment handoff: `npm run format`, root `npm run format:check`, explicit Prettier write/check
of the seven correction files, tracked `git diff --check`, and no-index whitespace checks for each
untracked correction file passed. Exact seven-file content-hash inventory is
`/tmp/rg01g4-handoff-inventory.json`; tracked HEAD/tree/index remained unchanged. The final full
contract command was rerun after containment and formatting: exit1 at preserved approved-decision
edit assertion, with later contextual assertions not reached in that final run. No further broad
verification or browser journeys were run after the material stop.

## R-G01.G.5 — decision contract correction and scoped local verification

### Current disposition and baseline

**The G.5 decision correction passes its scoped local verification. Overall harness acceptance remains
INCOMPLETE**, including unsupported workflows, browser-network scope and manual accessibility limits.
This is fictional UI evidence, not production security or live Forge/Jira validation. All G through
G.4 history above is preserved, including negative-limit, description-boundary, revoked-reviewer and
approved-decision editing failures, their failed commands and containment. The previous STOPPED
statements describe those earlier attempts; they are not silently rewritten as historical successes.

Preflight on develop confirmed HEAD `c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`, unchanged tracked production files and empty index.
Read AGENTS, F architecture, complete G report/current uncommitted harness, decision service and
existing decision-service tests, actual frontend decision API/types and capability/rendering rules.
The pre-existing uncommitted package and A–F artifacts were preserved. No production or architecture
change was required. The fixture changes implement F's explicit scripted-edge design.

### Authoritative decision behavior

`src/decisions/service.mjs` updateDecision authenticates the trusted actor, validates payload keys,
reads the installation-scoped decision, checks owner/original-creator mutation access and deletion
freeze, normalizes allowed content fields, and checks equivalent completed receipts. Ordinary new
content updates then require draft or proposed status. Approved, superseded and archived content
rejects with exactly:

`{ok:false,error:{code:'INVALID_TRANSITION',message:'Approved, superseded, and archived decision content is immutable.'}}`

This is not replaced by a harness-specific public authorization explanation. Completed equivalent
receipt replay is a separate historical contract, not permission for a new immutable-content update;
replay remains unsupported in this browser harness. Owner/original-creator draft/proposed capability
is canEditDecision true only when not deletion-frozen; a non-owner/non-creator has false capability
and direct mutation returns FORBIDDEN, `Only the decision owner can change this record.`
An actual changed update with stale expected version reaches the repository and returns CONFLICT,
`This decision changed. Reload it before trying again.` Legitimate no-op and historical replay rules
are not modeled by a general fixture algorithm.

Existing named production evidence in tests/decision-service.test.mjs:

- `derives viewer capabilities from trusted identity and current lifecycle state`;
- `edits permitted fields but keeps owner and status outside the patch contract`;
- `rejects stale updates and handles duplicate mutations once`;
- `handles a duplicate transition once and keeps approved content immutable`;
- existing non-owner mutation rejection and deletion-freeze tests.

The frontend decisionApi.update sends decisionId/expectedVersion/patch/clientRequestId and unwraps
only the existing ok/data or ok:false/error envelope. The actual DecisionForm submits all maintained
fields; an additional exact full-form patch fixture is separately compared against the backend.
No resolver input, response, capability, version rule, schema or backend source changed.

### Exact correction, snapshots and contextual oracle

The former failing assertion is the `controller.reset('populated')` updateDecision case with
expectedVersion 1 and patch title `Fictional revised`. That fixture remains approved. Under this
explicit G.5 authorization, its **invalid success expectation is replaced**, not removed/skipped:
INVALID_TRANSITION is required; complete fictional state equals its before snapshot; version stays1;
audit stays empty; mutationReceipts stays empty; the public audit read stays empty. The original
G.4 failure, exact attempted operation and containment are retained above and in
`/tmp/rg01g5-prior-contract.mjs` / `/tmp/rg01g4-contract-stopped.log` as local historical artifacts.

Separate draft-edit uses fictional `decision_88888888888888888888888888888888`, not the approved
populated decision. Explicit scripted title patch changes draft version1 to version2, emits exactly
one fixed public decision.updated audit fixture, and returns the existing mutation envelope with
duplicate false. The equivalent proposed-edit scenario is also verified. No receipt is simulated.
Both successful fixture steps have an exact full DecisionForm patch variant; matching one consumes
that context and leaves the same fixed resulting snapshot. Arbitrary patches do not succeed.

Snapshot state now explicitly includes capabilities, decisionAudit and an always-empty
mutationReceipts collection. This makes unchanged-state and non-fabrication assertions observable;
it does **not** implement persistent storage, receipt ownership, reservation or replay. Bridge detail
and audit reads expose only those public fixture snapshots. Capabilities are literal scenario views,
checked against production decisionCapabilities in Node, not computed as a second browser policy.
All eight review contexts plus the historical cycle999 context retain exact G.4 scripting.

Node-only differential checks invoke **actual createDecisionService**, existing
InMemoryDecisionRepository, AllowProjectAuthorizer and localAdmission test fixture. No service,
repository, admission or provider module is imported into the browser adapter. Each Node case seeds
an isolated fictional starting snapshot through the existing repository, runs the actual service,
and compares complete public envelope/capabilities with the script, plus relevant persistent-state
before/after reads. Seed history is a test setup, not a claim that an approved-v1 fixture is a real
persisted lifecycle history. Existing production regression tests establish the actual lifecycle.

| Exact script group                                             | Actual service evidence                           | Fictional result                                                       |
| -------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| populated approved update                                      | INVALID_TRANSITION                                | Entire state/version/audit/receipt collection unchanged                |
| immutable-superseded / immutable-archived updates              | INVALID_TRANSITION each                           | Entire state unchanged                                                 |
| draft-edit / proposed-edit title patches                       | Success, duplicate false, updated version2        | Exact revised decision and one matching audit event                    |
| draft-edit / proposed-edit complete form patches               | Same successful public envelope and content delta | Exact same updated snapshot                                            |
| draft-edit / proposed-edit stale requests after winning update | CONFLICT                                          | Winning title/version/audit retained; no successful receipt fabricated |
| draft-edit-unauthorized                                        | FORBIDDEN; capability false                       | Entire state unchanged                                                 |

Ten service/envelope/capability/state comparisons pass. A sequential draft success, fresh-UUID stale
request and unscripted follow-up also pass. Backend rejected cases preserve decision/audit/completed
receipts. The real in-memory repository can legitimately reserve a receipt before stale-version
rejection; the test deliberately does not misclassify that as a backend defect or require an empty
reservation store. Browser fixture receipts remain absent: no reservation semantics are simulated.

The G.4-contained deletion request/cancel journeys remain **unsupported**, not newly implemented.
Their old unproven success assertions are now explicit rejection plus full-state-preservation checks,
rather than being removed/skipped or admitting a fabricated deletion success to make the suite green.
This changes claimed successful workflow coverage to match containment; the earlier success history
remains recorded above. No new deletion capability, receipt protocol or generic decision transition
engine was introduced. Create, arbitrary updates, decision transitions, commitment submission,
assignment/participation/cancellation/reopen, consent renewal/replacement and receipt replay remain
unsupported unless a specific existing step is proven. Unknown/consumed steps reject explicitly.

### Preserved reviewer and security evidence

The exact revoked-reviewer/cycle999 assertion remains, as do all ten G.4 policy comparisons and
nine unsupported/consumed-step checks. Revoked/withdrawn, old-cycle, replaced and self-review
contexts cannot complete work. Whole fictional state remains unchanged on their public errors.
Missing reviewer role, stale child version and deletion freeze retain their established generic
CONFLICT/DELETION_PENDING outcomes. No input validator or backend security assertion was relaxed.

The contract runner now also rejects TypeScript transpilation diagnostics. During G.5 editing,
an extra closing brace was tolerated by transpileModule's recovery output but caught by Prettier;
initial formatting exited2. The brace was corrected, diagnostics are now asserted empty for each
of four transpiled fixture modules, and contract/formatting/typecheck/isolation were rerun. This
was test-scaffold syntax, not a production/contextual authorization change or weakened assertion.

### Complete command/results record

Commands use existing Node24.22.1/npm11 tooling; no dependency install/upgrade or config change.
Local log paths are temporary evidence and not durable version-controlled artifacts.

| Command / scope                                                                       | Actual exit / result                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node tests/accessibility-harness/contract-check.mjs`                                 | **0**, initial corrected decision run and subsequent complete runs; ten adapter cases, eleven description-boundary comparisons, 302 registry/field comparisons, approved immutability case, two unsupported deletion cases, six export/reset/deferred/pagination/review cases, original revoked regression, ten reviewer policy comparisons, nine unsupported/consumed-step checks, ten decision-service comparisons and sequential draft success/stale/unsupported checks |
| `npm run format`                                                                      | Final0; tracked production files unchanged; initial malformed fixture syntax was corrected, not suppressed                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run format:check`                                                                | Initial2 on extra brace; subsequent0, all matched files formatted                                                                                                                                                                                                                                                                                                                                                                                                          |
| Explicit Prettier write/check of changed harness/docs                                 | Final0, including report outside root formatting list                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run lint`                                                                        | 0; root scripts/src/tests                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm test`                                                                            | 0: **1020 backend tests, 15 suites, 1020 PASS, zero failures/skips/todos/cancellations**                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run lint --prefix static/hello-world`                                            | 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run typecheck --prefix static/hello-world`                                       | 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm test --prefix static/hello-world`                                                | 0: **113 frontend tests, three files PASS**                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run build --prefix static/hello-world`                                           | 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run verify:release-config`                                                       | 0: 8 entities, 14 indexes, 27 resolvers, two relative assets, no ProseMirror/editor bundle marker                                                                                                                                                                                                                                                                                                                                                                          |
| `node tests/accessibility-harness/verify-isolation.mjs`                               | 0: immutable approved archive vs current production assets identical; normal production graph contains real bridge and no harness; harness graph contains copied real App and test adapter                                                                                                                                                                                                                                                                                 |
| Harness typecheck in generated harness directory                                      | 0: `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop main.tsx bridge.ts controller.ts scenarios.ts validation.ts vite.config.ts`                                                                                                                                                                                                                   |
| `node tests/accessibility-harness/browser-check.mjs http://127.0.0.1:5173`            | Final0: fourteen Chrome journeys, scoped HTTP request interception; initial heading-selector timeouts corrected as detailed below                                                                                                                                                                                                                                                                                                                                          |
| `npm audit --json`; `npm audit --omit=dev --json`                                     | 0 / 0: zero root vulnerabilities                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm audit --prefix static/hello-world --json`; same with `--omit=dev`                | 1 / 1: **five high findings** each, unchanged and unresolved                                                                                                                                                                                                                                                                                                                                                                                                               |
| Current app `pwd`, then Forge lint with installed Node24.22.1/CLI15.0.0               | **1**: 0 errors, 0 warnings, 1 MAJOR_VERSION_RULE approval                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Immutable baseline app `pwd`, then identical Node/CLI Forge lint                      | **1**: identical 0 errors, 0 warnings, 1 MAJOR_VERSION_RULE approval                                                                                                                                                                                                                                                                                                                                                                                                       |
| Git whitespace, untracked-file whitespace, source/tree/index/content-inventory checks | 0/PASS at handoff; no tracked/index changes                                                                                                                                                                                                                                                                                                                                                                                                                                |

Actual aggregate release components were run individually. `npm run verify:release` itself was not
invoked because it runs npm ci; no dependency reinstall was needed or performed. No aggregate
release PASS is inferred to waive the Forge approval, five dependency risks or incomplete harness
acceptance. Full local command exits/logs: `/tmp/rg01g5-checks.json`, matching check logs;
`/tmp/rg01g5-contract.log`, `/tmp/rg01g5-format-check-final.log`,
`/tmp/rg01g5-harness-typecheck.log`, `/tmp/rg01g5-audit-results.json`,
`/tmp/rg01g5-forge-results.json` and current/baseline Forge logs. The initial checks JSON retains
the format2 result; final formatting rerun is separately recorded rather than overwriting the failure.

Audit DNS failures inside the sandbox were rerun with registry access. Five unresolved high package
findings remain in full and production frontend graphs: @forge/bridge, @atlaskit/adf-schema,
@atlaskit/adf-schema-generator, @atlaskit/editor-prosemirror, prosemirror-view; underlying
GHSA-c8x8-7fp4-3x9w. They are not five independent CVEs. No dependency/lockfile changed and no audit
was suppressed. Historical wider-graph findings remain distinct. Forge lint's scope-modification
approval is unchanged relative to the default environment; no manifest/environment/scope/CLI change
was made to silence it. CLI15.1.0 update advisory was displayed, not acted on. Both raw Forge CLI
exits are captured this time; neither is represented as a lint PASS.

### Chrome and isolation evidence

Temporary server: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173` in the generated
harness directory. Final real headless Chrome run exercises the copied actual React UI. Eight prior
review journeys remain successful in their defined scope: explicit current-reviewer acceptance;
revoked/withdrawn/old-cycle/replaced/wrong-role/self-review/frozen views retain submitted state with
completion controls absent or disabled and no mutation request. Six additional decision journeys:
real draft and proposed edit form submission to v2 with revised detail/audit; approved, superseded,
archived and non-owner draft hide edit and return exact public rejection on direct adapter probes,
with no state change. Direct adapter negatives supplement UI visibility; UI is not authorization proof.
Stale decision version remains a service/adapter comparison, not a completed user reload journey.

Browser evidence:
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/harness-browser-tM4xY2/evidence.json`:
**14 journeys, 29 intercepted page HTTP requests, blocked external attempts []**. Fetch interception
was enabled before page navigation. This establishes no observed external HTTP request in that page
target during these journeys, not browser-global/worker/pop-up/frame/WebSocket network assurance.
Other consent/workflow journeys remain unsupported and unclaimed. No browser-global containment
certification or complete accessibility acceptance is claimed.

Initial Chrome run exited1 on a DOM journey timeout. Diagnostic rerun also exited1 and preserved
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/harness-browser-7T6cpW/failure.json`:
actual draft save had succeeded, correct v2/audit rendered, no external attempt observed, but the
driver waited on the first h2 instead of the updated detail heading. Corrected driver selects the
actual matching heading; successful requests/fields/assertions were not weakened. A sandbox-only
Chrome launch attempt could not establish the endpoint (unsettled top-level await; its raw exit was not persisted); final authorized local browser
run used the supported installed Chrome/CDP path. No live application operation was retried.
Chrome and local Vite server were stopped after verification.

Isolation workspace:
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/impactledger-harness-uAUxSN`.
Parsed static/dynamic module and emitted chunk graphs plus all HTML/JS/CSS hashes were compared
against immutable approved Git source. Final bridge/controller/scenarios match those copied into
the verified harness; additional graph inspection finds no backend service/admission or real
Forge bridge/API/KVS SDK import in the harness runtime. Node oracle imports remain test-runner-only.
Browser-driver diagnostic changes do not enter either runtime bundle. Asset hashes remain exactly
those listed in G.4 (index/entry/iframe/CSS). Production source/config/manifest/admission identity
remain byte-identical to the approved tracked baseline. This is local isolation evidence, not
installed Forge environment or dependency authenticity certification.

### Exact G.5 inventory and remaining limits

Seven files changed relative to the preserved G.4 uncommitted package; no maintained file added:

- tests/accessibility-harness/scenarios.ts
- tests/accessibility-harness/controller.ts
- tests/accessibility-harness/bridge.ts
- tests/accessibility-harness/contract-check.mjs
- tests/accessibility-harness/browser-check.mjs
- docs/testing/R-G01-local-accessibility-procedures.md
- docs/reports/R-G01G-accessibility-harness-implementation.md

validation.ts, main.tsx, index.html, vite.config.ts and verify-isolation.mjs remain unchanged.
Overall implementation remains ten harness files plus the report/procedures: twelve untracked
implementation files. Prior A–F untracked artifacts are outside this correction and untouched.
No production/dependency/lockfile/manifest/schema/scope/CI change, commit, push, PR or merge.

The exact script approach is retained; no general-purpose decision/lifecycle authorization engine,
receipt store/replay algorithm or automatic retry was introduced. Unsupported operations reject;
absence of arbitrary workflow coverage is a limitation, not an invitation to manufacture success.
No full consent workflow, human keyboard, VoiceOver, zoom/contrast, real Forge host, production
identity/permissions, provider or transaction/cost assurance follows from these fixtures.
**F10 remains PARTIAL, M24-42 NOT RUN, ADR-10 and M24-47 unresolved.** No R-G02, Forge deployment,
installation/activation/upgrade/tunnel, live Jira, permission/application-data mutation, billing or
paid service. Stop after local correction verification for independent review.
