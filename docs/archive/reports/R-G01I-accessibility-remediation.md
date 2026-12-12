# R-G01.I accessibility remediation

Date: 2026-11-21, Africa/Lagos. **The three H findings pass scoped local remediation checks.**
Independent review and manual accessibility acceptance remain pending. F10 stays **PARTIAL**,
M24-42 **NOT RUN**, ADR-10/M24-47 unresolved. No release, deployment or security certification.

## Authority, baseline and exact scope

Read AGENTS.md, `R-G01F-local-accessibility-harness-design.md` (local prerequisite, not published here),
`R-G01G-accessibility-harness-implementation.md` (local history),
`R-G01H-local-accessibility-execution.md` (local historical report) and its screenshots/DOM/network/contrast evidence,
production App/components/styles and existing frontend accessibility tests. Preflight confirmed
develop commit `c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`, clean tracked worktree and empty index.
All pre-existing uncommitted reports, H evidence and G.5 harness files were preserved.

Three tracked files changed:

- static/hello-world/src/styles.css
- static/hello-world/src/App.tsx
- static/hello-world/src/App.test.tsx

New: this report and its [evidence bundle](evidence/R-G01I-accessibility-remediation/).
Reviewed source patch (local archive; the PR diff is the publication equivalent) and
[manifest](evidence/R-G01I-accessibility-remediation/manifest.json) give the complete package inventory
and final SHA-256 source/output identities. No resulting commit/tree is claimed: these are uncommitted
working-tree changes against the approved baseline. No backend, API client, commitment component,
resolver, authorization, lifecycle, persistence, dependency/lockfile, manifest/scope/schema or CI edit.

## H-A11Y-01: focus contrast

Root cause: the existing global :focus-visible outline used #85b8ff. H measured2.04:1 on white.
Changed only its color to **#0c66e4**, retaining the3px solid outline and2px offset. Existing audit
borders and other uses of the pale blue are unchanged. No dark palette or styling framework added.

| Rendered outline and adjacent background | Before                    | After               |
| ---------------------------------------- | ------------------------- | ------------------- |
| Focus indicator on #ffffff               | #85b8ff, 2.04:1           | **#0c66e4, 5.20:1** |
| Focus indicator on actual #f7f8f9 canvas | Below3:1 with prior color | **4.89:1**          |
| Thickness / separation                   | 3px /2px                  | 3px /2px retained   |

Actual browser measurements cover16 enabled decision-view controls and20 commitment-view controls
under **each** emulated light/dark preference:72 measurements, all focus-visible and at least4.89:1.
They cover native buttons, text inputs, checkbox/select controls and styled primary/secondary/link/
icon controls visible in these views. Native commitment controls were read/focused, never activated
to manufacture an unsupported mutation. Heading focus and warning/error/status targets are also
recorded in the general observations. Primary, secondary and link hover+focus states retained the
visible outline; hover fills #0055cc/#f1f2f4 and transparent link fill were recorded.

The actual application retains its light canvas under both preferences. The production HTML's
unchanged light/dark color-scheme metadata was mirrored only into the temporary browser DOM before
preference measurements because harness HTML omits it. No production/harness fixture was altered to
conceal a defect. These results cover supported rendered surfaces, not an invented dark theme or
arbitrary dark backgrounds. Disabled controls are not keyboard-focusable and are excluded from the
focus contrast gate; no universal forced-colors or every-hover-state conformance claim.

[Color measurements](evidence/R-G01I-accessibility-remediation/scheme-focus-measurements.json),
[commitment measurements](evidence/R-G01I-accessibility-remediation/commitment-focus-measurements.json),
[focused screenshot](evidence/R-G01I-accessibility-remediation/06-focus-contrast.png),
[dark preference](evidence/R-G01I-accessibility-remediation/09-dark-focus-states.png).
Ratios use live computed colors/opaque ancestor compositing and sRGB luminance, not raster sampling.

## H-A11Y-02: reviewer reflow

Root cause: **.detail-column's automatic minimum width**, not the viewport or a missing overflow
mask. At320px, app padding leaves288px for the workspace. Reviewer content's min-content contribution
forced a314px single grid track, extending the document to330px. A baseline browser probe changed
only that column's min-width temporarily: the track became288px, right edge304px and document320px,
with no overflowing descendants. The independent minmax(0,1fr) track probe produced the same result.

Production correction: add **min-width:0 to .detail-column**. No global overflow-x:hidden, clipping,
content removal or resource-limit change. Existing register overflow styling was not modified.

| CSS viewport | Draft document | Reviewer document | Detail column left/right after correction |
| ------------ | -------------- | ----------------- | ----------------------------------------- |
| 320          | 320            | **320** (H:330)   | 16 /304; width288                         |
| 400          | 400            | 400               | 16 /384; width368                         |
| 640          | 640            | 640               | 16 /624; width608                         |
| 1280         | 1280           | 1280              | 786 /1241.59375; width455.59375           |

All eight layout cases had no document horizontal overflow or overflowing descendant. A supplemental
bounds gate checked16 visible draft controls and19 reviewer controls per viewport; all control bounds
stay within the viewport. Controls disabled by existing capabilities/required reasons remain disabled,
not hidden as a layout workaround. Text/actions remain in the DOM and screenshots; vertical scrolling
is expected. These are CSS viewport measurements, not native200%/400% browser zoom or human usability.

[Root-cause probes](evidence/R-G01I-accessibility-remediation/reflow-root-cause.json),
[element/control bounds](evidence/R-G01I-accessibility-remediation/layout-element-bounds.json),
[320px reviewer](evidence/R-G01I-accessibility-remediation/07-reflow-review-320.png),
[400px reviewer](evidence/R-G01I-accessibility-remediation/07-reflow-review-400.png),
[1280px reviewer](evidence/R-G01I-accessibility-remediation/07-reflow-review-1280.png).

## H-A11Y-03: removal-aware focus restoration

Root causes in App.tsx:

- Creation cancellation removed the focused form/input without remembering its opener.
- Edit cancellation recreated its Edit button without restoring focus to that newly mounted node.
- Retry removed its focused button during loading/error replacement, with no meaningful handoff.

Corrections use refs and explicit action intent, not an unconditional global autofocus policy:

- Creation remembers the actual invoking button, including the empty-state opener. Cancel returns
  there, or to the surviving header button if the original opener no longer exists.
- Edit cancellation consumes one restoration intent after the replacement Edit button mounts.
- A register read captures focused content only within the register. If its source survives, focus
  is left alone. If removed, focus goes to named loading status, then error alert or the named result
  region. A user moving elsewhere cancels the handoff. Initial loading never opts into autofocus.
- A successful form save can move focus to the existing success status after the form disappears.
  Intent is not consumed until the source is removed and status mounted, protecting fast-response/
  passive-effect ordering. Moving elsewhere while pending prevents focus stealing.
- Closing decision details returns to its surviving list opener (or register fallback); dismissing
  a focused notification returns to the surviving header control. These cover related App removal
  paths without changing commands/results. No business response, expected version or capability changed.

| Case                                     | Before evidence                                                     | After local observation                                                 |
| ---------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Creation Cancel                          | H activeElement body                                                | Actual original header/empty-state Create button                        |
| Edit Cancel                              | New test-first regression failed on baseline; not an H browser case | Newly rendered Edit button                                              |
| Failed permission retry                  | H activeElement body                                                | Meaningful role alert after rerender; no body fallback after settlement |
| Loading then success/failure             | No owned handoff                                                    | Unit-controlled pending read focuses loading, then results/error        |
| Successful draft/proposed save           | Not established by H as a focus acceptance case                     | Focused Save removed, existing role status receives focus               |
| User leaves while pending / initial load | Must not jump unexpectedly                                          | Unit tests retain the user's chosen control                             |
| Close decision / dismiss notification    | Focused control can be removed                                      | Browser checks close→View details; unit checks notification→Create      |
| Commitment Escape                        | Existing working behavior                                           | Still closes detail and restores Fictional follow-through button        |

[Focus/DOM observations](evidence/R-G01I-accessibility-remediation/observations.json),
[edit cancellation screenshot](evidence/R-G01I-accessibility-remediation/08-edit-cancel-focus.png),
[browser core save targets](evidence/R-G01I-accessibility-remediation/browser-evidence.json).
Browser assertions await focus events/React effects; they do not claim activeElement can never be body
in the instant between DOM removal and its subsequent effect. No timer-driven application focus,
mutation retry, repeated ordinary-render autofocus or change to commitment Escape code.
Unrelated/unsupported workflows are not claimed comprehensively focus-audited.

## Tests and actual command outcomes

Added11 tests in App.test.tsx; all existing113 frontend tests remain. They cover both creation
openers, edit cancellation, controlled retry success/failure, moving focus during a pending retry,
no initial-load autofocus, detail close, successful save with/without a user move and immediate save/
notification dismissal. Test-first run: five failed/two passed before correction. Focused -t runs
report filtered unrelated tests as skipped; no source .skip/.only/todo was added. The **final full
suite runs all124 frontend tests**. No G.5 regression or validator was changed or weakened.

| Command                                                                        | Exit / actual final result                                                                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `npm run format`; `npm run format:check`                                       | 0                                                                                                                  |
| `npm run lint`                                                                 | 0                                                                                                                  |
| `npm test`                                                                     | 0: **1020 backend tests, 15 suites, no failures/skips/todos/cancellations**                                        |
| `npm run lint --prefix static/hello-world`                                     | 0                                                                                                                  |
| `npm run typecheck --prefix static/hello-world`                                | 0                                                                                                                  |
| `npm test --prefix static/hello-world`                                         | 0: **124 tests, three files PASS**, versus113 baseline                                                             |
| `npm run build --prefix static/hello-world`                                    | 0                                                                                                                  |
| `npm run verify:release-config`                                                | 0: 8 entities,14 indexes,27 resolvers,two relative assets,no ProseMirror/editor bundle marker                      |
| `node tests/accessibility-harness/contract-check.mjs`                          | 0 at preflight and after UI changes; exact G.5 security/scenario/validator comparisons retained                    |
| Original `node tests/accessibility-harness/verify-isolation.mjs`, before edits | 0; establishes unchanged approved source/assets before remediation                                                 |
| Separate intentional-change isolation procedure                                | Final0; scope, module/chunk/asset and reproducibility proof below                                                  |
| Browser remediation driver                                                     | Final0;14 existing core journeys,30 observations,8 reflow checks and additional explicit cancellation/close checks |
| Commitment focus and layout-bounds supplementary drivers                       | 0 /0; no mutation commands introduced                                                                              |
| Root full and omit-dev `npm audit --json`                                      | 0 /0, zero findings                                                                                                |
| Frontend full and omit-dev audit                                               | 1 /1, **five high findings** in each, unresolved                                                                   |
| Current final app `pwd`, then installed Node24/Forge CLI lint                  | **1**: MAJOR_VERSION_RULE,0 errors/0 warnings/1 approval                                                           |
| Immutable baseline app `pwd`, same Node/CLI lint                               | **1**: identical finding; not caused/cleared by this UI correction                                                 |
| Final report formatting, relative links, whitespace and exact scope            | Passed at handoff                                                                                                  |

Existing Node24.22.1/npm11.19.1, Chrome158.0.8127.37 and macOS27.0.1/build26A434. Browser run has
its own exact UTC timestamps/version/viewport metadata in browser-evidence.json; initial viewport
1280×900 CSS pixels, deviceScaleFactor1. Existing Vite/React/toolchain/dependencies only. Actual
release components were run individually; aggregate verify:release was not invoked because it runs
npm ci. No dependency reinstall/upgrade. Local release/security acceptance is not inferred from these
passes; root clean audits do not waive frontend findings or Forge approval.

Five unresolved frontend high package findings remain @forge/bridge, @atlaskit/adf-schema,
@atlaskit/adf-schema-generator, @atlaskit/editor-prosemirror and prosemirror-view, underlying
GHSA-c8x8-7fp4-3x9w. Initial sandbox audit attempts failed DNS; registry-enabled reruns produced the
recorded findings. No advisory suppression or breaking upgrade. Forge CLI15.0.0's15.1.0 update notice
was retained without upgrade. All Forge lint ran from valid original/immutable app roots, never deploy.

## Intentional-change isolation procedure and reviewed differences

The G.5 verifier is **unchanged**; its old dirty-source/byte-equality guard was not bypassed or called
a final PASS after intentional edits. The current user instruction explicitly permits a source/output
inventory procedure instead. This separately recorded local procedure remains subject to independent
review with the whole package; no prior independent sign-off on this new script is claimed.

Executed local procedure (retained locally; steps below are the publication assessment),
[final result](evidence/R-G01I-accessibility-remediation/isolation-result.json),
reviewed source patch (local archive; unchanged PR diff):

1. Assert exact approved HEAD/tree, empty index and exactly the three allowed tracked file paths.
   Verify all prior uncommitted reports/harness/evidence against preflight hashes.
2. Retain pre-edit immutable baseline build. Build two separate normal current production copies and
   a separate candidate-UI harness with existing dependencies; no symlinked frontend source.
3. Require the two current production artifact inventories/hashes to match. Compare normalized
   baseline/current runtime module inventories; require physical changed modules **only App.tsx and
   styles.css**. App.test.tsx must not enter production. Existing virtual-module IDs are inventoried,
   not opened as filesystem paths. No new runtime module inventory.
4. Record parsed static/dynamic imports and emitted chunk membership. Both production graphs use
   real installed bridge, have no harness adapter/controller/scenarios/app-copy modules. Harness graph
   uses copied candidate App/stylesheet and test adapter, with no real Forge bridge/API/KVS/admission.
5. Inventory **every** old/new output. Assert minified CSS differs exactly by the two reviewed rules;
   HTML differs only by new asset references; iframe-resizer differs only by its main-bundle import
   filename. Main bundle derives from the only changed runtime component/App plus asset references.
   Verify root production build equals the isolated current build and copied UI equals final source.

Final graph counts:161 production modules,31 harness modules (moduleParsed records, not transformed
module counters). Three tracked edits, two runtime source modules changed, no backend/dependency/
configuration changes. Both current builds reproduce; harness modules never enter production.

| Output category   | Reviewed difference                                                                 |
| ----------------- | ----------------------------------------------------------------------------------- |
| index.html        | Only script/stylesheet filenames                                                    |
| Main index JS     | App focus refs/effects/handlers/attributes and generated asset references           |
| Main CSS          | Only outline color and detail-column min-width rule                                 |
| iframe-resizer JS | Byte-identical after replacing its import of the old main filename with the new one |

All four output hashes/filenames differ, including iframe-resizer's hash ripple; no false claim that
it remains byte-identical. Complete before/after names and hashes are in isolation-result.json.
The final entry/CSS/iframe/HTML hashes are independently listed in the evidence manifest and result.
No increase in scopes, resolvers, entities/indexes or resource/query/concurrency/payload ceilings.

Initial procedure instrumentation failed on a null-prefixed Vite virtual module, then on /var vs
/private/var path representation, then on an incorrect two-asset-change assumption. Those exits1
are retained. The corrections canonicalize physical paths, inventory virtual IDs, and prove the
additional iframe hash change is **only** the rewritten entry import. No isolation/content check was
silently removed to pass. Candidate builds were reused for scanner corrections only with source-copy
hash equality; final UI source revisions were rebuilt before the final reproducibility proof.

## Browser evidence, failures and remaining limits

The browser driver (retained locally, not published here) extends
the H evidence driver only in a temporary file. The actual G.5 harness/fixtures/contract runner are
unchanged. Only supported fictional scenarios; no new successful business operation or live account.
Retained screenshots are direct Chrome captures, not edits. Both real Chrome sessions and loopback
server were stopped after collection. `source-changes.patch` records the complete production/test diff.

The final core run records29 intercepted page HTTP requests, zero external attempts and zero Runtime
exceptions/console.error events. The known local favicon404 remains recorded. Supplemental checks
also observed no external page request. JSON redacts only the ephemeral Vite WebSocket token.
Coverage is page-target HTTP plus the recorded local WebSocket, not browser-wide/pop-up/worker/host
isolation. No live Forge/Jira or trusted identity/authorization validation follows from fictional UI.

Early strengthened browser save assertions exited1 when checked before React's passive focus effect
settled. A later trace records Save focused and, immediately after the failed check, the success
status receiving focus. The driver was corrected to await the same exact focus target using focusin,
not sleeps or a weaker target. Creation/edit/retry/commitment assertions also await settled focus
where appropriate. Implementation additionally preserves save intent until source removal/target
mount; immediate and deferred tests retain user-move guards. All failed traces/logs are preserved,
not recast as passed production cases. Earlier commentary's initial attribution to a lingering browser
save-focus defect was narrowed by that trace to a probe/effect-ordering race.

Remaining: no actual human keyboard/VoiceOver, native200%/400% zoom, live Forge iframe/bridge,
customer identities, Jira permission changes, distributed persistence or production-browser matrix.
Selected contrast/reflow/focus measurements are not universal accessibility certification. Unrelated
or unsupported workflow focus/consent/receipt paths are not claimed fully audited. No new architectural
or security blocker was found; no architecture/authorization exception is requested. Global focus
color, named result/status targets and related dismissal handoffs are the local UI decisions submitted
for independent review under this authorization.

**F10 PARTIAL; M24-42 NOT RUN; ADR-10/M24-47 unresolved.** H report/evidence and prior G failures are
historical and preserved. No commit/push/PR/merge or staging/main update; no Forge deployment/install/
upgrade/activation/tunnel, live Jira, permission/application-data mutation, billing or paid services.
No R-G02. Stop after local verification for independent review of the changed-file package.

## Controlled publication scope

This report records the pre-publication local implementation checkpoint; its historical statements
about uncommitted work and no publication describe that checkpoint. The publication commit and PR
record the subsequent source identity and verification. The three reviewed production/test files
and source-changes.patch are unchanged.

The original reviewed evidence inventory contained83 files. Publication retains22 files, including
six necessary screenshots and the core measurements, isolation result, representative
failed focus trace, audits and Forge finding. The other61 files remain intact locally and are
explicitly enumerated as excludedLocalEvidence in manifest.json. They include redundant screenshots,
intermediate logs, generated module/AX dumps and local execution drivers. Earlier A–H reports,
architecture, procedures, evidence and the accessibility harness are not part of this PR.

Two retained records have publication-only redactions: isolation-result.json removes temporary
workspace locations; forge-final.txt removes the local checkout path. The manifest records original
reviewed hashes and publication hashes. No measurement, source/output hash, test assertion or failure
outcome was changed. The reviewed originals remain preserved in the local evidence archive.
Links to unpublished prerequisites/excluded execution scripts were replaced with explicit local
references; this PR does not claim those artifacts are available from its checkout.

Public frontend/backend tests and release invariants are reproducible from the repository. Full
historical browser/harness execution additionally requires the separately reviewed, unpublished
G.5 local harness; retained results/screenshots are review evidence, not a newly published simulator.
The next section records the actual final publication checks without claiming full accessibility
compliance or release readiness.

### Final publication verification

Repeated before the publication commit, with the reviewed production patch unchanged:

| Actual command / assessment                                                             | Exit / result                                                                                                       |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| npm run format:check; npm run lint                                                      | 0 /0                                                                                                                |
| npm test                                                                                | 0;1020 backend tests,15 suites, no failures/skips/todos/cancellations                                               |
| npm run lint --prefix static/hello-world; npm run typecheck --prefix static/hello-world | 0 /0                                                                                                                |
| npm test --prefix static/hello-world                                                    | 0;124 tests,three files PASS                                                                                        |
| npm run build --prefix static/hello-world; npm run verify:release-config                | 0 /0                                                                                                                |
| node tests/accessibility-harness/contract-check.mjs                                     | 0; original G.5 security assertions unchanged                                                                       |
| Reviewed intentional-change isolation assessment, fresh builds                          | 0; two current builds reproduce, no harness in production, output hashes equal reviewed outputs                     |
| Accessibility browser regression driver                                                 | 0;14 core journeys,30 observations; no overflow at320/400/640/1280; no external page attempts or Runtime exceptions |
| Supplementary native commitment focus and layout/control-bound probes                   | 0 /0                                                                                                                |
| Root full/omit-dev dependency audits                                                    | 0 /0; zero findings                                                                                                 |
| Frontend full/omit-dev dependency audits                                                | 1 /1; same five high findings                                                                                       |
| pwd then forge lint from app root                                                       | 1; existing MAJOR_VERSION_RULE,0 errors/0 warnings/1 approval                                                       |

Initial sandbox audit DNS failures were followed by successful registry-enabled audit queries;
no advisory was suppressed. Fresh verification outputs were written outside this reviewed evidence
bundle; historical measurements/screenshots were not regenerated or replaced. Report formatting,
staged whitespace, relative publication links, inventory and reviewed source-patch comparisons are
checked separately before commit.

Human keyboard/VoiceOver and native zoom remain NOT EXECUTED. Forge-hosted accessibility remains
BLOCKED. F10 PARTIAL, M24-42 NOT RUN and ADR-10/M24-47 unresolved. This publication does not establish
full accessibility compliance, security acceptance or release readiness. No merge, release promotion,
Forge deployment/install/activation/upgrade, live Jira operation, billing change or R-G02 is authorized.

The archived source-changes.patch is also excluded from publication: standard blank context lines
produce staged whitespace diagnostics, and the patch duplicates the PR's exact source diff. It was
not edited or discarded. Its reviewed SHA-256 is retained in the publication manifest; staged source
bytes are compared directly with that original. Final publication scope is26 files: three reviewed
source/test files, this report and22 supporting evidence files. All61 excluded evidence artifacts
remain unchanged locally. No whitespace assertion was weakened or production patch changed.
