# R-G01.J post-merge synchronization and next-gate preparation

## Conclusion and evidence boundary

Local synchronization **PASS**: develop fast-forwarded to the independently verified PR #33 merge,
`1f509e291f12a341d67b5fc0317059399a91ea3e`, tree
`146a8d03ea69b1fb9e6638e598f081fa09043fcc`. No later remote develop commit was present.
Local application regressions passed. Overall R-G01/release acceptance remains **INCOMPLETE**:
five frontend high dependency findings, the historical verifier's obsolete baseline pin, manual
accessibility gaps, Forge approval and platform/financial gates remain explicit below.

This is a local, uncommitted synchronization/evidence/planning report. No new production implementation,
commit, push, PR, merge commit, staging/main update, deployment, installation, upgrade, activation,
live Jira operation, permission/data mutation, dependency change, CI change or billing operation.
The sole Git integration operation was the authorized fast-forward, not a new merge commit.
No R-G02 or R-G03 work began.

Read AGENTS.md, the [R-G00 architecture](../architecture/R-G00-release-gate-closure-architecture.md),
[closure plan](../plans/R-G00-release-gate-closure-plan.md),
[evidence matrix](R-G00-evidence-and-decision-matrix.md), and the preserved R-G01 research,
[harness design](../architecture/R-G01F-local-accessibility-harness-design.md),
[G/G.5 report](R-G01G-accessibility-harness-implementation.md),
[H execution](R-G01H-local-accessibility-execution.md),
[I remediation](R-G01I-accessibility-remediation.md) and
[local procedures](../testing/R-G01-local-accessibility-procedures.md).
Current source, tests, module graphs and new command output supplement historical reports.

## Preflight and preservation inventory

Inventory captured before any branch change at `2026-11-21T21:35:47.516617+00:00`:

| Item                                | Before synchronization                                              |
| ----------------------------------- | ------------------------------------------------------------------- |
| Branch                              | fix/rg01i-accessibility-remediation                                 |
| HEAD                                | a9b42ef6f2200ce1e1d7b0f92c9082bbc02b52a9                            |
| Tree                                | 146a8d03ea69b1fb9e6638e598f081fa09043fcc                            |
| Tracked working-tree diff           | Empty                                                               |
| Staging index                       | Empty                                                               |
| Stashes                             | None                                                                |
| Local develop                       | c032c15b12ef93d71525612338d4b996b142c2b3                            |
| Initially cached origin/develop     | c032c15b12ef93d71525612338d4b996b142c2b3                            |
| Local staging, retained             | e5e8ee5ea292b442cf094311c465bf2d5fa8d853                            |
| Local main, retained                | 749f49ae0bbaebd483fc27234695f4ef254a28cb                            |
| Cached origin/staging               | 9cda47b2984227eba6ad6070a280819b3e37edcf                            |
| Cached origin/main                  | 749f49ae0bbaebd483fc27234695f4ef254a28cb                            |
| Relevant artifacts hashed           | 129 files: 23 tracked report/evidence files and 106 untracked files |
| Relevant ignored docs/harness files | None found in docs and tests/accessibility-harness                  |

The tree was clean **only for tracked files**. Existing A–H reports, F architecture/procedures,
ten harness source/check files, H evidence and 61 unpublished I evidence artifacts were untracked.
Ignored node_modules and frontend build output were also present; those are installed/generated
inputs/outputs, not a substitute for the research/evidence inventory. No ignored evidence was removed.
No stash, forced checkout, reset, clean, rebase, force-push or evidence rewrite was used.

The complete preflight path/state/SHA-256 inventory is reproduced in the appendix. An additional
machine-readable copy is `/tmp/rg01j-preflight.json`. All **129/129 hashes** and the exact **106/106
untracked paths** were checked again after synchronization and regression execution; none changed
or disappeared. This report is the only new repository file introduced by J. Installed dependencies
were reused; ignored production build output was regenerated and compared with reviewed I output.

## Synchronization commands and actual results

1. Read-only preflight: `git status --short --branch`, HEAD/tree and local/remote ref queries,
   `git diff --name-only`, `git diff --cached --name-only`, `git stash list`, and
   `git ls-files --others --exclude-standard` / `--others --ignored --exclude-standard` over relevant
   paths. Both diffs/index and stash list were empty. SHA-256 snapshot preceded mutation.
2. `git fetch origin` — exit0. Remote develop equals the expected merge; its only commit beyond
   local develop was `1f509e2 ... (#33)`. No unexpected additional commits to investigate.
3. `gh pr view 33 --json state,mergedAt,mergeCommit,baseRefName,headRefOid,url` — initial sandbox
   network denial; network-enabled read exit0. [PR #33](https://github.com/Ajayfrizzy/impactledger/pull/33)
   is MERGED into develop at `2026-11-21T20:43:55Z`, merge commit
   `1f509e291f12a341d67b5fc0317059399a91ea3e`, published head
   `a9b42ef6f2200ce1e1d7b0f92c9082bbc02b52a9`.
4. `git diff --stat a9b42ef6f2200ce1e1d7b0f92c9082bbc02b52a9 origin/develop` — empty.
   Both complete trees are `146a8d03ea69b1fb9e6638e598f081fa09043fcc`: direct content identity,
   rather than a timestamp-only provenance assertion.
5. `git switch develop` — exit0; untracked work retained, no path collision/conflict.
6. `git merge --ff-only origin/develop` — exit0, fast-forward c032c15→1f509e2. No new commit.
7. Final `git fetch origin` and ref verification — exit0; remote still at the expected commit/tree.
   Local develop, HEAD and origin/develop are equal. Local staging/main retain their preflight SHAs.

The merge adds the expected26-file I publication package: three UI/test modifications, the I report
and22 selected evidence files. Compared with c032c15, the only frontend changes are:

- static/hello-world/src/App.tsx
- static/hello-world/src/App.test.tsx
- static/hello-world/src/styles.css

The report and selected evidence are present. No backend, resolver, manifest, dependency/lockfile,
authorization, persistence, lifecycle or configuration change was introduced by synchronization.
The publication branch remains intact. Fetch updated remote-tracking knowledge; it did not promote
or rewrite any remote branch.

## Local verification and exact results

Node24.22.1/npm11.19.1, existing installed dependencies. Commands ran from the app root unless
frontend working directory is stated. No npm ci/install/update or aggregate verify:release (which
runs npm ci) was invoked. Its applicable non-installing components ran individually.

| Command                                                      | Working directory         | Exit and actual result                                                                      |
| ------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------- |
| npm test                                                     | root                      | 0;1020 tests,15 suites,1020 pass,0 failed/skipped/todo/cancelled                            |
| npm run lint                                                 | root                      | 0                                                                                           |
| npm run format:check                                         | root                      | 0; includes preserved harness source                                                        |
| npm run verify:release-config                                | root                      | 0;8 entities,14 indexes,27 resolvers,2 relative assets, no editor/ProseMirror bundle marker |
| npm run lint                                                 | static/hello-world        | 0                                                                                           |
| npm run typecheck                                            | static/hello-world        | 0                                                                                           |
| npm test                                                     | static/hello-world        | 0;124 tests,3 files PASS                                                                    |
| npm run build                                                | static/hello-world        | 0; typechecked production Vite build and asset verifier                                     |
| node tests/accessibility-harness/contract-check.mjs          | root                      | 0; complete unchanged G.5 assertions below                                                  |
| node tests/accessibility-harness/verify-isolation.mjs        | root                      | **1; Baseline mismatch**, before any build; historical pin unchanged                        |
| Temporary current-production/harness graph builds            | separate temporary copies | 0 /0;161 production and31 harness parsed modules;2 /1 JS chunks                             |
| Harness standalone tsc                                       | temporary harness copy    | 0; exact command below                                                                      |
| Preserved I browser regression driver, temporary output path | root                      | 0;14 core journeys,30 observations,8 reflow checks                                          |
| npm audit --json                                             | root                      | 0; zero findings                                                                            |
| npm audit --omit=dev --json                                  | root                      | 0; zero findings                                                                            |
| npm audit --json                                             | static/hello-world        | **1; five high findings**                                                                   |
| npm audit --omit=dev --json                                  | static/hello-world        | **1; same five high findings**                                                              |
| pwd, then forge lint                                         | root                      | **1; MAJOR_VERSION_RULE**,0 errors/0 warnings/1 approval                                    |

Initial sandbox audit attempts failed registry DNS resolution and npm log-directory permissions;
the read-only network-enabled reruns yielded the actual advisory results above. These infrastructure
failures are not clean audits. Forge15.0.0 also printed its15.1.0 update notice; no upgrade occurred.
Its scope-modification/default-environment major-version approval is the already recorded finding,
not new authorization to change scopes or deploy. No new application regression failure observed.
GitHub Actions was not run/rerun: the user reports its usage allowance unavailable. Successful
local checks do not replace unavailable GitHub CI evidence or independent review.

Raw local command logs/exit ledger: `/tmp/rg01j-checks/` (`results.json`, `audits.json`, named
command logs, audit JSON, `forge.txt`, `temp-checks.json`, `browser.txt` and asset/module assessment).
These temporary paths are local execution evidence, not published or durable release artifacts.

### Harness security and isolation boundary

The unchanged contract runner reports10 adapter assertions,11 differential description assertions,
302 registry/field/differential comparisons, approved-decision immutability, two unsupported deletion
cases, six export/reset/deferred/pagination/review cases,10 contextual policy comparisons,9
unsupported/consumed-step checks,10 production decision-service comparisons and sequential draft
success/stale/unsupported checks. These are differently grouped assertions, not an invented single
unit-test total. Original negative-limit, description-boundary, revoked/stale-consent and immutable
approved-edit protections remain. No scripted lifecycle edge or generic success fallback was added.
Fictional scenarios do not validate production identity, authorization or transaction correctness.

**Required verification adaptation:** the G.5 verifier pins c032c15/tree05aed2 and forbids production
drift. Running it against the authorized merged UI must reject; its current exit1 is retained and
is not claimed PASS. A future separately reviewed post-merge procedure should pin exact
1f509e2/tree146a8d0, build an immutable archive of that reviewed tree and require current/archived
asset equality, plus production real-bridge/no-harness and harness test-adapter/no-provider module
checks. Preserve the old verifier and all historical comparisons. No maintained verifier or baseline
was edited in J.

A limited explicit **current-build assessment**, distinct from that historical verifier, ran in
`/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/rg01j-yaoal7ac`. Python copied the current frontend (excluding node_modules/build), linked the existing
installed dependencies, copied the unchanged ten harness files and copied current src to harness/app.
A temporary Vite recording plugin captured moduleParsed static/dynamic edges and generateBundle
chunk memberships in each copy. Both builds exited0. Assertions required nonempty graphs/chunks,
production real @forge/bridge, no harness/adapter/controller/scenario modules in production,
harness copied App and adapter, and no Forge bridge/API/KVS modules in the harness. Results:
161 production module records/two chunks,31 harness records/one chunk; all checks passed.
The normal root build and separate production copy both match **every** reviewed I output hash:

| Reviewed output                   | Current SHA-256                                                  |
| --------------------------------- | ---------------------------------------------------------------- |
| index.html                        | fd0acb57297580ae6ad0c0a24554394f226a9913bcccdcdaf40b482333945b04 |
| assets/index-BTlFxcy6.css         | 22a1d29a59c0030949f728ef741ae3840fb420465f578ec52b00bc911921390a |
| assets/iframe-resizer-BV-1pUCT.js | 16e0871ddb0d0644733eeb82c2e9fdb91feaffa6fa82179bbe1dcf7766c7c0ef |
| assets/index-DTfn-uIG.js          | 2f41fc34b8db18ed9474dce5101c3008ec6b907c5df43ddf9bc2cae73a065f91 |

This establishes no new production asset/module differences at the synchronized source identity;
it does not turn the old baseline verifier green or prove browser-wide/Forge-hosted isolation.
Source copies and all129 original evidence hashes were retained and checked. The temporary diagnostic
plugin and browser-driver output-path substitution were outside the repository; no harness fixture,
expected response, assertion, production source or build configuration was changed.

Standalone harness command, from the temporary harness directory:

```sh
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop main.tsx bridge.ts controller.ts scenarios.ts validation.ts vite.config.ts
```

### Accessibility browser regressions

Ran the retained I browser-regression-driver.mjs, copied to a temporary path with only its output
directory changed to `/var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/rg01j-yaoal7ac/browser`. Used actual headless Chrome158.0.8127.37/CDP1.3,
1280×900 initial CSS viewport/deviceScaleFactor1. Fresh fictional harness, no account/provider data.
Server: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173` in the temporary harness.
Driver: `node /var/folders/5p/vmd8v0515xs5x1ls24z523yc0000gp/T/rg01j-yaoal7ac/browser.mjs http://127.0.0.1:5173`.
The loopback server was deliberately stopped afterward (exit130); Chrome closed in driver cleanup.

Fresh run UTC `2026-11-21T21:42:06.131Z`–`2026-11-21T21:42:09.415Z`.14 core journeys include current reviewer acceptance,
revoked/old-cycle/replaced/wrong-role/not-independent/frozen/withdrawn rejection/read states,
draft/proposed editing, approved/superseded/archived immutable controls and unauthorized draft.
The contract suite, rather than visible buttons, remains the contextual-envelope parity evidence.
No unsupported consent/participation/deletion/lifecycle success was manufactured.

30 automated observations include loading/error/explicit recovery, creation/edit cancellation,
detail closure, commitment Escape restoration and eight reflow cases. Draft editing and reviewer
views both measured document scrollWidth==clientWidth==viewport at320/400/640/1280 CSS pixels;
no overflow in these samples. Current computed keyboard outline #0c66e4 on white measures5.2026:1
(previous H #85b8ff measured2.04:1). 3px outline and2px offset retained. I's broader reviewed
light/dark focus evidence is preserved; J did not rerun its separate72-sample supplementary driver.

29 intercepted page HTTP requests,0 disallowed requests,0 Runtime exceptions,0 console.error
messages. Three benign Vite/React console messages and a local favicon404 are recorded. Page target
HTTP interception and the observed local Vite WebSocket do **not** prove browser-wide, popup, worker,
installed-extension or host containment. Only the driver output destination changed; prior evidence
and screenshots were not regenerated in place. New screenshots/DOM/AX/network records remain in
the temporary browser directory. Automated key events and AX snapshots are not human keyboard or
VoiceOver evidence; viewport emulation is not native zoom.

## Findings resolved locally and remaining gates

| Gate/finding                | Current evidence and disposition                                                                                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H-A11Y-01 focus contrast    | Merged I corrects outline to #0c66e4; fresh browser sample5.20:1 versus2.04:1. Locally remediated for tested contexts; no universal contrast claim.                                                                                                              |
| H-A11Y-02 reviewer reflow   | Merged detail-column min-width:0 removes intrinsic-width overflow; both layouts pass fresh320/400/640/1280 measurements. Locally remediated for tested contexts.                                                                                                 |
| H-A11Y-03 focus restoration | Merged refs/effects and11 frontend regressions retain create/edit cancel, retry success/failure and dismissal handoffs;124-test suite and fresh browser observations pass. Local remediation, not all-workflow/manual certification.                             |
| F10                         | **PARTIAL**, automated semantic/focus/recovery evidence strengthened; no independent human accessibility completion.                                                                                                                                             |
| M24-42                      | **NOT RUN** for required manual/host acceptance; do not relabel from automated local probes.                                                                                                                                                                     |
| Human keyboard              | NOT EXECUTED: physical Tab/Shift+Tab, Enter/Space/Escape, visual focus, trap testing, logical order and restoration across supported paths.                                                                                                                      |
| Actual screen reader        | NOT EXECUTED: VoiceOver/Safari or approved NVDA/Firefox names/roles/states, live announcements, errors and context preservation. No transcript or tester sign-off supplied.                                                                                      |
| Native zoom                 | NOT EXECUTED at200%/400%;320 CSS-pixel emulation does not establish this. Broader actual visual/interaction-state contrast and reflow review remains.                                                                                                            |
| Forge-hosted accessibility  | BLOCKED by separate platform/financial clearance and live authorization; iframe focus/bridge/dialog/download behavior unverified.                                                                                                                                |
| ADR-10 / M24-47             | UNRESOLVED: five high frontend package findings, inherited peer/model compatibility issues and accessibility evidence gaps.                                                                                                                                      |
| Forge MAJOR_VERSION_RULE    | Existing approval requirement remains; no scope change/upgrade authorization implied.                                                                                                                                                                            |
| ADR-05 / M24-53             | UNRESOLVED/PARTIAL: follow-through portability/privacy acceptance not supplied by export-v2 compatibility.                                                                                                                                                       |
| ADR-07                      | UNRESOLVED: owner/privacy/legal retention, erasure, holds, administration and recovery decisions. No cleanup/takeover policy introduced.                                                                                                                         |
| E-G01 / M24-46              | PARTIAL: complete raw reservation/inbound-reference inventory and writer/backfill evidence absent; preserve safeToDelete:false.                                                                                                                                  |
| ADR-08                      | UNRESOLVED: installed tenant/schema/index, actual transaction/lag/lost-ack/permission evidence not established by local fixtures.                                                                                                                                |
| ADR-09 / E-G02 / M24-48     | UNRESOLVED/PARTIAL: exact no-charge eligibility, installations/old versions/residual usage and provider/owner evidence. No paid service or activation.                                                                                                           |
| Operational owner decisions | OD01 non-deployment recommendation retained; OD02–OD10 financial eligibility, operating authority, shutdown/in-flight boundaries, installed inventory, documentation/evidence validity and release gates remain as classified in R-G00; no new closure inferred. |
| GitHub CI                   | Unavailable by user-reported usage allowance; no rerun, billing purchase or CI configuration workaround.                                                                                                                                                         |

No new security/contract blocker was observed in the executed local tests. Existing open gates are
not waived. Production admission remains BLOCKED. Historical53-scenario accounting is not rerun
or reclassified as all-PASS here.

## Dependency freshness assessment

Fresh root full/production audits are clean; frontend full/production audits each have the same five
high **package names**, originating from GHSA-c8x8-7fp4-3x9w, not five independent exploits:

- @forge/bridge7.2.1 → @atlaskit/adf-schema56.7.3 → @atlaskit/editor-prosemirror8.0.3 → prosemirror-view1.41.5.
- The same schema → @atlaskit/adf-schema-generator4.0.4 → nested editor-prosemirror9.0.0 → the same vulnerable view1.41.5.
- Audit nodes: @forge/bridge, @atlaskit/adf-schema, @atlaskit/adf-schema-generator,
  @atlaskit/editor-prosemirror (two installed paths), prosemirror-view. Leaf affected range<1.42.3.

Read-only current registry commands (all exit0; network-enabled, no installation):

```sh
npm view @forge/bridge version dependencies --json
npm view @atlaskit/adf-schema version dependencies --json
npm view @atlaskit/editor-prosemirror version dependencies peerDependencies --json
npm view @atlaskit/react-ufo version peerDependencies --json
```

Results match the previously investigated upstream state: bridge latest7.3.0 still requires schema
^56.7.0; schema latest57.7.47 requires editor^9.0.0 (and is outside bridge's56 range); editor latest9.0.0
still pins vulnerable view1.41.5/model1.25.4; react-ufo latest8.5.0 still peers React^18.2.0, while the
app uses19.3.1. **No newly available compatible upstream remediation was established.** Metadata
alone is not full installation/API/peer compatibility proof. The audit's proposed bridge5.8.0
major downgrade remains unaccepted.

Do not repeat the rejected override experiment without new evidence/authorization.
[A](R-G01A-dependency-remediation-assessment.md), [B](R-G01B-override-compatibility-experiment.md),
[C](R-G01C-dependency-conflict-isolation.md) and
[D](R-G01D-security-reachability-and-resolution-design.md) preserve exact dependency paths,
inherited React peer conflict, override-induced model duplication and the unresolved resolution
policy. Prior absent-editor production graphs constrain observed reachability; they do not remove
installed findings, establish development/host safety or constitute independent risk acceptance.
No dependency, lockfile, peer rule, advisory or threshold was changed/suppressed.

## Proposed next checkpoint: R-G01.K human accessibility evidence

Recommend **evidence collection and verification preparation**, with no new production implementation:

1. Obtain independent review of a separately versioned post-merge isolation procedure at the exact
   synchronized source identity; keep G.5/I historical baselines/results intact. Current J module/
   asset assessment supplies explicit supporting evidence, not a silent replacement of that gate.
2. Arrange an actual human keyboard/VoiceOver operator and use the existing local procedures against
   supported fictional scenarios: physical forward/reverse traversal, activation, Escape, cancellation,
   failed/successful retry, focus preservation, readable live announcements, native200%/400% zoom,
   320 CSS-pixel reflow and measured interaction-state contrast. Record OS/browser/AT/source identity,
   expected/actual behavior, screenshots/transcripts and independent tester sign-off.
3. Keep unsupported workflows explicitly unsupported; do not expand the harness or manufacture
   successful operations to complete an accessibility checklist. Record unavailable cases as such.
4. Keep hosted checks blocked until separately authorized provider/owner no-charge/platform evidence
   exists. Neither local success nor the skipped optional resilience checkpointE proves host behavior.
5. Keep the dependency security track open pending materially new upstream metadata or an independently
   approved narrow resolution/risk-policy decision. No new override, upgrade or repeated clean-install
   experiment is proposed under this authorization.

This is a recommendation only; checkpointK was not begun. The three identified local UI defects
already have reviewed merged corrections. Remaining accessibility acceptance requires human evidence,
not speculative production changes. Any newly observed defect would need a separately authorized,
scoped correction. Dependencies and platform/security policy remain release blockers independently
of whether human local accessibility passes. No settled architecture decision is reopened.

## Final Git state and changed-file scope

Branch develop; HEAD/local develop/origin develop=`1f509e291f12a341d67b5fc0317059399a91ea3e`;
tree=`146a8d03ea69b1fb9e6638e598f081fa09043fcc`. Staging index empty; no tracked source diff.
All earlier106 untracked files remain unchanged. New untracked file:

- docs/reports/R-G01J-post-merge-synchronization.md

The short status retains pre-existing collapsed untracked directories and this new report; it is
not globally clean. Stashes remain absent. Local staging/main retain their preflight identities.
Report-only Prettier, relative local-document link and whitespace checks are performed at handoff;
pre-existing research/harness/evidence files are not reformatted or staged.

## Appendix: complete protected artifact inventory

T=tracked at preflight; U=untracked at preflight. All entries retained the listed full SHA-256 after
synchronization and checks. No relevant ignored artifact occurred in this docs/harness inventory.
Installed/generated ignored directories were not stashed, removed or claimed as historical evidence.

| State | Path                                                                                      | SHA-256                                                          |
| ----- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| U     | docs/architecture/R-G01F-local-accessibility-harness-design.md                            | 5c99394b021d0a1f2932e065bc71d966286589b7c5231780abb076238e1b18b2 |
| U     | docs/reports/R-G01A-dependency-remediation-assessment.md                                  | b17692b730b33075ac020c4c1d685d3bf54323b65afc97c5d5bb27e72434709b |
| U     | docs/reports/R-G01B-override-compatibility-experiment.md                                  | eec80c4c2fdfbe0e735dde904be940686cba5035955c275bb9744feffb8397c8 |
| U     | docs/reports/R-G01C-dependency-conflict-isolation.md                                      | c82ff3cd3d76978635ec6445c755f20acd9af2c1833808850f84c1c7aa3a808b |
| U     | docs/reports/R-G01D-security-reachability-and-resolution-design.md                        | f115c9759f193dc0ef50cc97dcee8d9b2cd79cf127304ab23c1353bce7b19e15 |
| U     | docs/reports/R-G01E-local-accessibility-verification.md                                   | 18339695bf97966f83d23df8bd84fd4c8a5472d10d55f40d940bc68909930319 |
| U     | docs/reports/R-G01G-accessibility-harness-implementation.md                               | 8ab939776582ee922898125ac3d3b5112aece7d6709a0f40f3a78b02809be1fa |
| U     | docs/reports/R-G01H-local-accessibility-execution.md                                      | 5f75bdec818dd525dbf6480bde6db35118cf92bb32d6348f50627f53006a63cf |
| T     | docs/reports/R-G01I-accessibility-remediation.md                                          | 0686f2cf33fbeb0626856c9f40a0ce50eb1534817a69069ad4c42ebb6ee2a67f |
| U     | docs/reports/evidence/R-G01H-local-accessibility/01-register-detail.png                   | 011114f7a64f357f5dd1ab99a93c46344208f7e4a43ffadbfb85660adf740770 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/02-commitment-focus.png                  | a27995860951a0348b4eb8fc1e5cf9d06b10a53c7b62125f4dd45c23dee8dde9 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/03-validation-error.png                  | a2c5ec91d7084efa4739d1492eb8bb83a9d0451949dc06d1247dff44eeb63e18 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/04-loading.png                           | f3ccf0ed1cd42520c33027669fa02ced0d526e676f6943641fa6308f2df0c955 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/05-permission-error.png                  | 2c6653fe98fc42ffcdf97e3266545ebcaf74db1e8bd06609f94f65596b1ebfaf |
| U     | docs/reports/evidence/R-G01H-local-accessibility/06-focus-contrast.png                    | 011114f7a64f357f5dd1ab99a93c46344208f7e4a43ffadbfb85660adf740770 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/07-reflow-draft-edit-320.png             | 1b4328ab893539c09477dea92e7f6880cdbf8b510eab580a698e82a361f9ff07 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/07-reflow-draft-edit-640.png             | 6236919c8b4bbf0ade9a18492a31a2702f56c05c9bcbcbe64002567fdb207b67 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/07-reflow-review-320.png                 | 01e14f1de08857df9d375dba9dc07416cb11b86a677b36220d42dd6df435e179 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/07-reflow-review-640.png                 | 06d4d8ae6ab843fc0d09ad64acf36f7a18fcb1c6eebf8d74c2d567a0c34ecb0a |
| U     | docs/reports/evidence/R-G01H-local-accessibility/browser-evidence.json                    | 09263210ea1a8bb74f98c11da1c46c1a5d7346ebc7f83b31f0beee424eb2b811 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/commitment-accessibility-tree.json       | 14c5aca9e8458c62e7d2692286c9442bf443c024ca45f859aa8e8c6483c59755 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/contract.txt                             | 26577f5000d296d18e6c232ec0d72282d1293fd0b083365556c70a16502c13de |
| U     | docs/reports/evidence/R-G01H-local-accessibility/driver-partial-observations.json         | 87734ba1bee2ff762411b949a162fa53cadc3ac9c3dadfef0d3f8a4d09ab8156 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/environment.json                         | 859e84ab125fc9e3c4b757f27534c1dfc73bc708ee128a19a63950523bc35996 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/execution-driver.mjs                     | 61ad46076d7dd9e8cf0bebebd7e65acdcd1140ed065cc49db444ad9351fbf37b |
| U     | docs/reports/evidence/R-G01H-local-accessibility/execution.txt                            | 7a666e68712cd9e7ab7ec29a3d25002b4fc273fb26dca3e79d44a44c7280ad66 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/initial-enter-driver-failure.json        | d05208c862cf966eb6f1677d00346a38833b0a68a838f815b033e5e1afca5a06 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/initial-enter-driver.txt                 | 756888d574c29ec99ed1bc3720f1b06f4256115f47a8d88d3d628c08d8570c78 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/isolation-command.txt                    | 69ba97cc1aa4f103e05bcee06b000603d06b330e3fdab733d1946832cad10875 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/manifest.json                            | 690c6120d3879a467e962f99cab2439bbb740c89ff998104167eeb1b36361ddf |
| U     | docs/reports/evidence/R-G01H-local-accessibility/native-key-driver.txt                    | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/native-key-focus-diagnostic.json         | d8d2f60ca44443facbc9bf4de07c0a47310e6bc0b0a25de2b91580ac40e348ba |
| U     | docs/reports/evidence/R-G01H-local-accessibility/observations.json                        | 7c320687a1639c3d64d41cc284904e92c04c1b7847239bc77c548b0d17f22015 |
| U     | docs/reports/evidence/R-G01H-local-accessibility/observations.partial.json                | 55044dec300cf2f7041be02ec6c9c75b2a1d1a824053c59f6b2a27e207e6c6dd |
| U     | docs/reports/evidence/R-G01H-local-accessibility/production-isolation.json                | af6a1f09f9bdcf16b639e1f81a6136b2836c315bce538335fe214e7279167224 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/01-register-detail.png             | e588b14166a1f1472e91e9662e3de4e3f310a0511cf5541a929a9ebdcdcd4bc9 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/02-commitment-focus.png            | 44ce8db445f7be59a15adf0a54424998f80f45a13ad39b48a4dda29195b645a4 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/03-validation-error.png            | a9b177ffd214bd3ecc93e6cd006cdb06908eed6389ddd1ad2dc8d75c1595d97d |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/04-loading.png                     | f3ccf0ed1cd42520c33027669fa02ced0d526e676f6943641fa6308f2df0c955 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/05-permission-error.png            | 2c6653fe98fc42ffcdf97e3266545ebcaf74db1e8bd06609f94f65596b1ebfaf |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/06-focus-contrast.png              | e588b14166a1f1472e91e9662e3de4e3f310a0511cf5541a929a9ebdcdcd4bc9 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-draft-edit-1280.png      | de2635729653c1937d27819d4b0eebdb45ee9d01a00be28c0e4c70d2f6f1e5dc |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-draft-edit-320.png       | d58c95e7be493f159f96aa6368d9e39104a99b0d21aa1838bd147ed724fe0bee |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-draft-edit-400.png       | 6ade5885fd4e4052371580104a2ee4178e644fe3efbfd4f0619f95d10718df29 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-draft-edit-640.png       | 2bd9685cd33ba0291d54e1a1febb164ecaaf5f76e801893e0c34ce0303e10ab2 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-review-1280.png          | 44ce8db445f7be59a15adf0a54424998f80f45a13ad39b48a4dda29195b645a4 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-review-320.png           | 5cb89a1569210070bd46ef9b83adab7e88655109166385b33f1578ea3b98edc5 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-review-400.png           | 50a224f83f9e2acb245e45f298ac0815d74272e59e4f1594a2eae37d1e131c23 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/07-reflow-review-640.png           | a1e4a5ff3338e38f5a37fe6b82ffc51b68ddd6bfd2fc886ad0a3f7ba669b325b |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/08-edit-cancel-focus.png           | 1f24890d1a52e9ad989bc1351cd56e5d86eb87e8f5e868e2c2044177608e6c91 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/09-dark-focus-states.png           | 7c362558bbd918e67046e5f53984e08d14f42df353984c4a3a49dbf3ab6fa7f4 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/09-light-focus-states.png          | 3de080de5189dc5c56a2de637e1911502895974e7ce38940aae8b15bb27b03a3 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/10-commitment-dark-focus.png       | d5743fbef6a397656147aec1e313b8874e7800720b387e537ef48e17eee68b5d |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/10-commitment-light-focus.png      | ce7bd54a01689b6caf50c3c78384547e22e4fd61a981cd7aa23d6d6fab50495a |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/audit-results.json                 | d0e14c5c54b9afe2e5263e35964041a13fb7817f2f8f24a623e68a90ea1d6da7 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-early-failure.json         | 91e37dbee2785a12a74c8f49f4c8a510bb14edc95346d4b3e231ab856c3d6d3d |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-early-failure.txt          | f46e3edc368ffeca32385dd4a73b64b6977605a1269afcdbe61b8c4798e57a72 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-evidence.json              | 3f4d00e15573bb247b9b878c0cd725f022d5ddbced6e777d143ea2cf5ecd8a40 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-final.txt                  | 8e88d8a045f01b9826b11e137257e01d74a8a7a65f291643e3ff79f63c5fd0e4 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-focused-failure.json       | 1ab431b0480cfcf34b97f335c456ccd8553239239d3fb6890db98f821ef4ce44 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-focused-failure.txt        | d594888c541194c808dd10981612c944c917708f950be7c5925a833e75265e0c |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-guarded-failure.json       | 979f354e9d0f60dd97f574f337c634ae59f6032ebe08a31e1baffd72985a52c1 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-guarded-failure.txt        | d3ebdbe492f55e0c903577b15f436dfb0c9e5ec5ecfcb7409a5135dc5e354e96 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-regression-driver.mjs      | 68334d9889a6a0fd0865873590c48de2db9cb9138750aa438e9981bcbefb93a5 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-trace-failure.json         | 074f033a8afec3c6cecb29b2100b02ec79ef1ea582f350941e307e89a20c8ba2 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/browser-trace-failure.txt          | f64f03de3676ec3d74cb80aa6eee7e95387deb03d2018e97eb7e618c3fbda603 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/commitment-accessibility-tree.json | f480b57197904cb04647f62abf14a6ed5039885030b770702311142f5d910c13 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/commitment-focus-driver.mjs        | a01b7b8ade8afc20bd2a79021261f71054c2c2bd047587982e67fe757e885835 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/commitment-focus-measurements.json | 66e593d74672f8f29015f779b9c7c6b307ea54ea66e7331d193827f6054e0d1e |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/commitment-focus.txt               | 402b2e221dbe85310452269b0c6534586e750d717f373f1f1cd250f0214abb1c |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/contract-before.txt                | 26577f5000d296d18e6c232ec0d72282d1293fd0b083365556c70a16502c13de |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/environment.json                   | 88c8bb0f37596e0597b5f12ca0e5fe215c15b8e5c9186acb0b5ad9bf7cdc2ac2 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-0.txt                  | 7f7c6edf0c4ea9461b6c81c38b748ee34ba6855cc9536283500729659b10ef24 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-1.txt                  | e137ed73c297ebe0eb79c6f9eef06dcc24ab119c9cda8fd47f8308ce8233aa06 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-2.txt                  | a1422a85eb947b01e59252acc5f9f94502f99d166388f08b13ff885e505e43cf |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-3.txt                  | 46e23428085a2498d73896f54be5705f39efa4ab7bc97538b1f067e4cc4562cc |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-4.txt                  | c052905327447a5295eb935bb1880e1a756fea99e41ec8ca4f808527976900c6 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/final-check-5.txt                  | 26577f5000d296d18e6c232ec0d72282d1293fd0b083365556c70a16502c13de |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/final-checks.json                  | 1e4453269fd97861916cfa2b7b49e9f44f2ad8b0154391e33c84b5619abb6f93 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/focus-test-first-failures.txt      | 5bbe08eacdd1262b99e66989aa53003872ed2398c660cf5ef142893a8bf1ad0c |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/focused-tests-intermediate.txt     | 24213b75c9fc3c355fcad8a9994879bc3a478ee216450b68405e64202a3329b8 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/forge-baseline.txt                 | 9f6cee13f67d3fe8f8f46d31b808b9681fe2c9bf65e7acd68f3c752ccd4fc2d3 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/forge-comparison.json              | 25a713804f90d139981648bf53402bcdaaf2b5fd4fe5b953f2fb3dcc98803fc1 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/forge-final.txt                    | 9e5dfc59f363a5a74703935109e830deff08dc06c6c0cf3a9a17b7528327d109 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/frontend-tests-final.txt           | 8bdb921c254b08d217caf0708e842195141cb1185a0303c1487291c80f86a4fa |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/harness-module-graph.json          | fd46b06b101e26ee9d49f5ad3b8aba54468f114c9fa159f21d094d807f055f35 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-0.txt                | 7f7c6edf0c4ea9461b6c81c38b748ee34ba6855cc9536283500729659b10ef24 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-1.txt                | b900e8622e8d95f831c5ac7144c71751f6c3f0ea68ecec06d615e4b07246da17 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-2.txt                | a2271b59c49d89e213c7f0f5ce51e71d6b283b5dd1d9382100b93343028df6e6 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-3.txt                | e137ed73c297ebe0eb79c6f9eef06dcc24ab119c9cda8fd47f8308ce8233aa06 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-4.txt                | a1422a85eb947b01e59252acc5f9f94502f99d166388f08b13ff885e505e43cf |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-5.txt                | 77362bd9eb8935e24d719f5d94743c45910fba535da444fc08ab4bc80852e40e |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-6.txt                | 7da1c16c198b6ffb202259067c38800a3271fb4520ba412c2c48336f3965e0a8 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-7.txt                | c052905327447a5295eb935bb1880e1a756fea99e41ec8ca4f808527976900c6 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-check-8.txt                | 26577f5000d296d18e6c232ec0d72282d1293fd0b083365556c70a16502c13de |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/initial-checks.json                | edfaf83a4ab07cf81037070e30fd8b71ea92add0355505fa87b32c85334e3b6e |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-asset-assumption.txt     | 272a972ef4f0306e1d8ac903ec9eb7a22a0a3bba52f607a4db4c1eaf9b8746ae |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-final.txt                | 91f7063a9870cad23e79136337e3b796cc0c9ab5d96dbd0e0906fc863045ee38 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-path-failure.txt         | a8ea70d7906d239cabbd96f52600762717545a9675f503fa83ddbb9b32d1e66e |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-procedure.mjs            | aeba6e2eb47a8fdbacfb11c6bd26edc6cf31cfc9ff8e639d5f18d6973cca8581 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-result.json              | 2bd97977e3722d12a7241152fb82ac447ba9aecf7c0308433df9ba970b9d6d10 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/isolation-virtual-id-failure.txt   | 58821311667cca45cee4f75a58301331952a3df9fb0363976154a4342b0ad142 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/layout-bounds-driver.mjs           | c82ef34333c28866d778fa071d28d8166c6f2c52e9a6ec9d2c75446c406cc296 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/layout-bounds.txt                  | ebd315ed903e2d58707065272ccc23e59d51401bf45199b38ded38f301105742 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/layout-element-bounds.json         | 51d30bb8c28e4bd549364da0575ad66f410ba5a56261d758da8e75c10e581a53 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/manifest.json                      | 8fe05b259cb4e71bd4d0b5154771e8b12e1d843c44e53965f30894834ef819aa |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/observations.json                  | 3f62544b9048a17a70ae30c4f63f1ec855a80e29df2c25788b1a2c310b8be2ff |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/observations.partial.json          | e853a298c86557158b0cf6b8a0d2b90c98d45533b416fed02fbb4db80c1a4d82 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/production-module-graph.json       | 2310da7628074734bfc44c1a737a01a50040e4a2832c9a1ff488129406c0074c |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/reflow-cause-driver.mjs            | c485ea3db7a34bb1b22fe5c1778fdb09d6f0f3c45cbb51468003a91d43a70380 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/reflow-root-cause.json             | 966ea1f6d799e7d216f1212859c482c2461992b633b53f2ba079f85882719763 |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/repeat-module-graph.json           | 5aa3f3f45dfb2d604ef95543995ec560b2a56ac79fa04b125b3766a1e56863b3 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/root-full-audit.json               | 4d59287ed612223daa21789c1ea7dc6b785c9f726576097cd04f210d4ac83da4 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/root-prod-audit.json               | 4d59287ed612223daa21789c1ea7dc6b785c9f726576097cd04f210d4ac83da4 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/scheme-focus-measurements.json     | db08b225e81d6b5e496de2c507be6c31609355e0a2039bd50d101eadea87f0ec |
| U     | docs/reports/evidence/R-G01I-accessibility-remediation/source-changes.patch               | 90342601c2ffb6ac5c032d3621936652bb63bd7a433aee1d0fa297168b596955 |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/ui-full-audit.json                 | 69e4f892c6ca6d471bef61c180ff190d27f8eef4db3acbbe9f1a9936f2f5985f |
| T     | docs/reports/evidence/R-G01I-accessibility-remediation/ui-prod-audit.json                 | 69e4f892c6ca6d471bef61c180ff190d27f8eef4db3acbbe9f1a9936f2f5985f |
| U     | docs/testing/R-G01-local-accessibility-procedures.md                                      | 5adaa54e6770108da6b6515600b8f7233627251e465d6bdc6a4ef94e48a8fa06 |
| U     | tests/accessibility-harness/bridge.ts                                                     | b08cff17c018714f02750d8213d6ca5110c9e146efb5b09707f53123656a0587 |
| U     | tests/accessibility-harness/browser-check.mjs                                             | 02c0d4c537d973af3d1f47d721d8e28f5b347a3eacb40ac1c3de21e35e5268ae |
| U     | tests/accessibility-harness/contract-check.mjs                                            | 9a6862a094e4371c4398296050657d485cc4d93bd51e15e87e85c7271a5b7db8 |
| U     | tests/accessibility-harness/controller.ts                                                 | fb59980751aa4ba14d3f7fd9eb6fe81e60cefe1e7a1776296d9aa722d86d737e |
| U     | tests/accessibility-harness/index.html                                                    | d2a9e0fd7c59e6307f348aad79cdfe0042024456722b53e9e8b4c75b27f74e4e |
| U     | tests/accessibility-harness/main.tsx                                                      | 3ddad40566e096f342de6e85b413e451fa5f55e62102ac4ce5f465b33eb4cdf8 |
| U     | tests/accessibility-harness/scenarios.ts                                                  | 766b34396c700b11b9a50c3fc0da2b996aeb6dafd7f6944d779049ec59357740 |
| U     | tests/accessibility-harness/validation.ts                                                 | 6fc75ae46a4a0a73752308a2e9af73084898bebf1b48476abe8ea2faa635bb55 |
| U     | tests/accessibility-harness/verify-isolation.mjs                                          | 43619032d3f461c52ecf449cd950022ffc04a10792360128b75f8d49beae472b |
| U     | tests/accessibility-harness/vite.config.ts                                                | be9933bdf35400e6d3d9d82683a84c428086c6c8fd8671e291d530ba6d355938 |
