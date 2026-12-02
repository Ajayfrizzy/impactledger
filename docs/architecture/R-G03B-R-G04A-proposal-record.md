# Proposed R-G03B hosted admission and maintenance contract

2026-11-30. ARCHITECTURE ONLY — requires independent review and separate implementation authorization.
No executor, resolver, schema, scope, deployable activation path or remote operation is added by R-G04A.
Production remains BLOCKED. Current forge-admission always denies. Local fixture controls are not an
activation mechanism. The current inventory remains 18 entities, 28 indexes and 52 resolvers.

## Authority and exact binding

Propose one authenticated Forge operator resolver, never a web trigger, external backend, generic CLI
invoke command or browser-selected identity. Its trusted invocation accountId must match a reviewed
server-side allowlist of at most two operator accounts. Every request must match trusted app ID,
environment ID/type and installation ID, and the immutable reviewed release digest compiled into the
artifact. Browser site IDs, ARIs, roles, request headers and supplied account IDs confer no authority.
Missing trusted binding denies before storage access. Installation administrator status alone does not
make an operator. The allowlist change itself requires independent artifact review, never self-enrollment.

Exact proposed request union (unknown fields rejected; UUID requestId; positive integer generation):

- inspect: {action, requestId}; returns redacted state/generation/expiry, active lease count and evidence
  digests, never private tokens, arbitrary records, provider data or full account allowlists.
- close: {action, requestId, expectedGeneration, reason}; closes admission, increments generation and
  returns a drain handle. Closing is allowed to a bound operator even if financial evidence expired.
- enter-maintenance: {action, requestId, expectedGeneration, approvalDigest, financeDigest,
  drainEvidenceDigest, expiresAt}; requires CLOSED and positively verified drain.
- run-maintenance: {action, requestId, expectedGeneration, operation, fixtureVersion}; operation is only
  verify-supported-primitives or initialize-consistency. fixtureVersion selects a reviewed compiled
  fictional fixture; no entity/key/value/query/condition/code/tenant input is accepted.
- admit-test: {action, requestId, expectedGeneration, approvalDigest, financeDigest,
  drainEvidenceDigest, testPlanDigest, expiresAt}; exact reviewed test accounts, allowed service groups,
  operation/request/byte budgets and fixture roots come from the compiled approval artifact, not input.

All digests are lowercase SHA-256 references to owner/reviewer-approved artifacts, not proof by
possession. The server artifact must contain their exact approved values and bindings. Hashing arbitrary
browser text never grants admission. A different candidate, installation or environment needs another
reviewed authorization. Production environmentType is unconditionally rejected for test/maintenance
opening. The operator surface itself remains separate from ordinary product resolvers.

## Closed-by-default state and concurrency

Propose two private custom entities: admission-control (one actual installation key) and admission-lease
(two fixed slots per installation), no indexes; at most one resolver. This is a proposed delta to
20 entities/28 indexes/53 resolvers, not implemented or platform-accepted inventory. Final schema and
condition serialization require separate R-G03B review and Forge lint. No permission scope increase is
assumed or authorized; if platform APIs require one, stop for scope review.

Control schema1 stores exact trusted binding, release/approval/finance/plan digests, state CLOSED,
MAINTENANCE or TEST, monotonically increasing generation, openedAt/expiresAt, fixed budgets and private
ownership token. Initial absence means CLOSED; absence is never authority to open. Create actual key
with standalone FAIL_IF_EXISTS. Existing malformed/foreign state denies with no reset/takeover. Every
transition positively conditions ownership and generation; equivalent request replay must match exact
intent and result. No whole-installation unlocked setter or mutable Forge variable bypass.

Opening lasts at most ten minutes by server UTC clock, with maximum approved 30-second skew allowance
included within that window. Missing/backwards/unreliable clock, expired approval/finance, wrong candidate,
wrong installation or uncertain state denies. No auto-renewal, background opener, browser timer or
refresh token. Expiry denies new invocations immediately on their server admission check. Test scope is
at most two concurrent invocations, named test actors and compiled service groups/fictional root IDs;
nonlisted actors and records deny before dependency callbacks. Maintenance admits one operator command,
no ordinary product traffic and no Jira/Graph calls. Exact budget consumption is positively conditioned
in the same control transaction as lease acquisition; no per-instance in-memory rate limit.

Each invocation claims a fixed lease slot under exact generation and records invocation identity,
service group, starting time and reserved maximum operation/byte budget. Slots have no timed takeover.
A crashed or uncertain invocation leaves its lease occupied and blocks reopening until separately
proved termination. A stale finish may release only its exact owned slot. Control and slots must be
read directly, never inferred absent from an index query. Budget exhaustion closes new admission;
failed calls/retries still consume reserved budget. No claim that this limits provider billing globally.

For covered mutations, the final actual SDK transaction must positively condition the same admission
control generation/state and binding, in addition to every existing consistency and ownership fence.
A close that wins first prevents that later commit. A write that committed first is recorded and then
drained. Lease release follows the definitive result, not a finally block that loses an uncertain
write. Standalone ownership claims can remain after close; preserve them, do not reuse/delete them.
Read/provider work already issued cannot be recalled; maintain its lease until finished or independently
proved terminated. UI cancellation is not backend cancellation. The extra condition key must be
measured against the existing maximum21-key fulfillment and20-key closure transactions; it cannot
silently reduce approved capacities or displace a consistency condition.

## Maintenance and platform primitive proof

The fixed primitive fixture has at most twelve reviewed fictional private keys in the bound
installation, at most25 unique keys and512KiB per transaction (stricter than platform maxima), at most
64 direct reads,32 standalone claims and8 transaction requests per command. Verify absent/existing/
foreign/malformed actual-key FAIL_IF_EXISTS behavior, positive token/state/receipt/fingerprint conditions,
atomic success/rejection, and supported existing maximum closure/fulfillment wire shapes. Record counts,
bytes and before/after hashes; never return private tokens or arbitrary rows. Unexpected SDK behavior,
partial commit, duplicate key, unknown acknowledgement or budget exhaustion closes admission. No remote
fault-injection switch may affect nonfixture product records. Any expanded fixture needs review.

Initialize consistency only under MAINTENANCE with all versions drained and primitive verification
accepted for this candidate/environment. Derive tenant from trusted invocation; call the existing
internal initializer once with explicit quiescentCutover only after those checks. Validate the actual
winning schema1 authority/binding/private identity/revision1. Equivalent valid winner is acceptable;
malformed existing authority is a hard stop, never reset/migrate/delete. No browser flag proves quietness.

## Drain, emergency closure and rollback

Closing/expiry rejects new leases; close also invalidates covered final transactions. Drain requires
zero owned invocation leases AND an owner/platform inventory proving every older/compatibility writer,
queue, trigger and retry source closed and finished. An empty eventually consistent query, silent logs,
an arbitrary sleep or the new registry cannot prove old code has stopped. Record deployed versions,
provider invocation/retry maxima, timestamps and platform termination evidence. Unknown in-flight work
blocks initialization/reopening indefinitely. There is no automatic lease expiry or force-unlock path.
If supported platform evidence cannot prove termination, remain CLOSED and seek separately approved
operator recovery architecture. Do not invent a Forge cancellation API.

Emergency operator close is installation-bound, authenticated, audited and independent of the UI.
If the control plane fails, missing/unreadable state fails closed; no cached positive decision. Already
issued reads/provider calls may finish; writers must still face final generation conditions. Close all
installed versions, not just the newest deployment. Sharing off or an app upgrade alone does not drain.

Rollback may target only a separately reviewed artifact preserving actual-key ownership, legacy/v2
audit compatibility, all consistency fences AND admission generation/lease semantics. Schema remains
additive, data/reservations/historical proofs retained. If no such artifact exists, keep CLOSED and
repair forward. Rolling back to pre-fence compatibility writers is prohibited. Git promotion,
deployment, installation/upgrade and admission are four separate owner-authorized actions.

## Financial prerequisite and acceptance

Before any maintenance/test opening, require current owner evidence identifying payer, billing period,
all versions/installations, exact site sandbox entitlement and scope, outstanding/in-flight usage and
an enforceable zero-personal-charge path (or an explicitly approved exact budget, not currently given).
Allowances, request ceilings and usage alerts are not a hard invoice stop. Test admission must reserve
new control/lease/final-condition overhead and failed/empty reads, claims, logs and retention in the
reviewed resource ledger. The local monitoring observation is1318, not1315; do not base budgets on the
stale lower number. Do not activate merely to measure price eligibility. Without satisfactory evidence,
STOP. No payment method, paid trial, billing change or incidental spending is authorized.

R-G03B must demonstrate default denial with zero callbacks across all registrations, forged bindings,
operator removal, exact expiry, duplicate/reordered transitions, concurrent opening/closing, abandoned
lease, acknowledgement loss, final-write/close race, budget exhaustion and compatible rollback, first
locally and then only under separately approved hosted gates. Resolve Keychain lint and frontend
advisory review before hosted progression. Keep hosted Graph/Jira, finance, human accessibility and
independent review as distinct evidence tracks. This proposed contract grants no implementation or
hosted execution permission.
