# E-G01.B — Bounded commitment-aware deletion inventory

## Disposition and baseline

Local implementation and deterministic verification completed for independent review. No publication
or activation is authorized. This is bounded observation, not complete deletion inventory or erasure
readiness. E-G01 remains PARTIAL; E-G01.C integration acceptance has not been performed.

- Starting branch: clean `develop`; starting index and working tree were clean.
- Starting/current HEAD: `96486ed6145342bb96291270fa97703ad243023e`.
- Starting/current tree: `cd958cb384d69bcf12b24133b72823d32defec18`.
- Local feature branch: `feature/eg01b-commitment-deletion-inventory`.
- Final state: nine maintained files modified/untracked, empty staging index, no commit.
- Environment: Node 24.22.1, npm 11.19.1, installed `@forge/kvs` 2.1.1, Forge CLI 15.0.0,
  local Darwin arm64. These measurements do not establish deployed Forge behavior.

Authoritative design: [approved E-G01.A architecture](../architecture/E-G01A-commitment-deletion-inventory.md)
and [implementation plan](../plans/E-G01-commitment-deletion-inventory.md). Both remain unchanged.

## Exact changed-file inventory

1. `src/lifecycle/planner.mjs`
2. `src/lifecycle/forge-commitment-inventory.mjs` (new)
3. `src/lifecycle/inventory-validation.mjs` (new)
4. `tests/commitment-deletion-inventory.test.mjs` (new)
5. `tests/fixtures/eg01b-inventory-memory.mjs` (new)
6. `tests/lifecycle-planner.test.mjs`
7. `tests/work-link-service.test.mjs`
8. `tests/commitment-integrated-closure.test.mjs`
9. `docs/reports/E-G01B-implementation-report.md` (new)

No architecture, schema, manifest, scopes, runtime settings, dependencies, lockfiles, frontend,
public resolvers, lifecycle commands, release verifiers, or export v2 files changed. All original
53 M2.4 scenario IDs and the 20 EG01-46 subcase definitions remain unchanged in the test matrix.

## Internal contract and SDK evidence

The existing `createLifecyclePlanner` / `planDecisionDeletion` now requires the injected internal
`commitmentInventory`; missing methods fail before observation. Five legacy categories remain:
`auditEvents`, `activeWorkLinks`, `removedWorkLinks`, `reservedMutations`, `completedMutations`.
New categories are `commitments`, `commitmentAuditEvents`, `commitmentMutations` (separate reserved
and completed pages), and `commitmentParticipants` keyed by selected child.

| Adapter method                            | Entity                                | Index                       | Partition             |
| ----------------------------------------- | ------------------------------------- | --------------------------- | --------------------- |
| `listDecisionCommitmentCandidates`        | `impactledger-commitment`             | `by-decision-updated`       | `[decisionId]`        |
| `listDecisionCommitmentAuditCandidates`   | `impactledger-commitment-audit`       | `by-decision-time`          | `[decisionId]`        |
| `listDecisionCommitmentReceiptCandidates` | `impactledger-commitment-mutation`    | `by-decision-state-created` | `[decisionId, state]` |
| `listCommitmentParticipantCandidates`     | `impactledger-commitment-participant` | `by-commitment-updated`     | `[commitmentId]`      |

Installed SDK declarations in `node_modules/@forge/kvs/out/interfaces/entity-query.d.ts` support
`entity().query().index(name, { partition }).sort(Sort.DESC).limit(limit)`, optional `.cursor(token)`,
and `.getMany()` with `results` and optional `nextCursor`. The adapter returns raw `{key,value}`
candidates and the unchanged cursor. No committed-only filter, new index, invented transaction
operation, direct per-record probe, or external service is used. Tests exercise the actual adapter
against the existing fake storage and explicit query-chain fixtures.

The installation argument preserves the internal interface; it does not select or override a Forge
namespace. Actual installation isolation is supplied by Forge storage context. Local separate-store
fixtures model that boundary; production namespace proof remains a platform gate. No production
administrator-proof mechanism is introduced, and the planner remains unregistered.

## Authorization, freeze, classification, and failure behavior

Trusted injected installation-administrator authorization completes before any storage read. Missing
identity/installation, forged input keys, absent authorizer, denied access, and an explicit false
authorization result are rejected. Client role/manager/account flags cannot grant authority.

The initial direct parent read validates identity, version, status, ownership, deletion marker and
consistent request metadata. Missing freeze rejects planning without creating or cancelling review.
A bounded immutable metadata stamp is compared against the final direct read, including identity,
version, status, owner, creator, request metadata, timestamps and successor metadata. Missing,
malformed or changed final parent produces drift; read failure aborts with a generic error.

Committed new records and receipts must pass existing full storage-shape validation before minimal
metadata projection. New-category account IDs, authored content, evidence identifiers, private
markers/tokens/fingerprints and receipt snapshots are never projected. Exact marker-only B01
placeholders are reserved-unverified, never owned; forged index attributes do not establish ownership.
Malformed/foreign/extra-field/invalid-key candidates produce fixed category/reason/source-ordinal
anomalies without raw values or exceptions. Valid associations are checked independently of index
partitions. Contradictory duplicates within a page are excluded from child selection. Duplicate
identities across receipt states, legacy partitions or participant groups retain an inconsistency
blocker, never repair authority. Private SHA-256 comparison signatures are not returned or logged.

All successful results contain `safeToDelete: false` and these fixed limitations, even for empty pages:

- `raw-unindexed-records-unverified`
- `inbound-references-unverified`
- `index-consistency-unverified`
- `non-atomic-observation`
- `retention-policy-unresolved`

Legacy blockers remain; truncation, invalid association, inconsistent candidates, omitted participant
coverage and parent drift are explicit. Storage/SDK failures, malformed envelopes, missing methods
and oversized output fail with `INTERNAL_ERROR` / `The deletion inventory could not be verified.`
There are no retries, repair, claim takeover, expiry, writes, transactions, Jira or directory calls.

## Resource and memory evidence

| Resource                                 | Enforced bound and observed maximum                                    |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| Parent direct reads                      | 2                                                                      |
| Indexed pages                            | 12: 5 legacy + 4 new parent pages + 3 participant pages                |
| All storage calls                        | 14                                                                     |
| Raw rows                                 | 600 at limit50; 300 at default25                                       |
| Participant children                     | First 3 unique valid committed same-parent children in returned order  |
| UTF-8 output                             | 262,144 bytes, measured over complete `{ok:true,data:result}` envelope |
| Writes / transactions / Jira / directory | 0 / 0 / 0 / 0                                                          |

Each applicable partition receives one page only. Original cursors survive empty filtered pages;
continuation is explicitly truncated, not automatically fetched. Audits/receipts cannot authorize
participant fan-out. Output overflow fails rather than stripping blockers or silently truncating.
The 256 KiB output bound is not a storage-read, memory, or billing bound.

A fresh-process fixture executes the actual candidate adapter and planner with synthetic materializing
transport, serializes/parses page values, projects results, and measures output. Maximum limit50,
12 pages, 600 rows, 3 children and 14 calls were exercised in every profile. Each process used a
local 128 MiB V8 old-space ceiling as additional stress; no app runtime setting changed.

| Profile                                                           | Cumulative materialized bytes | Envelope bytes | OS peak RSS | Sampled peak heap |
| ----------------------------------------------------------------- | ----------------------------: | -------------: | ----------: | ----------------: |
| Valid-shape, bounded large fields (350 new rows validated)        |                    15,672,501 |        128,055 |   97.31 MiB |         23.56 MiB |
| Entity-cap-oriented malformed values plus selected valid children |                    73,622,501 |         60,056 |  197.75 MiB |        103.88 MiB |
| Defensive oversized malformed transport values                    |                   149,398,501 |         60,056 |  218.84 MiB |         87.73 MiB |

OS peak is `process.resourceUsage().maxRSS`; heap is sampled at serialization/materialization/output,
not an exhaustive heap peak. Cumulative bytes span all pages, not simultaneous resident allocation.
GC/runtime peaks vary across runs. The large valid-shape fixture combines bounded fields for
validation stress, not a claim that one real lifecycle command creates every such combination.
The oversized fixture does not claim Forge accepts above-cap records. These three cases execute
within the local 256 MiB RSS comparison and response limits. They do not prove the deployed
Forge runtime, SDK transport overhead, real maximum provider response, index consistency or
consumption metering. No memory budget was increased. Real platform verification remains blocked
pending separately authorized activation; no zero-spend or billable-read guarantee is inferred.

## Scenario evidence

All rows below describe executed **local B-scope assertions**, not checkpoint C acceptance. The
focused file contributes 130 passing tests across the 20 scenario families; original suite coverage
is retained. C-owned IDs have preliminary deterministic fixtures only; E-G01.C remains pending.

| ID suffix (`EG01-46-`) | Executed evidence / outcome                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| 01                     | PASS: all nine categories, minimal projections, exact adapter indexes/partitions, zero writes                |
| 02                     | PASS: missing/denied/false admin, forged inputs, missing identity/authorizer; zero reads                     |
| 03                     | PASS: missing/malformed parent, inconsistent deletion metadata, absent freeze; no pages                      |
| 04                     | PASS: empty indexed observations remain unsafe with every fixed limitation                                   |
| 05                     | PASS: exact placeholders, missing/extra/foreign marker shapes and private canaries                           |
| 06                     | PASS: separate receipt states, full shape checks, no replay/snapshots; cross-state contradictions            |
| 07                     | PASS: unindexed placeholder remains untouched and unenumerated; no absence claim                             |
| 08                     | PASS: original/duplicate cursor text, empty continuation pages, one page per partition                       |
| 09                     | PASS: three-child ceiling, deduplication, omitted children, wrong-child participants                         |
| 10                     | PASS: cross-parent associations, invalid keys, malformed legacy values and contradictory duplicates          |
| 11                     | PASS: all missing methods, storage failures at every call, malformed options/SDK envelopes; generic failures |
| 12                     | PASS: limits1/25/50, exact read/page/row ceilings and invalid-limit preflight                                |
| 13                     | PASS: response boundary/overflow, multibyte/large values and three fresh-process memory profiles             |
| 14 (C-owned)           | Local isolation fixtures PASS; real Forge namespace and C acceptance NOT RUN                                 |
| 15 (C-owned)           | Local stale-index and winning-freeze/guard fixtures PASS; C integration NOT RUN                              |
| 16 (C-owned)           | Local delayed identity/version/status/ownership/deletion drift fixtures PASS; C acceptance NOT RUN           |
| 17 (C-owned)           | Local non-replay/non-repair and frozen reserved-work checks PASS; C acceptance NOT RUN                       |
| 18 (C-owned)           | Local raw/inbound unknown limitations PASS; exhaustive inventory proof unavailable, C NOT RUN                |
| 19 (C-owned)           | Existing B/C/D/E regressions and local compatibility assertions PASS; new C acceptance NOT RUN               |
| 20 (C-owned)           | Local unresolved-policy/no-erasure assertions PASS; retention/erasure policy and C NOT RUN                   |

### E4 characterization and existing test adjustments

The prior E4 test demonstrated the old planner's omission of commitment entities. This implementation
changes exactly that authorized omission: E4 now injects the real adapter and asserts the additional
bounded queries/categories. Its prior non-destructive, unsafe-to-delete and truncation assertions
remain; explicit raw/inbound limitations were added. Original omission evidence remains in Git and
the unchanged M2.4E report. This does not turn E-G01 or M2.4E into full closure. Two work-link planner
race tests gained empty adapter setup only; existing race and freeze assertions remain. Legacy planner
tests gained required injection and updated bounded query/error expectations, without dropping coverage.

## Executed verification

| Command (working directory unless stated)                                                            | Exit | Result                                                                    |
| ---------------------------------------------------------------------------------------------------- | ---: | ------------------------------------------------------------------------- |
| `npm run format`                                                                                     |    0 | Maintained source/tests formatted; no unrelated changes                   |
| `npm run format:check`                                                                               |    0 | PASS                                                                      |
| `npm run lint`                                                                                       |    0 | PASS                                                                      |
| `npm test`                                                                                           |    0 | 858 tests, 15 suites, 858 PASS; no failures/skips/todos                   |
| `npm run lint` (frontend)                                                                            |    0 | PASS                                                                      |
| `npm run typecheck` (frontend)                                                                       |    0 | PASS                                                                      |
| `npm test` (frontend)                                                                                |    0 | 113 PASS in 3 files                                                       |
| `npm run build` (frontend)                                                                           |    0 | 162 modules; production build and 2 relative assets verified              |
| `npm run verify:release-config`                                                                      |    0 | 8 entities, 14 indexes, 27 resolvers, 2 relative assets; no editor marker |
| `pwd`, then `forge lint --environment staging` (app root)                                            |    0 | No issues found; validation only, no deployment                           |
| `npm audit --json` (root)                                                                            |    0 | No vulnerabilities                                                        |
| `npm audit --omit=dev --json` (root)                                                                 |    0 | No vulnerabilities                                                        |
| `npm audit --json` (frontend)                                                                        |    1 | 17 high vulnerabilities; unresolved                                       |
| `npm audit --omit=dev --json` (frontend)                                                             |    1 | 5 inherited high vulnerabilities; unresolved                              |
| Explicit report Prettier check, relative-link check, scope/index/baseline checks, `git diff --check` |    0 | PASS                                                                      |

The frontend directory is `static/hello-world`. No aggregate `verify:release` run is claimed; its
existing expected full-audit count would need review against new advisory evidence, not bypassing.
The separately listed requested commands are the executed verification evidence.

A sandboxed repeat of Forge lint exited 1 because Keychain Access was unavailable; it did not
validate the app. The authorized check was rerun with existing credential access, without changing
credentials or installing the CLI update advertised by its advisory.

During development an unused import and fixture performance import lint error were corrected.
An initial full run had two failing legacy planner fixtures lacking the now-required adapter; setup
was corrected without weakening assertions. Final full results supersede those intermediate failures.

### Dependency findings — not suppressed

The five production highs remain `@forge/bridge`, `@atlaskit/adf-schema`,
`@atlaskit/adf-schema-generator`, `@atlaskit/editor-prosemirror`, `prosemirror-view`.
The transitive editor path contains the reported paste XSS advisory `GHSA-c8x8-7fp4-3x9w`
(`prosemirror-view <1.42.3`). The unchanged release verifier finds no editor marker in the current
bundle; that is limited exposure evidence, not remediation or a downgrade of severity.

The current full audit additionally reports 12 high dev-graph findings:
`@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@typescript-eslint/type-utils`,
`@typescript-eslint/typescript-estree`, `@typescript-eslint/utils`, `@vitejs/plugin-react`, `fdir`,
`picomatch`, `tinyglobby`, `typescript-eslint`, `vite`, `vitest`.
The new underlying reported advisory is `GHSA-fc5q-39xc-vjpf`: picomatch single-branch repeated-extglob
ReDoS (`<=4.0.7`, reported CVSS 7.5). Paths run through Vite/Vitest/plugin-react and
TypeScript-ESLint tooling into tinyglobby/fdir/picomatch. These are dev-graph audit findings, still
high severity; tooling exposure is not an excuse to suppress them. Production-only audit remains five.

npm's top-level fix suggestions include semver-major changes/downgrades (bridge 5.8.0,
typescript-eslint 8.47.0, plugin-react 5.2.0, Vite 6.2.7, Vitest 3.1.4); these are not established
compatible remediations. Dependency remediation requires separate review and verification. No audit
fix, package install, dependency or lockfile change was made. Overall security verification is not green.

## Open gates, deviations, and operations not performed

No unsupported SDK operation or local resource-budget blocker was found. The extra validator and
memory fixture keep the private planner maintainable/testable; they add no public or schema contract.
All B-owned deterministic requirements have local passing evidence. Independent source review is
still required; platform assumptions and C-owned integration acceptance remain unverified.

ADR-05/07/08/09/10 remain gates. ADR-07 retains unresolved retention duration, erasure,
trusted administrator proof, raw/inbound completeness, account/manager/install lifecycle policy and
activation restrictions. No retention/hold/cleanup or automatic reservation policy was invented.
E-G02 zero-spend activation controls remain unestablished; resource counters are not proof of no cost.
M2.4E remains PARTIAL, and the inherited M2.3B.16 60-scenario accounting remains 59 local PASS plus
F10 PARTIAL. No live validation or complete release-readiness claim is made.

No staging, commit, push, PR, merge, remote branch promotion, Forge deployment/installation/upgrade/
tunnel, live Jira/directory operation, physical deletion, permission change, billing change or paid
activation occurred. E-G01.C was not begun. Stop here for independent local review.
