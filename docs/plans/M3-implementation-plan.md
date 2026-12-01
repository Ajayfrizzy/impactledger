# M3 implementation plan

Independent architecture review required before M3.1. No code/manifest/dependency/scope changes now.
All eight capabilities retained; development local only unless separate remote authorization.
[Contracts](../architecture/M3.0-storage-and-api-contracts.md) are proposals,not historical code.

| Milestone | Exact proposed file scope/dependencies | Public behavior / critical acceptance / stop |
| --- | --- | --- |
| M3.1 change intelligence | src/changes/{schema,validation,service,forge-repository}.mjs; decision service/adapter additive transaction; src/index.js/admission registry; scripts release assertions; tests/change-*.test.mjs; frontend features/changes/{api,types,validation,ChangesPanel,test}; separately approved manifest additive definitions | Version-bound delta and missing-history behavior; own change transaction atomic/duplicate/lost-ack/freeze tests; preserve all existing golden outputs. Stop if new transaction wire/index budget unproven |
| M3.2 impact map | src/impact-map/{service,validation}.mjs reusing impact assessment; feature impact-map SVG/list/inspector/types/API/tests; App navigation/styles tokens only | Authorized inspectable paths and candidate selection; 80/120/depth2/55 Jira bounds,mixed visibility/stale/list parity fixtures. Stop on hidden ID/project leaks or graph dependency requirement |
| M3.3 durable cases | src/cases schema/contract/service/adapter; M3 receipt/audit support; features/cases list/detail/tests; inventory projections and new export scaffold | Canonical finding dedup,manager/self-participant authority,3 linked commitments,verified/unverified distinction; concurrent claims,freeze,review provenance/replay tests. Stop if linked-child checks exceed7 transaction items |
| M3.4 acknowledgement/renegotiation | src/proposals schema/service/adapter/validation; case participation commands; feature proposals/response controls; audit/timeline tests | Challenge/decline/alternative terms/fresh acceptance,current cycles and pending application; no consent transfer,stale proposal/self-review/competing approvals tests. Stop on silent child update or unapproved actor |
| M3.5 dependencies | src/dependencies board schema/service/adapter/policy; integration hooks in commitment lifecycle with exact transaction ledger; feature dependencies tests | 16 nodes/32 edges/3 parents authoritative CAS,cycle safety,bilateral approvals,explicit one-prerequisite enforcement bound; concurrent cycle/freeze/reopen/inbound tests. Stop on transaction infeasibility; no query-derived cycle proof |
| M3.6 reassessment | src/reassessment service/validation; changes linkage; feature refresh/history generation controls; no event module in core | Fully functional current-user explicit refresh regardless events; permission loss/order/duplicate/drift/budget tests. Optional event branch requires independent R-G03/scope/filter approval first |
| M3.7 command center/timeline | src/overview and src/timeline bounded read services; features overview/timeline; personal queues via existing my-work; tests | Observed-page metrics,version-aware chronology,gaps and drill-down; timezone due-date,partial cursor,hidden-count,personal routing tests; no exact global count claims |
| M3.8 experience/integration | App shell incremental extraction,existing components retained; styles tokens/feature navigation; src/consequence-export and frontend separate export; inventory/writer/security docs synchronized | End-to-end journey,authorized API/runtime validation,stale/focus/download behavior,responsive accessible list/graph; no optional integration required; stop on feature regression or omitted new inventory category |

Schema grouping: approve shared M3 audit/receipt before first persistent aggregate; delay unused
entities until their milestone, reconcile cumulative counts to14/24/44 by completion. Existing8/14/28
remain current until explicit implementation authorization. No forced dependency installs. Each code
milestone runs critical affected tests,format/lint/type/build/release checks and appropriate audits;
full historical regression and human/embedded checks at R-G04. No routine preference confirmation
required within an explicitly authorized milestone. Security/platform/legal/budget gates are not
waived by architecture selection.

Before promotion: complete writer/inbound mapping for each new sink,portability inclusion and
migration/no-backfill decision,independent security/review approval; release only develop→staging→main
reviewed PRs and separate Forge deployment authorization. Stop after architecture now.

## M3.1 accepted targeted amendment

[Mandatory amendment](../architecture/M3.0A-competitive-architecture-amendments.md) supersedes conditional Teamwork Graph, singleton dependency capacity, vacuous case closure and non-atomic proposal application descriptions above. M3.2A native Graph is mandatory before M3.2B map; Marketplace publication is not the selected bonus objective. Reassessment is a transient read, not idempotent persisted replay. Timeline/exports require the amended indexed ledgers; historical closure and current health are separate. Current M3.1 inventory is9 entities/15 indexes/30 resolvers; future totals are proposals. Earlier sections retain historical provenance.
