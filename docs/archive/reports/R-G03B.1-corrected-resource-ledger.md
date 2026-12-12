# R-G03B.1 corrected transaction and resource ledger

2026-12-01. Actual local native SDK request construction and instrumented synthetic storage. No live
Jira/Graph or hosted billing/latency proof. Accepted R-G03B evidence is preserved verbatim separately.

## Maximum unchanged business observation

The exact same maximum fixture covers3cases/nine32node64edgeworkspaces/46parents. Business is still
1304direct reads+14queries=1318operations;47queryrows;zero business writes/providers. Runtime1664 and
analytical1426 are unchanged. No validation or capacity reduction.

| Measurement                                           |       R-G03B | Corrected R-G03B.1 |
| ----------------------------------------------------- | -----------: | -----------------: |
| Logical admission metadata read participants          |         4277 |               4277 |
| Fresh metadata batches                                |            0 |               1424 |
| Scoped business gets co-read in those batches         |            0 |               1304 |
| Identical consistency key deduplications              |            0 |                  2 |
| Other single gets                                     |         5581 |                  5 |
| Query requests                                        |           14 |                 14 |
| Atomic acquisition/release requests                   |            2 |                  2 |
| Total actual SDK requests                             |         5597 |               1445 |
| Actual read requests                                  |         5595 |               1443 |
| Conservative rounded10KB read-unit estimate           | not captured |               1470 |
| Request JSON bytes                                    | not captured |             736112 |
| Response JSON bytes                                   | not captured |            4921971 |
| App-accounted bytes (stricter overlapping accounting) |      4107860 |            6630999 |
| App charged units                                     |         5701 |               2853 |

App charge2853=control1431+business1318+dependency103+projection1. Control1431 already includes1304
co-reads;it is NOT additional to the business SDK count. 1431+1318-1304=1445 actual requests. Record
participants and SDK requests are distinct. Batched values are counted both in batch-envelope accounting
and existing business byte accounting deliberately;6630999 is not invoice/network bytes. Request/
response bytes above are boundary JSON,not TLS/HTTP overhead or arbitrary-size production maxima.
Standalone/transaction writes and lease records remain counted separately:2transactions,3sets.
Read batches reject whole results on failed metadata,duplicates,extra/missing members or invalid authority.

## Two concurrent maxima and control-plane exposure

Actual local two-slot overlap runs the maximum fixture twice:2890SDKrequests,2886readrequests,
2940roundedreadunits,4transactions,6control/lease recordsets,1472226requestbytes and9847079responsebytes.
At most2SDKrequests were in flight. This leaves nominal1060of4000units/minute before other work;the
fixture assertion preserves at least500units nominal headroom. It is NOT an implemented global rate
controller or assurance for arbitrary profiles. Two waves in a minute can exceed4000. Inspect,close,
opening,failed reservations,denied callers and recovery are outside this single-wave count. A denial
with missing/unauthorized identity uses no protected SDK calls;an authorized exhausted request still
incurs control checks. Do not infer an enforceable billing cap from a pool or local estimate.

Rounded estimate is the sum of ceil((request+response JSON bytes)/10000),minimum1 per actual read
request,using the documented10KB rounding. Byte grouping is provider-dependent;this conservative local
estimate needs reconciliation with hosted usage. Metadata record growth,empty-read semantics,index
metering,failed requests,operator/denial traffic,compute/log/storage retention and hosted overhead remain
gated. Native batch reads are parallel and non-atomic;no stronger snapshot guarantee is claimed.

## Critical path and bounded observation

Single maximum is1445serial SDKrequests (1424freshbatches+5singles+14queries+2transactions).
Two maxima are two interleaved chains of1445,not one2890step chain. The concurrent instrument's
criticalPathRequests field2890 is a conservative total-request upper bound. Local elapsed time is
explicitly NOT hosted latency. Even before application work,20seconds permits only13.84ms average per
serial request. Request-rate safety also needs installation-wide headroom below1000RPS;local speed
cannot prove this,especially while denials/operators execute.

An application20second checked deadline begins at entry,including reservation latency. No further
checked work or successful response after deadline/failed final check. It cannot cancel issued IO or
promise cleanup before the25second platform kill. Unknown work retains lease. The existing monitoring
contract remains bounded,complete:false with its original coverage/limitations;no installation snapshot
or exhaustive history is fabricated. The executable amendment defines a later current-user continuation
protocol if the maximum cannot safely fit;it is not implemented or claimed as acceptance here.

## Actual final business writer fences

Every captured business transaction still has exactly one positive original admission control condition
plus all original domain guards. Tests cover six physical SDK execution paths and24actual writer cases,
including receipt-only/reactivation/composed participation/combined enrolled proposal application.
The original-generation condition does not include changing budget revision.

| Evidence                                      | Distinct keys including guard | Exact native-wire bytes | Outcome    |
| --------------------------------------------- | ----------------------------: | ----------------------: | ---------- |
| writer-actImpactCase.json                     |                             5 |                    6531 | PASS LOCAL |
| writer-actImpactProposal.json                 |                             6 |                   10423 | PASS LOCAL |
| writer-actOnDecisionCommitment.json           |                             6 |                    7538 | PASS LOCAL |
| writer-applyImpactProposal.json               |                             6 |                   11167 | PASS LOCAL |
| writer-cancelDecisionDeletion.json            |                             6 |                    7027 | PASS LOCAL |
| writer-combined-commitment-application.json   |                            12 |                   18563 | PASS LOCAL |
| writer-composed-participation.json            |                             6 |                    7259 | PASS LOCAL |
| writer-createDecision.json                    |                             5 |                    6097 | PASS LOCAL |
| writer-createDecisionCommitment.json          |                             6 |                    7181 | PASS LOCAL |
| writer-createDecisionWorkLink.json            |                             6 |                    5525 | PASS LOCAL |
| writer-createDependencyWorkspace.json         |                             6 |                    6020 | PASS LOCAL |
| writer-createImpactCase.json                  |                             7 |                    7135 | PASS LOCAL |
| writer-createImpactProposal.json              |                             6 |                    9644 | PASS LOCAL |
| writer-enrollDependencyCommitment.json        |                             8 |                    9123 | PASS LOCAL |
| writer-linkImpactCaseCommitment.json          |                             7 |                    8809 | PASS LOCAL |
| writer-manageCommitmentParticipation.json     |                             6 |                    7518 | PASS LOCAL |
| writer-mutateDependencyEdge.json              |                            11 |                   12902 | PASS LOCAL |
| writer-removeDecisionWorkLink.json            |                             6 |                    5501 | PASS LOCAL |
| writer-requestDecisionDeletion.json           |                             6 |                    7261 | PASS LOCAL |
| writer-transitionDecision.json                |                             6 |                    6985 | PASS LOCAL |
| writer-updateDecision.json                    |                             6 |                    6967 | PASS LOCAL |
| writer-updateDecisionCommitment.json          |                             5 |                    5631 | PASS LOCAL |
| writer-work-link-equivalent-receipt-only.json |                             4 |                    3232 | PASS LOCAL |
| writer-work-link-reactivation.json            |                             6 |                    5111 | PASS LOCAL |
| hosted-maximum-closure-ledger.json            |                            21 |                   48387 | PASS LOCAL |
| hosted-maximum-fulfillment-ledger.json        |                            22 |                   19013 | PASS LOCAL |

Maximum verified closure remains21keys/48387bytes;four-prerequisite fulfillment22keys/19013bytes.
25keys/512KiB enforcement includes the guard. These are exact fixture bytes,not universal field-size
maxima. No original ownership,version,freeze,successor,membership,consistency or review guard removed.
Maintenance completion now additionally checks the exact lease with its own positive CAS;it is control
publication,not an extra business transaction. The actual uninterrupted completion capture is2keys,1set,1leasecheck and3032native-wirebytes;see maintenance-completion-native-ledger.json. The23fixed probe keys and successful21/22-key and rejected
22-key shapes remain. Full proof counts/native shapes/SDK receipts are in the JSON ledger.

## Evidence

Source instrument:tests/helpers/storage-resource-ledger.mjs measures physical calls and does not count
local fake batch members as network requests. AsyncLocalStorage isolates instrumentation under overlap.
Existing SDK-facing participant instrument is independently retained. The full exact JSON ledger,raw
maximum and writer files are under docs/reports/evidence/R-G03B.1. Official limits and SDK interface/source
hashes are in official-and-sdk-evidence.json. No application test was rerun solely for packaging.
