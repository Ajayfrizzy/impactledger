# R-G01.F local accessibility harness design

## Authority and baseline

Design only, 2026-11-20 Africa/Lagos. develop commit
`c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`; tracked worktree/index clean.
Read AGENTS.md, merged R-G00 architecture/plan/matrix, R-G01.E, main/App/API modules,
existing frontend bridge mocks, Vite config, backend admission registry and public envelopes.
Preserve all earlier reports. Nothing in this design authorizes implementation or live testing.

## Recommended architecture and proposed inventory

Build a separate **temporary harness package directory outside the repository** using an exact
copy of the approved frontend source and existing dependencies, never a production fallback.
Proposed future maintained test assets (each requires separate implementation authorization):

| File | Responsibility |
| --- | --- |
| tests/accessibility-harness/index.html | Separate local HTML entry; explicit “fictional local accessibility harness” notice |
| tests/accessibility-harness/main.tsx | Imports real copied App and production stylesheet, mounts StrictMode/createRoot as current main does |
| tests/accessibility-harness/vite.config.ts | Test-only exact bridge alias, local-only server, independent temporary output; no production config import that could mutate it |
| tests/accessibility-harness/bridge.ts | Explicit invoke/view signatures; no network/provider/backend imports |
| tests/accessibility-harness/scenarios.ts | Deterministic fictional public responses and scripted mutation state |
| tests/accessibility-harness/controller.ts | Test-only deferred-response control, explicit resets and call ledger |
| tests/accessibility-harness/verify-isolation.mjs | Normal production graph denial, artifact hashes and harness graph checks |
| docs/testing/R-G01-local-accessibility-procedures.md | Human keyboard/VoiceOver/zoom/contrast evidence worksheet |

No package.json/lockfile/dependency/CI change proposed. A future launcher may copy these assets and
frontend sources into a temporary directory and resolve existing Vite/React modules locally; do not
symlink production source in a way that lets the alias resolve differently by realpath. Verify one
React installation in harness, avoiding duplicate-hook runtime errors. Production sources remain
byte-identical; no fixture logic is copied into App/API modules. No new backend ACTIVE capability.

The isolated config aliases **only exact `@forge/bridge`** to the test adapter; subpath imports
fail unless separately specified. Production dependency and imports stay unchanged. The harness
must not patch globalThis.__bridge, monkeypatch authorization or import backend services. Its
fictional capability fields represent particular views; they do not exercise trusted Forge identity
or verify production authorization. The production control remains unconditional BLOCKED.

## Interfaces and transport semantics

Proposed adapter exports:

- `invoke<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T>` matching current
  bridge generic signature; returns only serialized/cloned fixture output asynchronously.
- `view.getContext(): Promise<FixtureContext>` supplies only fields consumed by current UI,
  including fictional accountId, with a separate rejected/absent-identity scenario. Do not assert
  this fixture context is trusted production identity.

Define no other successful exports. Unsupported resolver names, missing fixture requests, unknown
bridge method/subpath or invalid command shapes fail explicitly with a descriptive test-only error;
never return a generic success or substitute an empty page. Keep a test call ledger without secrets
or real accounts. Provide deliberate public `{ok:false,error:{code,message,fieldErrors?}}` fixtures
separately from rejected transport Promises. Public successes remain `{ok:true,data:T}`; do not
unwrap before the actual API module receives them. `getText` retains its exact registry behavior
if used; unsupported calls fail rather than assuming every resolver uses a domain envelope.

Explicit resolver allowlist derives from actually invoked API names, checked against the current
27-name backend registry. Coverage includes decision list/detail/audit/create/update/transition/
deletion request/cancel, work-link create/list/detail/evidence/remove, impact assessment, export,
commitment create/list/my-work/detail/audit/participants/update/action/participation/progress/evidence.
Implement only scenario-supported command variants. Fail on a new resolver or action until reviewed.
No simulated transaction/storage implementation: script expected command/state edges and record
that these are UI fixtures, not persistence/authentication/idempotency proofs.

## Fixture contract

Proposed scenario schema: `{id, title, fictionalActor, initialSnapshot, requests, checkpoints}`.
Each request entry specifies resolver name, exact payload predicate, response envelope or transport
rejection, delivery mode (`microtask` or named deferred checkpoint), bounded call count and optional
next snapshot. Reset clones the immutable initial data, clears pending deliveries and revokes prior
session handles. Clock fixed to an ISO instant; deterministic ID allocator per scenario. StrictMode
reads must be repeatable; mutation responses keyed by exact request identity must not double-apply.
Do not match unpredictable clientRequestId by hard-coded value: validate its production format,
then bind it on first scripted call and distinguish equal retries from different requests.

Use fictional account-owner/assignee/reviewer identifiers only, project DEMO and issue DEMO-1;
entity IDs must match actual frontend regexes, e.g. decision_/commitment_ plus32 hexadecimal digits.
ISO timestamps canonical, bounded positive integer versions and consentCycle, page values<=50,
opaque scenario-bound nextCursor<=2048 chars, mutation duplicate/historical booleans consistent.
Reject cursor reuse across scenarios or filters; do not fabricate global completeness.
Progress must satisfy actual API guard: counts sum to observedCount, cancellation dispositions sum
to cancelled, denominator excludes cancellations, ratio/null computed exactly, <=3 pages and150
observed records, coverage bounded-observation. Never mark unverified closure fulfilled.
Audit actions/participantEffects follow approved cycle/version fields; never expose private markers,
creation tokens, internal link IDs in public history or fabricated customer identities.
Export fixture must be the existing `impactledger.decision-export.v2` structure with actual omission/
limitation fields. Include portability disclosure; no commitment export or new schema implied.

| Scenario family | Required states and authentic boundaries |
| --- | --- |
| Initial/empty/populated | Deferred initial reads; empty page; populated register/detail with nextCursor and versioned records |
| Create/edit validation | Required-field rejection, fieldErrors, retained input, corrected explicit submit; stale-version error without silent overwrite |
| Authorization | Capability-hidden controls, safe permission envelope, missing/rejected identity; no fallback actor or fake trusted authorization |
| Assignment/review | Offer/confirm/accept/decline, renewal/replacement consent cycles, submitted/pending review, independent acceptance/rejection, ordinary and unverified cancellation |
| Evidence/progress | Loading, unavailable/provider-unavailable/stale, 403/404-equivalent public failure; bounded observation and truncated results |
| Async/retry | Hold earlier read, change selection/identity/version, release old response; explicit retry, no timer-driven retries or stale announcements |
| Export | Loading, permitted v2 Blob/download, rejection and retry; no customer content or network download |
| Deletion | Request/confirmation/cancel, refreshed version/capabilities and frozen mutation state; never physical erasure |

Derive fixtures from existing App/Commitments test shapes and frontend validators, but avoid importing
Vitest test modules into a browser. Contract tests should pass each response through real API guards
and compare allowed/error fields against backend compatibility fixtures. Contract parity is reviewed,
not assumed from TypeScript structural compatibility alone.

## Production isolation proof and threats

No browser query parameter, localStorage, cookie, environment variable or runtime flag may switch
production into harness mode. Selection occurs solely by launching a distinct local config/HTML
in a temporary directory. Production index/main/Vite config and package scripts unchanged.
Serve127.0.0.1 only; deny non-loopback binding, disable exposure/proxy, remote fixtures, analytics,
provider URLs and live credentials. No new dependencies or paid tools. Prefer browser request
logging with an explicit local-only allowlist; fail if any harness action attempts external network.
Avoid assuming localhost alone protects privacy: fixture data must remain fictional, controls
clearly marked, and documentation must not present fixture behavior as installed-app evidence.

Before/after, run normal production build from the unmodified frontend, recording parsed module IDs,
static/dynamic graph and emitted module membership (as in R-G01.D). Reject any module under
accessibility-harness, adapter/controller/scenario paths, or any bridge resolution other than the
installed production package. Compare full generated HTML/JS/CSS inventory and SHA-256 bytes to a
same-environment baseline; no unexplained difference allowed. Include dynamic chunks and inline
HTML entry references; grep alone is not isolation proof. Preserve production config/manifest hashes
and public admission code. Harness graph must show adapter used instead of real bridge, same App/
components/styles, a single React family and no backend/Forge/Jira/network client modules.

Threats: accidental alias promotion (separate config + production graph gate), synthetic success
masking unsupported behavior (fail-closed allowlist), stale completion contamination (session-bound
handles), actor leakage (fictional identities), deterministic fixture data mistaken for real audit
(mark banner/report), adapter divergences (contract tests), dependency peer uncertainty (separate
R-G01 security gates). Fixtures cannot establish actual backend authorization, storage safety,
provider permissions, cost entitlement or host accessibility. No exception to those gates granted.

## Repeatable accessibility procedures

For each scenario reset, record source/build hash, scenario ID, browser/OS/VoiceOver version,
viewport/device scale, exact sequence, expected/observed outcome and screenshot/transcript where
appropriate. Never label a Playwright/synthetic event as physical keyboard or VoiceOver evidence.

1. Human keyboard: Tab through register/filter/create/detail/commitment/review/evidence/export/
   deletion controls; Shift+Tab reverses; Enter/Space operate each native action once. Record actual
   focus order, visible focus, disabled controls and traps. Compare against DOM reading order.
2. Open every actual panel/dialog, inspect its advertised semantics, press Escape/cancel/confirm
   separately, verify focus lands meaningfully then returns to invoking control. Do not invent
   modal trapping requirements for ordinary expandable sections; enforce actual declared modality.
3. Submit invalid form, hear/read field error, correct it without lost input, submit once and inspect
   error-focus/restoration. Release delayed failure and explicit retry with keyboard only.
4. Human VoiceOver: start manually, use rotor/headings/forms and read names/roles/states. Record
   spoken loading/status/alert output, duplicate announcements, errors and restored focus. Actual
   tester observations required; accessibility-tree snapshots only supplement them.
5. Hold reads, change view/assignee/selection, release stale responses; verify obsolete content is
   neither rendered nor announced. Test pending button suppression and explicit retry.
6. At200%/400% browser zoom and320 CSS-pixel viewport, inspect reflow, dialog size, clipped actions,
   horizontal scrolling and readable errors; record actual CSS viewport, not just screen resolution.
7. Measure actual rendered normal/large text and control/focus contrast against each adjacent state
   background: WCAG2.2 AA applicable4.5:1/3:1 thresholds; include error, hover and disabled contexts.
   Record sampled colors, ratio, applicability and failures rather than assume CSS tokens suffice.
8. Traverse assignment/review/unverified closure, export download/cancel/retry and deletion freeze/
   cancellation. Only fictional local Blob output; verify disclosure and progress limitations remain.

Automated browser evidence may include DOM/accessibility snapshots, keyboard event sequences,
focus assertions, layout/contrast measurements and captured screenshots. Human manual PASS/FAIL,
NOT EXECUTED and BLOCKED host cases must be separate columns. No tool or human unavailable case
receives PASS. Forge iframe navigation, real bridge dialogs/downloads/identity and host VoiceOver
remain BLOCKED until separately authorized and financially cleared. F10 is not fully closed locally.

## Proposed verification commands and acceptance

Commands below are design targets, not executed new code:

- `node tests/accessibility-harness/verify-isolation.mjs` to materialize temporary copy, check graph/
  artifact hashes and fail closed; exact launcher CLI to be reviewed at implementation.
- Existing `npm run format:check`, `npm run lint`, `npm test` and frontend `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build` with `--prefix static/hello-world`.
  Existing113 frontend tests must pass unchanged; actual backend counts recorded, not invented.
- Frontend harness typecheck/contract tests via existing TypeScript/Vitest in isolated directory,
  no new dependency. Unknown resolver/method/action tests must explicitly reject.
- `npm run verify:release-config`, whitespace/exact-scope checks; if Forge lint is required, run
  `pwd` then `forge lint` only from original valid app root, never deploy/install.

Acceptance requires real App renders, fixture guard/async/cursor/version parity, unknown calls
fail, deterministic fictional data, production byte equality and absence from all production graphs,
unchanged dependencies/admission/auth/contracts, no external requests, accurate manual evidence and
separate blocked host evidence. Preserve app ID,27 resolvers,8entities/14indexes/export v2.
Stop on alias leakage, changed production bytes without explanation, actual account/provider traffic,
unsupported response success, invalid fixtures, weakened assertions, unexpected state mutation,
missing manual evidence, or financial/authorization ambiguity. No R-G01 dependency exception
is approved by this harness design.

ADR-10/M24-47, F10 PARTIAL and M24-42 NOT RUN remain unchanged. No harness implemented, no tests,
runtime/dependencies/lock/manifest/schema/scope/CI edits, Git publication or live operations.
Only this architecture document is new; prior reports preserved. Stop for independent design review.
