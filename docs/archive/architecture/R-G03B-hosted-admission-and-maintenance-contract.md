# R-G03B finalized hosted admission and maintenance contract

2026-12-01. LOCAL IMPLEMENTATION ONLY. Production BLOCKED,F10 PARTIAL,M24-42 NOT RUN. R-G04A is
independently accepted for local progression. No deployment,installation,activation,sharing,billing or
Git mutation is authorized. The former proposal is preserved verbatim in
R-G03B-R-G04A-proposal-record.md. This contract and the executable-record supplement supersede it.

## Runtime artifact and identity

The shipped HOSTED_AUTHORIZATION is exactly {enabled:false};release verification asserts that shape.
There is no real operator,test actor,installation approval,financial evidence or opening artifact.
Enabled configuration is supplied only by isolated synthetic test factories. Production identity is
unconditionally rejected even with a structurally valid enabled artifact. No runtime variable,payload,
storage setter,test flag or unauthenticated endpoint can change authorization.

Installed @forge/api8.4.0 getAppContext supplies appAri.appId,environmentAri.environmentId,
environmentType,installationAri.installationId,appVersion and invocationId. It does not supply actor
identity;use trusted resolver request.context.accountId. Missing or contradictory trusted fields deny
before storage. Never use payload account/site/admin/ARI/digest as authority. Trusted installationId
is normalized into the product request context;existing domain/current-user provider checks remain.

Release identity is SHA256 of UTF8 JSON.stringify of the lexically sorted [{path,sha256}] input list.
Inputs are maintained backend/production frontend sources,scripts,manifest,root/frontend package+locks,
Vite,frontend HTML/TypeScript/linter/build-script inputs,CI workflow and root formatter/linter config. Exclude authorization.mjs,the generated release-identity.mjs,
tests/test fixtures,docs,evidence,dependencies and build outputs. The local stamp script records the
exact input inventory;--check recomputes it without writes. AuthorizationDigest separately hashes the
canonical compiled configuration,including release identity. This avoids a self-referential artifact
hash. Runtime validates the authorization release against its compiled stamp. A future active artifact
requires separate review and explicit authorization;this package's release gate rejects active config.

Configuration fixes exact app/environment/type/installation/version,release,at most2operators/8test
actors,approval/plan SHA256 digests,current finance and all-version drain evidence. Finance and drain
bind installation AND release and carry UTC expiry;finance asserts reviewed zero-personal-charge
eligibility,drain asserts all old versions terminated with an inventory digest. These are compiled
reviewed evidence bindings,not provider billing verification or proof from a browser boolean. No actual
such evidence is established here. Unknown/malformed configuration disables the controller.

## Stable namespace and private records

20 entities,28 indexes,53 resolvers:two private entities and one admissionOperator resolver,zero new
indexes/provider scopes. App ID,Node24runtime,module registrations and Custom UI resource stay intact.

Control key is admissioncontrol_SHA256([app,environment,type,installation]);two lease keys are
admissionlease_SHA256([installationBinding,slot]) for slot0/1. Release is deliberately NOT in the key,
so versions cannot multiply the installation's slots. A different release/configuration occupying the
actual key denies;there is no implicit rebind,takeover,parallel namespace or reset. Future cross-artifact
migration needs separately reviewed architecture. Close/drain the old artifact before replacing it.

Control exact fields: schemaVersion(integer1),binding(string64hex),release(string64hex),
configurationDigest(string64hex),authority(random256bit hex),generation/revision(positive32bit integers),
state(CLOSED|MAINTENANCE|TEST),openedAt/expiresAt(canonical UTC),data(string JSON,written canonically,bounded by
16KiB total control record). Data exact fields:remaining{requests,operations,bytes},budgetGranted:boolean,
primitive:empty-or-proof-hash,initialized:boolean,last:null-or-{requestId,intent,result}. Results validate
only the redacted transition/maintenance union;arbitrary persisted result fields cannot be replayed.

Lease exact fields:schemaVersion1,binding,authority(random256bit),slot0/1,revision(positive32bit),
state(IDLE|OCCUPIED),generation,invocation,token,data. IDLE has empty invocation/token/data. OCCUPIED
has exact invocation ID,random256bit token,and bounded JSON {actor,resolver,authorizationDigest,limits}.
Record maximum8KiB. Fixed-slot schema is distinct from fixed maintenance probe keys. Foreign/malformed
records deny and retain bytes. No delete,TTL,force unlock,recycle or automatic recovery endpoint.

Only an authenticated operator initializes actual control/slot keys using standalone FAIL_IF_EXISTS;
ordinary product reads never initialize. Validate actual winners after collisions/lost claim ack.
Generation changes on open/close. Revision additionally serializes budget accounting and cannot wrap.
Final business conditions deliberately exclude budget revision,so parallel admitted requests coexist.

## Operator union and transitions

Exact payload fields;unknown fields reject. requestId is a lowercase UUID,expectedGeneration a
nonnegative integer (0 only for initial absence). All calls first require compiled operator identity.

| action            | Additional required fields                                                                   | Behavior                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| inspect           | none                                                                                         | Read-only redacted state,generation,expiry,occupied-slot count,authorization digest;absence means CLOSED/generation0;no implicit initialization. |
| close             | expectedGeneration,reason                                                                    | Exact CAS increments generation and closes;works after financial/artifact expiry;preserves remaining allocation and every occupied lease.        |
| enter-maintenance | expectedGeneration,approvalDigest,financeDigest,drainEvidenceDigest,expiresAt                | CLOSED and both slots idle;exact compiled current evidence;explicit short window.                                                                |
| run-maintenance   | expectedGeneration,operation,fixtureVersion                                                  | MAINTENANCE lease;operation only verify-supported-primitives or initialize-consistency;fixtureVersion exactly1.                                  |
| admit-test        | expectedGeneration,approvalDigest,financeDigest,drainEvidenceDigest,testPlanDigest,expiresAt | CLOSED,both slots idle,accepted primitive proof+initialized authority,current evidence and exact compiled test plan.                             |

No automatic renewal. Requested window is at most570000ms,leaving the approved30s allowance inside the
600000ms maximum. Server clock checks reject backwards observations and expiry. Current evidence
must remain valid. Expiry stops new admission and subsequent checked dependency work. It CANNOT revoke
an already-submitted transaction:the dedicated local test demonstrates such a transaction may commit
after expiry. A transactionally ordered close,not a client timer/precommit clock check,is the commit fence.

Exact last-transition replay is supported by durable requestId+intent+redacted result. Changed intent,
stale generation and reordered older requests deny. Lost transition acknowledgement succeeds only when
the actual control equals the intended winner. No automatic CAS retry masks concurrent budget changes.

## Request capabilities,scope and budgets

AsyncLocalStorage carries a WeakSet-branded request capability. Resolver,actor,runtime,control/lease,
limits and scope bindings are read-only;compiled configuration is deeply frozen. Mutable lifecycle and
counters are per invocation,never singleton repository state. Exact root service entry is required;
sole composed edge is actImpactCase(action=join) -> createImpactProposal(kind=participation) with the
same actor,installation and decision. No read grants a mutation,including direct SDK writes.

A compiled plan contains at most64fictional roots,8192exact entity keys and128exact query partitions,
plus at most32approved Jira references/project keys/Graph sources per provider category. Deterministic
new record keys must be precomputed from the approved request identities and included. Unknown keys
reject before SDK access. Queries are bounded to their existing limit(up to100 at the adapter),must
match the compiled partition,and reject a page containing unapproved keys before exposing its cursor.
No page filling or unrestricted relationship snapshot is added.

listDecisions,listMyCommitments,listDependencyWorkspaces,getConsequenceOverview stay DENIED in hosted
TEST:their installation-wide selector/projection is not approved by this checkpoint. The existing local
capability still tests their functioning behavior. Therefore TEST is not a complete general UI or judge
activation path. An exact authenticated Forge Custom UI/Bridge client and safely scoped fixture plan
must be separately approved before hosted execution;no invented Forge CLI invocation command or generic
executor is provided. The operator resolver itself exposes only the five actions above.

Per-resolver limits reserve before callbacks:operations32..100000,bytes16KiB..1GiB. Artifact pool is at
most256requests,25600000charged operations,256GiB accounting bytes. Grant that pool once per compiled
artifact;MAINTENANCE and TEST consume the SAME allocation. Closing/reopening never resets it. No refunds
for failures,uncertain completion or historical replay. Exhaustion denies business callbacks;emergency
close remains possible. Operator traffic and denials still have costs and are separately metered.

Each admitted dependency phase validates control/lease and the actual same consistency authority
identity;absence cannot reactivate legacy compatibility. Record budget revision is excluded from business
fences. SDK gets/claims/queries/execute and provider phases recheck admission. Providers additionally
require compiled source references and existing domain/asUser permissions. No extra scopes/provider
operations. The pure getText diagnostic retains its unchanged contract.

The scope seals before cleanup. Outstanding protected async work keeps the lease OCCUPIED even when
an outer handler neglected to await it. Finished continuations cannot start protected work. Stateful query/transaction handles remain bound to their creating capability and cannot be borrowed by another request. Exact owned
lease release happens only after definitive completion;never an unconditional finally release. A known
unused acquisition that expires before any business callback may release its exact lease. Uncertain
writes retain occupancy unless every exact intended set is positively observed committed. A positively
present key makes a pending FAIL_IF_EXISTS claim incapable of later insertion under the no-delete model;
domain ownership still classifies that existing key. No automatic takeover or recovery after uncertainty.

## Atomic writes and maintenance

All six physical business SDK execute paths use the shared scoped storage facade. Append ONE positive
admission-control check:schemaVersion,binding,release,configurationDigest,authority,generation,state.
Keep all original ownership,version,freeze,successor,consistency and independent-review guards. Scope
counter revision is not in that condition. Claims issued before close may remain private,never public
success. Max25distinct keys/512KiB wire INCLUDES the added condition. Fresh native SDK captures prove
maximum closure20+1=21keys and four-prerequisite fulfillment21+1=22;860extra wire bytes in these fixtures.

Maintenance has23fixed fictional probe keys:21shape records plus actual foreign/malformed sentinels in
the private lease entity,distinct from slot0/1. This explicitly supersedes the insufficient12key proposal.
At most128reads,32claim attempts,8transaction attempts,8MiB command accounting bytes;first proof measures
110reads,25claims,3transactions. It exercises actual21/22key SDK requests and an immutable-false atomic
rejection,as well as key-policy collisions preserving foreign/malformed bytes. Output only hashes,
counts and redacted outcomes;no tokens,arbitrary storage records or provider data. No Jira/Graph call.

Consistency initialization requires current maintenance lease,successful stored primitive proof,exact
installation,current compiled finance/drain evidence and the existing internal quiescent-cutover
contract. Existing valid authority is retained;malformed authority blocks. No reset. Already-issued
standalone initialization can finish after closure;admission stays closed and its invocation must drain.

The exact controller,transition,writer and resource matrices accompany this contract. Actual hosted
storage semantics,index readiness,old-version termination,financial evidence,provider acceptance,
updated-manifest Forge lint and compatible rollback remain separate gates. Rollback cannot use pre-
consistency/pre-admission writers. If compatible operation or termination cannot be established,keep
CLOSED and repair forward. No judge/public production opener is implemented.
