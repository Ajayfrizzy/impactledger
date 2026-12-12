# Native Forge judging onboarding — proposed authorization amendment

Status: proposal for owner and independent security review. It does not authorize or implement
production deployment, a public link, initialization or ordinary access. The existing exact
installation/actor profiles and unrestricted-production denial remain in force.

The submission requires a judge-installable link. The existing approved contract requires exact
installation and actor values compiled before release; an unknown judge cannot meet that contract
without another configuration/release. A signed grant can authenticate an issuer, but is not
inherently required by Forge or by the superseded zero-spend policy. Removing the current exact
installation approval requirement is a consequential security change and needs explicit approval;
ordinary product consent must not be represented as approval under the current contract.

## Proposed contract

1. A separately reviewed production-environment judging artifact is shareable using the official
   Forge link. A site administrator consents to its declared scopes. Installation alone leaves the
   installation in CLOSED/onboarding state; ordinary domain writers and scheduled/background
   writers remain denied until initialization and activation complete. No browser-supplied account,
   installation, admin or cloud identifier is trusted.
2. The existing controller derives app/environment/version/installation from server-side Forge
   runtime, the actor from the backend resolver principal, and site context from a validated trusted
   installation context. Reject missing, ambiguous, contradictory or unexpected module/context data.
   The exact available runtime tuple and tenant mapping must first be proven on the relevant hosted
   runtime; the SDK's optional installation metadata cannot be assumed present.
3. A current authenticated operator demonstrates Jira administrator permission using a
   server-side, current-user Jira permission request. Jira ADMINISTER is a product permission, not
   proof of organization or site administrator status, nor proof of who consented to installation.
   Decide and independently review the exact administrative role required before implementation.
   A client claim, cached admin result, installer identifier or installation event alone is not
   sufficient. Recheck authority for activation and administrative changes.
4. Initialization uses the existing closed control/lease state, conditional claims, primitive proof,
   consistency authority and admission machinery. Competing first activations, duplicate events and
   retries must converge on one authority; unknown outcomes stay CLOSED and no record is reset.
   Forge installation events can be delayed/retried and may precede app permissions; they do not prove
   an installation has no predecessor writers or storage. A reviewed and supportable new-installation
   evidence rule is needed before removing the current no-prior-writer safeguard.
5. The verified administrator becomes an installation-bound initial operator under a narrowly
   scoped conditional transition; administrator proof is not automatically an app-wide role grant.
   Subsequent user access uses authenticated principals and existing product roles, per-resource
   checks, tenant isolation, no-self-approval and current-user provider authorization. State changes
   must be auditable, scoped and bounded. Revocation, expiry and emergency closure remain enforced.
6. Upgrades preserve and verify control, generation, budgets, authority and leases using existing
   predecessor/handoff protections. Reinstallation must not infer pristine state from absence or
   reset prior authority. If preservation or writer exclusion cannot be proved, remain CLOSED and
   use a reviewed recovery process. No automatic account or installation transfer.
7. Keep bounded operations, retries, pagination, monitoring and a separately reserved closure
   allowance. Costs are monitored operationally; no per-judge financial signing ceremony is required
   solely to preserve the old zero-spend policy. The reviewed artifact must still define appropriate
   abuse and expense limits and a way to stop abnormal consumption across installations.

A lifecycle trigger or a new trusted role/initialization contract may alter manifest behavior or
scopes and therefore needs its own review. The current implementation has no complete native
onboarding flow, safe first-installation proof or independently verified administrator policy. This
proposal does not claim that it is safe to self-authorize unknown installations today.

References: https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/ ;
https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/ ;
https://developer.atlassian.com/platform/forge/events-reference/life-cycle/ ;
https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-permissions/ ;
https://developer.atlassian.com/platform/forge/distribute-your-apps/ .

## Proposed explicit administrator and first-install contract — 5 December

The owner has requested a concrete amendment for review; this text is still a proposal, not approval.
For privileged onboarding, the backend uses `api.asUser().requestJira` with
`GET /rest/api/3/mypermissions?permissions=ADMINISTER`, requires a successful response and the
explicit `permissions.ADMINISTER.havePermission === true`, and binds the decision to the actual
resolver principal. A missing/invalid response, project-only administration, frontend claim, app
service permission or group-name inference denies. Recheck for privileged administrative actions.
This is global **Jira** administrator authorization, not proof of organization/site administration
or the identity who originally consented. Verify current scope support and runtime behavior in the
actual installation before activation; no scope expansion is proposed.

An installation lifecycle event can record an installation ID, but the installer account is
optional. Event delivery may be retried or delayed and app permissions can be eventually consistent.
The event cannot alone establish no prior records, no previous writer, or pristine restored storage.
Consequently, the following proposed state machine does not silently replace existing admission:

- A reviewed installed-event handler may create only a fixed-key, installation-bound CLOSED
  **evidence candidate** using supported FAIL_IF_EXISTS. Duplicate events compare exact immutable
  provenance; mismatches or unknown results remain CLOSED. No product data or authority is opened.
- Before initialization, require positive evidence of first installation and the absence/termination
  of other writer-capable versions. Existing product data without control, a missing/corrupt control
  or lease, a different installation identity, restored storage, a late/conflicting event, or an
  unknown transaction outcome is not a first-install proof and requires controlled reviewed recovery.
  Current APIs and this proposal have not established a complete automatic proof for every case.
- An authenticated global Jira administrator may request setup only after that evidence is accepted.
  Competing operators use existing conditional control/lease transitions; the actual winning record,
  generation and authority must be read back. The existing primitive verification and one-time
  consistency initialization apply; partial or uncertain outcomes remain CLOSED without reset.
- Upgrade uses the existing reviewed predecessor/fenced handoff; reinstallation is a new identity
  and cannot reuse authorization automatically. Recovery preserves prior authority and resource
  counters. Ordinary role checks, no-self-approval, current-user provider permissions, auditing,
  bounded execution, lease fencing and emergency closure remain unchanged.

No lifecycle trigger, admin authorization, automatic enrollment or broadened production admission
has been implemented or approved. A trustworthy first-install proof for restored storage and historical
writers remains a release gate; installation-event absence or presence by itself cannot resolve it.
