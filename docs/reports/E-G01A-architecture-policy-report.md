# E-G01.A architecture and policy documentation report

Date: 2026-11-17. **Local documentation complete for independent review; design details proposed,
not implemented. E-G01 and M2.4E remain PARTIAL.** No retention/erasure/release approval is implied.

## Baseline and exact changed files

Verified clean develop HEAD `6be959e3d2c4759a2d69589db585d0b6cbca5819`, tree
`d447768703d64e367a1cd5ea553ea91f3f713d71`, before creating the dedicated documentation branch
`docs/eg01a-commitment-deletion-architecture`. HEAD/tree remain that baseline; the index is empty,
and the local uncommitted deliverable consists of exactly seven Markdown files:

1. `docs/architecture/E-G01A-commitment-deletion-inventory.md` (new)
2. `docs/plans/E-G01-commitment-deletion-inventory.md` (new)
3. `docs/reports/E-G01A-architecture-policy-report.md` (new)
4. `docs/architecture/M2.4-decision-follow-through.md` (additive reference)
5. `docs/security/M2.4-authorization-and-data-lifecycle.md` (additive reference/security boundary)
6. `docs/testing/M2.4-test-matrix.md` (proposed M24-46 subcases)
7. `docs/plans/M2.4-implementation-plan.md` (additive checkpoint reference)

AGENTS.md, M1.8 architecture/security, authoritative M2.4 architecture/security/matrix/plan/B01 and
M2.4E evidence were reviewed, along with actual planner, decision/commitment adapters and repository
contract, manifest attributes/indexes and deletion/recovery tests. The current six-call planner and
E4 omission characterization establish the gap; they do not establish commitment completeness.
No applicable persistent skill is needed for this repository-specific documentation task.

## D1–D5 mapping and proposed contract

| Owner-approved decision     | Documentation mapping and consequence                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 extend existing planner  | Amendment keeps createLifecyclePlanner/planDecisionDeletion and all five legacy dependency categories; proposes a dedicated injected internal candidate adapter                                      |
| D2 fail closed              | Amendment failure matrix, unconditional safeToDelete false, explicit raw/index/inbound/retention limitations, stable rejection and no empty-page absence proof                                       |
| D3 reservation ownership    | B01 unchanged; no TTL, cleanup, transfer, age takeover, destructive recovery, token disclosure, fingerprint rebase or receipt completion                                                             |
| D4 completeness limitations | Source capability table and direct-evidence/completeness gate distinguish valid committed, raw/malformed, receipt states, known keys, indexed pages, unobserved children and inbound/lag uncertainty |
| D5 planning versus erasure  | Unregistered internal planner, trusted admin before storage, no public resolver, scope/Jira/write/erasure/admin-bypass change                                                                        |

See the [amendment](../architecture/E-G01A-commitment-deletion-inventory.md) for exact proposed
methods, partitions, sequence, failure states, projections and RP-01–14 register, and the
[checkpoint plan](../plans/E-G01-commitment-deletion-inventory.md) for acceptance gates.

Proposed extended call: authorize internal installation admin, read valid frozen parent, preserve
five legacy one-page queries, add four decision-level candidate queries (commitment, audit, reserved
receipt, completed receipt), read participants for at most three unique observed committed children,
then reread parent and report drift. No fill loop/per-row reads/global scan/Jira call/write. Public
committed-only B/C/D APIs remain unchanged. New adapter queries are raw **internal candidates**, not
permission to return raw records publicly. A successful result remains bounded-observation with
safeToDelete false and explicit blockers even when every page is empty.

The exact 14-call/256 KiB/new-output/precondition/interface design is **PROPOSED** for independent
review. D1–D5 approval is not approval of every detail or authority to begin B. The extended planner's
proposed budget is explicitly distinct from the existing six-call contract and unchanged B/C/D limits.

## Cost, privacy and feasibility implications

Budget proposal: two parent gets + five legacy pages + four new decision-level pages + up to three
participant pages = **14 storage calls**, **12 pages**, limit25 default/50 maximum, **600 raw rows**
maximum, **256 KiB** full output, **zero** writes/transactions/Jira/directory calls. No new schema,
entity, index, dependency, scope or infrastructure is proposed. Four entities/seven indexes and
25/12/13/14 attributes remain intact.

Bounded calls/output are not bounded metered bytes or monthly cost. Under current valid-record caps,
the new seven pages alone can materialize up to 10,000 KiB at limit50 before legacy pages, keys,
malformed objects and platform overhead. Maximum memory/read-byte fixtures are a B acceptance gate;
if unsafe, stop for reviewed lower bounds, never increase runtime or budgets silently. No current
free-entitlement or zero-dollar activation proof is made; E-G02/ADR-09 remain open. No billing or
remote usage data was inspected, and no new platform pricing claim is needed for this design.

Privacy-safe new projections exclude authored titles/reasons/notes, account/countersigner fields,
Jira/private evidence references, tokens/fingerprints and receipt snapshots. Invalid values emit
fixed category/reason/ordinal only; contradictions and cross-parent records cannot be interpreted as
owned data or followed into another namespace. Existing legacy projection names/shapes are preserved.
No inventory result may confer admin mutation or erasure permission. Current production trusted
installation-admin proof is unsolved and no new role lookup/scopes are introduced.

The existing indexes support bounded observations of normal indexed records. They cannot prove raw
placeholder absence: B01 placeholders intentionally have no parent/child partition attributes;
participants have no decision index; arbitrary orphan/malformed keys are unknown. Existing direct
gets verify a **known key at a time**, not global enumeration. Receipt fingerprint inversion, complete
audit-key reconstruction, whole-installation key enumeration and consistent snapshots are not
established supported mechanisms. Any completeness-verification design is separately gated; adding
an index/registry/writer or destructive recovery is not authorized here.

## Open policy decisions and checkpoint acceptance

RP-01/02/03/06/07 mark existing approved preservation/lifecycle/idempotency constraints, not lawful
indefinite retention. RP-04 audit retention, RP-05 personal consent data, RP-09 legal holds, RP-11
installation removal/recovery and RP-12 duration/eligibility remain **UNRESOLVED**. RP-08 account
erasure, RP-10 unavailable-manager takeover and RP-14 ownership repair are **BLOCKED**. RP-13 exact
bounded contract is **PROPOSED**. No number of days, legal approval, hold implementation, account
erasure authority, installation relink guarantee or deletion eligibility rule was invented.

Twenty **NOT RUN** proposed EG01-46-01–20 subcases cover normal/empty/all categories; unauthorized
pre-storage denial; missing/malformed/frozen parent; raw reservations; receipt validation; physically
unobserved placeholders; original cursors; three-child bound; duplicate/cross-parent contradictions;
storage/index failure; call/row/byte/memory limits; namespaces; mutation/freeze ordering; parent drift;
historical/reserved recovery; inbound/direct-key limitations; compatibility; and unresolved policy.
They extend M24-46; all original M24-01–53 IDs and requirement rows are unchanged, not renumbered or
weakened. No executable test was created/modified or run for this documentation-only checkpoint.

Next: independent review of A, then explicit owner authorization for **E-G01.B** bounded planner/
adapter implementation and focused tests. **E-G01.C** requires separate authorization for integrated
verification and honest M24-46 disposition. Category-awareness may be improved without solving raw/
inbound completeness; such incomplete scope must remain PARTIAL/BLOCKED where the original
requirement exceeds observation. No green characterization or owner approval of D1–D5 closes it.

Stop before B for any unsupported API, new index/entity/scope/admin proof, changed ownership/lifecycle/
retention policy, increased budget or destructive operation. Independent review must disposition the
exact budget/result/precondition proposal before implementation; activation/erasure require additional
owner/privacy/security/platform decisions and authorization.

## Verification and preserved evidence

Documentation checks executed locally:

- Explicit root Prettier formatting/check for new documents and the four additive sections: PASS.
  Historical documents are ignored by the default Prettier list; explicit ignore-path override
  checked only these authorized additions and preserved every existing byte.
- Relative file links and local heading anchors from changed documentation: PASS.
- Original M24-01–53 requirement-row equality against HEAD and proposed subcase uniqueness: PASS.
- Cross-document budget/schema/category/authority references and scope review: PASS.
- Git whitespace check including new Markdown files, exact seven-file inventory and empty index: PASS.
- All tracked paths outside the seven-file allowlist unchanged: PASS. Application source, tests,
  manifest, runtime/configuration, dependencies, lockfiles and infrastructure are unchanged.

No backend/frontend suites, audit, build or Forge lint were rerun: no executable/manifest change
requires them in this documentation-only task. Historical M2.4E **728 backend /113 frontend PASS**
and **48 LOCAL PASS/3 PARTIAL/1 AUDIT FAILURES/1 NOT RUN** remain previous checkpoint evidence, not
new executions. Five high frontend findings, **F10 PARTIAL**, ADR-05/07/08/09/10, E-G02 and M24-46
remain unresolved. No release readiness, live validation or full closure claim.

No executable behavior changed. No commit, stage, push, PR, merge, protected-branch update, Forge
operation/deployment/install/upgrade/tunnel, live Jira/customer-data access, permission/billing/paid
service change, cleanup/expiry/takeover/erasure, schema modification or E-G01.B implementation.
Stop here for independent ChatGPT review of the local documentation package.
