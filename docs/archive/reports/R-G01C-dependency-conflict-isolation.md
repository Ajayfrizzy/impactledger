# R-G01.C dependency conflict isolation

## Scope and provenance

2026-11-20 Africa/Lagos. Verified develop commit `c032c15b12ef93d71525612338d4b996b142c2b3`,
tree `05aed2db742bc81fbc3b30a902c0829c9aeb19b1`, no tracked or staged modifications.
Read AGENTS.md, R-G00 architecture, R-G01.A/B. Their reports remain unchanged.
Isolated Git archive baseline and candidate under `/private/tmp/impactledger-rg01c-4asixnam`.
Both explicitly use Node24.22.1/npm11.19.1 via the same PATH; no branch or original package changes.
Candidate adds exactly B's parent-scoped editor override to view1.42.3; baseline uses original lock.

## Causal finding

**React peer conflict is pre-existing, not caused by the view override.** Both clean installations
complete (npm ci exit0); both `npm ls --all --json` fail exit1 ELSPROBLEMS with invalid React19.3.1.
The same inbound chain in both locks is bridge7.2.1 → adf-schema56.7.3 → tmp-editor-statsig147.1.0
(requirement ^147.0.0) → react-ufo7.13.0 (requirement ^7.5.0) → peer React ^18.2.0.
The direct app pin19.3.1 does not satisfy that peer. tmp-editor-statsig147.1.0 itself declares
React ^18.2.0 || ^19.2.0; it is the nested react-ufo requirement, not that parent peer, that fails.
No additional distinct peer problem was reported by either full-tree npm ls.

No baseline validity, candidate compatibility or risk acceptance follows from npm ci exit0.
R-G01.B correctly rejected its acceptance criteria, but its conflict must now be classified inherited.

## Exact diagnostic commands and exits

Run separately in each isolated frontend directory: `npm ci` (0), `npm ls --all --json` (1), and
`npm explain <package> --json` (0 for each of react, @atlaskit/react-ufo,
@atlaskit/editor-prosemirror, prosemirror-view, prosemirror-model).
Candidate only: `npm install --package-lock-only` (0, peer warnings).
`npm view <specifier> version dependencies peerDependencies dist.integrity --json` returned0 for
react-ufo7.13.0/latest, tmp-editor-statsig147.1.0/latest, view1.42.3, bridge latest and editor latest.
Exact exit ledger and full graphs/explanations: `results.json`, `baseline-*.log`, `candidate-*.log`
and `metadata-*.log` in the workspace. npm emits error text before its JSON in ls logs; retain that
text, parse JSON from its opening object rather than pretending the whole combined stream is JSON.
No application regression/build acceptance checks executed while resolution is invalid.

## Every relevant version, source and path

Both: bridge7.2.1 → schema56.7.3 → editor8.0.3, and schema → generator4.0.4 → nested editor9.0.0.
Both editor wrappers pin model1.25.4, state1.4.4 and transform1.10.5.
Baseline has one model installation at node_modules/prosemirror-model1.25.4 and one shared
view1.41.5. Candidate has view1.42.3 at node_modules/prosemirror-view and adds
node_modules/prosemirror-view/node_modules/prosemirror-model1.25.13; root model remains1.25.4.
Patched view declares model ^1.25.8, so1.25.4 cannot satisfy it. npm selects the newer nested copy;
this is override-induced, not an inherited duplicate. Installed wrapper/view/model versions match
these lock records after clean installs. Registry sources are registry.npmjs.org tarballs with
SHA-512 lock integrity; no local replacement packages or git sources introduced.

For complete incoming paths (including indirect state/history/dropcursor and model edges), the
npm explain files enumerate physical locations, versions, dependents and requirements, while full
npm ls records all duplicate/deduped edges. R-G01.A separately enumerates16 simple bridge-to-view
paths. No path was removed from the analysis merely because npm ls exited1.

Exact changed lock package entries (no others):

- `node_modules/prosemirror-view`: `1.41.5` → `1.42.3`
- `node_modules/prosemirror-view/node_modules/prosemirror-model`: `absent` → `1.25.13`

The top-level lock package metadata is unchanged; package.json only adds the specified override.
Full entry comparisons include resolved/integrity/dependency changes for view and the new model,
not just version strings. Original lock bytes were preserved in baseline and repository.

## Model identity risk

If both the editor-wrapper imports and patched view execute, the wrapper/model1.25.4 can create
Schema/Node/Fragment objects consumed by view/model1.25.13. Both can enter the same bundle because
Node/Vite resolution follows different physical locations. Cross-version constructors, Fragment
conversion, schema references, plugin/state transactions and serialization assumptions may disagree.
JSON representation equality alone does not establish shared runtime identity. Structural APIs may
work, but that has not been proved and must not be accepted from an audit result.
Actual production module membership/execution remains unverified: prior absent-symbol inspection
was not proof. No bundle acceptance or browser compatibility checks run in C; those require a
reviewed resolution disposition first. Current source has no explicit editor construction, which
limits demonstrated exposure but cannot waive the graph risk or advisory.

## Published metadata and alternatives

Read-only npm registry metadata, 2026-11-20 (captured full JSON with integrity in workspace):
react-ufo latest8.5.0 **still** peers React ^18.2.0; tmp-editor-statsig latest267.0.0 permits
React ^18.2.0 || ^19.2.0 but depends on react-ufo ^8.5.0, so latest does not establish React19 support.
Bridge latest7.3.0 still requires schema ^56.7.0. Editor latest9.0.0 still pins view1.41.5/model1.25.4.
View1.42.3 requires model ^1.25.8. No supported all-green upstream combination was established;
metadata from latest tags is not a compatibility installation and no arbitrary latest versions installed.

| Option                           | Exact shape and remaining issue                                                                                                            | Review/regression scope                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B parent-scoped view override    | Both wrappers → view1.42.3; inherited React19/React18 peer remains; model1.25.4 +1.25.13                                                   | Not acceptable under no-invalid-state requirement; independent peer disposition and model compatibility needed before application acceptance                                                                                       |
| Upstream bridge/Atlaskit         | bridge7.3.0/editor9.0.0 not evidenced to fix leaf; react-ufo8.5.0 still React18 peer                                                       | Wait for a provider-supported React19 peer and patched editor pin combination; full bridge/ADF/API regressions                                                                                                                     |
| Narrower model-consistent design | Prefer future editor pin/model >=1.25.8 paired with view1.42.3; alternatively separately approve a coherent model-family resolution design | Pinning model1.25.4 beneath view violates its ^1.25.8 requirement and is rejected. Forcing newer model under exact editor pins would itself be another override, not a supported fix established here. No extra override installed |
| Wait upstream                    | Retain original dependencies, BLOCKED deployment and open security finding                                                                 | Zero new spend; leaves vulnerable installed leaf and peer issue unresolved; no release claim                                                                                                                                       |

No React downgrade, metadata editing, React override, force/legacy-peer-deps, audit suppression or
package-manager change proposed. An upstream fix may be zero cost but is not currently established.

## Recommendation and next checkpoint

Recommend a separately approved R-G01.D **resolution-design review**, not application acceptance:
seek supported React19 metadata/combination from upstream and a coherent patched model/view family;
review whether an explicit inherited-peer risk disposition is permissible under policy (not granted
here). Require exact metadata, all incoming paths and change control before any new overrides.
If no supported combination or approved exception exists, remain BLOCKED and wait upstream.
After a resolution is independently approved, perform two clean installs/graph equality, audits,
module-aware baseline/candidate bundle comparison and all required regression/release/security
checks. No current audit, local test or package install closes ADR-10, M24-47 or F10.

Only this diagnostic report added; original A/B hashes and tracked files unchanged. No application
suite counts claimed, no permanent dependency/manifest/lock/runtime/CI edits, Git publication,
Forge/Jira/billing operations or paid service. Formatting and whitespace checks performed at handoff.
