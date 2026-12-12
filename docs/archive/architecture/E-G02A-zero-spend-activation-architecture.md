# E-G02.A — Zero-spend activation architecture

Date: 2026-11-18. **PROPOSED architecture; local documentation only. No currently verified active
ImpactLedger architecture establishes an absolute zero-dollar platform bill. Activation remains
BLOCKED. Recommend continued non-deployment of this milestone, with a default-deny backend gate
considered only as separately approved defense in depth.** Neither this recommendation nor future
local guard tests authorize deployment, flags, environment changes, billing or E-G02.B implementation.

Baseline develop commit `5508b9ddef4a5fd2dd59f95c9ce9230b3039b1cc`, tree
`48c50cf247ff85fb1fda27fa5566d717da8a0de0`. Documentation branch:
`docs/eg02a-zero-spend-activation-architecture`. See the
[checkpoint plan](../plans/E-G02-zero-spend-activation.md) and
[analysis/verification report](../reports/E-G02A-architecture-policy-report.md).

## Three claims and the recommendation

| Claim | What could establish it | What it cannot establish |
| --- | --- | --- |
| A feature is disabled | Reviewed routing and backend admission prevent that feature's domain work | No function execution, no residual requests, no existing installation activity, or no charges |
| Operations are bounded | Executed per-invocation call/page/byte/transaction tests | A finite monthly invocation count, synchronized accounting, or a financial hard stop |
| Platform charges cannot exceed zero dollars | Applicable, verified provider-enforced no-charge entitlement or pre-charge constraint, with exact coverage and terms | It cannot be inferred from the first two claims, UI state, alerts, a payment-method omission or a forecast |

Do not activate under the absolute zero-out-of-pocket rule without the third claim's evidence.
The selected present course is **A: no new remote deployment or invocation**. It avoids incremental
remote usage from this work; it does not disable any already installed version, remove existing
obligations or prove an account-wide zero bill. Current deployments, usage and Developer Space
billing status were not inspected. Retain that uncertainty rather than claiming the app is dormant.

The future application recommendation is one shared backend admission policy with explicit safety
modes and service-level recovery checks; it is a consumption-reduction control, not a spending cap.
A pure local evaluator requires no new schema, KVS counters, service, scope or dependency. Its
control artifact, availability behavior and rollout still require independent approval before B.
If a hard-cap capability remains unverified, B may establish local denial only; deployment stays blocked.

## Evidence ledger — verified public documentation only

Checked 2026-11-18. Links are official Atlassian primary sources. Dates below distinguish displayed
publication/update dates from this review date. Public evidence is not ImpactLedger Console evidence.

| ID | Source / displayed update | Verified fact and unresolved boundary |
| --- | --- | --- |
| EV-01 | [Forge pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/) / 2026-08-12 | Allowances are per app/month; overages are billed in arrears. Development, staging, production and custom development usage count. No universal zero-spend switch was established. |
| EV-02 | Same pricing FAQ, sandbox section | Describes a billing exemption effective 2026-04-04 for up to the first five linked sandboxes per production site. This is not an exemption for a Forge environment named development/staging. ImpactLedger eligibility and coverage are unverified. |
| EV-03 | [Usage alerts](https://developer.atlassian.com/platform/forge/usage-alerts/) / 2026-05-08 | Email thresholds are 50/75/90/100 percent. Delivery prerequisites include Developer Space/billing linkage. The page describes notification; 100 percent mentions plan-dependent enforcement, not an unconditional pre-charge stop. |
| EV-04 | [Usage metrics](https://developer.atlassian.com/platform/forge/monitor-usage-metrics/) / 2025-06-30 | Resource/site/environment views; daily refresh at 12:00 UTC, 60-day availability. Log metadata also contributes bytes. Its example uses a default 0.5 GB memory allocation, not this manifest's configured 256 MB. Dashboard data is not an atomic runtime budget API. |
| EV-05 | [Feature flags overview](https://developer.atlassian.com/platform/forge/feature-flags/overview/) / 2026-03-25 | Native flags support rollout changes without redeploying code. This establishes rollout control, not financial enforcement. |
| EV-06 | [Server SDK](https://developer.atlassian.com/platform/forge/feature-flags/feature-flags-sdk/) / 2026-05-18 | `@forge/feature-flags`: initialize downloads configuration, evaluations use cache, polling every 60 seconds; checkFlag default fallback false; shutdown stops polling. Existing backend does not depend on this package. No instant revocation guarantee established. |
| EV-07 | [Environment-specific flags](https://developer.atlassian.com/platform/forge/feature-flags/how-to-environment-specific/) | Distinct DEV/STAGING/PROD configurations; server propagation described within 60 seconds. Named/custom-environment identification and actual app configuration require further proof. A missing environment must not default to development in this design. |
| EV-08 | [Developer Space billing](https://developer.atlassian.com/platform/forge/developer-space/billing-for-developer-spaces/) / 2026-08-25 | Consolidated Space invoice/payment administration; valid payment enables automatic collection. Missing payment can trigger pre-dunning and later app enforcement after overage. That sequence is not demonstrated zero-charge liability prevention. Space wording about aggregate thresholds must be reconciled with EV-01's per-app allowances in actual billing evidence. |
| EV-09 | [Platform limits](https://developer.atlassian.com/platform/forge/platform-quotas-and-limits/) / 2026-11-06 | Reliability limits remain, while most former hard quotas were removed in favor of consumption pricing. Throttling/suspension cannot be treated as a zero-dollar cutoff. |
| EV-10 | [Environments and versions](https://developer.atlassian.com/platform/forge/environments-and-versions/) | Environment variable changes require redeployment to take effect. Thus changing a variable is not an immediate installed-runtime stop. Environment version/install propagation must be verified separately. |
| EV-11 | [AppContext API](https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/) / 2026-10-06 | getAppContext exposes app/environment/version/installation identifiers. Its Marketplace license fields do not attest a Forge no-charge entitlement. Installed @forge/api declarations expose this API; it is not used as an activation guard today. |
| EV-12 | [Cost optimisation](https://developer.atlassian.com/platform/forge/optimise-forge-costs/) | Compute accounting uses allocated memory and execution duration. Crash/timeout/platform overhead can matter. This is cost modelling guidance, not a safe default budget. Some examples use different memory property spelling; preserve the actual manifest. |

Additional EV-13: [suspended apps](https://developer.atlassian.com/platform/forge/exceeding-limits-and-suspended-apps/)
(displayed 2025-12-01) describes provider suspension blocking invocation, installation and deployment.
It does not establish an owner-configurable pre-charge suspension control. Do not request or provoke
suspension as a shutdown technique; no uninstall/reinstall experiment is proposed.

Relevant EV-01 table snapshot (not a permanent entitlement or approval):

| Used capability | Monthly allowance | Overage USD/unit |
| --- | --- | --- |
| Functions | 200,000 GB-seconds | 0.000025/GB-second |
| KVS reads | 0.1 GB | 0.055/GB |
| KVS writes | 0.1 GB | 1.090/GB |
| Log writes | 1 GB | 1.005/GB |

EV-01 counts an empty KVS read as 1KB and a nonempty read by size; exact transaction/query metering,
rounding and actual usage require provider evidence. No new SQL/Object Store/AI/container capability
is proposed. Do not extrapolate those services' allowances to this app.

Missing evidence: current app/Space association, payment/terms status, actual cumulative usage,
allowance attribution, sandbox status, contractual exemptions, deployment/version inventory,
provider-enforced pre-charge stopping behavior and billing treatment of residual/in-flight requests.
No Developer Console, billing, feature flag or live environment was accessed in A.

## Existing system findings and preserved contracts

[manifest.yml](../../../manifest.yml) registers only the Jira global page and resolver function;
React/TypeScript/Vite Custom UI uses `static/hello-world/build`. App ID remains
`ari:cloud:ecosystem::app/4add4223-b8ce-4db0-a630-41e80e1a584f`, runtime nodejs24.x/arm64/256 MB,
scopes read:jira-work and storage:app. There are 8 entities, 14 indexes, and 27 resolver registrations,
including two in [observation registration](../../../src/commitments/observation-resolvers.mjs).
No scheduled/background worker, automatic cleanup, external egress or activation gate is registered.
No native backend flag dependency or recurring usage monitor exists. Git/CI publication deploys nothing.

Repository history already records live staging activity: the
[M2.3B.15C reconciliation](../releases/M2.3B.15C-closure-record.md) records staging `2.5.0` with
limited deployment-to-source attribution. That is historical evidence, not a current deployment or
billing inventory. Continued non-deployment of M2.4/E-G02 does not stop that installed app or prove
its usage zero. Do not equate this local eight-entity manifest with the deployed schema/version.

[Current registration](../../../src/index.js) delegates directly to services. Repositories are constructed
without a global admission check; services apply identity/domain authorization and existing bounds.
Forge repositories ignore the local installation argument because storage namespace is platform-bound.
Existing trustedContext's local-test fallback is not billing identity or evidence of sandbox status.
Installed @forge/api 8.4.0 `out/api/runtime.d.ts` declares getAppContext, appAri/environmentAri,
environmentType, appVersion and installationAri. Any future allowlist must use that trusted runtime
identity and exact environment ID, not a browser environment string or a Marketplace license flag.

Keep [M2.4 architecture](M2.4-decision-follow-through.md),
[security](../security/M2.4-authorization-and-data-lifecycle.md), B01 immutable ownership,
parent deletion freeze/version/status, independent review/consent cycles, public projections and
export v2 unchanged. E-G01 inventory remains internal/unregistered, safeToDelete false, with unknown
raw/inbound completeness. No cost control may turn missing data, discarded claims or erased receipts
into a successful financial or lifecycle outcome.

## Complete resolver inventory and candidate modes

Classes: P=public/diagnostic, A=authored read, J=Jira-dependent read, M=mutation,
R=recovery/replay branch, X=export, I=internal-only. Classification follows actual downstream work,
not the resolver name or UI label. Limits below are existing code paths, not newly approved limits.

**BLOCKED**: all domain entry points deny before storage/provider work; pure getText retains its
existing literal response. **OBSERVE** (candidate, separate approval): allow authored reads only;
completed decision/commitment historical replay can be admitted only through narrowly classified,
read-only existing branches. **ACTIVE** (candidate): existing behavior with every original check.
No non-BLOCKED mode is currently financially approved or implemented.

| Registered resolver | Class | OBSERVE candidate | Current operation/resource notes |
| --- | --- | --- | --- |
| getText | P | Existing literal only | No storage/Jira; function invocation still consumes compute |
| createDecision | M/R; optional J | Completed-only replay candidate | Normal create may authorize project via asUser; receipt + atomic decision/audit/receipt publication |
| listDecisions | A | Allow | One bounded query page, 1–50 |
| getDecision | A | Allow | Parent get + audit page50 |
| listDecisionAudit | A | Allow | Parent + one bounded audit page |
| updateDecision | M/R; optional J | Completed-only replay candidate | Project edits may call Jira; stored owner/creator and exact version required |
| transitionDecision | M/R | Completed-only replay candidate | Supersession may read approved successor; versioned audit/receipt transaction |
| requestDecisionDeletion | M/R | Completed-only replay candidate | Writes freeze/version/audit/receipt; never a cost shutdown mechanism |
| cancelDecisionDeletion | M/R | Completed-only replay candidate | Writes new parent version; cannot revive stale command versions |
| createDecisionWorkLink | M/R/J | Deny, including replay | Completed legacy replay hydrates Jira through visibleLink |
| listDecisionWorkLinks | J | Deny | Parent + one query page; each visibleLink may call Jira, up to page50 |
| getDecisionWorkLink | J | Deny | Parent + link; current-viewer Jira hydration |
| listDecisionRelationshipEvidence | J | Deny | Parent + link; source + <=10 target Jira reads, target concurrency3 |
| removeDecisionWorkLink | M/R/J | Deny, including replay | Parent guarded mutation; returned/replayed link can hydrate Jira |
| generateDecisionImpactAssessment | J | Deny | Parent + link page6, process5; <=55 Jira calls, max concurrency6, <=40 related items |
| exportDecisionData | X/J | Deny | v2 unchanged: <=13 storage reads, 250 audits/60 links, <=60 Jira calls at concurrency3, full envelope512 KiB |
| createDecisionCommitment | M/R | Completed-only replay candidate | B01 four actual-key claims + atomic finalization; completed history alone writes nothing |
| listDecisionCommitments | A | Allow | Parent + one commitment page, <=50, committed projection only |
| listMyCommitments | A | Allow | One actor-partitioned page; no per-row parent traversal |
| getDecisionCommitment | A | Allow | Parent + committed child |
| listCommitmentAudit | A | Allow | Parent + child + one page |
| listCommitmentParticipants | A | Allow | Parent + child + one page; no directory lookup |
| updateDecisionCommitment | M/R | Completed-only replay candidate | Exact parent/child/ownership; reserved branch is a mutation |
| actOnDecisionCommitment | M/R | Completed-only replay candidate | Consent/review/state guards and atomic audit, never Jira-derived fulfillment |
| manageCommitmentParticipation | M/R | Completed-only replay candidate | Trusted participant/manager authority; versions/cycles; at most two participant effects |
| getDecisionCommitmentProgress | A | Allow | Parent start/end + <=3 pages50: <=5 calls/150 processed; observed-only, no counters |
| getCommitmentJiraEvidence | J | Deny | <=6 reads +1 Jira; frozen parent already avoids Jira |

Internal-only: createLifecyclePlanner/planDecisionDeletion and the four ForgeCommitmentInventory
candidate methods are I; no public resolver. Any future internal runner must share the gate and
trusted installation-admin check; no new runner is proposed. Inventory retains 14 reads/12 pages,
600 raw rows/3 children, <=256 KiB envelope and zero writes/transactions/provider requests.
Known-key internal receipt/participant/audit reads do not become public diagnostics or cost probes.

Pure getText's compatibility exception must be tested as exactly the existing non-sensitive string;
it is not a health/activation endpoint and must not report policy or billing details. If denying this
legacy literal is desired, that is an explicit contract amendment, not implied by this design.

## Alternatives and tradeoffs

All rows assume the owner's no-paid-services rule. Activation authority is external owner/release
approval plus existing domain authorization; no manager/assignee/browser role grants it.

| Alternative | Zero-dollar strength / default failure | Disabled cost and aggregate | Data, isolation, deployment and bypass/test implications |
| --- | --- | --- | --- |
| A — continued non-deployment (recommended now) | Avoids new remote usage from this work only; cannot certify existing bill or stop existing installations | Local docs/tests do not invoke Forge; existing app activity remains unknown | Retains records/receipts. No rollout/rollback/remote dependencies. Git approval cannot bypass explicit deploy authority. Locally verify no remote operation/CI deployment step; Console evidence still needed for existing exposure. |
| B — server default-disabled gate (future defense) | No financial guarantee; invalid/missing control denies domain IO | Rejected invokes still execute the function; pure gate needs zero KVS/Jira/writes/log calls; unbounded invocation count remains | App/environment bound; optional exact installation allowlist, no namespace switching. New code requires separately approved deployment; cannot patch already installed old code instantly. Static denial/cold-start/bypass fixtures are locally testable. |
| C — read-only shutdown (conditional) | Reduces writes only; not zero-cost | Authored reads, progress and historical lookup still consume compute/read bytes; cannot promise low monthly usage | Preserves data/idempotency, denies new/reserved work and Jira/export paths. Requires safe completed-branch separation; public endpoint name alone is insufficient. Per-installation authorization preserved. No fallback when billing evidence unknown. |
| D — native environment flags (not selected) | Additional rollout veto, not a monetary cap or instantaneous stop | EV-06 initialization/refresh work and cache lifecycle must be measured; missing/error fallback false cannot detect stale true by itself | Requires new backend dependency and Console configuration under separate approval. Bind trusted context, never client flag. Cache staleness/propagation creates a stop window; use only ANDed with static approval, no worker or external flag service. Local SDK seams do not prove live propagation. |
| E — verified no-charge entitlement or hard constraint (not established for ImpactLedger) | Only potential active zero-charge basis if provider evidence covers every incurred resource and failure window | Must cover admission, rejected/in-flight calls, logs, all environments/installations and existing usage | EV-02 is a conditional site exemption, not a new paid plan recommendation. No account-specific evidence or supported hard-cap API/control established. Do not invent one. Exact beneficiary/scope/expiry/changes, no-charge evidence and owner acceptance needed; no live test or sandbox purchase authorized. |

A per-installation request counter, KVS-backed budget record, browser throttling or process-local
rate limiter cannot solve the app-wide financial problem: accounting itself costs resources,
processes race, totals reset/warm instances diverge, metadata is delayed, and rejection still runs
compute. Do not add a counter entity, queue, paid API gateway, external observer or worker as a workaround.
No payment method is selected as a control; no removal/addition or failed-payment experiment is allowed.

## Proposed backend admission boundary

No code in this section exists yet. Proposed control is a non-secret, immutable reviewed backend
artifact, default BLOCKED, with schema version, mode, app ID, exact allowed environment ID/type,
optional exact installation allowlist, owner approval reference, evidence reference, review deadline
and build identifier. External release ledger binds that build identifier to the full commit/tree
and Forge version; do not embed a recursively self-referential Git tree hash in its own tracked file.
Missing/invalid/expired/mismatched or unknown fields fail BLOCKED. Values/field names and serialization
need independent B contract approval; no new environment variable or storage record is created in A.
A reference string is provenance, not runtime proof the referenced financial entitlement still exists.
Where evidence covers only particular installations/sites (for example a conditional sandbox
entitlement), the exact installation allowlist is mandatory and every other installation denies.
Omitting that list is permissible only with separately reviewed app-wide coverage; no environment
name, site naming convention or client-supplied tenant expands the covered set.

Proposed order for all domain resolver paths, including future internal callers:

1. Perform only cheap no-IO validation of invocation shape/name and read trusted runtime context.
   getText remains pure. Unknown operations default deny, never inherit ACTIVE. Avoid dumping payloads
   or initializing flags/providers to decide a locally blocked call.
2. Validate the local control artifact and its owner-reviewed app/environment/build/time scope. Use
   getAppContext's platform identity; normalize only supported enum values, require exact environment
   ID, and deny on missing/unknown/custom mapping until approved. No development fallback. This is
   separate from the existing resolver actor identity and does not replace its authentication.
3. Before service IO, deny disallowed mode/category with a stable existing error-envelope shape and
   fixed unavailability message, using INTERNAL_ERROR (not fabricated success/absence). No new public
   error code, payload selector, feature status resolver, log of customer data, or automatic retry.
   For admitted calls, execute existing trustedContext, input validation, stored authorization and
   original read limits. Domain errors/precedence in allowed mode remain unchanged.
4. At service boundaries that could be called without resolver dispatch, apply the same injected
   pure admission policy. Ensure unit/local fixtures opt in explicitly; never make production ACTIVE
   because a trusted test seam or environment configuration is absent. Unknown direct caller denies.
5. For candidate OBSERVE, classify completed history only after each service's existing validation,
   identity/access and receipt equivalence checks. Reuse those already-budgeted lookups; no extra
   receipt probes. Complete equivalent means historical read-only; absent/reserved/invalid/conflicting
   receipt denies without claims, transaction or side effects. Keep legacy and commitment replay
   authorization differences intact. Never manufacture a new completed receipt for equivalent work.
6. ACTIVE keeps current manager/assignee/reviewer rights, immutable ownership, exact versions/cycles,
   parent freeze, evidence guards and byte preflights. Gate before claims and before execute/provider
   work; no additional KVS read/write, transaction key or hidden flag refresh in those budgets.
   An admission check is not transactionally atomic with an external shutdown control.

Uniform early denial is sufficient for BLOCKED. It is insufficient for OBSERVE: a common wrapper
cannot know whether a mutation endpoint is a pure completed replay. If read-only branch separation
cannot preserve existing read ceilings, envelopes, auth and idempotency, stop for review; do not
increase budgets or skip authorization. Initial separately authorized B should implement BLOCKED
and ACTIVE-in-local-fixtures only unless OBSERVE is explicitly accepted (OD-04).

## Consumption model — symbolic, not a customer forecast

Let N(e,s,o) count invocations by environment e, installation s and operation o over a calendar month.
For each invocation i record duration t_i, effective allocated memory m_i, returned storage bytes r_i,
written bytes w_i and log bytes l_i. Include rejected/error invocations, initialization, empty reads,
provider waiting/serialization, diagnostic metadata and all sites/environments. Local RSS is not
allocated memory; JSON response size is not r_i or w_i. Use provider conversion/rounding, not an
assumed equivalence of decimal GB and GiB.

```text
Compute C = sum_i(m_i * t_i)                         [provider GB-seconds]
Read R    = sum_i(nonempty returned-value bytes + empty-read billed units + read overhead)
Write W   = sum_i(claim bytes + final-set bytes + other existing writes + provider overhead)
Logs L    = sum_i(application log bytes + billed metadata/runtime logs)
Potential overage = sum_resources(price * max(0, measured_usage - applicable_allowance))
```

These are accounting relationships, not a rate limiter or bill prediction. At configured 256 MB,
0.25 GB-seconds per measured second would be an illustrative calculation **if** the provider uses
256/1024 GB allocation for billing; verify effective allocation/rounding, overhead and crash handling
before using it operationally. Do not substitute EV-04's default example or change the manifest.

| Workflow | Existing bounded work to include | Monthly/unmeasured risk |
| --- | --- | --- |
| Ordinary authored read | Decision list one page; detail2 reads; commitment detail2/list2/my-work1/history3 | UI opens, selection changes, multiple tabs/users/tenants repeat calls; no aggregate cap |
| Heavy evidence/export | Impact <=55 Jira calls; work-link list up to50; relationship source+10; export <=13 storage/60 Jira/512 KiB | Up to6 impact or3 export concurrent Jira calls; waits add execution time; repeated exports consume again |
| Commitment create | Fresh <=3 reads; four standalone claims, one five/six-key transaction; four final sets =8 logical record writes | Claimed token/receipt/three placeholders plus final records all contribute; successful B01 adds3 claims vs former receipt-only design |
| Lifecycle mutation/recovery | <=9 reads, <=4 standalone claims, <=7 unique final transaction keys, one execute | Charge variable participant/event/receipt sizes and failed/ambiguous attempts; conditional checks not assumed free |
| Historical replay | Commitment create replay4 reads; lifecycle typically parent/child/receipt3; no writes, redacted output | Still incurs read/compute; legacy work-link replay may incur Jira and is denied in OBSERVE |
| Interrupted workflow | Up to four claims and preflight/read costs, failed final execute and bounded diagnosis; explicit equivalent retries only | Durable abandoned markers/receipts accumulate; no TTL/cleanup/transfer. Losing operations still consume resources |
| Progress | <=5 calls/3 pages/150 processed, output<=256 KiB | Observed-only; many explicit refreshes still aggregate; no persistent counts |
| Internal inventory | <=14 reads/12 pages/600 raw rows/3 children; output<=256 KiB | New valid pages alone loose value bound10,000 KiB, legacy and provider overhead additional; no total-byte financial ceiling |
| Denied/adversarial calls | Pure local admission can avoid domain IO and application deny logs | Cold starts/imports, platform logging and invocation overhead remain; no finite monthly C bound follows |
| Dormant retained data | Historical content, audit/receipt snapshots and up to three <=1 KiB target placeholders per abandoned B create plus receipt | No claim that retention is erasure, or that retained KVS values can never cause future cost; do not import SQL GB-hour pricing into KVS |
| All environments | Sum development/staging/production/custom and other installed versions | Environment filters and tenant isolation do not create a new shared-allowance pool or isolate a consolidated bill |

Normal/heavy/adversarial/interrupted labels are workload shapes, not assumed user counts. For any
positive per-request billed component b and no proven monthly count bound, N*b can exceed a finite
allowance. The app cannot constrain all platform execution before being invoked. This is the reason
application-only gating cannot prove an absolute financial guarantee. A stored local usage counter
would not make unknown platform overhead, concurrent requests and existing deployments disappear.

Local C evidence (not re-executed in A): 903 backend/113 UI PASS; inventory maximum fixtures peak RSS
93.27/198.31/218.72 MiB, cumulative materialization15,672,501/73,622,501/149,398,501 bytes and envelope
128,180/60,126/60,126 bytes. See the [C report](../reports/E-G01C-integrated-verification-report.md).
These show why 256 KiB output is neither an allocation nor a storage-consumption cap.

## Failure, shutdown and recovery semantics

This table is proposed availability behavior, not an implemented or atomic global kill switch.

| Event | Proposed action / retained safety |
| --- | --- |
| Missing, invalid, mixed-version or expired control | BLOCKED before domain IO; no implicit ACTIVE/dev default, no self-healing write |
| Owner approval absent or mismatched app/build/environment | BLOCKED; manager/reader/Console operator role cannot substitute for release-owner approval |
| Budget/entitlement evidence missing, stale or inconsistent | No deployment/activation; if a reviewed runtime policy detects loss, choose BLOCKED, never OBSERVE as an affordability fallback |
| Flag/config evaluation error | Static gate remains authoritative; optional flag false/unknown denies. Cached true without demonstrable freshness cannot establish financial eligibility |
| Usage approaching allowance | Stop new activation; request owner review/evidence. Notification is not a runtime admission token. No arbitrary percentage chosen as a safe financial headroom |
| Usage already over allowance | Do not assert zero bill retroactively. No automatic retries, payment update, data deletion or liability-erasing promise. Owner/provider assessment separate; prospective denial cannot undo usage |
| Shutdown before any claim/provider call | Deny without domain side effects; retain original client UUID/input for a later explicit permitted retry |
| Shutdown after some claims, before final execute | If known at a guard boundary, stop; leave exact owned reservations intact. Never expire, rewrite or complete them merely to simplify shutdown |
| Shutdown concurrent with atomic execute | Already submitted transaction may commit. Preserve all-or-nothing event/receipt result; ambiguous acknowledgement requires future explicit historical recovery, not a compensating write |
| In-flight read/Jira response | A known local veto may suppress further work/response; preserve existing final authorization/drift suppression. Cannot recall dispatched requests or promise zero further consumption |
| Completed equivalent receipt in OBSERVE | Only original existing authorized/readable/equivalent historical branch; no state/event/version/receipt change. Reassignment/archive/freeze do not authorize mutation; legacy Jira-hydrated paths remain denied |
| Reserved receipt under freeze or stale cancellation | Existing DELETION_PENDING/CONFLICT/current-authority checks dominate; re-enable cannot rebase intent, restore old consent or take over markers |
| BLOCKED while records exist | All domain reads/history unavailable until separately approved safe access; stored records unchanged. getText literal alone remains public. Customer availability/data-access tradeoff needs owner/privacy acceptance |
| Uninstall/inaccessible installation | Do not uninstall to claim safe shutdown. No live action; no cleanup hook, forced reinstall, recovery/migration promise, consent transfer or admin override. Follow unresolved ADR-07/platform process |
| Return to service / rollback | Separate owner approval, exact source/version/index/entitlement evidence, explicit current requests and all domain checks. Keep deployed schema and data; forward fix/compatible rollout only, never destructive downgrade |

A static artifact can change only through a future authorized rollout, so B does not promise rapid
cross-instance revocation. Native flag D, if later approved, adds a delayed veto but cannot make a
provider transaction or function admission atomic with an app-level flag. A strict requirement for
instantaneous zero post-shutdown writes/charges is **not met** by these options and must block that
activation; do not add an activation record to existing transactions without architecture approval.

## Threats and control limits

| Threat | Required local property / residual limitation |
| --- | --- |
| Browser calls hidden resolver directly | Backend gate/class map, not React visibility; unknown resolver/caller deny; every service entry covered |
| Forged environment, tenant, approval, budget or role | Reject payload selectors; trusted runtime and reviewed backend artifact; no local-test fallback as financial identity |
| Replay disguises an uncommitted mutation | Operation-specific complete equivalence/state/access before candidate historical return; no generic snapshot endpoint |
| Old enabled configuration or warm instance | Default BLOCKED on detectable mismatch/expiry; no claim caching detects every remote change; provider financial gate still required |
| Resolver addition bypasses map | Exact27 registry assertion plus unknown-name denial; any future registration needs a class, tests and review |
| Billing usage or metadata unavailable | Never infer remaining headroom; no live monitoring loop or paid data source invented |
| Denial storm | No per-denial application logs/queries; platform compute/log usage remains outside application-only zero proof |
| Counter races or transaction interruption | No financial counter redesign; preserve B01 real-key claims and existing atomicity/ownership/idempotency |
| Operator alters Console/payment/deployment outside policy | Cannot be prevented by resolver auth; provider/organizational authority controls and owner evidence required, no new permission changes in A |
| Cost-driven privacy downgrade | Never return cached Jira, bypass asUser, strip auth, omit completeness blockers, erase receipts or mislabel fulfillment |

## Owner decision register and change-control gates

Status: **RECOMMENDED** is not approval; **UNRESOLVED** needs evidence/decision; **BLOCKED** cannot
proceed today. Existing absolute zero-out-of-pocket policy and ADR-01/02/03/04/06 remain accepted;
this register does not overwrite M2.4's ten ADRs or E-G01 policy choices.

| ID / disposition | Proposed decision / rationale | Responsible review and explicit gate |
| --- | --- | --- |
| OD-01 — RECOMMENDED | Continue non-deployment; no new remote work, no claim on existing bills | Owner independent review; never automatically advances to deployment |
| OD-02 — BLOCKED | Active zero-charge eligibility unestablished; conditional exemption/hard constraint needs exact provider evidence | Owner + billing/platform reviewers; evidence must cover app/Space/sites/resources/environments/residual traffic and policy lifetime without new paid resources |
| OD-03 — RECOMMENDED | Pure backend artifact default BLOCKED; no storage counter/env flag/new service | Architecture/security; approve exact control shape, context binding, modes and denial envelope before B |
| OD-04 — UNRESOLVED | OBSERVE availability and completed-only branch separation vs full domain blackout | Owner/privacy; explicit permission and per-service auth/budget compatibility required; no silent refusal of legal/customer data duties |
| OD-05 — UNRESOLVED | Native flags as optional extra veto only | Owner/security; separate package/configuration approval and local failure/old-cache tests; no automatic SDK installation/polling service |
| OD-06 — UNRESOLVED | Shutdown is prospective admission, not guaranteed cancellation of in-flight atomic work | Owner/security/platform; accept exact boundary under a verified no-charge entitlement or stop; no new transaction schema |
| OD-07 — UNRESOLVED | Who may approve, configure, monitor and resume with what review deadline | Owner names roles/evidence lifetime/escalation; no arbitrary timer, account ID list or Console role assigned here |
| OD-08 — BLOCKED | Real usage/deployed-version/Space inventory absent | Owner-supplied read-only Console evidence under separate authorization; do not call Forge to discover it now |
| OD-09 — UNRESOLVED | Future source-doc synchronization and release acceptance | Independent review approves edits to authoritative docs before expansion; original gates/scenario IDs unchanged |
| OD-10 — BLOCKED | Release readiness cannot follow from local cost-gate tests | Resolve ADR-05/07/08/09/10, E-G01/M24-46 PARTIAL, F10 PARTIAL and dependency risks separately |

Possible later synchronization, **not performed**: M2.4 ADR-09 with accepted distinction between
application admission and financial enforcement; security with approved mode/replay availability;
implementation plan with accepted B contract; test matrix with an additive cost-control scenario
mapping; release policy with entitlement, shutdown and source/version evidence. No other file is
changed without separate approval. Do not renumber the original53 or declare planned B scenarios PASS.
