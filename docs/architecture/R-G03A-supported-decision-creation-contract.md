# R-G03A supported decision creation and viewer isolation contract

2026-11-30. Finalized before correction implementation. Production BLOCKED; local SDK proof is not
hosted behavior. No new entities/indexes/resolvers/scopes. Add four private string attributes to existing
decision and legacy audit entities: creationState, creationToken, creationReceiptId, creationFingerprint.

## Actual-key ownership

Standalone entity.set(key,reservation,{keyPolicy:'FAIL_IF_EXISTS'}) claims actual new decision and audit
keys. Reservation is EXACTLY those four private fields, creationState=reserved, random256-bit token,
matching mutation receipt ID and canonical intent digest fingerprint; <=1024 UTF-8 bytes. No title,
status, parent/index fields, version or timestamp. Omit from every public read and parent check; sparse
index exclusion is an optimization, not a platform assumption. No expiry/deletion/takeover/repair.

Existing change-evidence reservation supplies immutable canonical intent and private token. New reserved
mutation receipts carry changeEvidenceVersion:2 and a declared private creationToken, shared with the
authoritative change reservation. Reserved receipt shape/UTC timestamp and every immutable identity are
validated; receipt completion positively conditions that same token. Completed historical marker-absent/v1 receipts remain
replayable unchanged. New audit identity v2 is stableId('audit','impactledger.audit.v2',mutationId,action).
Historical v1 identities remain stableId('audit',decisionId,version,action) (work-link ID/version for link
events). New mutation-bound keys prevent an abandoned request occupying a shared next-version audit.
Audit metadata binds its receipt; validators select v2 only for a valid committed ownership marker.
No browser-selected token, key, receipt ownership or authority. Existing unfinished v1 change claims
are not silently rewritten/migrated; incompatible intent remains blocked for explicit operator review.

Each target final set positively conditions creationState=reserved/token/receipt/fingerprint. Final
values retain the four immutable fields with creationState=committed. Updated decisions preserve their
original creation ownership; legacy decisions without markers remain supported. Every direct/query
reader rejects incomplete or malformed ownership; public projections remove all four fields. Receipt,
change evidence, audit and decision finalize atomically; existing parent version/status/owner/creator/
freeze/successor and consistency CAS guards retained. Receipt completion includes state, fingerprint,
actor, operation, parent and protocol. A pre-read/attribute absence never proves key absence.

Claim order: receipt -> canonical change reservation -> actual decision (create only) -> actual audit.
Preflight record/transaction wire sizes before claims. Explicit equivalent retry may recover exact
owned markers using winning durable change token/timestamp. Ambiguous claim acknowledgement ends the
invocation; next explicit request classifies actual key. Foreign/malformed target always fails closed.
Transaction ambiguity permits only exact completed receipt + committed change/result + owned audit
agreement; no automatic second execute. Historical completed replay creates no records or revision.

Bounds: original authored fields remain120/5000/5000 characters; change160KiB, transaction512KiB,
reservation1KiB. Create4standalone claims +4transaction sets; update3claims +4sets plus optional1fence
and1successor check. Normal update adds1raw parent read to preserve ownership before byte preflight; create adds no parent
read. Recovery adds at most1read per failed target claim and receipt/change/audit diagnostics after
lost execute acknowledgement. No unbounded retry/page-fill, per-target takeover or additional providers.
Wire limits include all positive conditions and metadata, not only authored JSON. Other legacy audit
writers must reserve their actual audit key under the same supported contract; unaffected domain engines
are retained. Resource ledgers distinguish record writes from one transaction request and billing bytes.

## Viewer context

A shared application viewer boundary observes account plus available installation/site/environment
identifiers using trusted host bridge context only for client cache invalidation. Valid change, missing
identity or observation failure invalidates/unmounts ALL feature owners, prepared downloads, forms,
pending feedback and personal queues. Pending old promises may settle on unmounted owners but cannot
repopulate current viewer state. Reinitialize by fresh authorized reads only after valid current context.
Same-viewer navigation preserves mounted drafts. A monotonic observation generation rejects delayed
old context responses. Independently mounted feature owners can use the same boundary. Server trusted
request authorization remains authoritative; host account IDs never enter resolver authority payloads.

## Final exact ledger and reader trace

Create fresh:3direct reads,4standalone claims,1execute containing4sets =8API requests/11logical record
operations. Initialized update fresh:5reads,3claims,1execute containing5sets =9API requests/13logical
operations. Lost-ack create:6reads/4claims/1execute =11requests; update8/3/1=12requests. Completed create
replay3reads,zero writes/transactions. Interrupted create recovery5reads/2failed claim attempts/1execute.
These are actual SDK counters in decision-operation-ledger.json; reads include empty actual-key checks.

Conservative exact branch ceilings including caller root/receipt/successor reads, owned recovery and
lost-ack diagnostics:11direct reads,4standalone claim attempts (create only),6transaction operations
(supersession with fence),at most15API requests/20logical record operations. Independent maxima are not
simultaneously reachable: update has at most3claims; create has4sets and fewer reads. Every target claim
first reads to classify explicit recovery, but only FAIL_IF_EXISTS protects an intervening insertion.
No loop/retry/query traversal. Private metadata does not reduce authored sizes. Preflight includes owned
parent markers and captured consistency operation before claims; final reconstructed wire is checked
again. Reservations/receipts can accumulate indefinitely; this is not a monthly cost limit.

Decision/audit new attribute counts18/12; existing mutation entity adds creationToken and auditIdentityVersion attributes. Counted
schema inventory is in R-G03A evidence;18entities/28indexes/52resolvers unchanged. Marker-absent and v1
completed receipts retain historical compatibility; incompatible unfinished v1claims are blocked, not
rewritten. New v2audit ownership also matches the exact change token/receipt/intent digest.

ForgeDecisionRepository normalizes direct/indexed decisions and indexed audits; ordinary public records
strip ownership. All work associations/commitments/cases/monitoring/impact/Graph/legacy exports/lifecycle
parent reads use that boundary. Consequence raw overview/timeline/export use decision validator with the
same normalization; raw case/dependency repository parent reads normalize too, and prerequisite enforcement
explicitly rejects private incomplete parent state. Test parent-reader-isolation.json exercises actual
reserved decision across these families (including dependency create and deletion inventory), not just
synthetic invalid payloads. Index pages remain bounded/possibly empty and retain continuation. Actual
malformed/foreign reservations never become public records or valid parent authority.

Legacy work-association audit writers now also reserve actual mutation-bound audit keys with private
canonical bindings and positive final conditions, preserving their existing aggregate/receipt engine.
Equivalent link-receipt-only recovery does not create a second audit or advance revision. No commitment,
case,proposal or dependency engine was redesigned. Trusted backend writers and no out-of-band byte-identical
private token forgery remain assumptions; local SDK sinks are not hosted execution proof.

Work-association audit receipts use auditIdentityVersion:2 plus the same private receipt creationToken;
actual audit reservations may NEVER adopt a token from an existing target. Canonical receipt/link/event
intent and original timestamp bind recovery. Receipt-only completion of an equivalent already-committed
link is explicitly auditIdentityVersion:0, not a claim of a second mutation-bound event. Genuine older
completed link receipts still replay; incompatible unfinished legacy receipts require operator review.
New primary link replay validates its immutable audit key/content/private binding. Manifest mutation
attributes therefore add creationToken(string) and auditIdentityVersion(integer), not a new entity.
The link aggregate engine remains existing; new claim/read work is one actual audit read/claim, plus
one audit-validation read for completed primary receipts, no provider call or capacity reduction.
