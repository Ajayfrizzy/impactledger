# E-G01.C — Integrated compatibility and failure verification

Date: 2026-11-18 (Africa/Lagos). **Recommendation: LOCAL INTEGRATED VERIFICATION PASS for the
approved bounded, non-destructive observation contract, subject to independent review. E-G01 and
M24-46 remain PARTIAL for raw/inbound/global completeness. No release or erasure readiness.**
Dependency audit checks are failures, not a security PASS; policy/platform gates remain unresolved.

## Baseline, authority and exact scope

Verified clean local `develop` at commit `e10c8dc610a4b996034370ade3d43443aca72dbb`, tree
`b38a3850060ba137c84fdb30ec267489bf31529d`; working tree and staging index were clean. Created
`test/eg01c-integrated-inventory-verification` directly from that baseline. Current HEAD/tree remain
those identities; no implementation commit exists. The baseline includes approved B squash #27
and the independently integrated asynchronous frontend test correction #28. Neither was changed.

Exact three-file inventory, all new/untracked:

1. `tests/commitment-deletion-integrated.test.mjs`
2. `tests/helpers/eg01c-journey.mjs`
3. `docs/reports/E-G01C-integrated-verification-report.md`

No existing tracked file was modified. Application runtime, architecture, manifest/app ID/scopes,
25/12/13/14 commitment schemas/seven commitment indexes, dependencies, lockfiles, public resolver
contracts, export v2, existing tests and all 53 matrix families remain byte-identical to baseline.
Index remains empty. No source correction or architecture exception was required or made.

Authority is the owner's local E-G01.C request. Historical A/B design/report status paragraphs
remain historical; no old document was silently converted into implementation or release approval.
Read the approved [A amendment](../architecture/E-G01A-commitment-deletion-inventory.md),
[checkpoint plan](../plans/E-G01-commitment-deletion-inventory.md),
[B report](E-G01B-implementation-report.md), M1.8/M2.4/B01/security/test-matrix contracts and
[M2.4E assessment](M2.4E-implementation-report.md). No available persistent skill applies to
this repository verification task.

## Test architecture and evidence labels

- **I:** [new integrated tests](../../../tests/commitment-deletion-integrated.test.mjs), **45 PASS**.
- **H:** [new test-only journey fixture](../../../tests/helpers/eg01c-journey.mjs), composed from the
  established E journey without changing that original test. Uses actual decision, work-link,
  commitment creation/lifecycle/observation/export services and Forge repositories.
- **B-inventory:** [existing bounded-inventory tests](../../../tests/commitment-deletion-inventory.test.mjs),
  all **130** unchanged tests rerun. Their test names retain EG01-46 labels.
- **B/C/D/E:** unchanged persistence (132), lifecycle (291), observation (77), integrated-closure
  (16) suites; original legacy backend cases (212) also rerun. Total existing baseline **858**.
- **UI:** complete frontend suite, **113 PASS** in three files (52 prior + 61 commitment UI).
- **M:** unchanged [B memory fixture](../../../tests/fixtures/eg01b-inventory-memory.mjs), rerun from
  fresh processes in I in valid/caps/oversized modes, also rerun by the original B suite.

FakeStorage retains the installed SDK's standalone FAIL_IF_EXISTS, attribute-conditional atomic
transactions and post-page filtering model. It does not provide transactional key policies, full
inventory, global snapshots, retries or stronger isolation. A test-only transport wraps the real
query builder and alters responses after getMany to model index lag/corruption/transport failure;
no application service result is substituted. The unmodified fault plan injects lost acknowledgements
and one-shot transaction ordering. Known-key direct reads are test evidence only, not planner fan-out.

Separate FakeStorage instances represent Forge-selected installation namespaces. Cursor acceptance
in this fake is offset-based, not a live Forge cursor proof. Actual installation isolation, index
readiness/distributed consistency, SDK transport allocation, trusted production administrator proof
and remote transaction atomicity remain platform gates. Synthetic Jira transports return fictional
data only. No real Jira or Forge storage operation occurred.

## C1–C8 execution

| Group | Local result and executable evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Limits retained                                                                                                                                                                                        |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1    | PASS: I `actual approved decision, consent, independent review, freeze and inventory` creates/proposes/approves a real service decision; creates commitment, explicitly accepts/submits, denies self-review, offers/confirms/accepts independent reviewer, fulfills by explicit review, freezes and inventories all four new categories. `actual active/removed work links and reserved/completed legacy receipts survive inventory` exercises real legacy link operations and an interrupted removal.                                                      | Five legacy categories remain; new records observed only where indexes return them; no complete-inventory claim.                                                                                       |
| C2    | PASS: I `child-first real competing lifecycle and deletion transactions` and `freeze-first real competing lifecycle and deletion transactions` nest actual competing operations immediately before the outer atomic condition region. `cancel-rerequest during actual indexed observation` cancels and re-requests through the real decision service with advancing clock.                                                                                                                                                                                  | Winner's state preserved; loser has no published child/participant/event or completed receipt. Re-request increments version twice and changes metadata even though final marker is requested.         |
| C3    | PASS: I six `interruption, real B01 recovery and frozen history` variants lose receipt/commitment/participant/audit claim acknowledgements and fail before/after final commit. Three `abandoned claims never expire, transfer or rebase` cases retain partial claims through a ten-year synthetic clock advance, freeze/cancellation and foreign-actor attempts. `completed lifecycle replay interleaved with planning adds only reads` and `interrupted lifecycle receipt cannot resume after actual freeze cancellation` cover actual C receipt behavior. | Explicit equivalent recovery uses original token/fingerprint, no duplicate creation event. Freeze denies reserved work; cancellation cannot rebase it. No cleanup, expiry, takeover or reconciliation. |
| C4    | PASS: I version/deletion metadata/disappearance drift variants; actual archived/superseded resolution/unverified closure; fresh cross-account reassignment consent; four actual children with three participant pages; wrong-child/cross-parent transport cases.                                                                                                                                                                                                                                                                                            | Snapshot not atomic; unobserved child/participant coverage explicit. Archived resolution is not new work or erasure; unverified closure is not fulfillment.                                            |
| C5    | PASS: I missing-index, rejected-read, malformed-envelope, invalid-cursor, empty-cursor, stale-index, malformed-record, indexed-placeholder, duplicate, cross-parent and wrong-child variants run below real repositories.                                                                                                                                                                                                                                                                                                                                   | Generic failure or fixed safe classification; one attempted matching query, no automatic retry/fill, no successful empty fallback on error.                                                            |
| C6    | PASS: I denied/false/role-spoof/account-spoof cases stop before storage. Equal deterministic keys across two scoped stores never cross-read. Foreign cursor text cannot select another store. I checks private registration and every successful observation checks no provider-call delta.                                                                                                                                                                                                                                                                 | Injected authorizer model only; no production admin mechanism or client namespace selector. Real cursor/namespace validity unverified.                                                                 |
| C7    | PASS: I checks every successful observation for 14 calls, 600 rows, 3 selected children and full 256 KiB envelope, zero planner writes/transactions/provider calls. M exercises 12 maximum pages. Four-child actual-service case reaches 14 storage calls with omitted coverage.                                                                                                                                                                                                                                                                            | Limits unchanged; output cap does not cap cumulative storage bytes or monthly costs. Memory is local/synthetic evidence only.                                                                          |
| C8    | PASS: complete unchanged legacy/B/C/D/E/B-inventory/UI regressions rerun. I preserves export v2 across a full lifecycle, original 53 IDs, internal registration, schema count and policy gates. Release verifier checks exact app/runtime/scope/schema/index/resolver/asset invariants.                                                                                                                                                                                                                                                                     | No physical deletion, public administrator resolver, supported commitment export, retention/erasure approval or release-readiness claim.                                                               |

### Concurrency accounting and failures

In child-first ordering, the child commits once with one audit and completed receipt before the
freeze. Frozen replay is historical/read-only. In freeze-first ordering, the parent commits first;
child/participant stay unchanged, lifecycle audit remains an unpublished reservation and receipt
remains reserved. A subsequent frozen retry returns DELETION_PENDING without changing those records.

Cancel/re-request runs as a separately counted concurrent service invocation while the planner awaits
a page. Its storage call objects are explicitly tagged outside planner accounting; the measured
planner read count must equal the planner's own reported count and remain <=14. A completed replay
interleaved during a page similarly adds only explicitly identified external reads. No transaction
or mutation is attributable to the planner. Direct fault mutations for drift/corruption are fixture
injections, not application erasure or cleanup implementation.

Missing indexes/read rejection and malformed envelopes/cursors yield the exact stable INTERNAL_ERROR
message `The deletion inventory could not be verified.` Exceptions with private canary text are
not returned/logged as raw data. Safe classification excludes account IDs, titles, notes, private
creation fields/tokens, evidence identifiers, receipt snapshots and raw errors. Legacy projections
remain minimal. No invalid association triggers a child lookup or participant traversal.

## All 20 EG01-46 mappings

Every listed test executed in the final full backend run. **LOCAL PASS** applies to the stated
assertions, not live platform behavior or complete raw inventory. B-owned rows retain their unit/
adapter scope; C-owned rows now have integrated/local compatibility evidence. Parameterized names
below specify the instantiated suffix; the source has the full shared EG01-46/C prefixes.

| Scenario       | File / exact distinguishing test name                                                                                                                                                                                                                                                                                                       | Path and fault evidence                                                                                                            | Result and remaining limit                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EG01-46-01 / B | I `C1 / EG01-46-01/06/19: actual approved decision, consent, independent review, freeze and inventory`; I `C1/C8 / EG01-46-01/19: actual active/removed work links and reserved/completed legacy receipts survive inventory`; B-inventory `EG01-46-01: all legacy and additive categories retain exact metadata projections with no writes` | Integrated services + actual adapters; real completed/reserved legacy receipts and link states.                                    | LOCAL PASS; indexed coverage only.                                                                                                                          |
| EG01-46-02 / B | I `C6 / EG01-46-02/14: denied cannot read through actual adapters` plus false/role-spoof/account-spoof variants; B-inventory `missing trusted authorizer is rejected without a replacement role mechanism`                                                                                                                                  | Integrated preflight; authorizer denial/false and forged extra fields, zero reads.                                                 | LOCAL PASS; production admin proof unresolved.                                                                                                              |
| EG01-46-03 / B | B-inventory `EG01-46-03: missing stops before dependency pages` and parameterized parent corruption/freeze variants                                                                                                                                                                                                                         | Planner/unit input using real validation; missing/malformed initial parent.                                                        | LOCAL PASS for executed variants; not real installation loss.                                                                                               |
| EG01-46-04 / B | B-inventory `EG01-46-04: every indexed category empty retains fixed limitations and never proves absence`                                                                                                                                                                                                                                   | Unit/adapter empty-page fixture.                                                                                                   | LOCAL PASS; absence/completeness unproved.                                                                                                                  |
| EG01-46-05 / B | I `C5 / EG01-46-05/08/10/11/15: indexed-placeholder below actual repository adapters` and malformed-record variant; B marker matrix                                                                                                                                                                                                         | Integrated actual create then raw-page mutation.                                                                                   | LOCAL PASS; placeholder is unverified, never owned.                                                                                                         |
| EG01-46-06 / B | I C1; B-inventory `EG01-46-06/10: one receipt observed in both state partitions is explicit inconsistency, not repair authority` and valid/invalid receipt variants                                                                                                                                                                         | Real completed receipt observation + unit state/shape conflicts.                                                                   | LOCAL PASS; no replay/repair during inventory.                                                                                                              |
| EG01-46-07 / B | I `C3 / EG01-46-07/17/18/20: impactledger-commitment abandoned claims never expire, transfer or rebase` (participant/audit variants too)                                                                                                                                                                                                    | Actual B01 interrupted claim and actual freeze/cancel.                                                                             | LOCAL PASS; unindexed placeholders stay unknown, not absent.                                                                                                |
| EG01-46-08 / B | I C5 empty-cursor; B-inventory `EG01-46-08: empty continuation pages preserve original cursors, one page each even if token text repeats`                                                                                                                                                                                                   | Integrated SDK response injection plus unit repeated partition cursors.                                                            | LOCAL PASS; no continuation/fill or global cursor.                                                                                                          |
| EG01-46-09 / B | I `C4/C7 / EG01-46-09/12: four actual children, three selected pages, omitted participants never absence`; I `C4 / EG01-46-09/19: reassignment requires fresh consent and inventory reports the current cycle`                                                                                                                              | Real service children/consent cycles; at most 3 participant queries.                                                               | LOCAL PASS; fourth child participants unobserved.                                                                                                           |
| EG01-46-10 / B | I C5 cross-parent/wrong-child/duplicate cases; B-inventory `EG01-46-10: contradictory valid duplicates are blocked and excluded from child authority/selection`                                                                                                                                                                             | SDK response corruption and unit duplicate guards.                                                                                 | LOCAL PASS; no foreign traversal or repair.                                                                                                                 |
| EG01-46-11 / B | I C5 missing-index/rejected-read/malformed-envelope/invalid-cursor; B-inventory `storage failure at call 14 is generic, bounded and never retried` plus missing-method/envelope variants                                                                                                                                                    | Integrated provider faults and every-call unit fault matrix.                                                                       | LOCAL PASS; real index readiness not verified.                                                                                                              |
| EG01-46-12 / B | I four-child case and M; B-inventory `EG01-46-12: all categories at limit 50 enforce exact 14 reads and 600 raw rows` plus default/invalid bounds                                                                                                                                                                                           | Actual adapter maximum page fixture + service-created children.                                                                    | LOCAL PASS; no monthly consumption guarantee.                                                                                                               |
| EG01-46-13 / B | I `C7 / EG01-46-12/13: repeat valid maximum materialization profile without raised budgets` (caps/oversized too); B-inventory `complete envelope byte cap accepts boundary and rejects over-limit without stripping blockers`                                                                                                               | Fresh-process materialization/output/memory and byte boundary unit check.                                                          | LOCAL PASS; deployed memory/provider overhead unproved.                                                                                                     |
| EG01-46-14 / C | I `C6 / EG01-46-14/18: equal deterministic keys in installation-scoped adapters never cross-read`; I `C6 / EG01-46-14: foreign cursor text cannot select another installation namespace`; auth variants                                                                                                                                     | Actual adapters scoped to independent stores, rejected payload namespace selector.                                                 | LOCAL PASS simulation; live namespaces/opaque cursor binding not proved.                                                                                    |
| EG01-46-15 / C | I both C2 ordering cases and C5 stale-index                                                                                                                                                                                                                                                                                                 | Actual lifecycle/deletion transaction hooks; empty stale index despite committed direct value.                                     | LOCAL PASS simulation; distributed ordering/index convergence unproved.                                                                                     |
| EG01-46-16 / C | I `C2/C4 / EG01-46-16: cancel-rerequest during actual indexed observation` plus version/metadata/disappearance; B final-parent field drift variants                                                                                                                                                                                         | Actual cancellation/re-request service calls + deterministic corrupt/disappearing fixture parent.                                  | LOCAL PASS; not a locked/atomic snapshot.                                                                                                                   |
| EG01-46-17 / C | I `C3 / EG01-46-17: completed lifecycle replay interleaved with planning adds only reads`; I `C3 / EG01-46-17: interrupted lifecycle receipt cannot resume after actual freeze cancellation`; six interruption cases                                                                                                                        | Real B/C recovery/reservations/history; ten-year synthetic age advance retains claims.                                             | LOCAL PASS; no retention-window decision or expiry authority.                                                                                               |
| EG01-46-18 / C | I abandoned claims and equal-key known-absent direct read; B-inventory `EG01-46-17/18/20: planning never completes or erases reserved claims, snapshots or unresolved policy`                                                                                                                                                               | Known direct-key evidence contrasted with indexed ignorance and fixed raw/inbound limitations.                                     | LOCAL PASS limitation characterization; raw/inbound completeness BLOCKED.                                                                                   |
| EG01-46-19 / C | I C1/export/C8 and all unchanged B/C/D/E/legacy/UI suites                                                                                                                                                                                                                                                                                   | Integrated service journey, complete regressions, strict release verifier.                                                         | LOCAL PASS; platform/release gates separate.                                                                                                                |
| EG01-46-20 / C | I `C8 / EG01-46-20: absent retention/erasure/manager recovery authority never becomes deletion eligibility`; I archived/superseded and abandoned-claim variants                                                                                                                                                                             | Actual denied non-manager cancellation, unknown erase action and invented hold/retention/account/recovery flags reject; no writes. | LOCAL PASS preservation/policy guards; legal holds, lawful erasure, manager recovery and real uninstall/recovery remain unimplemented/unverified, not PASS. |

## Original 53-family regression disposition

All original matrix IDs and historical tests remain unchanged and were rerun. Retain the established
**48 LOCAL PASS + 3 PARTIAL + 1 AUDIT FAILURES + 1 NOT RUN = 53 families** accounting. The following
is current regression disposition of the existing assertions; the detailed historical per-family
stimuli remain in the unchanged M2.4E report, with updated M24-46/47 evidence noted here. Tests passing
never settle missing product/privacy decisions.

| Family | Disposition    | Executed regression evidence / remaining limit                                                                                                                                                                                                               |
| ------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M24-01 | LOCAL PASS     | B invalid/forged create matrix, title/description/date/UUID/version/unknown-field boundaries, normalized replay and UTF-8 budgets. Complete existing regression assertion set rerun.                                                                         |
| M24-02 | LOCAL PASS     | B equivalent create and simultaneous requests commit one child/participant/event/receipt. Complete existing regression assertion set rerun.                                                                                                                  |
| M24-03 | LOCAL PASS     | C forty status/action combinations plus explicit valid lifecycle flows and event/provenance assertions. Complete existing regression assertion set rerun.                                                                                                    |
| M24-04 | LOCAL PASS     | C forbidden status/action complements and no-op patch reject without persistent changes. Complete existing regression assertion set rerun.                                                                                                                   |
| M24-05 | LOCAL PASS     | C reason/note/disposition/unknown-action-field failures. Complete existing regression assertion set rerun.                                                                                                                                                   |
| M24-06 | LOCAL PASS     | C rejection/reopen clears cycle fields with history preserved, new binding/consent required across prior participant states. Complete existing regression assertion set rerun.                                                                               |
| M24-07 | LOCAL PASS     | C reassignment resets accepted target consent, prevents submitted reassignment, guards old assignee. Complete existing regression assertion set rerun.                                                                                                       |
| M24-08 | LOCAL PASS     | C active/inactive/missing-parent guards. Complete existing regression assertion set rerun.                                                                                                                                                                   |
| M24-09 | LOCAL PASS     | B/C/D missing actor, forged tenant/actor/authority fields and unauthorized mutation reject before writes/provider calls. Complete existing regression assertion set rerun.                                                                                   |
| M24-10 | LOCAL PASS     | B separate fake installation namespaces with equal IDs and reserved ownership cannot cross-read/recover. Complete existing regression assertion set rerun.                                                                                                   |
| M24-11 | LOCAL PASS     | C actor/role/transition matrix, overlapping roles, owner=creator no-self-review and distinct-manager/accepted-reviewer cases. Complete existing regression assertion set rerun.                                                                              |
| M24-12 | LOCAL PASS     | B cross-parent child/history/participant/cursor partition tests. Complete existing regression assertion set rerun.                                                                                                                                           |
| M24-13 | LOCAL PASS     | B trusted initial self-offer. Complete existing regression assertion set rerun.                                                                                                                                                                              |
| M24-14 | LOCAL PASS     | B/C changed intent/action/role/target/version/domain tests conflict without borrowing a receipt or duplicating an event. Complete existing regression assertion set rerun.                                                                                   |
| M24-15 | LOCAL PASS     | B/C reserved recovery faults, original identity/time/versions, role/consent/archive/freeze checks, no expiry/takeover. Complete existing regression assertion set rerun.                                                                                     |
| M24-16 | LOCAL PASS     | B malformed deterministic-key collision, missing/foreign/extra ownership fields, partial claims, transaction failures and concurrent equivalents preserve existing bytes/atomicity in the SDK-shaped fake. Complete existing regression assertion set rerun. |
| M24-17 | LOCAL PASS     | B/C lost acknowledgements and completed historical replay are read-only/duplicate-free. Complete existing regression assertion set rerun.                                                                                                                    |
| M24-18 | LOCAL PASS     | C concurrent edits and equivalent/conflicting requests preserve one winner/version/event. Complete existing regression assertion set rerun.                                                                                                                  |
| M24-19 | LOCAL PASS     | C reassignment versus old-assignee submission and reviewer replacement races enforce exact version/cycle. Complete existing regression assertion set rerun.                                                                                                  |
| M24-20 | LOCAL PASS     | C parent version/status/freeze races fail atomic guards without rewriting the parent. Complete existing regression assertion set rerun.                                                                                                                      |
| M24-21 | LOCAL PASS     | B/C freeze races against creation/review/reopen/participant/recovery. Complete existing regression assertion set rerun.                                                                                                                                      |
| M24-22 | LOCAL PASS     | C child-first transaction precedes freeze. Complete existing regression assertion set rerun.                                                                                                                                                                 |
| M24-23 | LOCAL PASS     | C stale reserved command after cancellation conflicts. Complete existing regression assertion set rerun.                                                                                                                                                     |
| M24-24 | LOCAL PASS     | B/C audit/completion atomicity and exact actions/actor/server time/version/effects. Complete existing regression assertion set rerun.                                                                                                                        |
| M24-25 | LOCAL PASS     | D real provider adapter with synthetic 403/404/429/5xx/exception/JSON/malformed/wrong-target responses. Complete existing regression assertion set rerun.                                                                                                    |
| M24-26 | LOCAL PASS     | D current-user Done read leaves authored outcomes unchanged, later denial removes details without undoing fulfillment. Complete existing regression assertion set rerun.                                                                                     |
| M24-27 | LOCAL PASS     | D delayed parent/child/link/assignment/reviewer/cycle/status drift discards details. Complete existing regression assertion set rerun.                                                                                                                       |
| M24-28 | LOCAL PASS     | B/C/D local active/same-parent/version evidence guards, removed-link submission denial/removal race. Complete existing regression assertion set rerun.                                                                                                       |
| M24-29 | LOCAL PASS     | B/C/D sanitized lists/detail/history/participants/receipt replay and fixed diagnostics omit canary references/tokens/Jira data. Complete existing regression assertion set rerun.                                                                            |
| M24-30 | LOCAL PASS     | D empty/mixed/cancelled-only/fulfilled datasets and split cancellation counts/null denominator. Complete existing regression assertion set rerun.                                                                                                            |
| M24-31 | LOCAL PASS     | D 151-record ceiling, duplicates, malformed/reserved raw rows, empty pages, repeated/invalid cursors and parent drift. Complete existing regression assertion set rerun.                                                                                     |
| M24-32 | LOCAL PASS     | UI UTC midnight and offset-equivalent instants, separate overdue indicator, no terminal overdue state or timer mutation. Complete existing regression assertion set rerun.                                                                                   |
| M24-33 | LOCAL PASS     | B list/cursor/actor-selector limits, exact index partition, raw reservation filtering and empty continuation pages. Complete existing regression assertion set rerun.                                                                                        |
| M24-34 | LOCAL PASS     | B inclusive UTF-8 caps for records/receipts/events/reservations/wire/envelopes and integer bounds. Complete existing regression assertion set rerun.                                                                                                         |
| M24-35 | LOCAL PASS     | B four claims/eight logical writes and positive ownership guards, five/six unique create keys. Complete existing regression assertion set rerun.                                                                                                             |
| M24-36 | LOCAL PASS     | D exact two observation registrations plus 25 prior boundaries, storage/provider exception paths, six-read/one-Jira and five-call progress bounds. Complete existing regression assertion set rerun.                                                         |
| M24-37 | LOCAL PASS     | D full export v2 document/query-plan equality with added new-entity data. Complete existing regression assertion set rerun.                                                                                                                                  |
| M24-38 | LOCAL PASS     | Legacy export-service/export-resilience: initial/final authority denial, 403/404 omission, delayed permission loss, drift/disappearance, deterministic byte truncation and full 512 KiB envelope. Complete existing regression assertion set rerun.          |
| M24-39 | LOCAL PASS     | UI synchronous busy guard/disabled duplicate submit, retained values and focused errors, validation correction, explicit same-operation/UUID retry, historical replay followed by current-state refresh. Complete existing regression assertion set rerun.   |
| M24-40 | LOCAL PASS     | UI delayed detail/evidence/mutation results after decision/commitment/revision/assignee/consent/view/unmount are ignored. Complete existing regression assertion set rerun.                                                                                  |
| M24-41 | LOCAL PASS     | UI semantic roles/names/labels, error/heading focus, Escape and invoking-button focus restoration, safe text rendering. Complete existing regression assertion set rerun.                                                                                    |
| M24-42 | NOT RUN        | UI automated suite rerun; actual physical keyboard/screen reader NOT RUN; F10 PARTIAL.                                                                                                                                                                       |
| M24-43 | LOCAL PASS     | UI my-work empty/loading/denied/next-page states, explicit reload, identity unavailable, provider failure and malformed/private/oversized response rejection. Complete existing regression assertion set rerun.                                              |
| M24-44 | LOCAL PASS     | B legacy records without optional deletion fields/empty commitments, exact additive schema/types/indexes and preserved legacy declarations. Complete existing regression assertion set rerun.                                                                |
| M24-45 | LOCAL PASS     | All 212 legacy backend and 52 legacy frontend cases rerun with B/C/D/E. Complete existing regression assertion set rerun.                                                                                                                                    |
| M24-46 | PARTIAL        | I + B-inventory + E4: four-entity category awareness now verified; complete raw/inbound inventory still unproved.                                                                                                                                            |
| M24-47 | AUDIT FAILURES | All four audits executed: root clean; frontend 17 full-graph / 5 production highs.                                                                                                                                                                           |
| M24-48 | PARTIAL        | B/C/E/I call/write bounds verified; no enforceable monthly zero-spend activation controls; E-G02 unresolved.                                                                                                                                                 |
| M24-49 | LOCAL PASS     | C exhaustive role/state/command/actor and reset/replacement/withdrawal/revocation table assertions, exact actions/effects/versions/cycles, B ownership regressions. Complete existing regression assertion set rerun.                                        |
| M24-50 | LOCAL PASS     | C/UI owner=creator, independent accepted reviewer without manager powers, renewal/replacement/no-self-review, pending/unverified closure labels. Complete existing regression assertion set rerun.                                                           |
| M24-51 | LOCAL PASS     | C transaction-order/version/status/freeze/cancellation races. Complete existing regression assertion set rerun.                                                                                                                                              |
| M24-52 | LOCAL PASS     | B/C equivalent completed/reserved distinction, actor/intent/missing child/read failure/privacy, old consent and ownership collision cases. Complete existing regression assertion set rerun.                                                                 |
| M24-53 | PARTIAL        | D/UI/E regressions pass; portability/product/privacy and release gates unresolved.                                                                                                                                                                           |

M24-46's former category omission is corrected by B and verified by C; that positive evidence does
not satisfy the stronger unknown-key/inbound/global erasure requirement. ADR-07/08 and E-G01 stay
open. Original M2.3B.16 accounting is separate: **60 = 59 local PASS + F10 PARTIAL**; optional
historical checkpoint E remains skipped without a live-validation claim.

## Resource and memory measurements

For every successful I observation, assert actual planner storage reads equal its reported count
and <=14, raw inspected rows <=600, selected children <=3, full `{ok:true,data:result}` UTF-8 envelope
<=262,144 bytes; zero writes/transactions/Jira/directory calls attributable to planning. The four-child
journey hits 14 calls with 12 pages. M reaches all 600 rows at limit50; unchanged B tests also execute
default25/300-row and boundary/error cases. No runtime/memory/call/row limit was raised.

Repeated unchanged B fixture with `node --max-old-space-size=128 tests/fixtures/eg01b-inventory-memory.mjs <mode>`
from a fresh subprocess; transport materializes and serializes raw pages before projection. Local
old-space stress is not a changed Forge runtime setting. Measurements from the final full run:

| Profile   | Calls/pages/rows | Cumulative materialized bytes | Envelope bytes | OS peak RSS MiB | Sampled heap MiB |
| --------- | ---------------- | ----------------------------: | -------------: | --------------: | ---------------: |
| valid     | 14/12/600        |                    15,672,501 |        128,180 |           93.27 |            21.85 |
| caps      | 14/12/600        |                    73,622,501 |         60,126 |          198.31 |           103.99 |
| oversized | 14/12/600        |                   149,398,501 |         60,126 |          218.72 |            87.73 |

B report comparison: peak RSS valid/caps/oversized 97.31/197.75/218.84 MiB and envelopes
128,055/60,056/60,056 bytes. Current output byte counts differ slightly; both runs remain below
256 KiB, with the same cumulative materialized byte totals and unchanged fixture/runtime source.
Peak RSS varies with process/GC state and is not claimed byte-reproducible. No safety limit was
increased to make a test pass. Valid profile independently validates 350 new-row shapes with maximal
bounded authored text combinations; caps profile stresses malformed application records near entity
caps, oversized profile stresses synthetic over-cap provider values (not a claim Forge accepts them).

OS peak uses `process.resourceUsage().maxRSS`; sampled heap is not an exhaustive heap peak. Bytes
materialized are cumulative across sequential pages, not simultaneously resident. Synthetic allocation
and local RSS comparison against 256 MiB do not prove actual Forge runtime/SDK transport peaks,
index readiness, provider maximums, per-request metered bytes or monthly zero-spend operation. No
consumption price/billing promise or platform performance certification follows from these tests.

## Commands and actual outcomes

App root `/Users/oluwaseun/Desktop/impactledger`; frontend `static/hello-world`. Toolchain unchanged:
Node 24.22.1, npm 11.19.1, @forge/kvs 2.1.1, Forge CLI 15.0.0. No dependency install/ci/update.

| Command / directory                                                                                                   | Exit | Actual result                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------- | ---: | --------------------------------------------------------------------------------------------------------------------------------------- |
| Git branch/HEAD/tree/status/index preflight and local branch creation                                                 |    0 | Approved clean baseline and requested branch                                                                                            |
| `npm run format` / root                                                                                               |    0 | New tests/helper formatted; no historical/source drift                                                                                  |
| `npm run format:check` / root                                                                                         |    0 | PASS                                                                                                                                    |
| `npm run lint` / root                                                                                                 |    0 | PASS                                                                                                                                    |
| `node --test tests/commitment-deletion-integrated.test.mjs` / root                                                    |    0 | Intermediate focused 43/43 PASS; final added two cases included in full run below                                                       |
| `npm test` / root                                                                                                     |    0 | **903 tests, 15 suites, 903 PASS**; no skips/cancellations/todos; 858 baseline +45 new                                                  |
| `npm run lint` / frontend                                                                                             |    0 | PASS                                                                                                                                    |
| `npm run typecheck` / frontend                                                                                        |    0 | PASS                                                                                                                                    |
| `npm test` / frontend                                                                                                 |    0 | **113 PASS** in 3 files                                                                                                                 |
| `npm run build` / frontend                                                                                            |    0 | 162 modules; 2 relative asset references verified                                                                                       |
| `npm run verify:release-config` / root                                                                                |    0 | 8 entities, 14 indexes, 27 resolvers, 2 relative assets; no editor marker; strict manifest/runtime/scope/schema/registration invariants |
| `pwd` then `forge lint --environment staging` / app root                                                              |    0 | No issues found; existing credential access; CLI 15.1.0 update advisory retained without upgrading                                      |
| `npm audit --json` / root                                                                                             |    0 | 0 vulnerabilities                                                                                                                       |
| `npm audit --omit=dev --json` / root                                                                                  |    0 | 0 vulnerabilities                                                                                                                       |
| `npm audit --json` / frontend                                                                                         |    1 | 17 high, zero other severities; unresolved                                                                                              |
| `npm audit --omit=dev --json` / frontend                                                                              |    1 | 5 high, zero other severities; unresolved                                                                                               |
| Explicit report Prettier write/check, relative links/anchors, whitespace and exact changed-file/index/baseline checks |    0 | PASS; three new files only; no tracked source/test/docs/manifest/dependency drift                                                       |

The existing aggregate `npm run verify:release` was not run or claimed PASS: it reinstalls packages
and has a historical expected full-audit count. All requested verification categories were instead
executed explicitly. No verifier was weakened to accept new advisories. Frontend was not rerun after
only two backend test additions; its unchanged complete run remains valid.

Intermediate results: one lint regex-spaces error in the new test was fixed with `{6}` quantification.
An initial focused run was 39 PASS/1 FAIL because the test counted the competing cancel/re-request
service reads against planner reads; it was corrected with explicit per-invocation call attribution,
not by raising the ceiling. Then 40/40 and 43/43 focused runs passed; final full suite includes all
45 new cases. Initial audit transport attempts exited 1 with ENOTFOUND/no advisory result; registry
access was then used for the actual audits reported above. A local shell/Python redirection error
before the first audit attempt was corrected; it was not counted as audit evidence.

Temporary raw evidence: `/tmp/eg01c-final-root-results.json`, `/tmp/eg01c-final-backend.log`,
`/tmp/eg01c-frontend-verification.log`, `/tmp/eg01c-audit-results.json`,
`/tmp/eg01c-{root,frontend}-{full,prod}-audit.json`, `/tmp/eg01c-memory-results.json`.
These temporary files supplement reproducible committed-scope test names, not a platform proof.

## Security, defects and remaining decisions

No genuine application production defect was found by the executed cases; no runtime repair was
made. The expected deliberately unsupported/incomplete capabilities remain visible, not disguised as
failures fixed by adding new functionality. Local acceptance is limited to bounded observation,
authority/freeze preservation and compatibility. Independent review may still identify defects.

All five inherited production highs remain: `@forge/bridge`, `@atlaskit/adf-schema`,
`@atlaskit/adf-schema-generator`, `@atlaskit/editor-prosemirror`, `prosemirror-view` (paste XSS
GHSA-c8x8-7fp4-3x9w, reported prosemirror-view <1.42.3). Paths run from bridge through adf-schema/
generator/editor-prosemirror. Absence of editor markers in the current production bundle is limited
exposure evidence, not a severity downgrade, proof of unreachability or remediation.

The full graph additionally reports 12 high tooling findings: `@typescript-eslint/eslint-plugin`,
`@typescript-eslint/parser`, `@typescript-eslint/type-utils`, `@typescript-eslint/typescript-estree`,
`@typescript-eslint/utils`, `@vitejs/plugin-react`, `fdir`, `picomatch`, `tinyglobby`,
`typescript-eslint`, `vite`, `vitest`. Underlying reported picomatch repeated-extglob ReDoS advisory
GHSA-fc5q-39xc-vjpf affects <=4.0.7; chains run through tinyglobby/fdir from Vite/Vitest/plugin-react
and TypeScript-ESLint. Tooling-only production omission does not suppress the high finding. npm's
suggested top-level remediations include incompatible/unverified major changes or downgrades (bridge
5.8.0, typescript-eslint 8.47.0, plugin-react 5.2.0, Vite 6.2.7, Vitest 3.1.4). No fixes were applied;
any remediation needs separate compatibility review. Current findings match B's 17/full and 5/prod.

ADR-05 portability acceptance, ADR-07 retention/erasure/admin recovery, ADR-08 real platform proof,
ADR-09 zero-spend activation/E-G02 and ADR-10 audit/accessibility disposition remain unresolved.
A successful C fixture cannot establish raw unknown-key enumeration, inbound reference completeness,
index convergence, retention duration, legal hold authority, account erasure, manager impersonation,
uninstall/reinstall recovery, production administrator proof or release readiness. RP-04/05/08–12/14
policy/completeness gates remain; historical RP-13 wording is not rewritten as release approval.

All successful plans retain `safeToDelete:false` and fixed raw-unindexed/inbound/index-consistency/
non-atomic/retention limitations. Completed receipts/history retain personal data and read-only
idempotency; partial reservations remain durable. No custody/consent/ownership transfer or automatic
expiry was introduced. F10 remains PARTIAL: JSDOM is not genuine manual assistive-technology evidence.

## Recommendation and stop

Recommend independent acceptance of E-G01.C's **local bounded integrated verification** evidence only.
Keep E-G01/M24-46 PARTIAL and complete raw/inbound erasure readiness BLOCKED pending separately approved
mechanisms/policy. Keep M2.4E PARTIAL and all release/activation gates above. No authority to remediate
E-G02 or policies, publish Git changes, or execute remote application operations is inferred.

Operations not performed: staging/committing/pushing/PR/merge; develop/staging/main update or promotion;
Forge deploy/install/upgrade/tunnel, live app-storage/index validation or live Jira/directory request;
permission/scope/infrastructure/billing/paid activation change; runtime/schema/dependency/lockfile
modification; physical deletion, reservation cleanup/expiry/takeover, retention implementation,
account erasure, legal hold system, administrator recovery, new export endpoint, or E-G02 work.
Stop after these three local files for independent review.
