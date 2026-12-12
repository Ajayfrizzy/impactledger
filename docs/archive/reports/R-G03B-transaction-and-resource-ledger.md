# R-G03B exact transaction and resource ledger

2026-12-01. Local instrumentation and installed-SDK capture only. No hosted atomicity,index,latency or
billing acceptance. No source records,tokens or protected provider payloads are returned in these ledgers.
Original business ceilings and capacity are unchanged;new admission work is explicitly separate.

## Maximum monitoring reconciliation and admission

M3.6 measured1301direct+14queries=1315. M3.7/R-G04A measured1304+14=1318;R-G03B A1 accepts1318.
Runtime1664/analytical1426 remain BUSINESS bounds. No validation was removed to regain three reads.
The same actual9full-workspace/3case/3linked-child fixture now runs under synthetic hosted admission:

| Allocation                        | Actual measurement                                                |
| --------------------------------- | ----------------------------------------------------------------- |
| Business direct reads             | 1304                                                              |
| Business bounded queries          | 14                                                                |
| Business query rows/direct rows   | 47 /1304;1351business rows total                                  |
| Business storage operations       | 1318                                                              |
| Business writes/providers         | 0 /0                                                              |
| Admission metadata reads          | 4277                                                              |
| Admission transaction requests    | 2:atomic acquire/reserve,then exact owned release                 |
| Admission transaction record sets | 3:control+lease acquisition,lease release                         |
| Additional admission SDK requests | 4279                                                              |
| Total SDK requests                | 5597:5581direct gets+14queries+2transactions                      |
| Total returned read rows          | 5628                                                              |
| Metadata/accounting bytes         | 4107860observed accounting bytes for the complete request         |
| App charged units                 | 5701:control4279+business1318+dependency phases103+projection1    |
| Synthetic reserved profile        | 20000units/64MiB per invocation;NOT a real approved test artifact |

Each checked phase reads current control,owned lease and the same actual consistency authority identity.
Counters distinguish SDK calls,transaction participants,query rows,phase checks and bytes. Business read
services now perform control-plane writes;zero BUSINESS writes must not be described as zero total writes.
Actual host duration,condition/index metering,compute/log/retention exposure and cost remain unknown.
Denied authorized/budget-exhausted calls measure4metadata reads and0business callbacks;wrong/disabled
identity has0protected storage/provider callbacks. Denial/operator traffic is not a global invoice cap.

## Actual SDK final business transactions

Every row below has ONE additional control check and retains existing guards. The check positively
binds schemaVersion,binding,release,configurationDigest,authority,generation,state;budget revision is
excluded so another request's reservation does not invalidate a writer. Capture uses installed KVS2.1.1
TransactionBuilderImpl with a local sink,then the existing atomic fake;byte equality is asserted against
the scoped builder's final wire. These are exact fixture byte counts,not universal per-action maxima.

| Actual family/evidence                        | Distinct keys INCLUDING guard | Native serialized bytes | Admission metadata SDK requests | Outcome                            |
| --------------------------------------------- | ----------------------------- | ----------------------- | ------------------------------- | ---------------------------------- |
| writer-actImpactCase.json                     | 5                             | 6531                    | 67                              | PASS LOCAL;historical replay valid |
| writer-actImpactProposal.json                 | 6                             | 10423                   | 73                              | PASS LOCAL;historical replay valid |
| writer-actOnDecisionCommitment.json           | 6                             | 7538                    | 58                              | PASS LOCAL;historical replay valid |
| writer-applyImpactProposal.json               | 6                             | 11167                   | 73                              | PASS LOCAL;historical replay valid |
| writer-cancelDecisionDeletion.json            | 6                             | 7027                    | 52                              | PASS LOCAL;historical replay valid |
| writer-combined-commitment-application.json   | 12                            | 18563                   | 121                             | PASS LOCAL;historical replay valid |
| writer-composed-participation.json            | 6                             | 7259                    | 82                              | PASS LOCAL;historical replay valid |
| writer-createDecision.json                    | 5                             | 6097                    | 52                              | PASS LOCAL;historical replay valid |
| writer-createDecisionCommitment.json          | 6                             | 7181                    | 52                              | PASS LOCAL;historical replay valid |
| writer-createDecisionWorkLink.json            | 6                             | 5525                    | 61                              | PASS LOCAL;historical replay valid |
| writer-createDependencyWorkspace.json         | 6                             | 6020                    | 79                              | PASS LOCAL;historical replay valid |
| writer-createImpactCase.json                  | 7                             | 7135                    | 103                             | PASS LOCAL;historical replay valid |
| writer-createImpactProposal.json              | 6                             | 9644                    | 79                              | PASS LOCAL;historical replay valid |
| writer-enrollDependencyCommitment.json        | 8                             | 9123                    | 91                              | PASS LOCAL;historical replay valid |
| writer-linkImpactCaseCommitment.json          | 7                             | 8809                    | 85                              | PASS LOCAL;historical replay valid |
| writer-manageCommitmentParticipation.json     | 6                             | 7518                    | 61                              | PASS LOCAL;historical replay valid |
| writer-mutateDependencyEdge.json              | 11                            | 12902                   | 109                             | PASS LOCAL;historical replay valid |
| writer-removeDecisionWorkLink.json            | 6                             | 5501                    | 58                              | PASS LOCAL;historical replay valid |
| writer-requestDecisionDeletion.json           | 6                             | 7261                    | 52                              | PASS LOCAL;historical replay valid |
| writer-transitionDecision.json                | 6                             | 6985                    | 52                              | PASS LOCAL;historical replay valid |
| writer-updateDecision.json                    | 6                             | 6967                    | 52                              | PASS LOCAL;historical replay valid |
| writer-updateDecisionCommitment.json          | 5                             | 5631                    | 52                              | PASS LOCAL;historical replay valid |
| writer-work-link-equivalent-receipt-only.json | 4                             | 3232                    | 58                              | PASS LOCAL;historical replay valid |
| writer-work-link-reactivation.json            | 6                             | 5111                    | 58                              | PASS LOCAL;historical replay valid |
| hosted-maximum-closure-ledger.json            | 21                            | 48387                   | 433                             | PASS LOCAL;historical replay valid |
| hosted-maximum-fulfillment-ledger.json        | 22                            | 19013                   | 154                             | PASS LOCAL;historical replay valid |

Maximum distinct closure preserves20original keys and adds1=21;47527->48387bytes in these fixtures.
Four-prerequisite fulfillment preserves21original keys and adds1=22;18153->19013bytes. Both add860bytes
in these particular captured states;generation/state/serialization can affect size. Runtime enforces
25unique keys and512KiB including the guard. Oversized finalization may leave earlier private claims;
there is no cleanup/takeover and no public completion. No approved capacity/authored-field limit reduced.

The condition-field inventory in each JSON row retains original ownership,version,parent,freeze,
successor,consistency,review and membership checks. Six physical transaction callers share one scoped
SDK fence insertion site;see complete admission coverage matrix. Control-plane transitions/acquisition/
release and fixed maintenance writes are separately authorized exceptions,not unfenced business writers.

## Fixed maintenance command

23probe keys are separate from the2actual invocation slots:21shape records plus one foreign and one
malformed sentinel. Caller supplies only operation and fixtureVersion1. First supported-primitives
command measures110direct reads,25standalone claim attempts (23fresh+2rejected replacement attempts),
3transaction attempts (2successes+1immutable-false rejection). It executes21/22/22distinct-key SDK shapes,
including the control condition;the final22-key shape rejects without partial changes. Hashes prove
foreign/malformed sentinel preservation. This supersedes the earlier12key proposal,not a claim made
from too few keys. Exact shape bytes,digests and counts are in maintenance-primitives-ledger.json.

Per-command caps128direct reads,32claims,8transactions,8MiB command-accounting bytes;controller reserves
1024charged units/16MiB including metadata overhead. Initialization uses the actual existing internal
quiescent initializer under a valid maintenance lease,stored proof and compiled current finance/drain
approval. Its own reads/claim and authority digest are recorded;no reset or provider call is allowed.

Initial control/slots require3standalone actual-key claims plus actual winner reads and an opening CAS.
Every controller ledger distinguishes controlReads,controlClaims,controlTransactions and
controlTransactionSets. Budget reservation consumes the compiled maximum before business work and
never refunds failed,uncertain or historical requests. The SAME artifact pool covers MAINTENANCE and
TEST and is granted once;close/reopen cannot refresh it. Operator close/inspection and denied traffic
remain possible and metered outside business allocation;this is deliberate safety,not a spending cutoff.

Event admitted-invocation is a command/request subtrace;operator-request is its complete operator trace.
Do not sum overlapping event traces or repeated verification runs. Counts in exact-transaction-and-
resource-ledger.json and the final standalone full-suite logs are authoritative for their stated scope.
A transaction request is not one record operation;query byte/row allocation and billed consumption are
separate concepts. No billable-dollar total or owner/site eligibility is inferred from these local counters.
