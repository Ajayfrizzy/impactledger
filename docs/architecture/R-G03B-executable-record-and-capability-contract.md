# R-G03B executable records and request capability contract

2026-12-01. Finalized before implementation. Production BLOCKED. The shipped authorization object is
empty/disabled. Synthetic configuration exists only in local tests. No hosted action authorized.

Two additive private entities, impactledger-admission-control and impactledger-admission-lease, no
indexes; one authenticated admissionOperator resolver. Target20entities/28indexes/53resolvers. Original
Forge identity/runtime/scopes/Custom UI preserved.

Control has exact schemaVersion,binding,release,configurationDigest,authority,generation,revision,state,openedAt,expiresAt,data.
Binding hashes app/environment/type/installation ONLY so all releases share one control key and exactly two lease slots. Release and configurationDigest are separate positively conditioned fields; authority is random256bit. A foreign release/configuration at the actual key denies, never creates a parallel namespace or silently rebinds. Future artifact migration requires separately reviewed rebind architecture; close/drain the old artifact before replacing it.
Generation changes on open/close; revision additionally serializes budget reservations independently.
Data is bounded canonical JSON: remaining request/operation/byte allocations,primitive verification and
last exact operator request/intent/result. Last-transition replay only; reordered older transitions deny.
Lease has exact schemaVersion,binding,authority,slot,revision,state,generation,invocation,token,data.
Slots0/1 are fixed actual keys. IDLE has empty invocation/token;OCCUPIED binds invocation,actor,resolver,
reserved plan and generation. No delete/TTL/takeover/recovery endpoint. Unknown writes keep occupied.

Only bound operators initialize control/slots through standalone FAIL_IF_EXISTS. Absence on ordinary
reads means CLOSED. Validate all actual winners and positively condition private authority/state/
generation/revision. Inspection does not initialize. Control/lease reserve commits atomically; release
requires exact lease ownership. No automatic resource refunds. Maintenance uses one active slot and
requires both slots idle before opening. TEST uses at most two slots. Concurrent CAS loss requires
explicit retry; never overwrites a winning budget allocation.

getAppContext installed API8.4.0 supplies appAri.appId,environmentAri.environmentId,environmentType,
installationAri.installationId,appVersion,invocationId. Trusted resolver context supplies accountId.
Reject missing/contradictory actor/install/environment/app fields before storage. Product context gets
only the normalized trusted installation identity; browser fields never authorize. Production openings
deny unconditionally. Compiled evidence binds candidate/environment/installation,zero-personal-charge
attestation and all-version termination inventory with validity interval; payload digests only select
that exact reviewed evidence. Release digest hashes canonical maintained source/config path+SHA records
EXCLUDING authorization artifact and evidence/build/dependencies;authorizationDigest separately hashes
that config. No self-referential packaged-artifact hash.

Operator union strictly accepts inspect,close,enter-maintenance,run-maintenance,admit-test. Unknown fields
reject. Opening requires exact approval/finance/drain/plan digests,expected generation,server-time expiry
no more than600000ms including30s allowance (at most570000ms requested duration). No boolean drain proof.
Close is possible after finance expiry; it increments generation and fences later business commits.
Expiry denies new admission and checked dependency phases. A transaction submitted before expiry can
finish after it; only transactionally ordered close guarantees a later commit is rejected. Drain uses
leases PLUS separately established old-version termination,never quiet queries/logs/arbitrary sleeps.

AsyncLocalStorage owns an unforgeable request capability with exact resolver/actor/runtime/generation/
lease and service stack. No singleton active-request field. Approved internal edge:
actImpactCase -> createImpactProposal for existing participation compatibility only; reads never grant
mutations. Every dependency phase checks capability/service and active control/lease. Storage adapters
are wrapped per construction without mutating SDK/test sinks. Every business final SDK transaction adds
one positive control check independent of changing budget revision. Unknown execute acknowledgement
retains lease unless all exact intended sets are positively observed committed; no unconditional finally
release. Standalone claims may remain private after close,never public success.

Test-data plan enumerates exact fictional root IDs,entity keys and query partitions. Deterministically
created IDs must be precomputed from approved request identities and included;an unlisted dynamic key
denies before SDK access. Domain root selectors must be allowed. Query partitions/limits are checked;
pages with unapproved keys are rejected before exposing a cursor;no page fill. Installation-wide
listDecisions,listMyCommitments,listDependencyWorkspaces,getConsequenceOverview remain denied in hosted
TEST because their whole-installation selector/projection has not been admitted;local fixtures still
exercise original functioning behavior. All domain ownership/consent/current-user checks remain.

Business requests reserve compiled per-resolver maximum SDK/logical operation and byte allocation before
callbacks. Charge actual reads/empty reads/claims/query rows/transaction wire/provider/dependency phases;
control checks and lease acquire/release are separate overhead. No claim that request caps bound invoices.
Actual domain transactions retain25unique keys/512KiB including added condition:closure20+1=21 and
fulfillment21+1=22. All transaction entry paths use the same scoped storage boundary.

Maintenance only verify-supported-primitives and initialize-consistency. The earlier12key proposal is
superseded by23fixed probe keys in admission-lease:21shape keys plus foreign/malformed sentinels;actual
slot keys are separate. This permits an actual22key conditional transaction (21probe keys+control).
At most128direct reads (first proof needs110:46initial/claim rechecks+2collision checks+62transaction result reads),,32claims,8transactions,8MiB command bytes;control/lease overhead separately metered.
Never accept caller keys,values,conditions or code. Probe output is hashes/counts/redacted outcomes.
No provider access. Initializer requires accepted primitive proof,current compiled financial/drain
approval,maintenance lease and existing quiescent-cutover semantics;never resets authority.

Prior monitoring1318 is accepted,1664runtime/1426analytical retained. New admission overhead is separate.
Owner-provided earlier Forge lint0errors/0warnings/1MAJOR_VERSION_RULE approval is provenance-labelled,
not a fabricated Codex log and not validation of this changed manifest. New lint remains required.

## Final implementation refinements (2026-12-01)

The authoritative finalized union and shapes are in R-G03B-hosted-admission-and-maintenance-contract.md.
Control JSON additionally has initialized and budgetGranted flags. Pool allocation is granted once and
never refreshed by close/reopen. Namespace is installation-only;release/configuration are positive
fields,not parallel keys. Scope supports64roots/8192keys to retain46parent full-monitoring capacity.
Provider arguments are compiled explicitly. Current consistency authority identity is checked at each
phase. Capabilities seal and track outstanding async phases;bindings/config are immutable. Query pages
with unknown keys deny including their cursor. No implicit artifact rebind or abandoned-lease recovery.
Actual foreign and malformed probe sentinels replace mere malformed proposed values. First proof's110
reads justify128read bound. See final measured ledgers for control-plane overhead,not the business1664cap.
