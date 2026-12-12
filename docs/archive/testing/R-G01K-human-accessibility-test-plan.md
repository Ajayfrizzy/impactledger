# R-G01.K human accessibility test plan

## Review boundary and prerequisites

**Preparation only; do not start human execution until independent review of this package.**
All human observations initially remain NOT EXECUTED in the [evidence record](../reports/R-G01K-human-accessibility-evidence.md).
Approved application commit `1f509e291f12a341d67b5fc0317059399a91ea3e`, tree `146a8d03ea69b1fb9e6638e598f081fa09043fcc`, on develop. Existing F/G.5 finite scripts are unchanged.
No production switch, real account, provider endpoint, installation, dependency purchase or new workflow.
Use only fictional data and the exact scenario/action list below. Never infer backend authorization
from a UI control. F10 PARTIAL, M24-42 NOT RUN and ADR-10/M24-47 remain unresolved.

Read [F design](../architecture/R-G01F-local-accessibility-harness-design.md),
[G/G.5 history](../reports/R-G01G-accessibility-harness-implementation.md),
[H findings](../reports/R-G01H-local-accessibility-execution.md),
[I remediation](../reports/R-G01I-accessibility-remediation.md),
[J synchronization](../reports/R-G01J-post-merge-synchronization.md) and the
[historical procedures](R-G01-local-accessibility-procedures.md). Their stopped/blocked paragraphs
are dated history; K uses only the G.5 supported subset, not the earlier rejected lifecycle map.

## Reproduce the isolated environment

Use the existing Node24/npm11 and installed dependencies. Do not run npm ci/install, change scopes,
activate Forge, or add accounts. From the repository root:

```sh
pwd
git rev-parse HEAD 'HEAD^{tree}'
git diff --name-only
git diff --cached --name-only
node tests/accessibility-harness/contract-check.mjs
node tests/accessibility-harness/verify-isolation-post-merge.mjs > /tmp/rg01k-isolation.json
node tests/accessibility-harness/serve-human-session.mjs /tmp/rg01k-isolation.json
```

Require the exact approved commit/tree, empty tracked diff/index, contract exit0 and new isolation
status PASS. Stop if any production input, module, edge, source hash or asset differs. Never replace
the historical verify-isolation.mjs or change its c032 baseline. That historical procedure currently
returns Baseline mismatch, as explicitly recorded in K evidence.

The new procedure extracts the immutable approved Git archive and builds it beside a current source
copy with the same physical installed dependencies/Node/configuration. It compares complete source,
module/edge/chunk and HTML/JS/CSS hash inventories. It separately builds the unchanged fictional
harness using the copied UI and exact bridge alias, with no real Forge bridge/API/KVS runtime.
It prints an isolation.json including workspace and harness identity; retain that exact file for the
session. No dependency authenticity/peer or live-platform acceptance is inferred.

The session server binds **127.0.0.1:5173** only. It refuses changed fixture identity or changed/extra
built assets, then serves only hash-verified static bytes held in memory. No proxy, HMR, provider
endpoint or mutable source directory is served. It adds no-store/nosniff and page CSP: self-only
scripts, connect-src none, no frames/objects/forms navigation. This is page containment, not a
browser-global network guarantee. A port collision is an error; do not connect to an unknown server.
Use the printed origin and identity, not a site URL or existing Forge tab.

After review, the **human** opens http://127.0.0.1:5173/ in an existing installed browser, preferably
a separate temporary local profile/window without sign-in, extensions or other tabs. Do not create
an account or install tools. Confirm the explicit Fictional local accessibility harness banner and
record browser About version. For VoiceOver, use the installed macOS tool with Safari or record the
actual supported browser/AT combination used. Initial setup may use a pointer; mark where physical
keyboard-only execution begins. Enable the OS/browser setting that makes all webpage controls
keyboard-focusable and record its name/value. Do not conceal environment-specific differences.

Do not use the development Vite server for the human successful-read-retry case. Its React StrictMode
double initial reads can consume stale-retry's first failure before it is visible. The verified static
build uses the same fixtures and actual production-style React behavior; the initial error and
explicit successful retry were smoke-checked. This is not a fixture/authorization change.

Reset before each test/subcase using the Scenario select (physical keyboard). The wrapper's selector,
Release held responses and Probe unsupported call controls are test utilities, not production
navigation. Selecting a new scenario resets state; do not press the unrelated probe unless recording
it as a separate unsupported-operation check. Never edit fixtures or browser state to obtain success.
Stop the server afterward with Ctrl+C. It is stopped at this handoff; no human session is left running.

## Supported test sequence and expected outcomes

Create a separate observation for every scenario/subcase, browser/AT combination and zoom/width.
Do not combine multiple unobserved cases into a PASS. Each row below is a plan, not a result.

| Test ID | Scenario | Procedure | Expected behavior |
| --- | --- | --- | --- |
| K-H01 | populated | Physical keyboard forward/reverse traversal | Tab/Shift+Tab through harness controls, register filters, View details, detail close and supported actions. Names, order and focus are visible; no trap or mouse required. |
| K-H02 | populated / review | Enter, Space and Escape | Use physical Enter/Space on native buttons; open decision then Open follow-through and Fictional follow-through. Escape closes commitment detail and restores its opener. Decision details are nonmodal: do not invent Escape/trap requirements. |
| K-H03 | populated / empty | Creation cancellation | Open Create decision from each available opener, type fictional text, Cancel. Focus returns to the actual surviving opener, with no creation or audit success. |
| K-H04 | draft-edit / proposed-edit | Edit cancellation | View details → Edit → change text → Cancel. Original content/version remains; focus returns to Edit. |
| K-H05 | draft-edit / proposed-edit | Exact supported edit/save | Reset separately for each scenario. Change only Title to Fictional revised; save once. Version2, revised detail and one fixed fictional audit event; save focus hands off to the success status unless the user moved elsewhere. |
| K-H06 | validation | Validation announcement and retained input | Submit blank form once; inspect actual application validation, not a claimed native popup. Then fill Title=reject plus fictional description/rationale and submit once for the scripted field error. Read error/field association, correct text without submitting again, and Cancel. Successful creation remains unsupported. |
| K-H07 | permission | Failed explicit retry | Activate Try again by keyboard. After completion, denial is readable and Try again remains reachable. If the retry control was removed, focus reaches the error panel; a surviving focused retry control may retain focus. No unintended body fallback. No automatic successful recovery is expected. |
| K-H08 | stale-retry (verified static session only) | Successful explicit read retry | Observe initial transport error, activate Try again once. Register returns without stale alert. Focus moves to Decision register results when the focused retry control was removed; a deliberate user move must not be overridden. |
| K-H09 | loading | Held loading state | Observe named Loading decisions status. Reach Release held responses by keyboard and activate. Register becomes readable; initial completion must not steal unrelated focus. Repeat release for later held reads if opening detail. |
| K-H10 | evidence-loading | Evidence/progress pending and release | Open detail/follow-through and inspect bounded progress/evidence loading. Explicitly Release held responses. Unavailable evidence and bounded observed-only limitations remain truthful; no claim of global Jira completeness. |
| K-H11 | review | Current reviewer exact fictional action | Reset; open detail → Open follow-through → Fictional follow-through. Use only Accept completion independently once. Exact fixture becomes fulfilled version2; inspect status/announcements and context. This is not real reviewer authorization proof. |
| K-H12 | review-revoked / review-old-cycle / review-replaced / review-wrong-role / review-not-independent / review-withdrawn / review-frozen | Ineligible reviewer controls | Reset each listed context. Inspect detail and participants; completion is absent or disabled, state remains submitted, no successful mutation. Record each subcase separately. Do not force disabled controls or invoke adapter methods. |
| K-H13 | populated / immutable-superseded / immutable-archived / draft-edit-unauthorized | Immutable/capability restrictions | Decision remains readable; Edit absent in each. Do not invoke a hidden edit. Public rejection/state preservation remains independently covered by unchanged Node contract tests. |
| K-H14 | populated / validation / review | Actual screen-reader names and navigation | Human starts VoiceOver (or separately recorded installed AT), uses headings/rotor/forms, reads actual names/roles/states and labels. Record spoken output verbatim and keyboard commands. A DOM/AX snapshot is not this evidence. |
| K-H15 | loading / permission / stale-retry / validation / evidence-loading | Actual live announcements | With actual AT active, record loading, final status, error, validation and retry announcements, repetition and reading context. Reset for each; use only supported actions above. |
| K-H16 | draft-edit / review / permission | Native browser 200% and 400% zoom | Use the real browser page-zoom menu at200%, then400%; record displayed percentage and actual CSS viewport. Read/reach all content/actions without clipping or unintended horizontal scrolling; restore100% afterward. |
| K-H17 | draft-edit / review | Narrow viewport reflow | At100% page zoom manually configure320,400,640,1280 CSS-pixel viewports. Record client/scroll widths and controls/labels/error bounds. A manually configured responsive viewport is not native zoom or a physical-device claim. |
| K-H18 | populated / draft-edit / review / permission | Human focus/contrast review | Inspect visible focus, text and applicable control states against actual adjacent backgrounds in supported light/dark contexts. Record colors, ratio and tool:3:1 non-text/focus,4.5:1 normal text,3:1 large text where applicable. Sampled passes do not establish universal compliance. |
| K-H19 | draft-edit / permission / stale-retry | Preserved user context | Repeat cancellation/retry with focus retained on the action, then deliberately move elsewhere while pending where human-observable. No unexpected jump, lost unsaved input or stale announcement. If timing cannot be human-observed, mark that subcase NOT EXECUTED; do not simulate a human pass. |
| K-H20 | export-failure | Fictional export failure and explicit retry | Open decision; Download JSON yields the existing scripted export failure. Activate Try again once to prepare/download the fictional v2 fixture. Read portability disclosure and announcements; inspect only the local fictional file. No live resolver, production export or unsupported data workflow. |

### Human operation and measurements

Use physical Tab/Shift+Tab and keyboard activation, not DevTools events, automation or a mouse to
complete the keyboard rows. Record actual forward/reverse focus order including harness controls;
then distinguish the production-app portion. Enter and Space should respect the element's native
semantics (Space on a button, not an invented Space requirement for every control). Do not demand
modal trapping/Escape behavior from a nonmodal detail section. Existing commitment Escape restoration
is an explicit supported check. Focus after a failed read retry may land on the error panel; after
a successful retry it may land on register results. Body is not an acceptable unintended final target.
A deliberate move elsewhere must not be overridden by completion.

For VoiceOver, record actual on/off state, macOS/VoiceOver/browser versions, verbosity/navigation
settings, commands used, spoken names/roles/states and live output. Capture a transcript or recording
reference with tester consent; omit personal/real account data. Do not substitute AX data or an
expected transcript. If no human/AT is available, leave every relevant row NOT EXECUTED.

For native zoom, use the real browser page-zoom controls and record the menu percentage200%/400%,
not OS magnification, CSS zoom, deviceScaleFactor or a screenshot scale. Reset100% between cases.
For narrow reflow use a manually adjusted window or browser responsive viewport at320/400/640/1280
CSS pixels; disclose which. Supplemental measurement via browser inspector/console is permitted:

```js
({
  innerWidth: window.innerWidth,
  clientWidth: document.documentElement.clientWidth,
  scrollWidth: document.documentElement.scrollWidth,
  focused: document.activeElement?.outerHTML,
});
```

A human must still inspect operability, clipping, reading order, focus and announcements. The numeric
measurement alone cannot produce a human PASS. Record adjacent computed colors and the contrast
tool/calculation; use applicable thresholds from F rather than declaring every disabled state a defect.

## Explicit unsupported/excluded coverage

No successful creation, arbitrary content patch, decision transition/deletion, commitment creation/
submission/edit/reopen/cancellation, participation/consent offer/confirm/withdraw/revoke/renew/replacement,
reservation/receipt replay, generic recovery or privileged operation. Assignment/deletion snapshots
and review-stale-version are not approved successful manual journeys. The current review fixture
permits only its one exact independent acceptance. Reset before repeating it. The exact draft/proposed
edit permits only the documented title/full-form patch; do not change other fields or save a second
arbitrary edit. Correcting a creation error does not authorize a successful resubmit.

Ineligible reviewers are inspected without force-enabling controls. Existing Node contract tests
cover direct rejection, stale consent/version and unchanged snapshots. They do not substitute for
real backend security or a human operation. If an outcome is unsupported, record NOT EXECUTED with
reason; do not broaden scripts or manufacture success to complete the checklist.

Live Jira/Forge/iframe/real bridge identity, hosted AT, real permissions and all paid-service/billing
questions remain separately blocked. No local row closes those gates. Keep the five frontend high
findings and Forge MAJOR_VERSION_RULE visible. This package does not establish release readiness.

## Observation and defect recording

Use the full structured template in the evidence report. Record exact steps, expected/actual result,
source and harness identity, OS/browser/AT, zoom/viewport, tester/time and evidence reference for each
subcase. PASS requires actual human observation; FAIL requires the observed defect; NOT EXECUTED
requires a reason. Use severity blocker/high/medium/low for an observed defect, otherwise unassessed.
Do not relabel previous automated evidence as human. Preserve original failed evidence; append corrected
observations with dates rather than overwrite it. Stop on unexpected external/provider access,
fictional security-sensitive success, production difference, focus trap or a material new blocker;
record and submit it for independent review rather than changing application code under K.
