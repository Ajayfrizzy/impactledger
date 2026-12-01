# R-G03B.1 judge-facing release authorization proposal

2026-12-01. Architecture proposal only. No production authorization, distribution mutation,
installation, deployment or hosted provider call is implemented or authorized here.
Production BLOCKED; F10 PARTIAL; M24-42 NOT RUN. The current TEST mechanism is not judge access.

## Distribution and installation

The [current official rules](https://codegeist2026.devpost.com/rules) require an installation link
and instructions sufficient to install and test in judges' environments. Nine-screen local regression
or a CLI developer installation alone does not meet this requirement. Organizer acceptance of a
configured test site, preview access and any prearranged judge accounts must be obtained explicitly;
never substitute a video or fixture harness for the required working installation.

[Forge distribution](https://developer.atlassian.com/platform/forge/distribute-your-apps/) uses the
existing application's production deployment and Developer Console distribution controls. For judges
outside the owner's organization, organization-only sharing is insufficient. Select Jira only for this
Jira global page unless independently approved integrations require more products. Use the supported
installation link and site/organization administrator consent. No replacement app, public web trigger,
Marketplace publication requirement, external backend, connector ingestion or paid infrastructure.
Stopping Sharing prevents future installation but is not reliable revocation of already-installed apps.

## Separate release mode and authority

Propose a new reviewed `JUDGING` authorization policy, distinct from CLOSED/MAINTENANCE/TEST. It is NOT
accepted by current validators or operator actions. A normal installation cannot self-open by browser
flag, admin claim, arbitrary token, digest or environment variable. Before release, owner and organizer
must supply the exact install/actor onboarding procedure and zero-personal-charge evidence covering
all judging days, not the ten-minute TEST window.

Select two-stage onboarding: an unrecognized trusted installation remains CLOSED with an onboarding
notice; its administrator supplies supported install identity through the owner-approved process.
Owner verifies identity against platform evidence, financial eligibility, organizer eligibility and
current consent, then obtains independent approval for a bounded installation grant. Grant is compiled
into a reviewed artifact, bound to exact app/environment/installation, compatible release range,
configuration digest, valid dates, eligible actor identities/roles and financial evidence. No general
any-installation production wildcard. An installation link is not authority. Organizer must confirm
this configuration/activation handoff is permitted and achievable before judging; otherwise this design
cannot deliver the required judge experience and must be revised before release. No fabricated IDs.

Backend actor identity comes from Forge Resolver's principal and installation/runtime from supported
getAppContext fields. Existing Jira `.asUser()` permission checks, record ownership, case participant
consent and independent-review separation remain mandatory. Role changes require fresh backend proof;
browser context only invalidates local UI state. Grant revocation/generation is checked afresh at each
protected phase; one final positive control fence protects every transaction. There is no production
unrestricted opener. Future compiled judging grant opening requires separate financial/architecture
review and explicit activation authorization; no change to current unconditional production denial.

## Normal records, lists and all nine screens

Judging scope is ordinary Forge installation-isolated authored data, not a finite TEST key inventory.
Backend mints resource capabilities from validated operations and actual authorized relationships:
create IDs derive from trusted actor + validated request ID; root mutations require current committed
root/domain authorization; child IDs must validate their actual parent, installation namespace and
ownership before use. Immutable receipts still prove creation; private pending records never become
public by matching a prefix. Dynamic scope extension is request-local and follows validated parent
relationships, not arbitrary browser-supplied IDs. No precomputed key for every future legitimate record.

New list policy must enable listDecisions, listMyCommitments, listDependencyWorkspaces and
getConsequenceOverview for an eligible JUDGING installation ONLY. Restrict index choices/partitions,
limits/cursors and projected fields server-side. Personal commitment partition uses the trusted actor.
Rehydrate and validate committed records before projection; prove cursor installation/actor/filter
binding, reject malformed/foreign records and enforce bounded panel/row budgets. Never use a browser
root filter to authorize an installation-wide query. Provider-protected names/links are reauthorized
at display time and never persisted into authored lists/exports. TEST retains all four denials.

The nine existing screens (Overview, Decisions, Impact map, Resolution cases, Commitments, Dependency
workspaces, My work, Consequence timeline, Data and lifecycle, with Decision detail as a route, as inventoried
in the accepted M3.8 product contract) must be exercised using the actual navigation inventory, including
exports and draft preservation. The accepted screen inventory is authoritative; no new competitive
screen is introduced. Future judging acceptance must cover every existing ProductShell screen and all
associated detail routes; a read-only verification console is not the final product.

## New-install initialization and maintenance

Use the existing 20 entities and 28 indexes. No twenty-first entity. Private control and two fixed lease
slots remain installation-stable across releases. New-install actual-key FAIL_IF_EXISTS creates only
CLOSED authority; ordinary product reads never initialize consistency. Maintenance must verify actual
21/22-key transaction primitives, schema/index readiness and absence/termination of older writers using
supported evidence, then initialize consistency without reset. For a truly new installation, platform
installation/version inventory must positively establish no older eligible writers; absence from a
query or silent logs is insufficient. Any ambiguity remains CLOSED. Schema migration is additive and
reviewed; no destructive rollback to pre-consistency/pre-admission writers.

## Teamwork Graph and consent

Existing [native API integration](https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/)
uses current-user curated queries. Keep existing minimum object scopes and no egress. Installation and
scope consent must be obtained from the appropriate site/organization administrator under the current
[scope controls](https://developer.atlassian.com/platform/teamwork-graph/scopes/); owner must establish
actual organization permission requirements with Atlassian/organizer evidence. No browser ARI proves
organization membership. Derive source ARIs from an authorized product record and current-user Jira
source response; revalidate source and target for creation/display. Preview schema changes, scope
withholding, empty-result ambiguity, partial coverage and permission loss remain explicit. REST remains
functional on Graph failure without claiming Graph success. No unrelated user-activity query.

Judge instructions must identify actual fictional Jira work items, a genuinely connected goal and
project/team/space traversals provisioned by the host administrator; the owner supplies no live tenant
IDs here. Native Graph success must show actual current-user traversal, endpoint/schema/scopes, bounded
response and UI consequences; synthetic results, no-data, denied scope and Jira fallback are separate
outcomes. No raw payload/name/summary or unrestricted graph snapshot enters stored evidence or exports.

## Financial, closure, recovery and upgrades

Before any deployment/installation, independent review must establish who pays for platform activity,
including app sharing, judge-created data, denial traffic, retained storage and all judging days. Generic
free allowances, usage alerts and local budgets do not prove zero personal expenditure. Require a
supported enforceable cost boundary or sponsor/organizer coverage with exact account/install/expiry
bindings. Otherwise remain CLOSED. Hosted rate admission needs installation-wide reservation/windowing
for two leases plus operator/denial overhead; local batching alone is not that rate controller.

Emergency close advances generation and retains the close transition proof; new calls deny and final
business CAS rejects if ordered after close. Already-issued reads/provider requests/claims/transactions
need definitive completion and drain evidence. Deadline is not cancellation. Revoke expired grants in
backend checks even if the UI is still mounted. Do not destroy authorities or reservations.

Current code deliberately has NO abandoned-lease recovery or cross-artifact rebind. Future recovery must
prove exact invocation and all-version termination plus no pending external/storage work, atomically
CAS the exact occupied lease and control generation under CLOSED, retain audit hashes, never reset
financial allocation or authority. If no supported evidence exists, lease stays occupied and installation
CLOSED; require platform assistance rather than force unlock. Future compatible upgrades require a
reviewed configuration/release handoff: close old artifact, drain and collect proof, exact authority/CAS
rebind in CLOSED, preserve counters and receipts, verify primitives and reopen only under new approved
grant. Compatible release ranges need server-enforced schema/guard compatibility, not a browser version.
No rollback to earlier unfenced writers.

## Exact remaining implementation after evidence and review

1. Approved judge-grant schema/validation, onboarding notice and trusted installation grant issuance.
2. Reviewed JUDGING state/operator transitions, expiry/revocation, installation rate reservations.
3. Backend relationship-derived dynamic key capabilities and safe list/overview/cursor authorization.
4. Supported new-install index/primitive/consistency bootstrap; no ordinary-read initialization.
5. Definitive recovery and compatible-release handoff protocol or documented unresolved CLOSED policy.
6. Hosted maximum observation latency/rate validation; implement the reviewed bounded continuation if
   single-invocation capacity cannot meet the deadline. Preserve all business capacities.
7. Full real nine-screen/multi-actor/provider/privacy/accessibility acceptance on an actual authorized
   installation, including scope-withheld/denied/Preview scenarios and exports.
8. Resolve or separately review ALL fresh advisory findings and approve distribution/financial/upgrade
   actions separately. No staging, commit, deployment or sharing follows from this proposal.
