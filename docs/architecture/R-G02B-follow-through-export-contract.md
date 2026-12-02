# R-G02.B follow-through export contract

Owner-authorized contract checkpoint, 2026-11-28. Schema
`impactledger.follow-through-export.v1`. Baseline develop commit
`1f509e291f12a341d67b5fc0317059399a91ea3e`, tree
`146a8d03ea69b1fb9e6638e598f081fa09043fcc` verified. Read AGENTS and four R-G02.A proposals.

## Approved decisions and exclusions

Owner approves separate bounded contract, owner/creator authorization, no receipts or live Jira,
no continuation and the ceilings below. Retention, erasure, legal holds, recovery, inventory
completeness, platform/financial assurance and security gates remain unresolved. Historical outcomes
and authorized evidence-reference portability remain outstanding, not delivered. Existing v2 checks
authorization before collection and after collection, not independently before every page. Its output
and behavior are unchanged.

## Exact protocol

Dedicated planned resolver: exportDecisionFollowThrough; capability: canExportFollowThrough.
Capability is UI guidance only, true for stored owner/original creator with valid trusted identity;
resolver independently checks. Expected inventory becomes 28 when wired in C, from current 27.
Register as authored-export in RESOLVER_CLASSES and a dedicated SERVICE_OPERATIONS group; wrap both
resolver and service/dependencies with existing default-deny admission. Production BLOCKED; no
config or payload can enable it. This checkpoint does not register a stub or collector.

Request payload exactly {decisionId}, validated by existing decisionId validator. Reject any other
key, including identity/installation/role/cursor. trustedContext supplies actor/installation;
no browser identity is authoritative. Each read uses that installation's storage namespace.

Success envelope exactly {ok:true,data:{schemaVersion,generatedAt,decision,commitments,participants,
auditHistory,completeness}}. generatedAt is backend ISO time. Arrays contain only projections below.
completeness exactly {complete:false,coverage:'bounded-observation',snapshotConsistency:
'non-transactional',categories,limitations,payloadTruncated,returned}. categories has decision,
commitments,participants,auditHistory,historicalOutcomes,evidenceReferences. Each is
{coverage,reason}; coverage is observed, bounded-partial or excluded. Excluded reasons are
'not-supported' for outcomes/references. returned contains only lengths of returned authorized arrays;
no raw candidate, invalid, hidden, total or filtered counts. limitations always includes
'eventually-consistent-indexes', 'sampled-children', 'historical-consent-not-complete',
'audit-observation-only', 'no-global-completeness'; append 'page-remains', 'cursor-repeated' or
'payload-limit' as applicable. No provider cursor reaches clients. No user-facing private counts.

Stable failures: existing {ok:false,error:{code,message,fieldErrors?}} envelope. Invalid input uses
existing VALIDATION_ERROR/field errors; missing parent NOT_FOUND 'Decision not found.';
nonmanager FORBIDDEN 'Only the decision owner or original creator can export.';
drift EXPORT_CHANGED 'Data changed during export. Start a new export.'; oversized irreducible root
EXPORT_TOO_LARGE 'This decision is too large to export safely.'; unexpected storage/shape failure
INTERNAL_ERROR 'ImpactLedger could not complete the request.' Admission retains existing
INTERNAL_ERROR 'ImpactLedger operations are temporarily unavailable.' No partial success on failed
mandatory checks; no exception details or automatic retry.

## Projection allowlists

Decision: id,title,description,rationale,projectKey,status,ownerAccountId,createdByAccountId,version,
createdAt,updatedAt,supersededByDecisionId,deletionState,deletionRequestedAt,
deletionRequestedByAccountId (optional fields omitted when absent). No raw object spreading.
Commitment: existing publicCommitment allowlist: id,decisionId,title,description,assigneeAccountId,
createdByAccountId,reviewerAccountId,status,cancellationDisposition,dueDate,createdAt,updatedAt,
completionNote,submittedByAccountId,submittedAt,reviewedByAccountId,reviewedAt,lastReason,version,
assigneeConsentCycle,reviewerConsentCycle. Participant: id,decisionId,commitmentId,accountId,role,state,
confirmedByAccountId,createdAt,updatedAt,version,consentCycle.
Audit: existing publicAudit allowlist id,decisionId,commitmentId,action,actorAccountId,occurredAt,
commitmentVersion,parentDecisionVersion,changes. changes uses the existing publicAudit sanitized
from/to fields and at most two allowlisted participantEffects; evidence only evidenceChanged:true.
No raw evidenceWorkLinkId, Jira content, receipts, fingerprints, tokens, creation fields or storage
keys. IDs here are validated public domain IDs, never adapter keys. Account IDs are necessary
approved authored provenance; private/internal identity fields remain excluded.

Use committed(value,kind) before public projection and validate parent-child-participant relationship.
Unknown/malformed/reserved/cross-parent rows are excluded, never counted publicly. Invalid page
shape fails whole request. Do not use deletion inventory public projections. History is observed
events only; no reconstructed full past state or assertion of all consent cycles.

## Exact resource allocation and repository reads

| Phase | Actual SDK operations maximum | Raw rows |
| --- | ---: | ---: |
| Initial/final parent get | 2 | 0 |
| One commitment page, limit 50 | 1 | 50 |
| Initial direct gets of three selected commitments | 3 | 0 |
| One audit page limit 50 and participant page limit 1 per selected commitment | 6 | 153 |
| Final direct gets of selected commitments | 3 | 0 |
| Final direct gets of sampled participants | 3 | 0 |
| Total | 18 | 203 |

Reserve all final checks before collecting; unused slots cannot fund more pages. At most 50 raw
rows/page, 203 total (below approved 500), three commitments, 512 KiB UTF-8 entire envelope,
zero Jira, writes or transactions. Wrapper implementations must each issue one SDK get/getMany;
no hidden hydration, retries, count query, fill loop or fallback. Raw rows counted before filtering
and deduplication in backend ledger, never returned. Read failure does not spend retry slots.

Interfaces: decisions.getDecision(installation,id); commitments.listCommitments(installation,parent,
{limit:50}); getCommitment(installation,id); listAudit(installation,child,{limit:50});
listParticipants(installation,child,{limit:1}); getParticipant(installation,id). Pages internally
must preserve rawRowCount and nextCursor in addition to committed values, counting SDK results before
filters. Existing wrappers currently lose raw counts: add dedicated export page adapters in C,
without changing legacy public contracts. Participant direct read must return committed validated
record or absence with one get. No new indexes: use by-decision-updated, by-commitment-time,
by-commitment-updated. Query order descending; select first three valid unique commitments from
observed page then order output updatedAt descending/id ascending; audit occurredAt descending/id
ascending; participant updatedAt descending/id ascending. Ties outside observed pages are not globally
deterministic and remain a stated consistency limitation.

Do not follow any cursor. A present cursor marks bounded-partial; repeated cursor sentinel supplied
by an adapter is ignored/marks cursor-repeated, never triggers a read. Participant page deliberately
samples one row per child so direct revalidation fits the budget; it is not complete role coverage.

## Consistency and bytes

Reauthorize final parent first; permission loss yields FORBIDDEN with no document, disappearance
NOT_FOUND. Compare initial/final parent projection, direct child committed content and version, and
each sampled participant's entire public projection/version/cycle. Any drift/absence fails
EXPORT_CHANGED. Initial direct child must also match indexed child observation. All relationship
checks are repeated at final reads. Deletion freeze permits authored reads; changed freeze is drift.

Writer coverage: creation writes initial child/participant/audit atomically. lifecycle-policy creates
next.version = increment(current.version) before every successful update/act/participation branch;
offer/confirm/reviewer replacement/accept/decline/withdraw/revoke and reassignment/reopen share the
child-version guarded lifecycle transaction. Completed replay writes nothing. Current writers thus
advance child for participant changes, but parent versions do not advance for child work. Sampled
participant direct checks add explicit coverage; unsampled participant/history completeness remains
unproven. Audit append/version observations cannot prove snapshot or absence under index lag.
Reassess this coverage whenever a writer changes. Even successful rechecks cannot make reads atomic.

Budget includes completeness and envelope. Remove whole tail audit rows, then participants, then
commitments (remove dependent rows when child removed), updating returned/category metadata before
remeasuring UTF-8. Keep decision; fail EXPORT_TOO_LARGE if irreducible. Mark payloadTruncated and
payload-limit. No strings sliced, no half-records, no private omission counts. Stable ordering makes
truncation repeatable for an identical observed dataset.

## R-G02.C exact proposed scope

After independent review: dedicated bounded service/collector; single-operation export adapters and
raw-count instrumentation; final authorization/drift checks; envelope truncation; resolver registration
and admission group (28); backend capability; release inventory assertions adjusted only for new
resolver; frontend types/API/separate component with warnings, explicit retry and stale-selection
protection. Preserve v2 golden fixture and all 27 prior contracts. Add integration tests for trusted
identity, tenancy, valid private-field projections, writer drift, budgets/cursors, malformed pages,
admission and browser download failures. No schema/index/manifest/dependency changes. No C work yet.

## C.1 corrective implementation addendum

Historical cursor-repeated sentinel wording above is superseded: no cursor is traversed or returned;
any remaining provider cursor becomes only hasMore/page-remains. Invalid SDK wrappers fail the whole
request; valid wrappers with invalid domain content are counted then excluded. Conflicting duplicate
audit IDs or audit versions exceeding observed child/final parent fail EXPORT_CHANGED. Identical
duplicate audit records are collapsed. Final parent authorization follows child/participant checks.
Frontend runtime validation rejects unexpected/private fields before any Blob preparation; downloaded
copies remain outside app controls and download initiation does not prove an OS save.
