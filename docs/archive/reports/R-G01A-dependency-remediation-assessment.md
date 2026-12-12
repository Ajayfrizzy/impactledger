# R-G01.A dependency remediation assessment

## Authority and baseline

Local investigation/design only, 2026-11-20 Africa/Lagos. Clean `develop`, commit
`c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1` verified before work. Read AGENTS.md and
merged R-G00 architecture, plan and matrix. No applicable persistent skill is required for this
non-OpenAI dependency investigation. Only this report is added. ADR-10/M24-47 remain unresolved.

## Reproduced evidence

`npm audit --prefix static/hello-world --json` and its `--omit=dev` counterpart both report five
high package nodes, no other severity findings (audit failure exit 1). Raw JSON:
`/tmp/rg01-full.json`, `/tmp/rg01-prod.json`. These are temporary evidence, not release artifacts.
One underlying [upstream advisory](https://github.com/ProseMirror/prosemirror-view/security/advisories/GHSA-c8x8-7fp4-3x9w)
GHSA-c8x8-7fp4-3x9w affects paste handling below 1.42.3; 1.42.3 supplies validation.
Affected installed nodes: bridge 7.2.1; adf-schema 56.7.3; adf-schema-generator 4.0.4;
editor-prosemirror 8.0.3 and nested 9.0.0; deduplicated prosemirror-view 1.41.5.
Five audit names are dependency-propagated findings, not five distinct vulnerabilities.
Historical 17 full-graph highs remain separate R-G00 evidence; their disappearance is not a fix.

## Requirements, duplication and complete paths

Frontend direct runtime pins: bridge 7.2.1, React/ReactDOM 19.3.1. Bridge requires schema ^56.7.0;
schema requires editor ^8.0.0 and generator ^4.0.0; generator requires editor ^9.0.0.
Both installed editor versions require view **exactly 1.41.5**, model 1.25.4, state 1.4.4,
transform 1.10.5 and their other ProseMirror modules exactly. Thus ordinary `npm update` cannot
legitimately replace that leaf. The two editor wrappers are duplicated; view/model/state/transform
are shared in the current lockfile. Do not conflate duplicate wrappers with duplicate view instances.

Every simple dependency path from bridge to the affected view in the current lockfile is below;
cycles are cut on repeated nodes. Paths are physical lockfile locations, preserving nested identity:

- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-commands → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-dropcursor → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-dropcursor → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-history → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-history → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-keymap → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/adf-schema-generator → node_modules/@atlaskit/adf-schema-generator/node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-commands → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-dropcursor → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-dropcursor → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-history → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-history → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-keymap → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-state → node_modules/prosemirror-view`
- `node_modules/@forge/bridge → node_modules/@atlaskit/adf-schema → node_modules/@atlaskit/editor-prosemirror → node_modules/prosemirror-view`

Other incoming view requirements are compatible ranges: dropcursor ^1.1.0, history ^1.31.0,
state ^1.27.0. State/model dependency cycles do not create additional distinct installations.
Installed bridge peer TypeScript >=5.0.0 is satisfied by 6.0.3. Editor wrappers have no declared
peerDependencies; absence of peers is not a compatibility warranty. Keep React 19 and existing
Vite/TypeScript pins unchanged. Package manifests and lockfile, not only npm ls indentation,
are the source of these requirements.

## Upstream options and recommendation

Read-only npm registry metadata on 2026-11-20: bridge latest 7.3.0 still depends on schema
^56.7.0. Editor latest 9.0.0 still pins view 1.41.5. Schema latest 57.7.47 uses editor ^9.0.0
and generator ^4.0.0; generator latest 4.0.4 still uses editor ^9.0.0. Therefore upgrading bridge
alone is not an evidenced security fix, and upgrading schema major does not remove this pin.
No upstream-only compatible solution was established today.

Recommended candidate for separate independent approval: preserve every direct dependency and add
an exact, parent-scoped override for prosemirror-view 1.42.3 beneath **both** editor-prosemirror
versions in the frontend package boundary. It deliberately overrides upstream exact requirements;
it is not asserted safe until clean-install/build/regression review. Example proposed npm override
shape (not applied): `"@atlaskit/editor-prosemirror": { "prosemirror-view": "1.42.3" }`.
Verify npm's override ancestry behavior for both nested wrappers in an isolated authorized experiment;
all additional view consumers must resolve consistently to the patched instance, or stop and revise
the design. Do not introduce a second incompatible model/state family to satisfy the override.
Only proposed maintained edits: frontend package.json, frontend package-lock.json, and a separately
authorized implementation evidence report/test if required. Root package boundary stays unchanged.

Alternative: wait for supported editor 8.x/9.x releases with patched exact pins; preferable upstream
ownership but availability unknown. Direct patched-view dependency alone may leave nested vulnerable
copies and is rejected as proof. A global override is broader than necessary. npm audit's bridge
5.8.0 major downgrade is rejected without compatibility proof. No force/legacy-peer-deps, blanket
suppression, advisory severity change, package vendoring or paid service.

Security provenance: npm reports 1.42.3 tarball at registry.npmjs.org/prosemirror-view and SHA-512
`sha512-oTN7EtH+CpwxU9NrwEYWd0UZ4JUx7l048l5A2Xppm4p/60isZYLnth9QVQmC3VRIvdrIWCxwZSd+Uz791G31/w==`.
Before installation approval, review publisher/provenance and upstream patch diff; at implementation
verify registry origin and generated lock integrity, unexpected scripts/dependency changes, license
and tarball contents. Metadata/integrity alone does not prove trustworthy code or compatibility.
There is a zero-cost candidate, not an approved verified fix. If scoped resolution or API regression
checks fail, block remediation and request an upstream fix rather than forcing installation.

## Application reachability and production behavior

Source uses bridge invoke and view.getContext, native form controls and text rendering; no source
ProseMirror EditorView/editor import was found. Bridge's `out/view/adf-renderer.d.ts` imports a
DocNode type from schema, while corresponding JavaScript contains iframe messaging rather than a
schema runtime import. Existing generated build chunks contain no literal EditorView, handlePaste,
clipboardParser, parseFromClipboard or prosemirror matches. These are useful negative observations,
not full module-graph or runtime proof: minification can remove names and existing build artifacts
are not a newly generated authenticated baseline. The host's renderer is outside this local bundle.
No affected paste execution was demonstrated, and no unreachability exemption is granted.

Proposed isolated Vite build inspection should capture resolved module IDs and chunk membership,
including dynamic chunks, sourcemaps and CJS conversion. Compare baseline/candidate JS/CSS hashes,
module counts and sizes; identify why any ADF/editor code is included. Browser-check native paste
and bridge invoke/context paths with local mocks. If editor code is reachable, add a local browser
security regression proving untrusted pasted content cannot execute and permitted formatting still
works. Do not reproduce against live Jira. If no editor is reachable, record reviewed module/path
proof and retain patched dependency verification; absence of an execution path does not erase audit
findings. No runtime or bundle rebuild was performed during this assessment.

## Verification design for separately authorized remediation

1. Capture baseline hashes and `npm ls --all --json`; inspect every range and source of deduplication.
   In an isolated local copy, generate only the intended override/lock resolution. Review diff before
   clean install; expect view version/resolved/integrity and necessary dependency metadata only.
2. Run `npm ci --prefix static/hello-world` with no force flags twice in clean isolated directories;
   lockfile stays byte-identical and `npm ls --prefix static/hello-world --all` has no invalid/missing
   peers. Enumerate every view installation and require >=1.42.3, preferably exact approved 1.42.3.
3. Run root `npm audit --json`, `npm audit --omit=dev --json`, and frontend counterparts using
   `--prefix static/hello-world`. Record exit/status/current and historical findings. Require the five
   targeted findings absent because every leaf is patched, not registry omission or suppression.
4. Run `npm run format:check`, `npm run lint`, `npm test`; frontend `npm run lint`, `npm run typecheck`,
   `npm test`, `npm run build` with `--prefix static/hello-world`. Record actual counts; 1,020 backend
   and 113 frontend are historical comparison counts only, not newly run results.
5. Run `npm run verify:release-config` and applicable `npm run verify:release`; inspect scripts before
   execution to preserve no-live-operation boundaries. Run `pwd` then `forge lint` from app root.
   Preserve app ID, runtime, scopes, eight entities, fourteen indexes, 27 resolver contracts,
   25/12/13/14 commitment field counts, export v2 and default BLOCKED admission.
6. Inspect baseline/candidate bundles as above. Existing frontend bridge mocks must preserve invoke
   input/output envelopes, errors and stale-response handling, current-viewer identity/context,
   export downloads and all commitment/participation/evidence flows. Add an isolated bridge contract
   fixture if mocks hide a changed signature. Mock success is not real host integration validation.
7. Review ADF schema/document serialization fixtures and model/state identity across both wrappers;
   exercise editor selection, composition, clipboard, transactions and plugin behavior if reachable.
   Run upstream security regression in a local browser when appropriate; no exploit payload is needed
   in this assessment. A later host test requires separate financial and live-operation authorization.
8. `git diff --check`, exact allowed-file inventory and independent security/code review before any
   publication. Keep ADR-10/M24-47, F10 and financial/platform gates open until their required evidence
   and owner dispositions actually exist. No automatic release or risk acceptance.

## Assessment verification and disposition

Only this Markdown report was created. Targeted Prettier, relative-link and whitespace/scope checks
are required at handoff; no runtime tests are claimed. No package installation, lock/dependency
change, override application, runtime/manifest/schema/scope/CI modification, Git publication,
Forge/Jira/billing operation or paid service occurred. Stop for independent technical approval of
the proposed scoped override experiment; upstream compatibility and bundle reachability remain
explicit uncertainties.
