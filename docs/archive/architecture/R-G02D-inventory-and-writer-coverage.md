# R-G02.D inventory and writer coverage

2026-11-28. Research/architecture only after corrective checks passed. Approved committed baseline
`1f509e291f12a341d67b5fc0317059399a91ea3e`, tree
`146a8d03ea69b1fb9e6638e598f081fa09043fcc`; accumulated local changes preserved on develop.
Eight declared entities/fourteen declared indexes/28 resolvers unchanged. Production BLOCKED.
Read R-G00, R-G02.A and E-G01.A/B/C with current lifecycle planner and all production storage adapters.

## Current coverage

| Entity | Existing discovery | Missing coverage |
| --- | --- | --- |
| impactledger-decision | by-updated; by-status/project/owner-updated; direct known ID | Bounded pages are not complete tenant inventory; incoming supersession references not indexed |
| impactledger-audit-event | by-decision-time | Unknown parent/orphan records, lag and bounded omissions |
| impactledger-mutation | by-decision-state-created, reserved/completed partitions | Missing partition fields, unknown parent or malformed records; snapshots retain old authored data |
| impactledger-work-link | by-decision-status-updated | Status reserved can be observed if indexed fields present; unknown malformed/unindexed records and inbound evidence references not comprehensively discovered |
| impactledger-commitment | by-decision-updated, by-decision-status-updated, by-assignee-updated | Private creation placeholders have only ownership fields, not decisionId/updatedAt; invisible to these queries |
| impactledger-commitment-audit | by-decision-time, by-commitment-time | Raw private actual-key claims lack parent/time index fields; public committed filtering additionally excludes incomplete records |
| impactledger-commitment-mutation | by-decision-state-created | Normal reserved/completed receipts indexed; malformed/unknown-parent rows can escape partition discovery |
| impactledger-commitment-participant | by-commitment-updated | Placeholder ownership claims lack child/time fields; only three child samples in current planner |

The internal E-G01 raw candidate adapter omits committed filtering but still requires index fields.
The public adapter validates committed markers and hides reservations. Neither discovers all unknown
keys through the current declared attribute indexes. Current planner: two parent reads, twelve
bounded pages, fourteen calls, 600 raw rows maximum, three child samples, 256 KiB; nine categories
include separate receipt states. safeToDelete:false always. Empty page is not absence proof.

## Newly verified supported alternative: built-in key index

Official [entity manifest documentation](https://developer.atlassian.com/platform/forge/storage-reference/entities-manifest/)
describes automatic by-key indexing without a declared custom index. Installed @forge/kvs tests
`out/__test__/index.test.js` exercise index('by-key'); its entity query implementation accepts a
string index name. This supports investigating bounded key-index pages for pre-existing raw
placeholders, independent of missing attribute partitions. It corrects any inference from older
proposals that no supported candidate exists. It does not establish installed production support,
full historical enumeration, stable cursors or global negative-reference proof.

[Query documentation](https://developer.atlassian.com/platform/forge/storage-reference/entities-api-query/)
requires indexed access and documents bounded pagination; filters can yield empty pages.
[Consistency documentation](https://developer.atlassian.com/platform/forge/storage-reference/entities/)
distinguishes eventually consistent queries from strictly consistent gets. A raw key-index page is
still an observation, not an atomic snapshot. No scan or provider request was executed here.
Built-in indexes are not additions to the fourteen declared application indexes.

## Alternatives and recommendation

| Alternative | Feasibility and consequences |
| --- | --- |
| Existing bounded planner | Proven local behavior, zero writes, no migration; useful dependency observations, cannot close unknown-key/inbound gaps |
| Bounded by-key assessment | Strongest next read-only candidate; no schema/writer changes initially; may discover old placeholders. Needs separately approved SDK/platform capability, privacy, pagination and financial protocol; no unbounded scan |
| Prospective registry | Additional entity/index or metadata and conditional writes for every reservation/finalization/recovery; privacy/storage/transaction costs; does not find old unknown rows by itself |
| Provider-assisted export | No tenant CES raw inventory/export completeness guarantee established by current sources; require written provider scope, authorization, consistency and billing evidence before reliance |
| Reverse-reference registry | Could improve prospective inbound lookups; every supersession/evidence/receipt writer and historical backfill must be covered; cannot trust absence until reconciliation proven |

Recommend retain safe planner and separately approve a bounded, internal by-key feasibility protocol
before designing registry infrastructure. Each future invocation must have a fixed page/row/byte/get
budget and explicit observed-only status. No persistent provider cursors, fill loops, key guessing or
unbounded enumeration. Unknown continuation, lag, malformed wrappers and incomplete partitions remain
blockers. Complete historical inventory is NOT PROVEN, even if every bounded page examined is empty.

If future by-key evidence proves usable, classify raw rows privately, validate known-key records
through direct gets and reconcile receipts/markers/parent references. Backfill must track provenance,
interruptions, concurrent writes and orphan classifications without repair. Registry schema/index
changes require a separate exact proposal: no new entity/index/metadata/writer change now.

Acceptance for any future enhancement: documented installed SDK/provider support; exact namespace and
trusted operator authorization; complete writer map; bounds enforced before work; private count/key
redaction; all interrupted/replayed/racing writes represented; lag and unknown-history blockers kept;
no negative completeness inference; no writes/deletes during assessment; independent privacy/security
and zero-spend approval before any live exercise. Read-only storage operations can still incur usage.
See [writer matrix](../reports/R-G02D-writer-and-reference-matrix.md) and
[policy recommendations](../reports/R-G02D-feasibility-and-policy-recommendations.md).
