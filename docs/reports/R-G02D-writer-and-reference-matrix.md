# R-G02.D writer and reference matrix

Source-backed local assessment, 2026-11-28. No storage mutation performed. Paths below identify
production writer implementations, not just public resolver names. Raw search evidence is retained
in evidence/R-G02D/. In-memory/demo/test Map.set calls are simulations, not additional CES writers.

| Source / functions                                                                                                                                                               | Keys/entities and boundaries                                                                                                                                           | References, freeze and recovery obligations                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| src/decisions/service.mjs: createDecision, stableId, event construction                                                                                                          | decision hash(actor,request); mutation hash(actor,request); audit hash(decision,version,action)                                                                        | Authored owner/creator, parent/version in receipts; preserve original actor equivalence                                                                                                                                 |
| src/decisions/forge-repository.mjs: #reserveMutation, createDecisionWithAudit                                                                                                    | FAIL_IF_EXISTS reserved mutation set, then decision+audit+completed receipt transaction                                                                                | Lost acknowledgement reads completed receipt; reserved state is not completion; no assumed atomicity across reservation and final transaction                                                                           |
| same: updateDecisionWithAudit                                                                                                                                                    | Reserved receipt followed by version-conditioned decision+audit+receipt transaction                                                                                    | All edit/transition/deletion request/cancel callers in decision service use this path; supersededByDecisionId is inbound reference to another decision; no reverse index                                                |
| src/work-links/service.mjs: createWorkLink, removeWorkLink, transition/reactivation handling                                                                                     | worklink hash(decision,visible Jira issue); receipt hash(actor,request); audit hash(link,version,action)                                                               | decisionId and Jira ID; permission filtering is not inventory authorization; existing link history and receipt snapshots retain references                                                                              |
| src/decisions/forge-repository.mjs: createWorkLinkWithAudit, #reserveWorkLink                                                                                                    | Conditional reserved receipt and separate actual-key work-link reservation; final link+audit+receipt transaction, optional parent update                               | reservationFingerprint/Actor and creationFingerprint/Actor markers; parent version/notExists deletionState guard; never delete claim to resolve collision                                                               |
| same: updateWorkLinkWithAudit                                                                                                                                                    | Conditional link version write, audit and completed receipt; parent transaction check                                                                                  | Removed links remain history; current evidence references may still target app link; current lookup is not complete inbound discovery                                                                                   |
| same: #completeEquivalentWorkLinkMutation, #recoverCompletedMutation, #requireEquivalentReservedMutation                                                                         | Equivalent active-link recovery can transactionally complete receipt after parent/link checks; completed replay reads only                                             | Include this non-resolver writer in prospective registry design; preserve fingerprints, actor and original outcomes; no takeover                                                                                        |
| src/commitments/service.mjs: createDecisionCommitment                                                                                                                            | child hash(parent,actor,request); receipt hash(actor,request); participant hash(child,actor,role); audit hash(child,1,created)                                         | parent ID, optional evidenceWorkLinkId, assignee role/cycle; receipt snapshots contain historical child/participant                                                                                                     |
| src/commitments/forge-repository.mjs: reserveReceipt, claimTargets, prepareCreate, createWithAudit                                                                               | Receipt FAIL_IF_EXISTS; separate child/participant/audit actual-key ownership claims; parent-guarded atomic finalization of three records+receipt                      | creationState/Token/ReceiptId/Fingerprint; placeholders may lack all index fields. Positive ownership conditions prevent overwriting another claim; parent deletion freeze checked inside final transaction             |
| src/commitments/lifecycle-policy.mjs: plan construction; src/commitments/lifecycle-service.mjs: updateDecisionCommitment, actOnDecisionCommitment, manageCommitmentParticipation | Child version increments for every successful command; event hash(child,resultVersion,action); same actor/request receipt identity family                              | Covers edit/reassign/accept/decline/submit/review/cancel/reopen and all participation transitions; reviewer replacement may touch two participants; evidence/parent references checked; no inferred consent             |
| src/commitments/lifecycle-repository.mjs: prepareMutation, claimMutation, mutateWithAudit                                                                                        | Receipt reservation inherited; conditional audit/new-participant claims; <=7 transaction participants with child/audit/receipt/participant sets and parent/link checks | Own reserved markers plus committed child/participant version/cycle/role guards; parent version/status/notExists deletionState; finalization cannot proceed through freeze                                              |
| src/commitments/service.mjs and lifecycle-service.mjs: replay/reserved recovery branches                                                                                         | Completed historical receipt replay returns immutable redacted result without writes; reserved recovery reuses guarded mutation/create paths                           | Original actor+equivalent request+currently readable same-parent child required for historical read; do not reconstruct permission from present manager role; retention of snapshots and ownership is safety dependency |

## Exhaustiveness and non-writers

Production SDK set/execute sinks are confined to the decision adapter and the two commitment
adapters above in this source tree. Repository-contract methods are interfaces; in-memory repository
and local-demo harness calls are local simulations. Observation service, both export services,
ForgeCommitmentInventory and lifecycle planner perform reads only. Audit/consent changes are computed
in policy/service code but persisted only through the enumerated adapters. Index declarations reside
in manifest.yml and commitment schema definitions. All eight entity families are mapped above.

Inbound edge inventory must cover decision supersession, work-link decision/Jira references,
commitment parent/evidence links, audit parent/child/actor and historical changes, receipt parent/child
and result snapshots, participants parent/child/accounts and private marker receipt references.
Account ID occurrences are personal-data references, not administrative authority. Bounded current
indexes do not invert these edges comprehensively. New writers require matrix/registry review.

Non-resurrection means preserving reservation ownership, version/cycle bindings, immutable completed
outcomes and conditional parent freeze during delayed execution, acknowledgement loss and recovery.
A registry write preceding an actual-key claim can itself orphan; one following the claim can be
missed. Any proposal must include atomic integration or durable reconciliation and cannot fix this
by expiry. Historical key absence is not authorization to reuse identity or fabricate audit history.

## M3.3 additive writer and reference amendment — 2026-11-29

Historical rows/counts above remain provenance. Current executable inventory is13entities/20declared
indexes/37resolvers. M3.1's earlier transaction key-policy guarantee remains an independent CRITICAL
release blocker; the new case protocol does not resolve it.

| Sink / categories                                                                   | Actual-key claims and final transaction                                                                                            | References and freeze                                                                                                                                 |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| src/cases/repository.mjs claimReceipt / impactledger-m3-mutation                    | Standalone FAIL_IF_EXISTS; exact reserved receipt; immutable completed safe authored snapshot                                      | Actor,operation,case,decision,request intent,expected versions; random private token; no public receipt reader                                        |
| src/cases/repository.mjs claim / impactledger-m3-case, m3-audit, m3-case-membership | Each actual new key claimed standalone FAIL_IF_EXISTS with exact four-field owned reservation; no transactional key-policy options | Private token/receipt/fingerprint; partial reservations have no parent partition fields and cannot be completely found through indexes                |
| src/cases/repository.mjs execute                                                    | Conditional positive owned finalization; case/audit/receipt atomic; membership in link transaction                                 | Exact parent version/status/owner/creator/deletionState absence,existing case markers/version; mutation-bound audit prevents version-key starvation   |
| Verified case closure                                                               | ≤19 distinct keys for3 independent-reviewer children;≤512KiB; existing commitment≤7budget unchanged                                | Parent/case,3children,3assignee participants,3reviewer participants,3completion audits,3memberships,new audit/receipt; stores immutable closure proof |

Inbound/outbound inventory includes case→decision/change/private provider source work link/target,
case owner/creator/participants/commitments, immutable closure child/reviewer/participant/audit proofs,
case audit→case/decision/actor/attributable authored changes, receipt→case/actor/request/immutable result,
membership→case/commitment/decision, and every marker→receipt. Protected provider references are not
public authored exports. Membership is immutable even after terminal case; no reassociation/cleanup.

ForgeCommitmentInventory now supplies bounded raw candidate pages for case,case audit,reserved and
completed case receipts,and membership via their declared decision indexes. These are internal
administrative surfaces,not public resolvers. The existing14-read deletion planner does not silently
increase its budget or claim to enumerate them: it explicitly emits four M3 category/unverified
reservation blockers and remains safeToDelete:false. Actual-key markers without partition fields
remain unindexed/unverified; these readers do not make deletion safe or constitute an exhaustive scan.
Future authorized inventory integration must budget the new pages separately. Existing v2 and
follow-through v1 exports exclude all new M3 case categories and protected refs; UI disclosure and
M3.3 contract make that explicit. Future consequence export must implement separate authored coverage.

## M3.4 additive negotiation writer/reference amendment — 2026-11-29

Current executable inventory14entities/22declared indexes/42resolvers. One new entity
impactledger-m3-proposal has by-case-created and by-decision-created indexes. It stores immutable
authored case/commitment terms or a one-per-actor/case participation request,not provider snapshots.
Actual required participant approval/response remains embedded in the versioned case. Four unresolved
terms proposals maximum are authoritative direct-case references; participation requests never occupy
required slots or change agreed work by themselves. Historical reservations/receipts remain retained.

| New or extended sink                                   | Atomic ownership/authority                                                                                                                                                    | References and lifecycle inventory                                                                                                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| src/negotiation/service.mjs via ForgeCaseRepository    | Receipt,proposal and audit actual-key standalone FAIL_IF_EXISTS;positive reserved ownership finalization;parent/case/proposal CAS                                             | Proposal→case/decision/actor,immutable before/after terms,digest,required actor/participant/cycle bindings,acceptances,predecessor;case→outstanding set≤4          |
| Case nomination and response in src/cases/service.mjs  | Manager nomination is audited/versioned,never self-consent;response trusted self/current participant version/generation;required decline/withdraw blocks                      | Approval actor/time,authored challenge/decline/revision/withdraw reason,attributable prior/current state;legacy approval remains unavailable                       |
| Case terms amendment/audit                             | Exact field-level authored delta and immutable safe receipt result;ordinary audit16KiB unchanged;terms-delta audit≤64KiB preserves maximum supported scalar edits             | Exact historical terms actually recorded only;pre-M3.4 missing terms never reconstructed                                                                           |
| src/negotiation/application.mjs commitment application | Reuses lifecycleInput/planLifecycle/prepareMutation;one combined final transaction for child,legacy audit/receipt,case,proposal,M3audit/receipt,participant/membership checks | Application→accepted proposal ID/version/digest,current child/membership,exact resulting child version/fields,legacy receipt/mutation-bound audit,M3 receipt/audit |
| Case resolution proposal application                   | Same guarded case/proposal/audit/receipt transaction;new consent generation and outstanding removal atomic                                                                    | Authored proposal terms distinct from renewed execution consent;historical closures immutable                                                                      |

New ordinary case/negotiation records use no unsupported transactional fourth-argument key policy.
Legacy application receipt/audit creation likewise uses standalone actual-key claims and positive
conditions;the ordinary commitment≤7item budget remains unchanged. Dedicated application is a
separately preflighted≤25unique items/512KiB wire. No best-effort second transaction or unrelated edit
can establish applied state. Completed M3 replay directly verifies the immutable applied proposal and
legacy equivalent completed receipt with exact fingerprint/target/result version/fields. No cleanup,
expiry,takeover or automatic retry. Mutation-bound keys prevent abandoned audit version starvation.

Internal ForgeCommitmentInventory.listDecisionProposalCandidates supplies a bounded raw decision page.
The14-read planner explicitly declares proposals/requests/reservations and acceptance/application/shared
receipt references unverified;safeToDelete:false remains. Unknown unindexed owned markers remain an
inventory blocker,not evidence of absence. No new public inventory resolver or erasure path. Existing
export v2 and follow-through v1 schemas remain unchanged/exclude new categories. Future consequence
export must separately include authored negotiations/applications with disclosure authority and redact
private ownership/provider refs. Retention and hosted spending/transaction/provider gates remain open.

## M3.5 dependency writer/reference amendment — 2026-11-29

Current17entities/26declared indexes/48resolvers. Three additive entities:
impactledger-dependency-workspace(by-updated),dependency-membership(by-workspace-created),
dependency-edge(by-workspace-created,by-decision-created). All actual new keys use standalone
FAIL_IF_EXISTS with B01 positive owned finalization;no transactional fourth-argument key policy.
Shared M3 receipt/audit records have strict dependency-operation variants and workspace aggregates.
Workspace/member/edge have private installationBinding hashes in addition to B01 ownership markers.

| Writer / sink                                                                               | Authoritative guards                                                                                                                            | References / inventory                                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| dependency service through ForgeDependencyRepository                                        | Actual workspace/member/edge/audit/receipt keys claimed;workspace CAS;parent freeze/version/management;exact child enrollment-marker CAS        | Workspace≤32nodes/64active edges/6parents/4prerequisites;pending≤8;permanent member→workspace/child/parent;edge→both endpoints/parents,bindings,approvals,rationale,removal contexts |
| Enrollment private child update                                                             | Known committed child ownership/version/status and absent marker;membership/workspace/audit/receipt atomic;public child version/time preserved  | dependencyWorkspaceId private scalar;unresolved member reservation is not public enrollment;no transfer/recycling                                                                    |
| All legacy existing-child lifecycle/consent/assignment/review/submission/cancel/reopen sets | Central prepareMutation preserves marker and checks its exact prior value or absence;B01 conditions unchanged                                   | Private marker never enters public child/receipt/export or authored deltas;creation still claims actual absent target key                                                            |
| M3.4 atomic application                                                                     | Same integrated legacy repository protects marker;accepted proposal and child/case/party/member guards retained                                 | Exact applied authored terms and immutable result retained;no new task engine                                                                                                        |
| Independently verified fulfillment                                                          | Normal review policy plus private atomic review proof and dependency checks;≤20distinct transaction items measured for4prerequisites;≤25/512KiB | Proof→resulting child version,submitter/reviewer,audit,time,consent cycles;private and validated;all later public mutations clear/replace proof;enrollment alone preserves proof     |
| Case verified closure/current health                                                        | Dependency guards merged by actual key;no unhealthy prerequisites bypass closure;oversize plan stops before claims                              | Historical case outcome immutable;current dependency drift reports reassessment/unavailable;three-child/four-shared-prerequisite closure needs31items and is deliberately BLOCKED    |

Ordinary legacy≤7transaction budget remains. Non-enrolled attestation-aware completion allows≤10reads;
enrolled fulfillment≤32;other legacy mutations keep≤9. Explicit dependency observation has a separately
bounded136-read derived ceiling (32children+32members+6parents+64edge provenance+2workspace roots),
not charged to or hidden inside the existing20-read Jira/Graph map. Case dependency health/closure
preflight may use≤72reads,while final atomic closure remains≤25items. Case ordinary mutation budget
and unrelated provider bounds are unchanged. No dropped guards or implicit cleanup to fit budgets.

Internal ForgeDependencyInventory supplies one bounded raw candidate page for workspaces,membership,
workspace edges and prerequisite-parent-indexed edges;no new public inventory resolver. Cross-decision
inbound edge references,unindexed reservations/private markers,review proofs and shared receipts/audits
remain explicitly unverified by the14-read deletion planner;safeToDelete:false retained. Snapshot
records are not cleanup authorization. Workspace/member/edge/private-proof categories are excluded
from legacy export v2 and follow-through v1;future consequence export must separately implement authored
coverage with appropriate disclosure and ownership metadata redaction. No provider snapshots stored.

## M3.5A/M3.6 consistency and monitoring amendment (2026-11-29)

One additional private impactledger-dependency-consistency entity (no index), stable directly derived
installation key. Internal initializeConsistency uses actual-key standalone FAIL_IF_EXISTS plus direct
verification ONLY after explicit quiescent-cutover assertion;no read service initializes. It is not a
business receipt or cleanup target. Every relevant committed decision finalizer, enrolled commitment
lifecycle/participant finalizer, dependency command and enrolled M3.4 combined application transaction
conditionally advances exact identity/revision. Work-link committed association changes also advance for
provider freshness;receipt-only equivalent recovery does not. See M3.5A-consistency-writer-coverage.md
for exact production entry points and exclusions. Private token/binding never exported/displayed.

Closure retains all ordinary conditions plus marker equality/absence;only fully covered additional
dependency checks consolidate to one consistency check. Historical closure stores bounded version-bound
workspace/prerequisite/membership references and exact dependent/prerequisite/edge tuples+digest;not a
current graph substituted for old evidence. Eight retained histories use narrowly conditional record
budgets documented in M3.5A contract;ordinary legacy case/audit/receipt ceilings remain unchanged.

Read-only getDecisionMonitoring reuses stored histories and complete dependency observations;no new
history,mutation resolver,event,schedule,provider persistence or export category. Existing provider
context adds two consistency reads and viewer-bound generation;current-user authority is unchanged.
Inventory18entities/26indexes/49resolvers. Installation consistency and retained historical proof inbound
references remain explicitly unverified in the14-read deletion planner;safeToDelete:false. Existing
export v2/follow-through v1 exclude the new private authority,proof data and protected Graph data.

## M3.7 command-center and timeline read references (2026-11-30)

No new writer,entity,receipt,private authority,event subscription or retained dashboard/timeline data.
New protected getConsequenceOverview/listConsequenceTimeline -> src/consequences/service.mjs ->
ForgeConsequenceRepository.get/page only. Existing installation-readable authored records are projected;
no provider callback,initialization,set,delete,transaction or existing monitoring/case-health fan-out.
Case by-updated and commitment by-due-date indexes are additive read access paths,not new authority.
Inventory18entities/28declared indexes/51resolvers. Index deployment/backfill readiness remains a hosted
release prerequisite;no activation performed. Private consistency writer matrix/cutover unchanged.

Overview proposal targets come only from validated case outstanding refs;at most4direct source reads,
uninspected states explicitly require drill-down. Timeline uses existing immutable legacy decision audit,
commitment audit,M3 audit and decision-change sources. Explicit workspace aggregate history preserves
actual originating decision attribution across participating parents. Historical closure proof is projected
from validated immutable audit,never substituted from present DAG. Accepted proposal != applied event;
participation approval != self execution consent. Provider refs,ownership/receipt tokens,consistency
identity and diagnostics are not projected. Current protected evidence inspection stays on existing
asUser revalidation paths. No consequence export coverage until separately authorized M3.8.

Deletion planner remains14-read,explicitly incomplete,safeToDelete:false. Overview/timeline pages are
not deletion/reference inventory authority. Eventual indexes cannot prove absence or exact installation
counts;new views do not authorize destructive cleanup,TTL,takeover or removal of historical references.

## M3.8 shell and consequence export read references (2026-11-30)

No new production writer/entity/index/scope/receipt/subscription. Inventory18/28/52.
exportDecisionConsequences -> protected consequenceExport -> ForgeConsequenceRepository get/page only.
Four existing decision-scoped pages plus bounded actual-key case/proposal/change-audit/child/member/
workspace/edge checks. Initial/final root, authority, selected case/proposal and workspace stability.
Same-root dependency disclosures only; historical proof source refs and private/provider payloads excluded.
No consistency bootstrap, full monitoring or protected provider operation. Exact138-operation/214-row
ceiling and projections: docs/security/M3.8-portability-lifecycle-and-resource-inventory.md.
Three exports coexist; old v2/v1 contracts unchanged. Existing14-read lifecycle planner still incomplete,
safeToDelete:false; read observations are not retention/deletion/reference completeness evidence.

## R-G03A supported actual-key publication (2026-11-30)

Existing decision/audit/mutation entities gain private ownership attributes only;18entities/28indexes/
52resolvers unchanged. Decision publication reserves actual decision/audit keys standalone with
FAIL_IF_EXISTS and finalizes positive ownership with receipt/change/fence in one transaction. New
changeEvidenceVersion2receipts bind a private token; historical completed legacy/v1replays unchanged.
Legacy work-association audit writers use the same supported target claim with receipt auditIdentityVersion2;
equivalent receipt-only completion is version0,not a new event. Committed metadata remains immutable,
excluded from public readers and all exports; incomplete markers are not valid parents. No TTL,expiry,
takeover or cleanup. Deletion inventory still incomplete,safeToDelete:false; retained reservations add
private inbound references. Incompatible unfinished legacy claims require operator review,never rewriting.
Hosted writer drain,additive schema readiness,initialization and zero-charge approval remain gates.
