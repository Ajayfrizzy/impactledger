# R-G03B.1 complete resolver,service and writer coverage

2026-12-01. All rows are implementation/local verification coverage. Shipped authorization is disabled.
No hosted acceptance or active account/install authorization exists. Native SDK record/condition sizes
and existing domain authority tests are separate from actual platform provisioning.

| Resolver                         | Classification               | Service entry                                   | Conditional authorization                                                                               |
| -------------------------------- | ---------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| exportDecisionConsequences       | authored-export              | consequenceExport.exportDecisionConsequences    | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getConsequenceOverview           | authored-read                | consequences.getConsequenceOverview             | DENIED:installation-wide selector not approved                                                          |
| listConsequenceTimeline          | authored-read                | consequences.listConsequenceTimeline            | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getDecisionMonitoring            | authored-read                | monitoring.getDecisionMonitoring                | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getText                          | public                       | boundary/pure                                   | PURE PUBLIC                                                                                             |
| admissionOperator                | operator                     | boundary/pure                                   | Exact compiled operator;five-action union                                                               |
| createDependencyWorkspace        | mutation/replay              | dependencies.createDependencyWorkspace          | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDependencyWorkspaces         | authored-read                | dependencies.listDependencyWorkspaces           | DENIED:installation-wide selector not approved                                                          |
| getDependencyWorkspace           | authored-read                | dependencies.getDependencyWorkspace             | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| enrollDependencyCommitment       | mutation/replay              | dependencies.enrollDependencyCommitment         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| mutateDependencyEdge             | mutation/replay              | dependencies.mutateDependencyEdge               | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDependencyHistory            | authored-read                | dependencies.listDependencyHistory              | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| createImpactProposal             | mutation/replay              | negotiation.createImpactProposal                | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getImpactProposal                | authored-read                | negotiation.getImpactProposal                   | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listImpactProposals              | authored-read                | negotiation.listImpactProposals                 | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| actImpactProposal                | mutation/replay              | negotiation.actImpactProposal                   | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| applyImpactProposal              | mutation/replay              | negotiation.applyImpactProposal                 | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| createImpactCase                 | mutation/replay/provider     | cases.createImpactCase                          | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listImpactCases                  | authored-read                | cases.listImpactCases                           | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getImpactCase                    | viewer-context-read          | cases.getImpactCase                             | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| actImpactCase                    | mutation/replay              | cases.actImpactCase                             | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| linkImpactCaseCommitment         | mutation/replay              | cases.linkImpactCaseCommitment                  | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listImpactCaseAudit              | authored-read                | cases.listImpactCaseAudit                       | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getDecisionGraphContext          | viewer-context-read          | graphContext.getDecisionGraphContext            | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisionChanges              | authored-read                | changes.listDecisionChanges                     | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| compareDecisionChange            | authored-read                | changes.compareDecisionChange                   | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| exportDecisionFollowThrough      | authored-export              | followThroughExport.exportDecisionFollowThrough | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| createDecision                   | mutation/replay/project-jira | decision.createDecision                         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisions                    | authored-read                | decision.listDecisions                          | DENIED:installation-wide selector not approved                                                          |
| getDecision                      | authored-read                | decision.getDecision                            | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisionAudit                | authored-read                | decision.listDecisionAudit                      | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| updateDecision                   | mutation/replay/project-jira | decision.updateDecision                         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| transitionDecision               | mutation/replay              | decision.transitionDecision                     | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| requestDecisionDeletion          | mutation/replay              | decision.requestDecisionDeletion                | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| cancelDecisionDeletion           | mutation/replay              | decision.cancelDecisionDeletion                 | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| createDecisionWorkLink           | mutation/replay/jira         | workLink.createWorkLink                         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisionWorkLinks            | jira-read                    | workLink.listWorkLinks                          | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getDecisionWorkLink              | jira-read                    | workLink.getWorkLink                            | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisionRelationshipEvidence | jira-read                    | workLink.listRelationshipEvidence               | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| removeDecisionWorkLink           | mutation/replay/jira         | workLink.removeWorkLink                         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| generateDecisionImpactAssessment | jira-read                    | impact.generateImpactAssessment                 | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| exportDecisionData               | export/jira                  | export.exportDecision                           | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| createDecisionCommitment         | mutation/replay              | commitment.createDecisionCommitment             | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listDecisionCommitments          | authored-read                | commitment.listDecisionCommitments              | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listMyCommitments                | authored-read                | commitment.listMyCommitments                    | DENIED:installation-wide selector not approved                                                          |
| getDecisionCommitment            | authored-read                | commitment.getDecisionCommitment                | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listCommitmentAudit              | authored-read                | commitment.listCommitmentAudit                  | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| listCommitmentParticipants       | authored-read                | commitment.listCommitmentParticipants           | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| updateDecisionCommitment         | mutation/replay              | lifecycle.updateDecisionCommitment              | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| actOnDecisionCommitment          | mutation/replay              | lifecycle.actOnDecisionCommitment               | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| manageCommitmentParticipation    | mutation/replay              | lifecycle.manageCommitmentParticipation         | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getDecisionCommitmentProgress    | authored-read                | observation.getDecisionCommitmentProgress       | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |
| getCommitmentJiraEvidence        | jira-read                    | observation.getCommitmentJiraEvidence           | Exact TEST resolver/actor/runtime/lease/root/key/partition/provider plan plus existing domain authority |

All protected rows deny under the shipped artifact before protected callbacks. Only getText stays pure
public. Default tests enumerate actual SDK registrations;new unknown registration fails classification.
SDK Resolver2.0.2 overwrites accountId from backendRuntimePayload.principal before controller admission;
a direct installed-SDK integration test proves forged client context cannot select the actor.

## Internal service/dependency graph

Each root must enter its exact registry mapping. The only nested service edge is actImpactCase(join) ->
createImpactProposal(participation),same actor/installation/decision. No representative service-group
operation grants hosted authority. The old representative path exists only for explicitly minted local
fixture capabilities. Every dependency phase checks service-stack ownership;SDK reads/claims/queries/
execute and provider arguments are separately scoped. Pure prepareCreate/prepareMutation remain
synchronous and grant no IO. Private class receivers are preserved;no singleton active request exists.

Derived dependency observation repositories,raw consequence readers,exports,change readers and deletion
inventory inherit/use scoped storage. Query builder proxies stay wrapped through every fluent builder.
Unknown rows deny before cursor projection. A read cannot call a write directly or through another
service. Immutable resolver/identity/plan bindings and sealing/issued-phase tracking protect async
continuations. Domain ownership,consent,review,freeze and asUser provider checks remain unchanged.

## Six business transaction call sites

| SDK caller                                                              | Family                                                         | Fence insertion                        | Actual local evidence                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| src/changes/atomic.mjs: finalizeChange                                  | decision create/revise/transition/freeze/cancel/supersede      | scoped-storage final execute           | writer-createDecision.json;writer-updateDecision.json;writer-transitionDecision.json;writer-requestDecisionDeletion.json;writer-cancelDecisionDeletion.json                                                                                                                                                                                                                                                                |
| src/decisions/forge-repository.mjs: executeWithConsistency              | work-link creation/removal/reactivation                        | scoped-storage final execute           | writer-createDecisionWorkLink.json;writer-removeDecisionWorkLink.json;writer-work-link-reactivation.json                                                                                                                                                                                                                                                                                                                   |
| src/decisions/forge-repository.mjs: #completeEquivalentWorkLinkMutation | equivalent work-link receipt-only completion                   | scoped-storage final execute           | writer-work-link-equivalent-receipt-only.json                                                                                                                                                                                                                                                                                                                                                                              |
| src/commitments/forge-repository.mjs: createWithAudit                   | commitment creation                                            | scoped-storage final execute           | writer-createDecisionCommitment.json                                                                                                                                                                                                                                                                                                                                                                                       |
| src/commitments/lifecycle-repository.mjs: mutateWithAudit               | commitment/participation/lifecycle/independent fulfillment     | inherited scoped-storage final execute | writer-updateDecisionCommitment.json;writer-actOnDecisionCommitment.json;writer-manageCommitmentParticipation.json;hosted-maximum-fulfillment-ledger.json                                                                                                                                                                                                                                                                  |
| src/cases/repository.mjs: execute                                       | cases/negotiation/dependencies/combined commitment application | scoped-storage final execute           | writer-createImpactCase.json;writer-actImpactCase.json;writer-linkImpactCaseCommitment.json;writer-createImpactProposal.json;writer-actImpactProposal.json;writer-applyImpactProposal.json;writer-createDependencyWorkspace.json;writer-enrollDependencyCommitment.json;writer-mutateDependencyEdge.json;writer-composed-participation.json;writer-combined-commitment-application.json;hosted-maximum-closure-ledger.json |

Each caller reaches the same ONE final fence insertion site in scoped-storage.mjs. Existing conditions
remain intact;do not append a second fence at service execute calls. Native captures verify keys,
conditions and exact serialized bytes for each writer family,receipt-only branch,reactivation,composed
participation and combined commitment application. Maximum closure21keys/fulfillment22keys preserve
all original20/21keys. Limits25keys/512KiB include the admission condition.

## Standalone and control-plane exceptions

- src/decisions/ownership.mjs: actual decision/audit ownership claims;scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.
- src/changes/atomic.mjs: canonical change reservation;scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.
- src/decisions/forge-repository.mjs: receipt/work-association/audit reservations;scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.
- src/commitments/forge-repository.mjs: receipt and target reservations;scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.
- src/cases/repository.mjs: case/proposal/dependency receipt/target reservations;scoped FAIL_IF_EXISTS only,current lease/phase check,compiled exact key. May remain private after close;never public completion.

- src/admission/hosted-controller.mjs: initialize;Authenticated operator only;actual-key FAIL_IF_EXISTS;validate winning control/slots;no ordinary read initialization.
- src/admission/hosted-controller.mjs: transition;Exact private authority+release/configuration+generation/revision CAS;ack recovery only exact winner.
- src/admission/hosted-controller.mjs: reserve;Atomic control budget CAS+exact idle-slot CAS;fixed two slots;no automatic retry/refund.
- src/admission/hosted-controller.mjs: release;Definitive completion only;exact authority/revision/generation/invocation/token;no unconditional finally.
- src/admission/maintenance.mjs: probe writes;Exact compiled23keys;current maintenance lease;control-fenced21/22key shapes;negative condition invariant;no provider.
- src/dependencies/consistency.mjs: initializeConsistency;Only reviewed maintenance entry in runtime;tracked fixed operation with current lease/proof/evidence/quiescence;actual-key winner validated;no reset.

No persistent delete/TTL/reset/force-unlock path is added. In-memory repositories are explicit local
adapters,never the Forge SDK writer. Maintenance accepts no caller key/value/condition/code. Unknown
leases remain occupied;no recovery/rebind command is authorized. All-viewer exports still omit private
control/lease/ownership data and protected provider evidence under their unchanged contracts.
