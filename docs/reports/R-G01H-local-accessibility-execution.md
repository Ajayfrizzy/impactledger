# R-G01.H local accessibility execution

Date: 2026-11-21, Africa/Lagos. **Local automated execution completed with accessibility findings;
accessibility acceptance remains INCOMPLETE.** No human-operated keyboard or VoiceOver evidence
was available. F10 remains **PARTIAL**, M24-42 **NOT RUN**, ADR-10/M24-47 unresolved.

## Authority, baseline and evidence boundary

Read AGENTS.md, [approved F design](../architecture/R-G01F-local-accessibility-harness-design.md),
[current G/G.5 report](R-G01G-accessibility-harness-implementation.md) and
[local procedures](../testing/R-G01-local-accessibility-procedures.md). Used the existing, unmodified
G.5 harness. No new fixture, scripted mutation edge or lifecycle/authorization implementation.
All data was fictional; only already-supported exact draft/proposed saves and current independent
reviewer acceptance were allowed to return successful mutations. Unsupported operations were not
invoked to produce successful browser journeys.

Verified develop HEAD `c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`, unchanged tracked production files and empty staging
index. Existing uncommitted A–G artifacts and harness were preserved. Before browser execution:

| Required gate        | Command                                                 | Exit / observed result                                                                                                                  |
| -------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Harness contract     | `node tests/accessibility-harness/contract-check.mjs`   | 0; all existing groups passed, including original revoked/cycle999 regression, ten reviewer-policy and ten decision-service comparisons |
| Production isolation | `node tests/accessibility-harness/verify-isolation.mjs` | 0; immutable approved archive/current production HTML/JS/CSS hashes equal; production uses real bridge without harness modules          |

[Contract output](evidence/R-G01H-local-accessibility/contract.txt) retains the complete grouped
results: ten adapter cases, eleven description-boundary comparisons, 302 registry/field comparisons,
approved immutability, two unsupported deletion cases, six export/reset/deferred/pagination/review
cases, original revoked regression, ten reviewer comparisons, nine unsupported/consumed-step checks,
ten decision-service comparisons and sequential draft success/stale/unsupported checks. These are
existing deterministic harness tests, not human accessibility tests or live platform proofs.

[Isolation result](evidence/R-G01H-local-accessibility/production-isolation.json) records hashes:

- index.html: `fa0ee468137f887aca124d65aec90701a9af77667214481da39cf9d720b18470`
- entry JS: `bf058675365a70533da5585b35003153ba4d5398288f187d58dedecf44e66d31`
- iframe JS: `739c27ddf748ceb310df1493fdbfc20532d84740e7dc080f48dfb61d1f1d8286`
- CSS: `985c6a3b14f2f66ef658560b7b9e63fe11f71fcaffbe0e66e037a4b29f641f7b`

The temporary verifier workspace was
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/impactledger-harness-rgXCDH`.
Its full parsed/import/chunk graphs remain temporary. Copied runtime bridge/controller/scenarios
were checked equal to the reviewed repository files. No production build/config/runtime was changed.

## Exact execution environment and method

[Environment record](evidence/R-G01H-local-accessibility/environment.json) and
[browser diagnostics](evidence/R-G01H-local-accessibility/browser-evidence.json) are authoritative:

| Item                            | Actual value                                                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| OS                              | macOS 27.0.1, build 26A434                                                                                                          |
| Browser used for successful run | Headless Chrome **158.0.8127.37**; CDP protocol1.3, JavaScript15.8.62.31                                                            |
| Browser revision                | `b8c2be851f62f6a394ec57955d7f31335d7cb6d4`                                                                                          |
| Browser UA                      | Macintosh / Intel Mac OS X10_15_7 compatibility UA; HeadlessChrome158.0.0.0; this UA is not the actual OS version                   |
| Node / npm                      | 24.22.1 / 11.19.1; existing dependencies only                                                                                       |
| Successful run UTC              | 2026-11-21T07:08:29.905Z through 07:08:32.099Z, as recorded by the driver                                                           |
| Initial viewport                | 1280 × 900 CSS pixels; emulated deviceScaleFactor1                                                                                  |
| Additional viewports            | 640 × 900 and 320 × 900 CSS pixels, mobile false, deviceScaleFactor1                                                                |
| Local app                       | Exact copied React App/styles in temporary harness, Vite8.3.5, React StrictMode, fixed fictional timestamp 2026-11-20T12:00:00.000Z |
| Origin / profile                | `http://127.0.0.1:5173/`; fresh isolated Chrome test profile, no real accounts                                                      |
| Human tooling                   | No human keyboard operator or VoiceOver observations supplied; no real assistive-technology session controlled                      |

An early CLI version probe reported Chrome157.0.8103.79; the successful CDP run and final CLI probe
both reported158.0.8127.37. The run is attributed to the CDP-observed158 version. No browser or other
dependency was installed/upgraded by this task. Browser locale/timezone were not independently
queried; Africa/Lagos is the report/user context, not an inferred verified browser setting.

Commands:

1. In generated harness directory, `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173`.
2. `node /tmp/rg01h-execution.mjs http://127.0.0.1:5173` — final exit0. The exact executed
   [evidence driver](evidence/R-G01H-local-accessibility/execution-driver.mjs) is retained for review;
   it extends the existing browser checker only in a temporary file. It does not modify the harness.
3. CDP page-target Fetch interception before navigation, Runtime/Network/Log/Accessibility
   diagnostics; automated DOM interactions and synthetic key events; PNG screenshots; rendered
   computed-style measurements; CSS viewport emulation. The process closed Chrome at completion.
   The local Vite server was stopped (exit130 from deliberate interruption).

Driver operation success is not an accessibility conformance PASS. Screenshots are machine-captured
browser output; DOM/AX data are not VoiceOver transcripts. Viewport emulation is not native browser
zoom. No synthetic key event is classified as human keyboard evidence.

## Supported scenario inventory and actual execution

Fourteen existing core journeys passed their defined fictional UI/state checks. Additional probes
produced22 recorded observations across19 unique scenario names. See
[core journey/diagnostic data](evidence/R-G01H-local-accessibility/browser-evidence.json) and
[complete DOM observations](evidence/R-G01H-local-accessibility/observations.json).

| Scenario(s)                                                                                                                   | Executed scope                                                                                                                  | Evidence/disposition                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| populated                                                                                                                     | Register/detail navigation, approved control visibility, exact immutable update rejection; Enter and Escape observations        | Approved edit absent; direct exact request INVALID_TRANSITION, unchanged state; Enter opens detail; Escape does not close the nonmodal decision region                    |
| draft-edit, proposed-edit                                                                                                     | Real edit form, exact supported patch, save and refreshed detail/audit                                                          | Version2/revised title/one audit fixture; existing core journey assertions pass; no new mutation path                                                                     |
| immutable-superseded, immutable-archived                                                                                      | Hidden edit controls plus exact direct adapter rejection                                                                        | INVALID_TRANSITION; no state change                                                                                                                                       |
| draft-edit-unauthorized                                                                                                       | Hidden edit plus exact direct adapter rejection                                                                                 | FORBIDDEN; no state change                                                                                                                                                |
| review                                                                                                                        | Actual current independent review acceptance in core journey; separate reset for synthetic Space/Escape navigation              | Fulfilled only for proven exact step; on separate navigation, Space opens details, heading receives focus, Escape closes/restores invoking button                         |
| review-revoked, review-withdrawn, review-old-cycle, review-replaced, review-wrong-role, review-not-independent, review-frozen | Open decision/follow-through/detail and inspect completion control/state                                                        | Completion absent or disabled; submitted retained, no completion mutation call; contract gate separately verifies exact contextual public errors                          |
| validation                                                                                                                    | Empty-field adapter validation, known title-reject fixture, retained input, label/error relations, corrected text, cancellation | Accessible alert/title error; no creation success. Corrected create resubmission intentionally NOT EXECUTED because unsupported                                           |
| loading                                                                                                                       | Held register read and explicit fixture release                                                                                 | Named status Loading decisions… present, then clears when records render                                                                                                  |
| permission                                                                                                                    | Persistent permission error and explicit synthetic Enter on Try again                                                           | role alert; request ledger grows2→3, persistent error remains; no success manufactured                                                                                    |
| stale-retry                                                                                                                   | Inspect actual ready/error rendering                                                                                            | Ready register rendered without a visible retry control. StrictMode's repeated initial read consumes first-call failure; no explicit successful retry journey established |
| evidence-loading                                                                                                              | Hold evidence/progress reads, then explicit fixture release                                                                     | status text Verifying Jira evidence… / Observing at most150 records…; settles to unavailable/current-viewer evidence and bounded observation0%, not global completeness   |

review-stale-version remains contract-tested, not a browser action journey. Empty/identity-failure/
assignment/export-failure/deletion scenarios were not exercised as additional H browser workflows.
No consent offer/confirmation/withdrawal/replacement mutation, assignment, reopening, cancellation,
deleting, arbitrary update, corrected creation, receipt replay, impact-provider request or local
export download was performed. Visible unsupported controls were not activated for fictitious success.

## Automated accessibility observations

| Check                                    | Actual automated observation                                                                                                                                                                                             | Human evidence                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Forward Tab                              | From programmatically positioned Create decision: View my assignments → Status → Project key → Owned by me → Apply filters → View details → Load more; later traversal returns through browser/body and harness controls | NOT EXECUTED                                 |
| Shift+Tab                                | Reverse traversal includes fixture controls, Load more, View details, Apply filters; screenshot/DOM focus state captured                                                                                                 | NOT EXECUTED                                 |
| Visible focus                            | Focus-visible true on sampled app controls; computed outline3px solid rgb(133,184,255), offset2px                                                                                                                        | NOT EXECUTED; contrast finding below         |
| Enter                                    | Synthetic Enter opens selected decision; focus remains on View details button                                                                                                                                            | NOT EXECUTED                                 |
| Space                                    | Synthetic Space on commitment list button opens details; loaded heading receives focus                                                                                                                                   | NOT EXECUTED                                 |
| Escape                                   | On commitment detail, closes and restores Fictional follow-through button. On ordinary nonmodal decision detail, no close action observed; no modal trap requirement invented                                            | NOT EXECUTED                                 |
| Validation names/errors                  | Title/description/rationale/project labels present. Title error uses aria-invalid true and aria-describedby to actual error node; role alert displays Check the highlighted fields.; authored values retained            | VoiceOver NOT EXECUTED                       |
| Loading/error discoverability            | role status and role alert nodes contain the actual recorded messages. AX snapshot contains18 exposed named buttons with no unnamed button in that snapshot                                                              | Actual announcements/rotor NOT EXECUTED      |
| Focus after recovery/cancel              | Form Cancel and persistent permission Try again leave activeElement body in recorded observations                                                                                                                        | Concern requiring review; human NOT EXECUTED |
| Reflow                                   | Width640: draft form and reviewer view scrollWidth640. Width320: draft form scrollWidth320; reviewer scrollWidth330                                                                                                      | Automated finding below; human NOT EXECUTED  |
| Zoom200% /400%                           | Native browser zoom NOT EXECUTED; width640/320 layouts only approximate the viewport pressure of zoom on a1280-wide display                                                                                              | NOT EXECUTED; no zoom PASS                   |
| Real VoiceOver names/roles/announcements | No spoken transcript or actual VoiceOver control available                                                                                                                                                               | NOT EXECUTED                                 |

[Commitment AX snapshot](evidence/R-G01H-local-accessibility/commitment-accessibility-tree.json)
supplements the DOM findings only. It does not establish screen-reader usability or announcement
frequency. The harness wrapper itself adds a heading and test controls; those must not be mistaken
for production landmarks/navigation. No global keyboard trap or full focus-order audit is claimed.

The raw observation named `empty-form-native-validation` is a driver label, not proof of native
validation UI: the actual production form has noValidate, so the observed alert/error came from
adapter validation. The browser Validity API separately reported required-title invalid and
validationMessage Please fill out this field. No native popup/VoiceOver announcement is claimed.
After correcting the title without resubmission, the previous field error/aria-invalid remains;
complete corrected-create recovery is unsupported and not marked PASS.

## Findings, measured contrast and evidence

No implementation fixes were authorized or applied.

### H-A11Y-01 — focus indicator below the approved contrast target

On the actually focused View details button, focus-visible true, the rendered computed outline is
**#85b8ff on #ffffff, 2.04:1** (3px solid,2px offset). This is below the F procedure's3:1 focus/control
target. Record as an observed focus-contrast defect for independent accessibility review, not a
complete WCAG conformance determination. [Focused screenshot](evidence/R-G01H-local-accessibility/06-focus-contrast.png).

Contrast was calculated from the current rendered computed foreground/background colors with
sRGB relative luminance and `(Llight+0.05)/(Ldark+0.05)`. Transparent backgrounds were composited
through opaque ancestors; no image backgrounds were accepted in these samples. This is live
computed-style measurement, not raster-pixel sampling or a token-only assertion.

| Rendered sample                   | Foreground / background | Ratio      | Sample result                        |
| --------------------------------- | ----------------------- | ---------- | ------------------------------------ |
| Summary16px                       | #44546f / #f7f8f9       | 7.20:1     | Above4.5:1 normal-text target        |
| Timestamp12.8px                   | #626f86 / #ffffff       | 5.08:1     | Above4.5:1                           |
| Create decision16px               | #ffffff / #0c66e4       | 5.20:1     | Above4.5:1                           |
| Approved lozenge11.04px           | #216e4e / #dcfff1       | 5.76:1     | Above4.5:1                           |
| Portability warning12.8px         | #5d4a00 / #fff7d6       | 7.99:1     | Above4.5:1                           |
| View details12.8px                | #0c66e4 / #ffffff       | 5.20:1     | Above4.5:1                           |
| Permission-error heading24px bold | #ae2a19 / #ffffff       | 6.68:1     | Above3:1 large-text and4.5:1 targets |
| Keyboard focus outline            | #85b8ff / #ffffff       | **2.04:1** | **Below3:1 target**                  |

These selected samples do not cover every hover/error/focus state, disabled-opacity combination,
control boundary or rendered pixel. No full contrast PASS or disabled-control defect is inferred.

### H-A11Y-02 — horizontal overflow in reviewer layout at320 CSS pixels

At innerWidth/clientWidth320, reviewer detail produced document.scrollWidth330: **10px horizontal
overflow**. register-column/detail-column bounds extend from left16 to right330, beyond the viewport.
Draft edit at320 and both tested views at640 had no measured document overflow. This is an observed
narrow-layout defect, not evidence about native400% zoom or every responsive view.
[320px reviewer screenshot](evidence/R-G01H-local-accessibility/07-reflow-review-320.png);
[320px draft screenshot](evidence/R-G01H-local-accessibility/07-reflow-draft-edit-320.png).
Full-page screenshots can include overflow; the CSS viewport and measured bounds in observations
are authoritative. Images scaled by a report viewer do not change the tested viewport.

### H-A11Y-03 — focus falls back to body after dismissal/failed retry

After cancelling the creation form, activeElement is body rather than the invoking Create decision
button. That Cancel was a scripted DOM click. After actual synthetic Enter on the persistent
permission Try again button, activeElement also becomes body following loading/error rerender.
These are recorded focus-restoration concerns requiring independent/manual assessment; do not
present them as a human-keyboard finding. By comparison, commitment Escape restoration was observed
working under the automated key probe. [DOM/focus transcript](evidence/R-G01H-local-accessibility/observations.json).

### Coverage limitation — stale-retry did not expose an explicit recovery journey

The ready register, not a visible failure/retry action, rendered in the stale-retry scenario.
StrictMode and the fixture's first-read-only failure mean the expected failure can be superseded by
a second initial read. This does not prove a forbidden automatic mutation retry; no mutation was
attempted. Successful explicit error→retry→success coverage remains unestablished for this fixture.
The permission fixture does demonstrate an explicit new read with persistent denial, not success.

## Browser diagnostics and isolation scope

[Browser evidence](evidence/R-G01H-local-accessibility/browser-evidence.json) records:

- 29 intercepted page HTTP requests /29 distinct URLs and30 Network response events;

- no blocked external page attempts; local Vite WebSocket only;
- zero Runtime exception events and no console.error console calls;
- one network Log error: **404 for http://127.0.0.1:5173/favicon.ico**, also present in Network responses;
- Vite connecting/connected debug messages and React DevTools informational text. The text mentions
  react.dev; it is not an observed request to that origin.

The favicon404 is a local development diagnostic, not a hidden PASS or a live provider call.
The retained JSON redacts only the ephemeral local Vite WebSocket token. Page-target Fetch restrictions were enabled before navigation. Data/blob loopback resource patterns
were permitted by the existing restriction but no export download was executed. No claim covers
browser-global background services, other targets, popups, workers or every possible WebSocket/frame
path. Human VoiceOver/host integration cannot be inferred from this network evidence.

Two failed driver attempts are kept separately:

1. Initial Enter probe exited1 on a DOM wait timeout without opening detail; no external attempt or
   mutation. [Failure](evidence/R-G01H-local-accessibility/initial-enter-driver-failure.json) and
   [log](evidence/R-G01H-local-accessibility/initial-enter-driver.txt).
2. A native-key mapping attempt made Enter work but later stalled after an internal Chrome Help
   target became visible and the app page became hidden, pausing animation callbacks. A separate
   target/DOM probe observed chrome://settings/help and hidden:true. It was deliberately interrupted
   (exit130). [Partial observations](evidence/R-G01H-local-accessibility/driver-partial-observations.json)
   and [log](evidence/R-G01H-local-accessibility/native-key-driver.txt). A subsequent cleanup connection
   failed (exit1) because the test endpoint had already closed. This was not application mutation or
   human accessibility evidence. Other browser sessions were not changed.

The final driver used portable CDP key fields with text for Enter/Space, omitted conflicting native
key codes, and activated the test page explicitly. Final execution exited0 and wrote all evidence;
no harness assertion, state script or production control was changed to make it pass. Driver
success does not erase the earlier failures or establish isolation for the internal Help target.

## Evidence inventory, manual gaps and disposition

Evidence directory: [R-G01H-local-accessibility](evidence/R-G01H-local-accessibility/).
The bundle contains26 files including its manifest: ten original PNG screenshots; final JSON DOM/layout/color/diagnostic records;
a separate AX snapshot; preserved failed-driver/partial evidence; executed driver and command logs;
environment/source provenance and the production-isolation result. The [SHA-256 manifest](evidence/R-G01H-local-accessibility/manifest.json) lists the
exact bundle files. Screenshots are direct browser captures and were not edited.

Representative captures: [register/detail](evidence/R-G01H-local-accessibility/01-register-detail.png),
[commitment focus](evidence/R-G01H-local-accessibility/02-commitment-focus.png),
[validation error](evidence/R-G01H-local-accessibility/03-validation-error.png),
[loading](evidence/R-G01H-local-accessibility/04-loading.png),
[permission error](evidence/R-G01H-local-accessibility/05-permission-error.png).
Full DOM text is retained in observations.json; there is **no spoken VoiceOver transcript**.

Human keyboard navigation, reverse traversal, physical Enter/Space/Escape, visual human focus
assessment, VoiceOver names/roles/announcements/rotor, native200%/400% browser zoom and manual
reflow/contrast inspection are **NOT EXECUTED**. Automated results are expressly separate. Forge
iframe/bridge/real identity/permissions/customer content are **NOT RUN/BLOCKED** without separate
scope. Unsupported consent, participation, deletion, lifecycle and receipt workflows remain excluded
from successful coverage. No new security blocker was observed in the tested supported scenarios.

Only this new H report and its evidence bundle were added. Existing harness and all earlier reports
remain byte-identical to preflight; tracked baseline/index remain unchanged. Final report formatting,
relative-link, whitespace and exact-scope checks are recorded at handoff. No full backend/frontend
regression, dependency audit or Forge lint rerun was required by this limited execution; the G.5
results and five unresolved frontend highs / MAJOR_VERSION_RULE remain **previous evidence**, not
new H verification or cleared risks.

**F10 PARTIAL; M24-42 NOT RUN; ADR-10/M24-47 unresolved.** No source/dependency/lockfile/manifest/
scope/CI change, Git publication, Forge deploy/install/activation/tunnel, live Jira operation, permission
or application-data mutation, billing or paid-service activation. No R-G02. Stop after evidence
collection for independent review of the findings and incomplete requirements.
