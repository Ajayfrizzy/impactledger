# R-G04 comprehensive system verification plan

2026-11-30. R-G04A local execution is authorized after independent R-G03A acceptance.
Hosted execution remains separately unauthorized. Detailed execution: R-G04A-verification-matrix.md. Production BLOCKED,F10 PARTIAL,M24-42 NOT RUN.
Historical reports/logs are retained evidence of their dates/scopes, not a present full-suite pass.

## Execution order and evidence convention

Freeze candidate/locks/app ID/archive hash; record OS,Node/npm,Forge CLI/browser/assistive-technology
versions,viewport,actor/site/install and host theme. Use a new R-G04 evidence directory; never overwrite
accepted evidence. Each row records PASS/FAIL/PARTIAL/NOT RUN, exact command/scenario,actual output,
counts/bytes,expected versus observed,limitations and reviewer. Failure blocks downstream acceptance.
No fixture result may be labeled hosted/human evidence. Screenshots are supplemental, not keyboard or
screen-reader proof. Redact identifiers/provider data as needed; never record credentials/private tokens.

After local review, complete local commands from app root: `npm run format:check`, `npm run lint`,
`npm test` (ALL backend tests), `npm run verify:release-config`. In static/hello-world run
`npm run lint`, `npm run typecheck`, `npm test` (ALL frontend tests including all57App tests, no -t filter),
`npm run build`. Root/frontend `npm audit --json` must reach the official registry and retain fresh
results; nonzero vulnerabilities remain FAIL, network error is not clearance. Run `pwd` then `forge lint`
from the valid app root after owner Keychain recovery. Recheck release config after final build. Do not
use force/legacy-peer-deps/no-verify or suppress warnings. This document does not execute those commands.

## Consolidated system matrix

| ID  | Required comprehensive verification  | Expected acceptance / retained gap                                                                                                                               | Current R-G04 execution    |
| --- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| V01 | Full backend regression              | Every maintained test, no skipped family; counts reconciled, all existing fixture capacities retained                                                            | PASS LOCAL — R-G04A matrix |
| V02 | Full frontend regression             | Every maintained file, all previously54unselected App tests included; failures not hidden by selection                                                           | PASS LOCAL — R-G04A matrix |
| V03 | Format/lint/types/build/release      | 18entities/28indexes/52resolvers; additive ownership schema/app ID/scopes; relative assets; warnings assessed                                                    | PARTIAL — R-G04A matrix    |
| V04 | Decisions and history                | Create/edit/status/successor/freeze/cancel; exact delta/baseline/legacy/v2audit attribution,maximum authored fields                                              | PASS LOCAL — R-G04A matrix |
| V05 | All source/target privacy            | Work-link association/reactivation/removal; current Jira permission and neutral unavailability; no arbitrary ARI authority                                       | PASS LOCAL — R-G04A matrix |
| V06 | Unified impact map                   | Graph/list keyboard alternatives,meaningful findings,case creation,record-to-record context and explicit assessment                                              | PASS LOCAL — R-G04A matrix |
| V07 | Cases and consent                    | Protected provider-specific evidence revalidation,affected actor response/challenge/decline,revised proposal and all required acceptances                        | PASS LOCAL — R-G04A matrix |
| V08 | Negotiation atomicity                | Accepted differs from applied; actual target mutation and receipt/audit atomicity; stale terms/generation/actor rejected                                         | PASS LOCAL — R-G04A matrix |
| V09 | Commitments and review               | Actual assignment/consent/submission,independent reviewer,no self verification,withdrawal/reopen/cancel and deletion freeze                                      | PASS LOCAL — R-G04A matrix |
| V10 | Dependency workspaces                | Multiple bounded workspaces,authoritative membership,no cross-workspace cycle bypass,edge approvals,concurrency and parent drift                                 | PASS LOCAL — R-G04A matrix |
| V11 | Consistency and closure              | Hosted fenced writer coverage,full32nodes/64edges capacities,retained8closures,exact historical proof and current reassessment                                   | PARTIAL — R-G04A matrix    |
| V12 | Monitoring/overview/My work          | 1315operation worst monitoring,138read workspace; no auto provider fan-out,observed-page metrics,real self queues and source navigation                          | PASS LOCAL — R-G04A matrix    |
| V13 | Timeline                             | Independent cursors,empty filtered continuation,size20overflow then same-cursor size1,maximum escaped/multibyte/closure values preserved,actual parent           | PASS LOCAL — R-G04A matrix |
| V14 | Export v2                            | Existing authority/permission minimization/version/completeness,legacy audit compatibility,all browser cleanup/retry paths                                       | PASS LOCAL — R-G04A matrix |
| V15 | Follow-through v1                    | Current exact v1contract,18operation/203row ceiling,whole-record limits,authorizations,installation isolation                                                    | PASS LOCAL — R-G04A matrix |
| V16 | Consequence v1                       | Full nested validation/private rejection,138operation ceiling,zero writes/providers,cross-parent exclusion,history/external refs/pruning                         | PASS LOCAL — R-G04A matrix |
| V17 | Actual-key collision/recovery        | Foreign/malformed/reserved decision/audit/receipt keys;same/different request concurrency;claim/commit lost ack;historical receipt replay no revision advance    | PASS LOCAL — R-G04A matrix |
| V18 | Installation and actor isolation     | Two installations,owner/original creator/viewer/affected actor/reviewer;forged inputs,capabilities and site IDs confer no authority                              | PASS LOCAL — R-G04A matrix |
| V19 | Viewer boundary in actual host       | Account and site/environment changes,context unavailable,delayed valid old responses;clear list/detail/features/provider/forms/pending/prepared downloads/queues | PARTIAL — R-G04A matrix    |
| V20 | Nine-screen browser navigation       | Desktop persistent/mobile native disclosure,selected root+case+child+workspace preservation,back/crumbs,drafts on same-viewer navigation                         | PASS LOCAL — R-G04A matrix |
| V21 | Cross-feature journeys               | All seven M3.8 journeys run uninterrupted with real domain records and multi-user consent/review,not frontend-only simulated outcomes                            | PASS LOCAL — R-G04A matrix |
| V22 | Human keyboard                       | Tab/shift-tab,enter/space,escape,skip-link,dialog/focus restoration,graph/list alternatives,no focus theft or traps                                              | PARTIAL — R-G04A matrix    |
| V23 | Screen reader                        | Actual supported browser+AT,landmarks/headings/names/status/errors/busy/disabled/validation,table/proof and graph equivalents                                    | NOT RUN — R-G04A matrix    |
| V24 | Responsive and magnification         | 320/375/768/1280CSS widths,200/400%zoom,portrait/landscape,long IDs/multibyte values,tables/forms/actions unobscured                                             | PARTIAL — R-G04A matrix    |
| V25 | Host appearance/contrast             | Actual host light/dark/system changes,all text/status/nontext/focus contrast,forced colors,reduced motion;not fallback-token calculations alone                  | PARTIAL — R-G04A matrix    |
| V26 | Genuine Jira and Graph               | Named curated queries,org-admin scopes/current-user loss/partial coverage/schema drift;real finding->case and later revalidation                                 | NOT RUN — R-G04A matrix    |
| V27 | Financial/platform eligibility       | Exact installation sandbox evidence,zero-personal-charge boundary,actual metering and legal/distribution/judge prerequisites                                     | BLOCKED — R-G04A matrix    |
| V28 | Lifecycle/privacy/deletion inventory | All new private markers excluded from exports;unresolved reservations retained;14-read planner incomplete,safeToDelete:false;no destructive action               | PASS LOCAL — R-G04A matrix |
| V29 | Bundle/host performance              | 513.48kBmain M3.8baseline versus current measured candidate;real cold/warm iframe waterfall,parse,interaction,explicit first-use services                        | PARTIAL — R-G04A matrix    |
| V30 | Release/default deny/rollback        | Closed admission before cutover,old-writer drain,index readiness,authority initialization,exact test allowlist/expiry;rollback cannot bypass fence               | BLOCKED — R-G04A matrix    |

R-G04A execution evidence and precise scope/limits are recorded in R-G04A-verification-matrix.md.
Historical R-G03A logs retain their original targeted scope.
F10 remains PARTIAL; M24-42 remains NOT RUN. Earlier R-G01/R-G02 accessibility and local harnesses must
be preserved and inspected before reuse, not restarted here. Hosted tests follow the single ordered
R-G03 runbook and require separate approval/financial proof; all stop conditions apply.

## Multi-user acceptance records

Use fictional authored root/work items and three distinct actors: owner/manager, affected assignee,
independent reviewer, plus read-only/unauthorized actor and second installation. Record actual consent
and current permission changes; never impersonate by browser input. Run Overview->history->map->case,
case->challenge->proposal->accept->apply,case->child->workspace->prerequisite->independent review,
verified closure->timeline->current reassessment,My work->source,and data/lifecycle->all exports/freeze.
Verify actor changes with a valid old in-flight export, a prepared browser retry and a pending protected
provider result. No old-viewer record/form may reappear, while same-viewer validation failure keeps input.

Independent reviewer signs exact results and unresolved gates. Full-suite, hosted, finance and human
acceptance are separate; one passing track cannot substitute for another. No promotion/deployment or
production activation follows automatically from verification completion.
