# R-G02.E bounded key inventory feasibility protocol

Selected investigation design only; no implementation, public resolver, operator grant or live read.
Use [D coverage](../architecture/R-G02D-inventory-and-writer-coverage.md) and
[writer matrix](../reports/R-G02D-writer-and-reference-matrix.md). Built-in by-key is documented by
[Forge](https://developer.atlassian.com/platform/forge/storage-reference/entities-manifest/);
installed SDK evidence is not proof of live entitlement or completeness.

## Exact invocation protocol

Trusted internal operator authority must be verified outside payload: reviewed installation/app/
environment allowlist, independently approved operator account, time-bound investigation record,
R-G03 no-charge coverage and read-only service admission. Missing authority denies before storage.
Do not add a public resolver, impersonate an account or enable production to test it. Local mock
construction may supply explicit fixture authority; it is not a production credential.

One invocation queries all eight existing entity families in fixed manifest order: decision,
audit-event, mutation, work-link, commitment, commitment-audit, commitment-mutation,
commitment-participant. One by-key page each, limit10, no filters: eight queries/80 raw rows maximum.
Reserve eight additional get slots, one per family, before queries; maximum16 actual SDK operations,
80 query rows,8 direct instances,128 KiB UTF-8 aggregate envelope, zero writes/transactions/Jira.
Do not reuse unused slots. Truncate classification output only, never exceed envelope; fixed-size
aggregate shape should remain bounded. Oversize or malformed page/ledger fails whole request safely.

Validate page object/results length <=10/optional string cursor; each wrapper must have string key
and own value before reconstructing internal candidate. Count wrappers before domain filtering.
Malformed wrapper is request failure. Malformed/reserved domain values are classified, never treated
as nonexistent. Distinguish normal indexed reserved receipts/links from raw ownership-only placeholders
missing declared partition attributes. Do not exclude creationState:reserved through a public filter.

Select one deterministic direct probe per family: first structurally valid observed key, unless a
higher-priority known relationship target is already available from a prior family. Fixed priority:
parent, child, ownership receipt, candidate itself. Never guess a key. The one probe cannot establish
all these relations: output unresolved categories explicitly for unprobed references. Direct get
absence is evidence about that key/time only. Compare validated identity, ownership and state without
returning tokens/keys; mismatch is anomaly, no repair. A placeholder lacking parent identity stays
unattributed unless its known receipt can be probed within the reserved slot.

Internally classify observed: committed-valid, indexed-reservation, raw-placeholder, malformed-domain,
missing-known-target, ownership-mismatch, changed-on-recheck, unresolved-reference. Exact counts are
visible only to independently authorized internal operator, not ordinary app readers; public report
uses classification presence and limits, no identifiers/counts that reveal protected records.
Response contains protocolVersion, observedAt, eight family classification summaries, bounds,
interrupted:false and complete:false, historicalCompleteness:'unproven', safeToDelete:false.
No raw data, marker tokens, account IDs, keys or provider cursors. Fixed generic failure category.

## Consistency and interruption

Every query is eventually consistent; get is current per provider documentation, not a global
snapshot. No inbound-absence conclusion, no arbitrary partition coverage proof, no complete history
claim. Receipt snapshots and audit references require separate bounded reconciliation even if their
parent is missing. Any cursor means more potentially unobserved rows; never follow or persist it.
Restart from first pages after interruption. Repeated first pages do not cumulatively prove coverage.
This protocol intentionally does not enumerate a tenant; a future durable traversal design would
require new approval, consistency/cost analysis and supported checkpoints, not repeated invocations
until empty. No registry selected without evidence that this mechanism is insufficient.

Acceptance before live use: local all-family fixture,16/80/8 counters, malformed SDK/domain contrast,
missing parents/children, marker/receipt conflict, permission/operator denial, UTF-8 budget,
interruption, cursor non-traversal, redaction and zero side-effect spies. Provider written evidence
and independent financial/security approval then separate live authorization. No test executed here.
