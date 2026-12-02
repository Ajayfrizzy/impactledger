# R-G03A local release hardening report

2026-11-30. Existing app,develop,approved committed baseline1f509e291f12a341d67b5fc0317059399a91ea3e,
tree146a8d03ea69b1fb9e6638e598f081fa09043fcc. M3.8accepted cumulative implementation/evidence preserved.
Local corrections complete for independent review; hosted primitive proof and activation are NOT RUN.
Production BLOCKED,F10 PARTIAL,M24-42 NOT RUN. Principal feature development stays closed.

## Supported collision and recovery contract

Initial R-G03A contract was written before affected implementation; its final refinements explicitly
bind receipt tokens and classify legacy/primary/receipt-only audit contracts. Removed all reliance on
transaction.set fourth-argument FAIL_IF_EXISTS. Actual new decision and legacy audit keys now receive
minimal four-field private reservations via documented standalone FAIL_IF_EXISTS. They omit title,
parent,version/status/timestamps and ordinary index fields. Recovery validates exact owned shape,
canonical intent,winning private receipt/change token and original UTC timestamp. A pre-read only
classifies recovery; the standalone policy protects races. Foreign/malformed keys are never overwritten.
No expiry,repair,takeover or deletion. Hosted semantics remain independently unverified.

One transaction commits decision,audit,legacy receipt and change evidence,plus applicable consistency
advance and successor check. Positive owned-target conditions bind state/token/receipt/intent; receipt
completion binds actor/operation/parent/fingerprint/protocol/private token. Updates preserve original
committed decision ownership; legacy marker-absent parents remain supported. Freeze/version/status/
owner/creator/successor/consistency guards retained. Maximum authored120/5000/5000sizes unchanged.

New audit v2key is stableId('audit','impactledger.audit.v2',mutationId,action), so abandoned next-version
requests cannot occupy another mutation's audit key. Legacy version/action identities remain readable
without rewriting history. New decision receipts use changeEvidenceVersion2/private creationToken;
older absent/v1completed receipts replay unchanged, without new records or revision. Incompatible
unfinished legacy reservations are not silently migrated and require explicit operator review.
Lost transaction acknowledgement recovers only exact immutable receipt/result/change/audit agreement.

Inspected all other legacy decision/audit writers: work-association create/remove/reactivate audit
publication now uses the same actual-key claim and private winning receipt token. Primary link receipts
use auditIdentityVersion2; equivalent receipt-only completion is version0and does not claim a second
audit or advance consistency. New primary replay validates actual audit identity/content/ownership.
The existing work-link aggregate engine and receipt-only concurrency semantics are retained; commitment,
case,proposal and dependency engines were not rewritten. Trusted backend writers/no out-of-band private
record fabrication remain explicit assumptions; no unconditional mathematical collision claim is made.

## Reader and viewer isolation

ForgeDecisionRepository excludes incomplete/malformed owned decisions from direct/indexed reads and
strips committed markers; public audits also exclude reservations/private fields. Existing decision,
work-link,commitment,case,monitoring,impact/Graph,old export and deletion-inventory callers inherit this
boundary. Raw consequence overview/timeline/export parent validation uses the same normalization.
Case/dependency raw parent adapters and prerequisite enforcement reject private incomplete parents too.
Indexed pages remain bounded/possibly empty with continuation; sparse physical exclusion is not assumed.
Actual reserved-parent tests cover14feature families including dependency creation/deletion inventory.
New metadata is absent from all three public export contracts; compatibility suites pass.

ViewerBoundary now owns the entire App subtree, including list/detail/all feature owners/forms/mutation
feedback/My work/prepared downloads. A changed account/site/install/environment key unmounts all old
owners and reinitializes via authorized reads; valid old delayed promises cannot populate the new tree.
Same-viewer navigation preserves drafts. Missing account or installation discriminator,malformed context
or host observation failure clears/gates the subtree until valid context recovery. Monotonic observation
generation rejects out-of-order context responses. Independently mounted feature owners are tested
inside the reusable boundary,including actual validated delayed consequence export and prepared local
retry. Browser context is used only for cache invalidation,never resolver authority. Existing component
cleanup/generation guards remain in place. ProductShell no longer has a partial account-only reset.

## Inventory and exact operations

18entities/28indexes/52resolvers unchanged. Add4private strings each to decision/audit; mutation adds
creationToken(string) and auditIdentityVersion(integer),retaining changeEvidenceVersion. Exact per-entity
attributes/types are in evidence/R-G03A/cumulative-schema-inventory.json. App ID/runtime/scopes/resources
unchanged. Release checker asserts decision18/audit12attributes and existing cumulative declarations.
No new resolver,entity,index,scope,remote backend,provider capability or production activation path.

Fresh decision create:3reads,4standalone claim attempts,1execute/4sets =8API requests/11logical record
operations. Initialized update:5reads,3claims,1execute/5sets =9API requests/13logical operations.
Lost-ack update:8reads,3claims,1execute =12requests; completed create replay3reads,no writes/execute.
Conservative combined recovery/supersession branch maximum11reads,at most15API requests/20logical record
operations; independent maxima4claim attempts(create) and6transaction operations(fenced supersession)
are not simultaneously reachable. Exact allocation and measured scenarios in executable contract and
decision-operation-ledger.json. Actual installed SDK wire fixture75006bytes/4sets/two owned targets;
existing maximum escaped/multibyte/supersession tests retain160KiBchange/512KiBwire/256KiBcomparison
limits. No authored-field reduction. Logical operation counts are not hosted billing measurements.

## Targeted verification and environmental recovery

| Requirement                                                                 | Actual result     | Evidence / limits                                                                                 |
| --------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| Foreign existing creation/audit keys;malformed/private receipt targets      | PASS local        | Actual-key adversarial fixtures preserve foreign bytes;no key-absence assumption                  |
| Reserved record visibility and parent authority                             | PASS local        | Actual marker,direct/indexed and14family parent-reader-isolation.json;no public tokens            |
| Competing version/abandoned key/equivalent interruption/lost ack/replay     | PASS local        | rg03a-hardening,change-intelligence,Forge repository;exact audit and revision checks              |
| Legacy audit/export compatibility;freeze/successor/consistency/installation | PASS local        | Existing affected suites plus maximum fields and actual SDK builder sink                          |
| Atomic/admission targeted suite                                             | PASS              | 191tests,4files; includes15new hardening tests and existing decision/Forge/default-deny checks    |
| Affected backend readers/domain/export suites                               | PASS              | 129tests,8files;320unique backend total,not full historical regression                            |
| Viewer transitions,site change,host failure,late results/prepared retry     | PASS local        | 4new ViewerBoundary tests with valid delayed export data;no browser identity authority            |
| Shell,export and actual App integration                                     | PASS local        | 11focused tests/4files +3selected App tests;54historical App tests deliberately unselected        |
| Format/lints/types/build/release configuration                              | PASS              | Actual standalone final logs;full R-G04 suite not begun                                           |
| Local SDK wire/ownership conditions and budgets                             | PASS local        | Installed TransactionBuilderImpl sink;not hosted execution proof                                  |
| Forge lint                                                                  | FAIL environment  | Keytar/Keychain before successful validation;owner instructions below and security report         |
| Root dependency audit                                                       | PASS fresh        | Network-enabled official npm registry JSON:0findings                                              |
| Frontend dependency audit                                                   | FAIL security     | Fresh5high findings via pinned vulnerable ProseMirror chain;not DNS-blocked now                   |
| Bundle composition                                                          | PARTIAL           | Baseline513.48kB/current514.53kBmain;184entry modules;500kBwarning retained;no real iframe timing |
| Hosted/financial/judge/Graph cutover evidence                               | NOT RUN / PARTIAL | Ordered runbook and exact owner checklist only;no enforceableUSD0boundary established             |
| Comprehensive R-G04/human/embedded/accessibility                            | NOT RUN           | System matrix prepared;earlier partial evidence not promoted to pass                              |

Initial targeted failures exposed legacy unit expectations that raw audit/decision maps had no private
reservation after transaction failure and that audit IDs stayed version-only. Updated assertions now
separately require no public/committed event and correct mutation-bound identity,without weakening foreign
key preservation or atomicity. Test fixtures use valid trusted host installation context. Initial focused
failure logs retained separately; final logs govern current result. Evidence artifact destinations now
R-G03A so accepted M3.8 and earlier evidence remains byte-for-byte. No comprehensive suite/human harness.

Restricted execution returned registry ENOTFOUND; explicitly network-enabled read-only official-registry
audits succeeded. No registry/TLS/mirror/credentials change. Fresh frontend5high findings correspond to
GHSA-c8x8-7fp4-3x9w/CVE-2026-104847,view1.41.5affected below1.42.3. Both upstream editor packages pin1.41.5;
current inspected editor9.0.1still pins it. No inspected compatible supported fix; overriding exact pins
requires separately reviewed compatibility exception/upstream remedy. Bridge5.8.0downgrade is rejected;
no broad upgrade/package/lockfile change. No editor/paste surface or production ProseMirror/EditorView
marker observed,which reduces reachability but does not clear the advisory. Full evidence and sources:
security/R-G03A-platform-financial-assurance.md.

Actual Forge failure: "Keytar error detected: An unknown error occurred" / "Something went wrong while
accessing Keychain Access. Try locking and unlocking the login keychain." Owner must use normal macOS
Keychain UI,then `cd ~/Desktop/impactledger`, `pwd`, `forge lint`; if needed capture redacted
`forge lint --verbose`. No reset/delete/weaken/export of Keychain,no automatic login or CLI upgrade.
CLI15.0.0update warning retained. Structural validation PASS is not Forge lint PASS.

## Release gate matrix and explicit owner actions

| Gate                                                            | State                                   | Required next action (not executed)                                                                                         |
| --------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Supported local decision/audit ownership and viewer isolation   | PASS local / independent review pending | Review exact source,conditions,legacy distinctions,operation ledger and patches                                             |
| Hosted primitive behavior/collision/consistency/index assurance | CRITICAL NOT RUN                        | Separately authorize closed-admission/drain/schema/primitives/authority sequence;no rollback to unfenced writers            |
| Unfinished legacy reservations                                  | BLOCKED for affected retry              | Owner/operator inventory under approved maintenance;no automatic migration/takeover/expiry                                  |
| Hosted admission/maintenance executor                           | NOT IMPLEMENTED / BLOCKED               | Separately review installation-bound operator executor and scoped hosted admission;current production code always denies    |
| Keychain Forge lint                                             | FAIL environment                        | Owner secure interactive Keychain recovery and exact-candidate lint evidence                                                |
| Frontend advisory remediation                                   | FAIL security                           | Upstream-supported pin update or separately reviewed exact-pin override/Bridge compatibility decision                       |
| Root fresh audit                                                | PASS                                    | Recheck at release;no perpetual security assurance                                                                          |
| Zero-personal-expenditure/F10                                   | PARTIAL / BLOCKED activation            | Owner exact payer/site/sandbox/billing evidence and writtenUSD0enforcement clarification;no payment method or paid plan     |
| Sharing/judge/Jira/Graph consent and real findings              | NOT RUN                                 | Separate production deploy/sharing/install approval;org-admin grants and genuine curated-query evidence,never Jira fallback |
| R-G04 complete local/hosted/human verification                  | NOT RUN                                 | Independent R-G03A review first,then separately approved plan execution                                                     |
| M24-42 / production                                             | NOT RUN / BLOCKED                       | Existing independent release/promotion/financial/hosted gates remain                                                        |

Financial assessment confirms nonproduction metering and conditional sandbox exemption,not the owner's
eligibility or a hard zero-charge cap. No support message sent. Runbook explicitly identifies missing
operator/activation tooling rather than inventing a Forge command or deployable LOCAL_TEST_ONLY bypass.
It separates deployment,installation,admission and sharing,includes all-writer drain,index readiness,
real multi-user Graph finding->case/revalidation and safe rollback preserving ownership/fences.

Cumulative review package includes source/tests/contracts/reports/logs,exact changed-file and SHA
inventories,tracked baseline diff and additive checkpoint patches,verified by temporary baseline
reconstruction. No credentials,dependencies or generated build directories. All prior accepted evidence
retained byte-for-byte. No test run solely for packaging. No commit,push,PR,merge,deploy,install,activation,
live Jira/Graph request,billing change,payment method or personal expenditure. Stop for independent review
before comprehensive R-G04 or any separately authorized hosted operation.
