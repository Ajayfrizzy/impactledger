# R-G03B.1 executable admission resource amendment

2026-12-01. Written before changing admission checking. Supersedes the per-single-get
three-serial-metadata-read strategy only. Production remains BLOCKED; authorization disabled.

## Selected bounded strategy

Use installed @forge/kvs 2.1.1 `kvs.batchGet([{entityName,key}])`. Every actual capability
check issues a fresh batch containing the actual control, exactly owned lease, and (TEST)
actual consistency authority. A scoped direct business get joins that same batch after exact
request actor/operation/root/key authorization. Deduplicate the consistency key if it is the
business target. Return a business value only after every metadata record validates. No TTL,
invocation-wide, cross-request or previous-phase authorization cache. No business prefetch.
Every service/dependency entry, query boundary, claim boundary, final transaction boundary and
final response boundary remains checked. Business queries are separate and retain row/cursor
scope validation. Provider authorization/current-user checks remain unchanged.

A batch is NOT a transaction or snapshot: completion is unordered and partial success is
possible. Validate exact entity/key association; reject duplicates, unrequested/omitted keys,
malformed envelopes and any failed metadata member. Only an explicit KEY_NOT_FOUND for the
requested business key means undefined. No automatic retry, partial-result publication or
fallback to sequential unchecked access. Validate time both before issuance and after response.
A close after a read can race as previously; the final fresh check prevents publishing a result
when that check fails. Reads cannot promise revocation after their final validation linearization.
All business write transactions retain their ONE positive original-generation control condition
and all domain guards. No batch writes, new entity/index/resolver or scope.

## Maintenance completion

After maintenance work and its final check, the separately read completion target must match
the admitted MAINTENANCE state, generation, binding, release/configuration and private authority.
Read and match the exact occupied invocation lease. Completion atomically updates control with
its exact positive CAS AND checks that same lease with its exact positive CAS. Close before
that commit wins and its last transition record is preserved. Equivalent committed acknowledgement
recovery requires byte-equivalent actual control; unknown outcomes retain the lease if unresolved.

## Observation and platform boundary

No claim that local latency establishes hosted viability. Maximum business capacities remain
nine 32-node/64-edge dependency workspaces, 46 parents and all current cases/commitments. The
business operation ceilings (monitoring runtime1664 / analytical1426 / measured1318) are unchanged.
Fresh batching is measured before any hosted opening. A checked request has a 20-second
application observation deadline within the 25-second Custom UI platform runtime. Expiry/deadline
prevents issuing further checked work and publishing success; it cannot cancel an issued SDK call.
A platform-terminated/unknown invocation retains its lease. A request either returns a complete
validated observation or the existing unavailable error; never a misleading partial healthy result.
This is a bounded single-invocation observation contract, NOT implemented continuation.

Hosted approval must additionally prove two concurrent maxima plus operator/denial traffic fit the
4000 rounded10KB read units/minute and1000 requests/second per installation, with headroom. Count
request and response envelope bytes conservatively in per-request rounded estimates; report
participant reads separately from actual requests. No claim of enforceable invoice or global
rate control from local estimates. Until measured hosted p95/p99 latency and an installation-wide
admission rate plan establish safety, maximum hosted observation remains NOT READY.

## Continuation investigation / fallback design, not enabled

If hosted maximum cannot meet20seconds, a later reviewed read-only continuation must use fresh
current-user invocations, never a background/asApp worker. Bind a server-issued opaque state to
actor/install/release/configuration/generation, selected decision/version/change, exact ordered
work list and schema. Each page reacquires a lease, reauthorizes actor and scope, checks actual
authority and records versions/digests. Never call a collection of pages a snapshot: on completion
revalidate the decision plus consistency revision and all read versions; any drift/close/expiry,
actor change, schema change or budget exhaustion invalidates the whole observation. Do not publish
a complete/healthy aggregate until final revalidation. Bound page size, total pages, elapsed age,
bytes and installation rate reservation; charge failed/replayed pages, no refunds. No protected
provider payloads or ownership tokens in cursors. This needs explicit state retention/privacy,
replay, throttling and final-validation implementation plus review; no continuation success is claimed
in this checkpoint. Capacity is not reduced to avoid that remaining hosted gate.

## Official evidence

Checked current documentation on2026-12-01:
[invocation limits](https://developer.atlassian.com/platform/forge/limits-invocation/),
[KVS limits](https://developer.atlassian.com/platform/forge/limits-kvs-ce/),
[custom-entity batching](https://developer.atlassian.com/platform/forge/storage-reference/entities-batch/).
Batch docs guarantee neither atomic snapshots nor ordered completion. The installed declarations and
runtime implementation are captured separately; no unavailable stronger-consistency option is invented.
