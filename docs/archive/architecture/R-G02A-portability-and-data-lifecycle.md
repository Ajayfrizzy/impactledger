# R-G02.A portability and data lifecycle architecture

2026-11-28. Proposal only; independent review and owner approval required before implementation.
Baseline develop `1f509e291f12a341d67b5fc0317059399a91ea3e`, tree
`146a8d03ea69b1fb9e6638e598f081fa09043fcc`, verified exactly. Existing uncommitted
research, harnesses and evidence are preserved. No production contract is changed.

## Evidence and existing export

Read with the [R-G00 architecture](R-G00-release-gate-closure-architecture.md),
[closure plan](../plans/R-G00-release-gate-closure-plan.md),
[decision matrix](../reports/R-G00-evidence-and-decision-matrix.md),
[M2.4 architecture](M2.4-decision-follow-through.md),
[authorization policy](../security/M2.4-authorization-and-data-lifecycle.md),
[E-G01 inventory](E-G01A-commitment-deletion-inventory.md),
[B implementation](../reports/E-G01B-implementation-report.md),
[C verification](../reports/E-G01C-integrated-verification-report.md),
[E-G02 design](E-G02A-zero-spend-activation-architecture.md) and
[B admission implementation](../reports/E-G02B-local-admission-implementation-report.md).
Source authority includes `src/export/service.mjs`, both export test files,
`src/commitments/schema.mjs`, repository contracts/adapters, lifecycle inventory adapters,
`manifest.yml`, and the frontend data-export directory. Historical architecture describes intent;
current source establishes implemented behavior.

| Existing v2 property | Implemented boundary to preserve |
| --- | --- |
| Contract | `impactledger.decision-export.v2`; one decision, JSON, no persisted job |
| Access | Trusted account/installation; stored owner or original creator checked before collection and after collection, not before each page; deletion review permits reads; admission can deny before domain work |
| Included | Current authored decision/lifecycle/account IDs, deletion-review metadata, decision audit, active/removed explicit links and permission-checked live Jira metadata |
| Excluded | Commitments, participation, consent history, commitment audit/results, receipts, fingerprints, reservations, relationship evidence, installation-wide data |
| Privacy | asUser visibility per link; 403/404 identical; provider failure neutral; hidden link IDs/provenance and linked audit changes omitted |
| Bounds | Audit 5 × 50; links 3 × 10 per active/removed status; 13 entity reads maximum; 60 Jira checks, concurrency 3; 512 KiB UTF-8 resolver envelope |
| Completeness | Always complete:false; deduplicated IDs; repeated cursors terminate partial; all-pages-read is observed pagination only; eventual/non-transactional consistency, start/end parent drift warning |
| Byte handling | Remove tail audit then links with omission counts; irreducible decision returns EXPORT_TOO_LARGE |
| Failures | Invalid/storage page errors fail via resolver error handling; Jira failure produces omission; no automatic retry; explicit frontend retry starts a fresh request |
| Download | Backend capability enforced independently; browser Blob after successful response, URL revoked; keyed component discards stale selection; browser failure distinct from preparation failure; copies leave Forge controls |

V2 is neither follow-through backup nor subject-access completeness evidence. Preserve exact output,
resolver, byte behavior, fixtures and authorization; no new fields in v2.

## Separately versioned follow-through contract

Recommend bounded single-decision JSON first, provisionally
`impactledger.follow-through-export.v1`, through a separate resolver/capability and UI disclosure.
This is a recommendation, not schema approval. Default proposed access is current owner/original
creator, checked from trusted context at start and finish; general read access is not bulk-export
permission. Subject access is a separate verified process, not a new manager bypass.

| Category | Proposed projection and limitation |
| --- | --- |
| Decision and commitments | Allowlisted authored content, versions, lifecycle, timestamps and ordinary versus unverified closure; never infer fulfilled from cancellation |
| Roles/consent | Current participant role/state/version/cycle and child cycle bindings; historical transitions only from observed sanitized events; no fabricated full historical participant snapshots |
| Assignment/history | Observed reassignment, offer, confirmation, acceptance, decline, withdrawal, revocation and replacement events; retain cause and cycle ordering |
| Completion/review | Authored submission note/provenance and independent review outcome; distinguish current state from historical events |
| Audit chronology | Existing public allowlist, event/version/time ordering; gaps and drift explicit; no raw changes passthrough |
| Historical outcomes | Only original actor's equivalent completed outcome with currently readable same-parent child under CR-03; manager status alone does not authorize other actors' receipts; omit private receipt identity and fingerprints |
| Evidence references | Separate current asUser validation with parent/child/link drift checks; authorized app reference only; no raw Jira content, snapshots or unauthorized IDs; deny/missing indistinguishable |

Never return tokens, ownership markers, storage keys, raw receipts, arbitrary provider bodies or
unvalidated identifiers. Exporting known outcomes must not execute replay commands or create events.
Historical receipt lookup currently requires known identity/fingerprint; bulk receipt discovery and
safe outcome projection need an explicitly approved repository contract, not reuse of raw inventory.
Historical consent reconstruction is bounded evidence, not proof that every prior cycle is present.

## Alternatives and budgets

A bounded observation uses existing committed-only parent/child indexes. Recommend initial ceilings
of 20 storage calls including two parent reads, 50 raw rows/page, 500 raw rows total, three sampled
children, at most six evidence checks at concurrency two, and 512 KiB including resolver envelope.
These are proposed ceilings, not measured capacity or current platform guarantees. Allocate calls
before execution across commitment, participant, audit, outcome and link reads; stop before exceeding
any ceiling. Count raw rows before filtering. No fill loop after filtered-empty pages. Reject an
irreducibly oversized root; omit whole tail records deterministically with category counts and a
partial reason. Do not leak protected totals through omission metadata. A first milestone may omit
outcomes/evidence entirely rather than implement an unapproved discovery surface.

A continuation protocol improves reach but adds replay/expiry and authorization obligations. An
application cursor must be opaque, integrity-protected, bound to installation, actor, parent, contract,
filter, ordering, budget and observed versions; never expose a storage key or persist a provider
cursor as a durable checkpoint. Reauthorize every request; reject drift, tampering, cross-actor use,
loops and unsupported expiry. No signing facility or numeric lifetime is selected here. Define
restart behavior and privacy-safe errors before implementation. Continuation does not create snapshot
consistency, and unbounded traversal is not approved.

A persisted snapshot could stabilize authored data but creates retained personal copies, storage
writes, revocation/hold/expiry duties and costs. It cannot freeze Jira permission or make eventual
index discovery globally complete. Defer snapshots pending provider feasibility and privacy approval;
no entity, worker, external service or infrastructure is authorized.

All options require complete:false, per-category observed coverage, start/end versions, raw/read/byte
counters, omissions, drift and authorization timestamps. Child drift must be checked too; parent
version equality alone is insufficient. Invalid pages fail closed; evidence failure omits safely;
explicit retry restarts, never silently combines inconsistent runs.

## Inventory and prospective changes

Current E-G01 inventory is nine categories (five legacy/four commitment), at most 14 reads,
12 pages, 600 raw rows, three sampled children, 256 KiB output; safeToDelete:false unconditionally.
Committed filters hide raw unindexed reservations. Known-key direct reads are evidence for those
keys only. Parent indexes cannot establish unknown inbound references or historical absence.

| Alternative | Coverage, migration and cost implications |
| --- | --- |
| Existing indexes | Commitment by-decision-updated/status, audit by-decision-time/by-commitment-time, participant by-commitment-updated, mutation by-decision-state-created support bounded normal observations; no full raw-key guarantee |
| Prospective registry | Register every reservation, receipt, child, audit and participant writer atomically where feasible; include failed/reserved recovery paths; extra writes/storage/transaction budget require approval; cannot recover old unknown keys alone |
| Inbound index | Cover every create/update/remove/supersession/evidence writer with transactional edges or an explicitly reconciled protocol; historical backfill and orphan reconciliation required before trusting negatives |
| Provider inventory | Candidate only: obtain documented CES/raw/malformed/unindexed and namespace coverage, pagination/consistency and no-charge evidence; unavailable capability is a blocker, never assumed supported |

Backfill requires a supported complete source, provenance, reconciliation counts, concurrent-writer
handling and interruption/restart proof. Indexes derived from incomplete queries merely perpetuate
missing rows. Retained receipts/markers and any registry consume storage; no free-cost guarantee.
Before implementation approve exact repository methods, projections, cursor contract, resolver/UI
contracts and budget ledger. Bounded first release may require no schema/index changes; registry,
inbound edges or snapshots require a separately reviewed manifest/schema/migration proposal.
Eight entities/fourteen indexes and B01 ownership guards remain unchanged now.
