# R-G01.D security reachability and resolution design

## Baseline, authority and method

2026-11-20 Africa/Lagos. Verified clean tracked develop and empty index at
`c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`. Read AGENTS.md, R-G00 architecture/matrix,
R-G01.A/B/C; prior report hashes unchanged. No branch created.
Diagnostic copies `/private/tmp/impactledger-rg01d-uun_13p5/{baseline,candidate}` derive from
C's original-lock baseline and exact B override candidate, including their installed dependencies.
Explicit Node24.22.1/npm11.19.1. These copies retain C's invalid inherited React peer state;
build diagnostics are **not** dependency acceptance or permission to proceed with full regression.

Isolated diagnostic.mjs invokes Vite build with the existing configuration plus a recording-only
plugin. moduleParsed records resolved module IDs and static/dynamic imported IDs; generateBundle
records every emitted chunk's module membership, imports, dynamicImports and code bytes.
No permanent build configuration changed. Both diagnostic commands exit0. No typecheck/full suite
was run or implied by programmatic Vite build. Evidence files in each copy:
`diagnostic-production.json`, `diagnostic-development.json`, `diagnostic-build.log`, generated build.

## Production evidence

Both builds:161 parsed module records; entry chunk159 module memberships; dynamic iframe-resizer
chunk3 memberships (membership totals need not equal unique parsed records). No resolved module ID
or emitted module membership contains prosemirror, editor-prosemirror, adf-schema,
react-ufo or tmp-editor-statsig. This is module-aware evidence, not a minified-string heuristic.

| Emitted chunk                     | Code bytes | Dependencies                                                            |
| --------------------------------- | ---------- | ----------------------------------------------------------------------- |
| assets/index-Bp9f87kq.js          | 354023     | no static chunk imports; dynamically imports iframe-resizer-BqZYCrgo.js |
| assets/iframe-resizer-BqZYCrgo.js | 29186      | static import of index-Bp9f87kq.js; no further dynamic imports          |

All generated asset hashes identical baseline/candidate:

- entry JS: `bf058675365a70533da5585b35003153ba4d5398288f187d58dedecf44e66d31`
- iframe-resizer JS: `739c27ddf748ceb310df1493fdbfc20532d84740e7dc080f48dfb61d1f1d8286`
- index-gASdVB2i.css: `985c6a3b14f2f66ef658560b7b9e63fe11f71fcaffbe0e66e037a4b29f641f7b`

No unexplained production asset differences observed. Full graph JSON retains physical paths and
all static/dynamic edges for review; no remote browser/site accessed.

## Application reachability and development limitation

Source imports bridge invoke and view.getContext; native form/text UI, no explicit ProseMirror
EditorView construction, paste-handler registration or editor APIs. Bridge's ADF DocNode import
occurs in declarations; corresponding out/view/adf-renderer.js uses iframe messaging, not a
runtime schema import. Production build graphs support that local vulnerable editor code is not
part of the emitted ImpactLedger application. Thus no application editor paste execution path
was demonstrated in either tested production build. This is not a declaration of host safety,
absence of all XSS, future bundle safety or permission to ignore installed vulnerabilities.

Development probe uses a middleware-mode Vite server, transforms main.tsx then recursively visits
moduleGraph imports. Both traces contain21 records including source modules, React modules and
bridge/out/index.js. No sensitive package ID appears, but CommonJS bridge's require graph is not
fully expanded by this probe; react-dom/client similarly has no expanded ESM edges. Optimizer
noDiscovery/include-empty avoids treating optimized filenames as complete source provenance.
The server logs a local WebSocket-listen permission warning despite successful transform tracing;
no development browser session or complete development runtime execution was established.
Therefore development non-reachability is **not conclusively proved**. A future separately approved
optimizer-metafile/CJS traversal and local browser module trace should close this diagnostic gap.
No live Jira experiment or vulnerable payload execution performed.

## Model identity

Baseline: shared model1.25.4 and view1.41.5. Candidate: editors8.0.3/9.0.0 still resolve model1.25.4;
view1.42.3 resolves its own nested model1.25.13 because its ^1.25.8 requirement excludes1.25.4.
Wrappers and patched view do **not** share a single model installation in the package graph.
Neither model nor the editor/view packages occur in either production bundle. Consequently these
particular local production assets cannot exchange model1.25.4/1.25.13 Node/Fragment/Schema objects
through those absent implementations. Package-level duplication still exists and would become
relevant if future imports include editor code or a development execution path reaches it.

Cross-family object identity, Fragment conversion, schema references, plugin/state transactions and
serialization remain compatibility risks if both execute. No object interoperability test was
performed; JSON equality and a passing audit are insufficient. A coherent upstream editor using
model >=1.25.8 with patched view is preferable. No currently supported combination established:
latest editor9.0.0 still pins model1.25.4/view1.41.5 according to C's dated registry evidence.

## Independent React disposition

Inherited chain: bridge7.2.1 → schema56.7.3 → tmp-editor-statsig147.1.0 → react-ufo7.13.0,
whose published peer React ^18.2.0 conflicts with application React19.3.1. Baseline and candidate
both npm ls exit1; not caused by security override. Incompatible package absent from both tested
production module graphs, so no local production react-ufo execution demonstrated. Development
and host caveats remain. Latest react-ufo8.5.0 still peers React18; parent statsig267.0.0 permits
React19 but depends on that React18-only peer. No supported React19 upstream fix established.
An inherited-peer exception may be proposed on this restricted reachability evidence, but is
**not approved**, does not make npm ls valid and requires owner/security change control.

## Resolution alternatives and recommended architecture

| Option                             | Exact design and risk                                                                                                                                                                           | Acceptance conditions                                                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendor-supported release           | Wait for bridge/schema/editor release incorporating view >=1.42.3, coherent model and React19 peer support; bridge7.3.0/editor9.0.0 currently do not establish this                             | Verify actual published requirements, clean graph and lock reproducibility; full bridge/ADF regressions                                                                    |
| Coherent model/view change         | Separately designed model family >=1.25.8 paired with view1.42.3; not model1.25.4 under an incompatible view range                                                                              | Explicit change control for exact editor pins, peer/model identity, upstream support and cross-object tests; no additional override here                                   |
| Narrow local remediation           | Existing parent-scoped view1.42.3 override only; installed duplicate models and inherited React invalidity remain, although tested production assets are identical and affected packages absent | Independent explicit compatibility exception or supported resolution before full acceptance, then reproducibility/audits/build/bridge/browser review. No clean-state claim |
| Retain originals and block release | Preserve view1.41.5 and current findings while waiting upstream                                                                                                                                 | Continue non-deployment; no risk acceptance or security closure inferred from absent bundled modules                                                                       |

Recommend retain original dependency files now. Submit a **separate narrow-exception design review**
if vendor remediation is unavailable: constrain any exception to exact app/lock/build graph, record
inherited invalid peers and latent duplicate models, prohibit new editor/ADF imports without renewed
review, and invalidate the exception on dependency/build/toolchain changes. This is a proposal,
not selection or approval of that exception. Under strict no-invalid-peer acceptance, candidate
remains blocked and vendor-supported remediation is required. No extra override added.

## Future acceptance protocol and stop conditions

Before implementation, approve exact package policy/exception and file scope. Then two independent
clean installs under Node24/npm11; byte-identical lock and graph; enumerate every view/model and
all peer conflicts; targeted/full/production audits at both package boundaries; integrity/provenance
review; no force, legacy-peer-deps, audit suppression or React downgrade.
Run frontend lint/typecheck/tests/build, backend formatting/lint/tests and release configuration/
asset invariants/Forge lint from app root. Preserve27 resolvers, export v2, B01 ownership,
8entities/14indexes, original app ID/scopes/runtime and default-BLOCKED admission.
Capture fresh production and fully expanded development graphs, all chunks/sizes/hashes; fail on
unexpected editor or incompatible React module inclusion. If reachable, independently test local
browser paste security and editor/model/schema/plugin/transaction interoperability before acceptance.
Bridge mocks do not prove live integration; host/browser testing remains separately authorized and
financially gated. Stop on peer-policy ambiguity, duplicate runtime model crossings, unexplained
bundle differences, vulnerable leaf, failed checks or new spending requirement.

ADR-10, M24-47 and F10 remain unresolved. No audit alone closes the gate. No full application
compatibility or manual accessibility claims. No original dependency/lock/runtime/manifest/schema/
scope/CI edits, publication, deployment, live Jira, billing or paid service operations.
Only this report added; A/B/C hashes preserved. Targeted formatting/whitespace/scope checks at handoff.
