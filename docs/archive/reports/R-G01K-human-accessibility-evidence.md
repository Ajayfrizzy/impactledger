# R-G01.K human accessibility evidence — preparation only

## Disposition

**Prepared for independent review; all human checks NOT EXECUTED.** No human keyboard, VoiceOver,
native zoom or manual reflow session was performed. Automated preparation results below are separate
from human observations. F10 remains **PARTIAL**, M24-42 **NOT RUN**, ADR-10/M24-47 unresolved.
The five frontend high findings, existing Forge approval and other release gates remain open.
This package establishes neither full accessibility compliance nor release readiness.

Use the [human test plan](../testing/R-G01K-human-accessibility-test-plan.md) after independent review.
No production feature, fixture workflow, backend authorization/lifecycle, resolver, schema, dependency,
lockfile, manifest, scope, CI or billing change. No Git commit/push/PR/merge, Forge deploy/install/
activation, live Jira operation or R-G02. Both temporary servers and automated Chrome sessions were
stopped. No human session remains running at handoff.

## Source, preflight and preservation

Read AGENTS.md, F approved design, G/G.5 implementation history, H execution, I remediation,
J synchronization and the existing local accessibility procedures. Develop HEAD exactly
`1f509e291f12a341d67b5fc0317059399a91ea3e`, tree `146a8d03ea69b1fb9e6638e598f081fa09043fcc`. Tracked working-tree diff and staging index were empty and remain empty.
Local staging/main refs were not changed. Existing uncommitted work was not stashed, cleaned,
reset, discarded, reformatted or overwritten.

[Preflight inventory](evidence/R-G01K-human-accessibility/preflight.json) hashes130 existing R-G01
files, including all earlier reports/design/procedures, G.5 harness, H/I evidence and J report.
Final preservation comparison requires130/130 byte equality. The ten original harness files,
including historical verify-isolation.mjs, bridge/controller/scenarios/validation, contracts and
browser checker remain unchanged. Only the new files listed below constitute K's package.

## Versioned post-merge isolation evidence

New [verify-isolation-post-merge.mjs](../../../tests/accessibility-harness/verify-isolation-post-merge.mjs)
is a separate **R-G01.K-post-merge-v1** procedure, pinned to the exact approved merged commit/tree.
Its authority is local source verification, never backend authorization or release acceptance.
[Result](evidence/R-G01K-human-accessibility/isolation.json) records the actual successful run.

- Require exact HEAD/tree, empty tracked diff/index, Node24 and no untracked production inputs.
- Extract immutable approved Git frontend archive. Copy current frontend excluding only installed
  dependencies/generated build/tsbuildinfo, then require exact input-file/hash equality. Extra ignored
  environment/source files are not silently omitted. Production sources are copied, not symlinked.
- Build baseline/current/harness under equivalent configuration/Node and the same existing physical
  dependency directory; no installation. Record parsed modules, source hashes, static/dynamic edges
  and every emitted chunk membership. Virtual modules are inventoried without pretending they are files.
- Require complete normalized baseline/current module graphs and every HTML/JS/CSS asset hash equal.
  Missing, added or changed graph/asset evidence fails verification. Both production graphs require
  the actual installed Forge bridge and forbid harness adapter/controller/scenario modules.
- Require harness copied App, fictional scenario module and test adapter; reject real Forge bridge,
  API/KVS/resolver packages and physical imports outside the isolated copy/dependency directory.
  Verify copied UI matches the approved archive. Hash the unchanged runtime/contract/check files.
- Recheck original tracked diff and fixture hashes after builds. Emit PASS only after all assertions.

Actual results: baseline/current each **161 parsed modules,2 JS chunks**, identical complete normalized
graph SHA-256 `35936dfcbee111a4221fd77d0a1029ce59cfbdc99ac954f81b2c7361f31cfac2`; harness **31 parsed modules,1 JS chunk**. Full normalized
[production graph](evidence/R-G01K-human-accessibility/production-graph.json) and
[harness graph](evidence/R-G01K-human-accessibility/harness-graph.json) are retained. The baseline graph
is identical; its raw copy and all build logs remain in the printed temporary workspace.

| Current and immutable approved output | Identical SHA-256                                                |
| ------------------------------------- | ---------------------------------------------------------------- |
| assets/iframe-resizer-BV-1pUCT.js     | 16e0871ddb0d0644733eeb82c2e9fdb91feaffa6fa82179bbe1dcf7766c7c0ef |
| assets/index-BTlFxcy6.css             | 22a1d29a59c0030949f728ef741ae3840fb420465f578ec52b00bc911921390a |
| assets/index-DTfn-uIG.js              | 2f41fc34b8db18ed9474dce5101c3008ec6b907c5df43ddf9bc2cae73a065f91 |
| index.html                            | fd0acb57297580ae6ad0c0a24554394f226a9913bcccdcdaf40b482333945b04 |

No unexpected production difference occurred. The genuine bridge remains in production; fictional
adapter/scenarios remain only in the harness. The harness is not a production activation path.
Dependency authenticity and complete runtime/browser/platform safety are outside this proof.

Historical `node tests/accessibility-harness/verify-isolation.mjs` was also run unchanged: exit1,
**Baseline mismatch**, because it pins c032c15/tree05aed2. Its
[rejection](evidence/R-G01K-human-accessibility/historical-baseline-rejection.txt) is retained, not
claimed PASS. G.5 historical verifier/evidence were not edited or repointed. K's new successful
comparison is separate evidence at the approved post-merge source identity.

## Prepared session and harness identity

Harness identity: `fa55d6361547c03a5f74a5e3e9967bd41c91c883994577c0e538a2cb13697269` (SHA-256 of the ordered filename/hash map in isolation.json).
The result also records verifier hash, all fixture hashes, approved source inputs and built harness
asset hashes. Copy the exact commit/tree/identity into each human session and keep its isolation.json.
Human browser, AT, operator and execution date are deliberately unrecorded until actual execution.

The new [serve-human-session.mjs](../../../tests/accessibility-harness/serve-human-session.mjs) reads that
proof, checks source identity/empty index, verifies fixture hashes and the complete static build,
then holds only verified asset bytes in memory. It binds127.0.0.1:5173 with no proxy/provider backend.
[Header evidence](evidence/R-G01K-human-accessibility/server-headers.json): HTTP200, no-store/nosniff,
CSP self scripts, connect-src none, no frames/objects/form navigation. Changed fixture and changed
asset proofs both exited1 before listening; [fixture denial](evidence/R-G01K-human-accessibility/session-denial.txt)
and [asset denial](evidence/R-G01K-human-accessibility/session-asset-denial.txt) retained.
This launcher introduces no resolver response or business-state decision. It serves the existing
fictional build. CSP is page-scoped, not a browser-global/background/other-tab network certificate.

Preparation host observed: macOS27.0.1/build26A434, arm64, Node24.22.1, existing npm11 toolchain.
Automated smoke used the installed Google Chrome binary through its existing headless/CDP mechanism,
not a human-operated browser or assistive technology. The human must independently record the actual
OS/browser/AT versions, preferences and zoom/viewport in the template. No software/account was added.

## Actual automated verification

| Command / assessment                                                              | Actual exit/result                                                                                                            |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| npm run format                                                                    | 0; maintained source scope; original tracked files/historical harness unchanged                                               |
| npm run format:check                                                              | 0                                                                                                                             |
| npm run lint                                                                      | 0                                                                                                                             |
| node tests/accessibility-harness/contract-check.mjs                               | 0; all existing G.5 contract/security groups retained                                                                         |
| node tests/accessibility-harness/verify-isolation.mjs                             | 1; expected historical Baseline mismatch, not PASS                                                                            |
| node tests/accessibility-harness/verify-isolation-post-merge.mjs                  | 0; exact archived/current graph and asset equality                                                                            |
| Harness standalone tsc, temporary harness                                         | 0; command below                                                                                                              |
| Existing node tests/accessibility-harness/browser-check.mjs http://127.0.0.1:5173 | 0;14 existing journeys;29 intercepted page requests;0 external attempts                                                       |
| Static-session automated smoke                                                    | 0 final;3 supported read journeys: persistent failure, explicit retry success, held-loading release; no external page attempt |
| Static session HTTP/header check                                                  | 0; expected fictional entry and containment headers                                                                           |
| Altered fixture/asset proofs                                                      | Expected1 /1; refused before listening                                                                                        |
| npm test                                                                          | 0;1020 backend tests,15 suites;0 failures/skips/todos/cancelled                                                               |
| npm test --prefix static/hello-world                                              | 0;124 tests,3 files PASS                                                                                                      |
| npm run lint --prefix static/hello-world                                          | 0                                                                                                                             |
| npm run typecheck --prefix static/hello-world                                     | 0                                                                                                                             |
| npm run build --prefix static/hello-world                                         | 0                                                                                                                             |
| npm run verify:release-config                                                     | 0;8 entities,14 indexes,27 resolvers,2 relative assets; no editor/ProseMirror bundle marker                                   |
| Root npm audit --json and --omit=dev                                              | 0 /0;zero findings                                                                                                            |
| Frontend npm audit --json and --omit=dev                                          | 1 /1;five high findings in each                                                                                               |
| pwd then forge lint, original app root                                            | 1;MAJOR_VERSION_RULE,0 errors/0 warnings/1 approval; existing CLI update notice retained                                      |
| New plan/report formatting, local relative links, whitespace and inventory checks | Checked at handoff; existing historical documents/evidence not rewritten                                                      |

Full exit/command ledger: [verification.json](evidence/R-G01K-human-accessibility/verification.json).
[Contract output](evidence/R-G01K-human-accessibility/contract.txt) records10 adapter assertions,
11 description-boundary comparisons,302 registry/field comparisons, approved immutability, two
unsupported deletion cases, six export/reset/deferred/pagination/review cases,10 contextual policy
comparisons including original revoked regression,9 unsupported/consumed-step checks,10 actual
production decision-service comparisons and sequential draft success/stale/unsupported checks.
Do not invent a combined unit-test count for these differently grouped comparisons.

Historical negative-limit, description-boundary, revoked/stale-consent, immutable approved edit
failures and all containment remain intact in G/H/I/J. No assertion, script, validator or response
was removed, weakened or skipped. Current backend/frontend regression results also retain the J
1020/124 baseline. GitHub CI was not run or altered; J records the usage-allowance limitation.
Aggregate verify:release was not used because it runs npm ci; applicable non-installing components
were run individually. No dependency or CLI installation/upgrade.

Harness typecheck from the generated harness:

```sh
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop main.tsx bridge.ts controller.ts scenarios.ts validation.ts vite.config.ts
```

Existing browser smoke temporarily used the separate generated Vite harness, with its existing
page-target Fetch allowlist before navigation, and then closed Chrome/server. Human instructions
instead use the verified static session. [Existing smoke](evidence/R-G01K-human-accessibility/existing-browser-smoke.json)
retains14 journeys. [Static smoke](evidence/R-G01K-human-accessibility/static-smoke.json) and its
[exact executed driver](evidence/R-G01K-human-accessibility/static-smoke-driver.mjs) retain the three
prepared read cases. Static Chrome probes are automated, never manual evidence. No claim covers all
browser background services, workers, popups, external targets or Forge-hosted behavior.

The static production-style React build exposes stale-retry's intended initial read failure and
explicit retry to ready register. The development StrictMode double-initial-read limitation described
in H/J remains historical and valid; no fixture or React source was altered to obtain this path.
Only the final static environment is recommended for that human case.

### Preparation failures retained

A scaffold edit inserted harnessArtifacts into an assertion argument instead of the result object;
format/Node parsing failed before a build. It was corrected in the **new verifier only**;
[syntax evidence](evidence/R-G01K-human-accessibility/scaffold-syntax-error.txt) is retained.
No production difference or security-contract failure occurred.

Four temporary static-browser probe failures are retained in
[static-probe-failures.json](evidence/R-G01K-human-accessibility/static-probe-failures.json).
First assertion (and diagnostic rerun) read the permission message during intermediate Loading.
A later probe incorrectly required the replacement Try again control to own focus; actual final
focus was the existing meaningful error panel, exactly as App.tsx and the established
`R-G01.I: focused retry hands off to loading then reject content` test require. A corrected target
probe still timed out because its MutationObserver did not observe focus-only effects. The final
probe listens for focusin as well as DOM changes and asserts the same settled error text/error-panel
focus; it does not use sleeps, modify App or weaken any pre-existing assertion. The diagnostic's
initial controller.ts import also failed locally against the static server; it was replaced with
DOM-only diagnostics. That404 is not an external/provider attempt.

These failed new instrumentation attempts are not human failures, production defects or security
successes recast as PASS. Only the final executed probe is a successful automated preparation result.
Earlier failed logs/scripts remain in /tmp/rg01k-checks and /tmp/rg01k-static-smoke-*; diagnostic DOM
and request evidence is retained locally above. Stop conditions still apply to actual unexpected
production changes, external requests or unsupported fictional success; none occurred.

## Human session metadata — NOT EXECUTED

The following defaults apply to **every** initial row and must be copied into a per-subcase observation
before execution. Shared identity is populated from verified preparation, not guessed human settings.

| Field                                      | Initial value                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| Session ID                                 | K-HUMAN-UNEXECUTED                                                            |
| Application commit                         | 1f509e291f12a341d67b5fc0317059399a91ea3e                                      |
| Application tree                           | 146a8d03ea69b1fb9e6638e598f081fa09043fcc                                      |
| Harness identity                           | fa55d6361547c03a5f74a5e3e9967bd41c91c883994577c0e538a2cb13697269              |
| Isolation evidence                         | isolation.json linked above; use the exact result used for the actual session |
| Operating system/version                   | NOT RECORDED — no human session                                               |
| Browser/version                            | NOT RECORDED — no human session                                               |
| Screen reader/version/settings             | NOT RECORDED — no human session                                               |
| Keyboard/browser accessibility preferences | NOT RECORDED                                                                  |
| Page zoom / CSS viewport / display scale   | NOT RECORDED                                                                  |
| Tester                                     | NOT ASSIGNED                                                                  |
| Execution date/time/timezone               | NOT EXECUTED                                                                  |
| Actual observation                         | NOT EXECUTED — awaiting independent review and actual human operation         |
| Screenshot/transcript                      | None; no human evidence supplied                                              |
| Defect severity                            | Unassessed; no human result                                                   |

Copy this structured record for each test/scenario/browser/zoom subcase; do not overwrite historical
rows or prefill actual observations from automated probes:

```yaml
test_id: K-Hxx-subcase
application_commit: 1f509e291f12a341d67b5fc0317059399a91ea3e
application_tree: 146a8d03ea69b1fb9e6638e598f081fa09043fcc
harness_identity: fa55d6361547c03a5f74a5e3e9967bd41c91c883994577c0e538a2cb13697269
isolation_evidence_reference: NOT_RECORDED
operating_system: NOT_RECORDED
browser_and_version: NOT_RECORDED
screen_reader_and_version: NOT_RECORDED
screen_reader_settings: NOT_RECORDED
keyboard_navigation_preferences: NOT_RECORDED
page_zoom_percent: NOT_RECORDED
css_viewport_and_display_scale: NOT_RECORDED
scenario: NOT_RECORDED
physical_steps: []
expected_behavior: Copy the applicable planned outcome below
actual_observed_behavior: NOT EXECUTED
status: NOT EXECUTED
screenshot_or_transcript_reference: None
tester: NOT_ASSIGNED
execution_date_time_timezone: NOT_EXECUTED
defect_severity: Unassessed
limitations_or_not_executed_reason: Pending independent review and human operation
```

Status may become PASS/FAIL only from the identified human's actual observation. An unavailable or
unsupported subcase stays NOT EXECUTED with reason. Automated key events, DOM/AX snapshots,
computed widths and generated screenshots cannot be converted to a human tester or spoken transcript.

## Initial human observation inventory

20 planned groups; **0 human PASS,0 human FAIL,20 NOT EXECUTED**. Each multi-scenario row requires
separate future observations; the group count is not a claim to have executed every subcase.
Every row inherits the full unexecuted session metadata above. The test plan supplies exact steps.

| Test ID | Scenario                                                                                                                            | Expected behavior                                                                                                                                                                                                                                                                                                              | Actual observed behavior | Status       | Screenshot/transcript | Tester/date                 | Defect severity |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ------------ | --------------------- | --------------------------- | --------------- |
| K-H01   | populated                                                                                                                           | Tab/Shift+Tab through harness controls, register filters, View details, detail close and supported actions. Names, order and focus are visible; no trap or mouse required.                                                                                                                                                     | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H02   | populated / review                                                                                                                  | Use physical Enter/Space on native buttons; open decision then Open follow-through and Fictional follow-through. Escape closes commitment detail and restores its opener. Decision details are nonmodal: do not invent Escape/trap requirements.                                                                               | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H03   | populated / empty                                                                                                                   | Open Create decision from each available opener, type fictional text, Cancel. Focus returns to the actual surviving opener, with no creation or audit success.                                                                                                                                                                 | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H04   | draft-edit / proposed-edit                                                                                                          | View details → Edit → change text → Cancel. Original content/version remains; focus returns to Edit.                                                                                                                                                                                                                           | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H05   | draft-edit / proposed-edit                                                                                                          | Reset separately for each scenario. Change only Title to Fictional revised; save once. Version2, revised detail and one fixed fictional audit event; save focus hands off to the success status unless the user moved elsewhere.                                                                                               | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H06   | validation                                                                                                                          | Submit blank form once; inspect actual application validation, not a claimed native popup. Then fill Title=reject plus fictional description/rationale and submit once for the scripted field error. Read error/field association, correct text without submitting again, and Cancel. Successful creation remains unsupported. | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H07   | permission                                                                                                                          | Activate Try again by keyboard. After completion, denial is readable and Try again remains reachable. If the retry control was removed, focus reaches the error panel; a surviving focused retry control may retain focus. No unintended body fallback. No automatic successful recovery is expected.                          | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H08   | stale-retry (verified static session only)                                                                                          | Observe initial transport error, activate Try again once. Register returns without stale alert. Focus moves to Decision register results when the focused retry control was removed; a deliberate user move must not be overridden.                                                                                            | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H09   | loading                                                                                                                             | Observe named Loading decisions status. Reach Release held responses by keyboard and activate. Register becomes readable; initial completion must not steal unrelated focus. Repeat release for later held reads if opening detail.                                                                                            | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H10   | evidence-loading                                                                                                                    | Open detail/follow-through and inspect bounded progress/evidence loading. Explicitly Release held responses. Unavailable evidence and bounded observed-only limitations remain truthful; no claim of global Jira completeness.                                                                                                 | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H11   | review                                                                                                                              | Reset; open detail → Open follow-through → Fictional follow-through. Use only Accept completion independently once. Exact fixture becomes fulfilled version2; inspect status/announcements and context. This is not real reviewer authorization proof.                                                                         | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H12   | review-revoked / review-old-cycle / review-replaced / review-wrong-role / review-not-independent / review-withdrawn / review-frozen | Reset each listed context. Inspect detail and participants; completion is absent or disabled, state remains submitted, no successful mutation. Record each subcase separately. Do not force disabled controls or invoke adapter methods.                                                                                       | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H13   | populated / immutable-superseded / immutable-archived / draft-edit-unauthorized                                                     | Decision remains readable; Edit absent in each. Do not invoke a hidden edit. Public rejection/state preservation remains independently covered by unchanged Node contract tests.                                                                                                                                               | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H14   | populated / validation / review                                                                                                     | Human starts VoiceOver (or separately recorded installed AT), uses headings/rotor/forms, reads actual names/roles/states and labels. Record spoken output verbatim and keyboard commands. A DOM/AX snapshot is not this evidence.                                                                                              | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H15   | loading / permission / stale-retry / validation / evidence-loading                                                                  | With actual AT active, record loading, final status, error, validation and retry announcements, repetition and reading context. Reset for each; use only supported actions above.                                                                                                                                              | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H16   | draft-edit / review / permission                                                                                                    | Use the real browser page-zoom menu at200%, then400%; record displayed percentage and actual CSS viewport. Read/reach all content/actions without clipping or unintended horizontal scrolling; restore100% afterward.                                                                                                          | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H17   | draft-edit / review                                                                                                                 | At100% page zoom manually configure320,400,640,1280 CSS-pixel viewports. Record client/scroll widths and controls/labels/error bounds. A manually configured responsive viewport is not native zoom or a physical-device claim.                                                                                                | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H18   | populated / draft-edit / review / permission                                                                                        | Inspect visible focus, text and applicable control states against actual adjacent backgrounds in supported light/dark contexts. Record colors, ratio and tool:3:1 non-text/focus,4.5:1 normal text,3:1 large text where applicable. Sampled passes do not establish universal compliance.                                      | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H19   | draft-edit / permission / stale-retry                                                                                               | Repeat cancellation/retry with focus retained on the action, then deliberately move elsewhere while pending where human-observable. No unexpected jump, lost unsaved input or stale announcement. If timing cannot be human-observed, mark that subcase NOT EXECUTED; do not simulate a human pass.                            | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |
| K-H20   | export-failure                                                                                                                      | Open decision; Download JSON yields the existing scripted export failure. Activate Try again once to prepare/download the fictional v2 fixture. Read portability disclosure and announcements; inspect only the local fictional file. No live resolver, production export or unsupported data workflow.                        | NOT EXECUTED             | NOT EXECUTED | None                  | Not assigned / not executed | Unassessed      |

## Remaining limitations and gate classifications

Physical keyboard/Shift+Tab/activation, actual VoiceOver names/roles/rotor/announcements, native
200%/400% zoom, manually operated reflow and comprehensive visual contrast remain NOT EXECUTED.
H-A11Y-01/02/03 have reviewed merged local remediation and automated evidence, not universal human
or hosted accessibility acceptance. F10 PARTIAL; M24-42 NOT RUN; ADR-10/M24-47 unresolved.

[Audit results](evidence/R-G01K-human-accessibility/audit-results.json) and raw full/omit-dev JSON retain
five frontend high package findings: @forge/bridge → @atlaskit/adf-schema → editor-prosemirror, plus
the adf-schema-generator → nested editor-prosemirror path, reaching prosemirror-view1.41.5 below the
patched1.42.3 advisory boundary (GHSA-c8x8-7fp4-3x9w). Five package names, one underlying advisory;
no suppression/remediation/compatible-risk exception. Prior A–D compatibility/peer/model limitations
and J's no-new-supported-fix conclusion are retained, not repeated as a new remediation experiment.
[Forge lint](evidence/R-G01K-human-accessibility/forge.txt) retains its nonzero major-version approval;
no manifest/scope/environment or CLI upgrade cleared it.

Forge-hosted iframe/real identity/bridge/permission/AT evidence stays BLOCKED by separate financial,
platform and live-operation authorization. ADR-05/07/08/09, M24-46/48/53, owner decisions and production
admission remain as classified in R-G00/J; no release promotion or financial gate is closed by K.
Unsupported consent/participation/deletion/lifecycle/receipt operations remain excluded; do not fabricate
success for a human journey. No R-G02 work or new production correction was started.

## Exact new package inventory and final scope

- tests/accessibility-harness/verify-isolation-post-merge.mjs
- tests/accessibility-harness/serve-human-session.mjs
- docs/testing/R-G01K-human-accessibility-test-plan.md
- docs/reports/R-G01K-human-accessibility-evidence.md
- docs/reports/evidence/R-G01K-human-accessibility/audit-results.json
- docs/reports/evidence/R-G01K-human-accessibility/contract.txt
- docs/reports/evidence/R-G01K-human-accessibility/existing-browser-smoke.json
- docs/reports/evidence/R-G01K-human-accessibility/forge.txt
- docs/reports/evidence/R-G01K-human-accessibility/harness-graph.json
- docs/reports/evidence/R-G01K-human-accessibility/historical-baseline-rejection.txt
- docs/reports/evidence/R-G01K-human-accessibility/isolation.json
- docs/reports/evidence/R-G01K-human-accessibility/preflight.json
- docs/reports/evidence/R-G01K-human-accessibility/production-graph.json
- docs/reports/evidence/R-G01K-human-accessibility/root-full-audit.json
- docs/reports/evidence/R-G01K-human-accessibility/root-prod-audit.json
- docs/reports/evidence/R-G01K-human-accessibility/scaffold-syntax-error.txt
- docs/reports/evidence/R-G01K-human-accessibility/server-headers.json
- docs/reports/evidence/R-G01K-human-accessibility/session-asset-denial.txt
- docs/reports/evidence/R-G01K-human-accessibility/session-denial.txt
- docs/reports/evidence/R-G01K-human-accessibility/static-probe-failures.json
- docs/reports/evidence/R-G01K-human-accessibility/static-smoke-driver.mjs
- docs/reports/evidence/R-G01K-human-accessibility/static-smoke.json
- docs/reports/evidence/R-G01K-human-accessibility/ui-full-audit.json
- docs/reports/evidence/R-G01K-human-accessibility/ui-prod-audit.json
- docs/reports/evidence/R-G01K-human-accessibility/verification.json

All files are local/uncommitted. Existing130 protected files remain byte-identical; no tracked
production/test/configuration diff and no staged file. A generated production build was rerun, not
published. Earlier untracked research/harness/evidence remains present. Independent review of this
preparation package must precede human execution; no full accessibility acceptance is requested.

## Final handoff checks

Final report/plan Prettier checks and root format:check exit0. Local relative links passed.
Tracked git diff --check exits0; each new-file git diff --no-index --check exits1 solely for the
new-file difference, with empty diagnostic output. A deliberate temporary trailing-whitespace
positive control exits3 and prints the expected diagnostic; it was not added to the repository.
An independent trailing-space/tab scan of all25 new files also passed. No whitespace finding
was suppressed. The final source hash still equals the executed verifierHash; the normal root
production build matches all four immutable-baseline assets. All130 protected hashes remain equal,
tracked/index diffs are empty and develop/staging/main refs retain their preflight identities.
Only the25 listed new files constitute K. All20 human groups remain NOT EXECUTED.
