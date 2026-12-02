# R-G01.B controlled override experiment

## Disposition

**REVISE / NOT ACCEPTED.** The override patches the audited leaf but fails the required clean
peer/dependency state. Stop the candidate; do not copy its package or lockfile into the application.
ADR-10/M24-47 remain unresolved. No permanent remediation or release readiness established.

## Baseline and isolation

2026-11-20 Africa/Lagos. Original develop commit
`c032c15b12ef93d71525612338d4b996b142c2b3`, tree
`05aed2db742bc81fbc3b30a902c0829c9aeb19b1`. Read AGENTS.md, merged R-G00 architecture/matrix,
R-G01.A, package manifests/lockfile and frontend build verification script. Original tracked files
and index clean; untracked R-G01.A report explicitly preserved unchanged. No branch created.
Git archive copy: `/private/tmp/impactledger-rg01b-8gna7rdp`; outside tracked repository.
Original SHA-256:

- `static/hello-world/package.json`: `b0c4bfd424a795f34a0ad756f9e404b254f8353009fbe2b5dd295e2490e6b1fc`
- `static/hello-world/package-lock.json`: `05cc6a94691e805b365abc50993ea4cc06a954e6a223859661930a2b75194fec`
- `docs/reports/R-G01A-dependency-remediation-assessment.md`: `b17692b730b33075ac020c4c1d685d3bf54323b65afc97c5d5bb27e72434709b`

## Candidate and actual execution

Only isolated frontend package.json adds
`"@atlaskit/editor-prosemirror": { "prosemirror-view": "1.42.3" }` under existing overrides.
Existing direct pins and glob/minimatch overrides unchanged.
An initial command using /tmp prefix generated path-aliased lock entries and was discarded, not
accepted as evidence. An initial canonical-directory retry selected shell Node25/npm11.13 and
reported engine warnings; it is not supported-environment evidence. Final commands explicitly
selected `/Users/oluwaseun/.nvm/versions/node/v24.22.1/bin` (Node24.22.1/npm11.19.1).
`npm install --package-lock-only` exit0 with peer warnings; `npm ci` exit0;
`npm ls --all --json` **exit1 ELSPROBLEMS**. No force/legacy-peer-deps/audit suppression flags.

Exact peer conflict: `@atlaskit/tmp-editor-statsig@147.1.0` depends on
`@atlaskit/react-ufo@7.13.0`, whose React peer is `^18.2.0`; application pins React19.3.1.
It is not established whether this pre-exists in a clean baseline install; do not attribute it
causally to the override or silently waive an inherited problem. Either way the acceptance
criterion of no invalid peer state is unmet. No React downgrade is authorized.

Lockfile package changes after supported resolution: prosemirror-view1.41.5 →1.42.3 and an added
nested prosemirror-model1.25.13 under view. The latter creates a second model version beside
existing1.25.4; this is an additional compatibility risk requiring explicit model identity and ADF
review, not unexplained churn to ignore. Other locked package entries unchanged.
Both editor wrappers8.0.3/9.0.0 remain. All installed view copies: one physical deduplicated
node_modules/prosemirror-view at1.42.3. Parent-scoped override is applied, but npm graph is invalid
because of the React peer conflict. No claim that clean resolution succeeded.

Patched view registry origin: https://registry.npmjs.org/prosemirror-view/-/prosemirror-view-1.42.3.tgz
Integrity: `sha512-oTN7EtH+CpwxU9NrwEYWd0UZ4JUx7l048l5A2Xppm4p/60isZYLnth9QVQmC3VRIvdrIWCxwZSd+Uz791G31/w==`.
Lock metadata matches the previously inspected registry hash. No full publisher/provenance or
source patch review is claimed. npm warns about existing install-script packages fsevents2.3.3 and
iframe-resizer4.4.5 (postinstall node bin/post.js); no blanket script approval performed. No newly
added script-bearing package was observed; added model package is not a new application service.

## Audits and acceptance ledger

Root full and production `npm audit --json` / `npm audit --omit=dev --json`: exit0, zero findings.
Candidate frontend same two commands: exit0, zero findings. Original baseline five-high evidence
remains distinct from historical17-high graph observations. Candidate audit disappearance aligns
with resolved view1.42.3, but does not remediate the untouched repository or waive invalid peers.
Raw evidence: `/tmp/rg01b-{root,front}-{full,prod}.json`,
`/tmp/rg01b-supported-{resolution,ci}.log`, `/tmp/rg01b-supported-graph.json`.

| Requirement                                                                   | Actual disposition                                                                             |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Both wrappers and patched leaf                                                | Observed versions8.0.3/9.0.0; shared patched view1.42.3                                        |
| No invalid peer state                                                         | FAILED, React19 versus react-ufo React18 peer                                                  |
| Two independent clean installations                                           | NOT RUN after candidate stop; one supported clean install completed, not reproducibility proof |
| Identical graph/lock bytes across two installs                                | NOT ESTABLISHED                                                                                |
| Target advisory absent in candidate audits                                    | Observed zero findings; not overall acceptance                                                 |
| Backend/frontend tests, formatting, lint, typecheck/build, release/Forge lint | NOT RUN after candidate rejection; no passing counts claimed                                   |
| Baseline/candidate Vite module/chunk membership and sizes                     | NOT RUN; no absent-symbol non-reachability claim                                               |
| Browser paste/security/bridge/ADF regression                                  | NOT RUN; reachability remains qualified by R-G01.A                                             |
| Production admission/security boundaries                                      | No original runtime/manifest/schema/index/scope/CI changes; BLOCKED preserved                  |

No baseline/candidate bundle comparison or unexplained-regression clearance can be supplied because
execution stopped at the invalid dependency state. Prior1020 backend/113 frontend counts are
historical only. No Forge CLI, deployment, installation into Atlassian, live Jira, billing or paid
service operation occurred. Local npm installation is confined to temporary directories.

## Required next decision

Before resuming, independently review whether the React peer conflict is inherited by reproducing
an untouched isolated baseline, and whether upstream packages support React19. Review the new
model duplication and supported alternatives. Authorize a revised candidate only after that design
is approved; do not broaden overrides or weaken peer constraints merely to obtain a clean audit.
A future accepted candidate still requires both clean installs, module-aware bundle inspection,
full application verification and applicable browser regressions. No financial/platform gate closes.

## Original repository integrity

All recorded original package/lock/R-G01.A hashes remain identical. Only this report is newly added;
R-G01.A remains the pre-existing untracked artifact. Targeted report formatting and whitespace checks
performed at handoff. No commit/push/PR or permanent dependency change.
