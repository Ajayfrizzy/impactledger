# E-G01.A commitment-aware deletion inventory amendment

Date: 2026-11-17. Local documentation for independent review only. Owner-approved **D1–D5** are
binding design direction; the exact adapter/result/budget proposal below is **PROPOSED**, not
implementation authority. E-G01 remains open until separately authorized B/C evidence and review.
No retention period, erasure policy, runtime authorization or completeness capability is approved.

Baseline: develop `6be959e3d2c4759a2d69589db585d0b6cbca5819`, tree
`d447768703d64e367a1cd5ea553ea91f3f713d71`. See [M1.8](./M1.8-data-lifecycle.md),
[M2.4](./M2.4-decision-follow-through.md), [B01](./M2.4B-B01-creation-safety-amendment.md),
[security](../security/M2.4-authorization-and-data-lifecycle.md),
[E assessment](../reports/M2.4E-implementation-report.md), and
[checkpoint plan](../plans/E-G01-commitment-deletion-inventory.md).

## Approved decisions and preserved boundaries

| Decision | Approved interpretation                                                                                  | Implementation consequence proposed for B                                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1       | Extend the existing planner; preserve its authorization model and five legacy categories                 | Keep createLifecyclePlanner and internal planDecisionDeletion entry point; add a dedicated injected commitment-inventory adapter, not a replacement planner or public repository mode |
| D2       | Inventory fails closed; safeToDelete always false                                                        | Unknown/missing/malformed/inaccessible/truncated/contradictory data is never absence or deletion eligibility; no result can authorize erasure                                         |
| D3       | B01 immutable ownership and explicit equivalent recovery survive                                         | Read only; no TTL, cleanup, age takeover, intent rebasing, claim transfer, completion or repair                                                                                       |
| D4       | Distinguish committed/public, raw, receipts, direct evidence, indexed observation and inbound references | Explicit source/coverage/validation labels; application filtering is not raw inventory or absence proof                                                                               |
| D5       | Planning is separate from erasure                                                                        | Planner stays unregistered; injected trusted installation-admin authorizer required; no scopes, public resolver, Jira call, physical deletion or administrative bypass                |

The actual [planner](../../src/lifecycle/planner.mjs) currently reads one parent and five indexed
legacy pages (six calls), returns safeToDelete false and has no production trusted admin authorizer.
Its categories remain **auditEvents, activeWorkLinks, removedWorkLinks, reservedMutations,
completedMutations**, with their existing projections and retention blockers. Their omission is not
an acceptable way to fit new costs. Existing public resolver and export v2 contracts are unaffected.

## What existing storage can and cannot establish

| Source                       | Existing index / access                                                                                                               | What observation establishes                                                                 | What it does not establish                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Public committed commitments | by-decision-updated; existing listCommitments validates committed shape and filters creationState                                     | Application-visible valid authored records for one bounded page                              | Raw reservations, malformed values, exhaustive decision membership or absence            |
| Commitment audit             | by-decision-time exists in manifest; public listAudit currently uses by-commitment-time and committed filtering                       | A new internal index method can observe decision-partitioned event candidates                | Complete append-only history or existence of every referenced child                      |
| Commitment receipts          | by-decision-state-created on decisionId/state; getReceipt direct read exists, no indexed receipt list on current commitment interface | Proposed internal reserved/completed page methods can observe matching receipts              | Unknown/malformed states or missing partition attributes; every deterministic target key |
| Participants                 | by-commitment-updated; no decision partition index                                                                                    | A page for a known committed child can observe participant candidates                        | All decision participants, orphaned participants, or participants of unobserved children |
| Raw target records           | Supported direct entity.get for a known key; internal C getRawParticipant/getRawAudit exist                                           | Exact observed value or missing value for that key at that time                              | Enumeration of unknown keys or atomic installation-wide inventory                        |
| B01 target placeholders      | Exactly four ownership fields; omit decisionId/commitmentId/timestamps and indexed range/partition fields                             | Only explicitly known direct keys can be classified against a fully validated owning receipt | Sparse-index exclusion, discoverability by parent query, or safe takeover/deletion       |
| Inbound references           | Legacy planner reports inbound-decision-reference-scan-unavailable                                                                    | Existing limitation remains explicit                                                         | No supported inbound completeness proof is implemented                                   |

No new entity/index/attribute is required for the bounded proposal. Retain four commitment entities,
seven indexes and counts **25/12/13/14** (eight entities/fourteen indexes total). Do not add a full-table
scan, new partition index or hypothetical Forge key enumeration. Missing index readiness is a failure,
not a fallback to a larger scan. Schema changes require separate architecture approval.

## Proposed internal contract and exact operation sequence

Retain the existing trusted parameters installationKey, actorAccountId, targetDecisionId and limit
(default 25, integer 1–50). These are internal arguments, not Custom UI payload authority. Require
installationAuthorizer.requireInstallationAdmin **before any storage read**. A caller-supplied role,
project permission, manager status or account ID never substitutes for that authorizer. The production
source of administrator proof remains unresolved; B/C use deterministic injected authorizers only.

Extend the existing planner by injecting commitmentInventory in addition to the existing repository
and authorizer. Missing/unsupported adapter fails before storage, never silently returns a legacy-only
successful extended plan. Legacy repository functions and public B/C/D APIs keep their behavior.
Proposed adapter methods, all backend-only, all single-page and without mutation methods:

- listDecisionCommitmentCandidates(installationKey, decisionId, {limit, cursor?}):
  impactledger-commitment / by-decision-updated, partition [decisionId].
- listDecisionCommitmentAuditCandidates(installationKey, decisionId, {limit, cursor?}):
  impactledger-commitment-audit / by-decision-time, partition [decisionId].
- listDecisionCommitmentReceiptCandidates(installationKey, decisionId, state, {limit, cursor?}):
  impactledger-commitment-mutation / by-decision-state-created, partition [decisionId,state];
  state exactly reserved or completed, two separate calls.
- listCommitmentParticipantCandidates(installationKey, commitmentId, {limit, cursor?}):
  impactledger-commitment-participant / by-commitment-updated, partition [commitmentId].

Use the existing committed/validReceipt shape validators where applicable, without relaxing ownership or operation-specific receipt validation. A malformed legacy or new candidate never grants authority.

Each returns internal candidates {key,value} and original nextCursor if any. Use supported named
indexes/sort/limit only; no creationState or final-shape filtering on this **internal** candidate
surface. Never change the public committed-only adapter or expose this raw surface via a resolver.
The distinction permits classifying malformed candidates that happen to be indexed; it does not
prove that reservations are physically indexed or retrievable this way.

One invocation, no continuation/fill loop or automatic retry:

1. Validate arguments and injected dependencies; authenticate/authorize trusted installation admin.
2. Direct-read parent. Missing returns NOT_FOUND; malformed parent fails with stable generic error.
   Require valid id/version/status/owner/creator and consistent deletion-request metadata. The E-G01
   extension requires deletionState exactly requested. No marker returns DELETION_PENDING with safe
   request-review guidance; unknown/contradictory marker is invalid, never treated as an active freeze.
   Do not create/cancel a deletion request or bump its version on the caller's behalf.
3. Read each of the five legacy pages once, preserving its partition and bound. Validate envelope,
   cursor, parent association and relevant projection fields before summary. Do not copy arbitrary
   stored values. Malformed/failed categories cannot be turned into empty successful categories.
4. Read the four new decision-level pages once: commitments, audit, reserved receipts, completed
   receipts. Validate/classify without discarding malformed/raw records as if absent. Do not direct-read
   every child referenced by events/receipts or perform identity/directory enrichment.
5. From the commitment page select **at most three unique valid committed same-parent children** in
   returned page order (first occurrence). Read one participant page for each. Deduplicate selected
   IDs before querying. Other children are not silently considered participant-free. No participant
   query for a child learned only from unverified audit/receipt data. No per-row fan-out or fill loop.
6. Direct-read parent again. Missing final parent, cancelled freeze, changed id/version/status/owner/
   creator/deletion metadata marks parentDrift and invalidates any stable-observation inference.
   A final read failure returns generic failure with no successful plan. No transaction or lock is
   acquired; child records/indexes can change despite parent stability. A separate explicit future
   invocation starts a new observation, not a merged snapshot or continuation certificate.
7. Validate the complete ≤256 KiB UTF-8 result; return a plan with safeToDelete **literal false**,
   fixed coverage limitations and blockers. Oversize fails closed with a safe resource-limit error;
   never truncate without declaring it or remove a blocker to fit. No partial success on storage errors.

This is a proposed explicit extension of the old six-call internal contract, not an increase to any
legacy resolver, mutation or D observation budget. It requires independent design acceptance and
separate implementation authority before B. Frozen-parent precondition applies only to the extended
internal planner, not general authored reads, completed historical replay or public evidence rules.

## Budgets, pagination and result shape

| Resource                                       | Proposed hard ceiling per plan | Accounting                                                                                                |
| ---------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Parent direct gets                             | 2                              | Start/end, no per-candidate direct verification                                                           |
| Legacy indexed pages                           | 5                              | Existing five categories retained, each one page                                                          |
| New decision-level pages                       | 4                              | Commitment + audit + reserved/completed receipts                                                          |
| Participant pages                              | 3                              | At most three selected unique committed children, one page each                                           |
| Total storage calls                            | **14**                         | 2 + 5 + 4 + 3; no diagnostic retry/fallback reads                                                         |
| Raw returned rows inspected                    | **600**                        | 12 pages × limit ≤50; default at most 300 at limit25                                                      |
| Participant child coverage                     | At most 3                      | Explicit selectedChildren/observed child count and unobservedChildren flag, never total decision children |
| Writes / transactions / Jira / directory calls | **0**                          | No claims, receipt completion, provider hydration or mutation                                             |
| Output                                         | **256 KiB UTF-8**              | Inclusive envelope, projections/cursors/blockers; fail before returning oversize                          |

Valid commitment/audit/participant/receipt caps remain 32/48/8/48 KiB inclusive of internal metadata.
Query page materialization may therefore read megabytes even when output is small: at limit50,
five legacy pages plus seven new pages. The new pages alone have a loose valid-record value bound
of 50×(32+48+48+48+3×8) KiB = **10,000 KiB**, excluding legacy pages/keys/index overhead. Malformed
provider values have no application-validated size guarantee before retrieval. Do not describe 14
calls or the response cap as a metered-byte cap, memory proof or zero-spend guarantee. B must measure
adapter/page memory and serialized projection cost with maximum fixtures; if the proposed bound is
not safe, stop for a reviewed reduction/change, not a raised budget or new background scan.

Original cursors are opaque backend transport, ≤2048 characters, no controls. The planner itself
uses at most one page for each fixed partition and accepts no external continuation or tenant selector.
A nextCursor means truncated; empty values with cursor remain empty/truncated and do not trigger
refill. Repeated cursor values across **different** partitions do not imply a loop and must not cause
cross-partition reuse. No global cursor exists. Any later reviewed continuation must bind installation,
parent, category, freeze version and scan identity, detect repetition within that stream, preserve all
bounds, and still cannot prove global completeness. It is outside B's proposed single-call scope.

Proposed result extends existing decision/dependencies/blockers/limits keys, preserving the five
legacy dependency names. Four additive categories: commitments, commitmentAuditEvents,
commitmentMutations (reserved/completed subgroups), commitmentParticipants (per selected child).
Each category carries values, source (indexed-observation), validationState (valid/contains-invalid),
truncated and original nextCursor when supplied. Include observedAt, parentDrift, selectedChildren,
observedCounts (never total), participantChildrenOmitted, and coverage **bounded-observation**.
Always include limitations raw-unindexed-records-unverified, inbound-references-unverified,
index-consistency-unverified, non-atomic-observation and retention-policy-unresolved. Empty successful
pages do not remove them; no complete, certified, safeToErase or deletionEligible true flag exists.

For valid committed commitment rows expose only id, decisionId, status, version and updatedAt.
Audit rows: id, decisionId, commitmentId, action, commitmentVersion, occurredAt. Participants:
id, decisionId, commitmentId, role, state, version, consentCycle, updatedAt; omit account/countersigner
and authored personal content. Receipts: id, decisionId, commitmentId, operation, state, createdAt,
completedAt when valid; omit result snapshots, actor, expectedPreviousParticipant, fingerprints/tokens.
No new category reveals evidenceWorkLinkId, Jira IDs/keys/summaries, reason/note/title, creation identity
or raw invalid attributes. Existing legacy projection shapes are retained, not expanded with secrets.

Malformed candidate: emit only a fixed category/reason code and source ordinal; no unvalidated key,
value, field text or raw exception. A reserved target found in a raw indexed page is labelled
reserved-unverified, not committed or owned. It cannot be linked to a parent merely by forged
partition fields. Dedup by valid key within a category; duplicate contradictory values add an
inconsistency blocker. Cross-parent rows are omitted with a fixed association-mismatch blocker, never
followed into another parent/installation. Cursor/envelope failure aborts with a stable generic error.

## Direct evidence, raw reservations and completeness mechanism gate

No added direct target probes in the proposed 14-call B plan. Existing getReceipt/getCommitment and
internal raw participant/audit gets can establish evidence **only for a known key**; public
getCommitment hides malformed/reserved values. Full raw commitment/audit/participant key reads and
receipt-to-command target derivation are not a complete existing inventory API. A receipt fingerprint
is not reversible intent; reserved lifecycle receipts do not necessarily encode all target key/action
information needed to reconstruct every audit/participant key. A marker without an owning receipt is
not safely recoverable. Indexes cannot enumerate those missing inputs.

A separately reviewed completeness-verification mechanism would need trusted key provenance,
all four raw target/receipt categories, receipt/target ownership reconciliation, orphan/malformed
and missing-index-field detection, inbound references, namespace authorization, bounded continuation,
crash/concurrency evidence and privacy/cost controls. No supported whole-installation key enumeration,
consistent snapshot, reverse fingerprint lookup or absence certificate has been established.
Do not invent such a Forge primitive or add a registry/index/maintenance writer under this amendment.
If that mechanism is needed for physical erasure or closing a stronger inventory requirement,
it remains BLOCKED pending design/platform review; bounded planning can still be useful without it.

## Fail-closed states and concurrency

| Observation                                                                         | Required behavior                                                                                                              |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Missing/unauthorized identity or installation admin                                 | Stable UNAUTHENTICATED/FORBIDDEN; zero storage/Jira/writes; no existence disclosure                                            |
| Missing starting parent / malformed parent / no valid freeze                        | NOT_FOUND / generic failure / DELETION_PENDING as above; no dependency queries or writes                                       |
| Missing method, index unavailable, storage denial/exception, missing/non-array page | Generic failure; never an empty successful inventory; no automatic retry/fallback                                              |
| Raw reserved/malformed row, contradictory duplicate, mismatched association         | Safe classification/blocker; no content leakage or acceptance as owned committed dependency                                    |
| Valid indexed empty page                                                            | Observed zero only; retain every completeness/retention blocker and safeToDelete false                                         |
| Cursor present or participant child budget exhausted                                | Explicit truncation/omitted coverage; no hidden follow-up query                                                                |
| Direct known key absent (future separate mechanism)                                 | Absence at that key/time only, never proof of no dependencies or permission to delete/reuse key                                |
| Child mutation wins before deletion request                                         | Its committed dependencies may appear late in indexes; direct parent freeze is not proof of index convergence                  |
| Deletion request wins                                                               | Existing B/C parent guard prevents new publication; partial pre-freeze reservations may remain; no planner completion/cleanup  |
| Deletion cancelled or re-requested during plan                                      | Final version/freeze metadata drift invalidates stable observation; even same final requested state cannot hide version change |
| Completed historical replay during freeze                                           | Read only, no extra event/version; snapshots remain retention dependencies; planner does not replay anything                   |
| Reserved recovery after freeze/cancellation                                         | Cannot bypass current guards or original versions; planner never repairs/rebases/resumes it                                    |

No locks, transactions, receipts or audit events are written for planning. Index staleness and raw
orphan reservations remain unknown even with identical parent start/end versions. Trusted admin
access to a plan does not grant account erasure, retention exemption, Jira permission or physical
storage mutation authority. Logs contain only fixed category/stage/code metadata.

## Retention and recovery policy decision register

Status vocabulary: **APPROVED** = explicit owner direction/current preserved contract; **PROPOSED** =
recommendation awaiting review; **UNRESOLVED** = decision/evidence absent; **BLOCKED** = action cannot
proceed under current authority/controls. No proposed recommendation becomes approval by implementation.

| ID / category                                     | Status     | Preserved rule or proposed decision                                                                                                                   | Decision owner / required gate                                                                               |
| ------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| RP-01 active assigned/open/submitted commitments  | APPROVED   | Non-destructive inventory; current freeze/consent/human-review rules unchanged. Submission is not fulfillment                                         | Owner-approved D1–D5; implementation evidence still required                                                 |
| RP-02 fulfilled and cancelled commitments         | APPROVED   | Include as dependencies; ordinary/unverified closure is not erasure; retain current outcome/history pending policy                                    | D1/D2/D5; no eligibility inferred from terminal status                                                       |
| RP-03 rejected completion                         | APPROVED   | Rejection returns child to open with old submission in audit/receipts; no invented rejected lifecycle state or deletion permission                    | Existing C lifecycle, D1 preservation                                                                        |
| RP-04 commitment audit events                     | UNRESOLVED | Integrity requires preserving existing append-only history today; duration, minimization and lawful deletion exceptions need decision                 | Owner/privacy/legal; ADR-07                                                                                  |
| RP-05 assignment/participation records            | UNRESOLVED | Include historical consent/revocation/generation; no age-based deletion. Decide retention and account-data minimization                               | Owner/privacy; ADR-07                                                                                        |
| RP-06 completed receipts / historical replay      | APPROVED   | Preserve immutable snapshots and current replay semantics; planner cannot delete or rewrite receipts                                                  | D3/B01; any replay-window/retention change separately reviewed                                               |
| RP-07 incomplete receipts and target reservations | APPROVED   | No TTL, time takeover, cleanup, destructive recovery, fingerprint change or reassignment; stale claims remain blockers                                | D3; future repair requires separate policy/security/architecture authorization                               |
| RP-08 account erasure requests                    | BLOCKED    | No erasure is authorized; decide verification, lawful obligations and all copies/receipts/history implications before any implementation              | Owner/privacy/legal; no new reporting scope/job                                                              |
| RP-09 legal holds / preservation                  | UNRESOLVED | No claim a hold system exists; define hold authority, scope, access, conflicts and release evidence                                                   | Owner/legal/privacy; no automatic erasure while obligations unknown                                          |
| RP-10 unavailable owner/manager                   | BLOCKED    | No impersonation, consent transfer or administrative mutation bypass. Recovery remains a separate decision                                            | Owner/security/privacy; ADR-07                                                                               |
| RP-11 installation removal/recovery               | UNRESOLVED | Rely on platform process only as separately verified at execution time; no uninstall hook, reinstall equivalence or guaranteed recovery promise added | Owner/platform/privacy; verify then-current support/customer-consent requirements; no runtime operation here |
| RP-12 retention duration and deletion eligibility | UNRESOLVED | No number of days chosen; terminal state, Jira Done, record age and empty query are insufficient                                                      | Explicit owner/privacy/legal decision, complete mechanism and separately approved erasure design             |
| RP-13 future scoped inventory review              | PROPOSED   | Adopt the 14-call bounded internal observation contract and classify limitations before B implementation                                              | Independent architecture review and explicit B authorization                                                 |
| RP-14 ownership conflicts/orphans                 | BLOCKED    | Planner reports generic anomalies without ownership inference, repair, token disclosure or target overwrite                                           | Separate trusted completeness/reconciliation design; ADR-07/08                                               |

RP-01/02/03/06/07 approve preservation/safety only, not indefinite retention as a legal policy.
ADR-05/07/08/09/10 remain unresolved; E-G02 is not remediated. Five frontend high findings and
F10 PARTIAL remain. M2.4E's 48 local PASS/3 PARTIAL/1 AUDIT FAILURES/1 NOT RUN is historical evidence,
not upgraded by this documentation. No deployment, activation or full closure is implied.
