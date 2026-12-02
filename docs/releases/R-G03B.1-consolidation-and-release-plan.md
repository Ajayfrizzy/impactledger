# R-G03B.1 consolidation and release plan

2026-12-01. PROPOSED only. No Git index or branch mutation,commit,push,PR,merge,deploy,install,
sharing,activation or billing operation is performed. Production BLOCKED;F10 PARTIAL;M24-42 NOT RUN.
Approved develop HEAD1f509e291f12a341d67b5fc0317059399a91ea3e remains unchanged.

## Exact inventory and logical commit proposal

Machine-readable consolidation-inventory.json enumerates every selected baseline delta with path,
tracked/untracked status,bytes,SHA-256 and proposed logical commit group. It is cumulative,not merely the
R-G03B.1 delta. Accepted R-G03B difference inventory and complete tracked baseline diff/additive patches
are separate review metadata. No staging command has been run. Per-file inventories/checksums belong to
the final package;the inventory's own hash is supplied externally to avoid self-reference.

1. **Cumulative coherent implementation and regression fixtures.** All maintained backend/frontend
   source,root/frontend configuration,manifest,resolver registrations,release scripts,tests/local harness
   source and generated contractual frontend fixture inputs. Includes R-G02 throughM3.8 and R-G03A/B/B.1
   changes accumulated since baseline. Shared files cannot be cleanly divided by historical milestone
   without broken imports/guards;do not replay guessed historical commits. Include necessary initial
   evidence directory scaffolding explicitly identified by the inventory so tests have output paths.
2. **Architecture and release documentation.** Approved cumulative contracts,amendments,security reports,
   implementation reports,verification matrices,financial/judge design,runbooks and owner-dependent gates.
   Mark proposals and historical results clearly;do not turn future design into runtime permission.
3. **Reviewable verification evidence.** Relevant cumulative raw logs,actual execution receipts,unit
   fixture ledgers,SDK captures,known failures,redacted CLI validation,local browser/screenshots and hash
   inventories. Keep command/exit/duration provenance;exclude ephemeral signed URLs. Do not replace
   baseline results with new counts or sum overlapping targeted runs.

These groups form one reviewed consolidation series. Intermediate self-containment/buildability must
be checked when staging is separately authorized;this planning checkpoint does not claim that virtual
commits have been executed/tested. A single atomic squash of all three after review is an alternative
if needed to keep referenced evidence and output directories coherent. Proposed commits require the
owner's separate authorization. Preserve all local accessibility harnesses and cumulative regression
purposes;do not drop files merely because they are currently untracked.

Excluded from proposed commits:review ZIPs,duplicate unpacked accepted-archive/review metadata trees,
node_modules,generated build/dist outputs,tsbuildinfo,caches,.git,.aws,.codex,credentials,.env,secrets,
real authorization profiles and unrelated historical artifacts. Archive packaging metadata/patches are
for review,not nested source copies to commit. Some raw logs are gitignored:review an explicit evidence
allowlist later rather than blindly force-adding directories. No ignore rule or Git index was changed.

## Ordered release gates and owner actions

| Gate                                 | Current disposition | Exact resolution / authority                                                                                                                                                       |
| ------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Independent R-G03B.1 local review    | PENDING             | Review race fix,batch semantics/deadline,resource ledger,client,judge proposal and patches                                                                                         |
| Current manifest/platform validation | PARTIAL             | Actual CLI15:0errors,0warnings,1MAJOR_VERSION_RULE approval,exit1;retain reviewed scope upgrade approval for a separately authorized release                                       |
| Security                             | FAIL/open           | Fresh root2/frontend8 findings,including fiveHIGH;upstream-supported remediation or explicit scoped/expiring independent residual-risk disposition;no exception granted            |
| Financial                            | NOT ESTABLISHED     | Supported zero-personal-charge assurance exact payer/account/install/release/period incl deployment,verification,judging,denial and retention;no billing changes                   |
| Organizer/judge onboarding           | NOT ESTABLISHED     | Confirm installation-link/configuration/activation handoff,actual judge environment eligibility,accounts,Graph fixtures and administrator consent                                  |
| Judge implementation                 | PROPOSED / NOT RUN  | Review then implement JUDGING policy,dynamic authorized record scope,safe lists/overview,new-install bootstrap and compatible upgrades/recovery;current TEST cannot substitute     |
| TEST client real binding             | NOT RUN             | Exact verified runtime/operator/actors,fictional Jira source/goal/team/space references,deterministic keys,plan budgets and finite case-flow extension after real fixture evidence |
| Hosted resource viability            | NOT RUN / BLOCKED   | Actual one/two maximum cold/warm p95/p99,rounded usage and RPS incl control traffic;installation-wide rate plan/controller;bounded current-user continuation if20s cannot hold     |
| All-version drain                    | NOT ESTABLISHED     | Supported definitive inventory/termination/no pending work proof;empty query,silence or arbitrary wait is insufficient                                                             |
| Git consolidation                    | NOT AUTHORIZED      | Approve exact inventory/commit series;then local staging/commits and CI/independent review under separate instruction                                                              |
| Deployment/install/distribution      | NOT AUTHORIZED      | Separate explicit owner approvals in order;use existing app,correct environment,scopes and install upgrade sequencing                                                              |
| Hosted bootstrap                     | NOT RUN             | CLOSED by default,index readiness,23key primitive21/22shape proof,consistency initialize,no reset;all financial/drain prerequisites                                                |
| Genuine current-user acceptance      | NOT RUN             | Actual Jira/Graph successes/denials/withheld scopes/Preview drift,provider-specific case create/display/reassessment,timeline,exports,independent actors                           |
| Product/human acceptance             | F10 PARTIAL         | Full actual nine-screen judge application,cold/warm hosted UI performance,real multi-user and remaining human accessibility evidence                                               |
| Production and M24-42                | BLOCKED / NOT RUN   | No change until all reviewed criteria and explicit activation/release permissions                                                                                                  |

After local approval,do not skip directly to deploy. First obtain evidence and review remaining
implementation architecture. Build a disabled candidate with no real profiles until profile compilation
is explicitly authorized. No rollback to pre-consistency/pre-admission writers;preserve authorities,
private reservations,receipts and leases. Unknown lease/outcome stays occupied and CLOSED.

## Actual CLI and evidence handling

`pwd` established the app root before CLI use. Default-runner Forge lint failed Keychain. Existing
owner environment `forge lint --verbose` completed current manifest validation with0errors/0warnings,
1scope-upgrade approval and actual exit1. CLI emitted a temporary signed manifest upload URL as part
of standard validation;that URL is redacted from retained evidence with original-log SHA provenance.
This was platform lint validation,not a deploy/install/activation. No credentials were extracted,login
reset performed or CLI upgraded. Earlier owner-provided lint remains historical separate provenance.
