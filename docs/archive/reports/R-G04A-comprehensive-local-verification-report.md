# R-G04A comprehensive local system verification report

2026-11-30, Africa/Lagos. Local verification and demonstrated release corrections completed;STOP for
independent review before R-G03B implementation. Production BLOCKED,F10 PARTIAL,M24-42 NOT RUN.
R-G03A is independently accepted for local progression,not production activation.

## Candidate and discovery

Repository ~/Desktop/impactledger,develop;approved committed baseline
1f509e291f12a341d67b5fc0317059399a91ea3e,tree146a8d03ea69b1fb9e6638e598f081fa09043fcc.
Accepted R-G03A archive SHA2565b53909bcf347219dc7c761d52f78b1a5b5d4d23e2bce00687242247382f3c38.
Initial source was compared byte-for-byte before work. Final backend application source,manifest,app ID,
scopes,locks and18entities/28indexes/52resolvers remain unchanged from that accepted candidate.
All cumulative uncommitted implementation and historical evidence is preserved;no stash/reset/commit.
Node24.22.1/npm11.19.1,Darwinarm64. Lock hashes and complete initial/final Git status are retained in
initial-candidate.json/final-candidate.json and corresponding status files under reports/evidence/R-G04A.

Maintained discovery is40backend files and18frontend files. All57original App tests ran initially;
10new actual App security scenarios bring App to67 and frontend to203. Initial backend1266 had28failures;
initial frontend193 had12failures and fixture promise errors. Every failure was investigated. No original
assertion family was removed,name-filtered,skipped or excluded. Explicit approved-contract assertion
updates and actual implementation defects are itemized in R-G04A-regression-corrections.md.

## Final standalone execution

Every command has its actual output,exit,duration and working directory in R-G04A evidence. Results
below are single complete runs,not sums of targeted or historical overlap. Frontend reporter flags
only record results and do not select tests.

| Check             | Actual command                                                                                                                                                           | Exit | Duration seconds | Exact result                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ---------------- | ------------------------------------------- |
| Backend complete  | `npm test`                                                                                                                                                               | 0    | 8.457            | 1266 passed;0 failed/skipped/cancelled/todo |
| Frontend complete | `npm test -- --reporter=default --reporter=json --outputFile=/Users/oluwaseun/Desktop/impactledger/docs/reports/evidence/R-G04A/frontend-complete-verified-results.json` | 0    | 8.586            | 203 passed;0 failed/skipped/cancelled/todo  |
| Root lint         | `npm run lint`                                                                                                                                                           | 0    | 1.994            | PASS LOCAL                                  |
| Frontend lint     | `npm run lint`                                                                                                                                                           | 0    | 3.967            | PASS LOCAL                                  |
| Frontend types    | `npm run typecheck`                                                                                                                                                      | 0    | 6.822            | PASS LOCAL                                  |
| Production build  | `npm run build`                                                                                                                                                          | 0    | 3.026            | PASS LOCAL                                  |

Final format check,release configuration and separately checked new documents are retained with their
own final execution receipts. Root/frontend lint and types pass. Production main515.69kB/gzip142.97kB,
CSS19.81kB/gzip4.50kB;relative assets and no ProseMirror/editor implementation markers PASS LOCAL.
R-G03A514.53/142.54kB baseline and Vite500kB warning remain visible. No cosmetic chunk-warning change,
feature removal,dependency update or lockfile mutation was used.

Fresh official-registry root audit exit0/zero findings;frontend exit1/five HIGH findings remains FAIL.
Current installed paths and upstream npm metadata retained. Forge lint from actual app root fails before
validation with Keytar/Keychain;BLOCKED,not a manifest PASS. Existing owner recovery instructions retained.
See R-G04A-dependency-and-release-findings.md for primary advisory source and exact remediation boundary.

## Demonstrated corrections

The pending asynchronous host-observation interval previously left old viewer UI/actions available.
The central boundary now synchronously hides/inerts owners,blocks new Bridge invokes and holds old
success/error completions until verification. Changed/failed/missing identity invalidates the session;
same viewer retains drafts/prepared retry and owned focus. Account/install/site/environment and
out-of-order observations are exercised through actual App integration. No browser identity grants
server authority and no uncontrolled polling was added. Native host lifecycle still needs hosted proof.

Restore the missing validated Changes->impact-map callback required for case creation. Restore Edit/
Cancel focus by mounting Edit after form dismissal. Run initial commitment-heading focus before passive
error focus so it cannot steal error feedback. Wrap narrow long work-link IDs without clipping data.
Position the keyboard skip link outside shell grid flow so desktop content aligns with the sidebar;
real screenshots exposed this defect missed by overflow-only metrics. Preserve before/after evidence.
All affected behavior and cumulative regression assertions pass;backend production logic is unchanged.

## Integrated behavior and maximum capacities

Complete service suites cover decisions/revisions/supersession/history;work-link authorization/removal/
reactivation/loss;provider-specific Jira/Graph validation;findings/cases/consent;atomic negotiation;
assignment/independent review;authoritative dependency membership/approval/cycle prevention;consistency
and historical closure/reassessment;monitoring/Overview/My work/timeline;all exports;freeze/inventory;
actual-key ownership/concurrency/recovery;installation/actor isolation. SDK sinks/FakeStorage and
providers are explicit local fixtures,never hosted acceptance.

Approved32commitments/64edges/four prerequisites/three case-linked commitments/eight historical closures
are retained. Fresh ledgers verify full workspace138direct reads/138raw rows;distinct maximum closure
across three workspaces and12distinct prerequisites;20-key closure;21-key enrolled fulfillment;retained
8closure records with exact proof;maximum authored escaped/multibyte fields and one-event timeline
recovery without truncation. Follow-through18operation/203row cap and consequence138operation cap
remain. Maximum consequence fixture38operations/76raw rows/523194response bytes,zero writes/providers.
Overview maximum page20rows/one query. These request counts are not billing guarantees.

Important acceptance discrepancy: maximum monitoring measures1304direct reads+14queries=1318operations,
1351raw rows,zero writes/providers. The request and prior financial summary cite1315. Accepted finalized
M3.6 architecture permits1664operations (analytical1426). No budget/capacity was reduced and no extra
reads were concealed. V12 is PARTIAL pending explicit reconciliation of1315 versus current fenced
collection;full runtime limit1664 passes locally. Financial estimates must use measured current counts.

## Actual local browser and accessibility evidence

Isolated Google Chrome158.0.8127.37,loopback127.0.0.1:5194,explicit native Bridge test alias,actual current
React source and domain services with FakeStorage. Server Host/CSP/routes and CDP request containment
restrict page calls to loopback/data/blob. All Jira/Graph behavior and trusted actor changes are explicitly
fictional. No external provider request or hosted state mutation. Original R-G01 harness/evidence retained.

Final browser-seven-final run passes all9screens and all7approved local cross-feature paths. Exact
journey index is seven-journey-inventory.json;full actual service invocation ledger has zero failures.
Includes real comparison/map/case,challenge/decline/reaccept,immutable proposal/accept/apply,linked
workspace approval/activation,distinct manager/reviewer consent and fulfillment,consistency-fenced
closure,timeline/current reassessment,My work source,all three downloads,prepared local retry without
another resolver,and non-destructive deletion freeze/cancel. Seeded prerequisites/enrollment/initial
case are actual service-created records;do not mistake them for browser-authored setup or live providers.

Eight width/theme checks at320/375/768/1280CSS pixels PASS:zero whole-page overflow,visible named controls,
mobile navigation and desktop alignment. Seventeen final screen/viewport screenshots plus two before
correction images,Chrome AX tree,20real Tab steps,Cancel focus assertion,local timing and downloads are
retained. Screenshots inspected at narrow light and desktop dark;the desktop misalignment was corrected
and recaptured. AX/name checks are a limited automated accessibility pass,not WCAG certification.

Local loading/interaction measurements describe the test bridge bundle only;native Bridge production
embedding differs. Human VoiceOver/full keyboard,200/400%zoom,portrait/landscape,host theme/contrast,
forced colors/reduced motion and exact M24-42 offer/review/error/partial traversal remain unexecuted.
Owner-operated instructions are in R-G04A-owner-human-verification.md. F10 remains PARTIAL.

## Readiness and independent review boundary

All30rows are explicitly dispositioned in R-G04A-verification-matrix.md and the original R-G04 plan.
Local,hosted,human,security and financial tracks remain separate. Remaining blockers:frontend advisory;
Forge Keychain lint;monitoring figure reconciliation;genuine hosted Jira/Graph/permission/Preview behavior;
actual platform primitives/index readiness/all-version drain/consistency cutover/compatible rollback;
financial zero-personal-charge evidence;human/embedded accessibility and native iframe/context/performance;
existing-app distribution/judge eligibility. Exact resolution paths and owner actions are consolidated
in R-G04A-remaining-release-gates.md.

Updated R-G03 runbook remains PREPARATION ONLY. Proposed R-G03B contract defines installation-bound
operator authority,closed-default control/generation,short-lived admission,fixed maintenance primitives,
finance prerequisites,leases/expiry/emergency close/drain and compatible rollback. It is architecture
only;no executor,entity,resolver,scope,activation bypass or generic storage endpoint implemented.
Current admission still always denies. No deploy/install/upgrade/activation/billing/commit/push/PR/merge
or new competitive feature performed. Stop for independent review before separately authorized R-G03B.

## Review package

Cumulative impactledger-rg04a-review.zip preserves repository-relative paths,implementation/tests/contracts,
architecture/reports,historical evidence,current raw logs,execution receipts,screenshots and exact file
inventories/hashes. Tracked baseline diff plus additive untracked checkpoint patches reconstruct every
repository payload byte from the approved baseline in an isolated temporary tree. Accepted historical
evidence hashes,ZIP CRCs and SHA256 inventory are verified. Credentials,real provider data,dependencies,
generated build directories and unrelated historical artifacts are excluded. No tests run solely to
construct the ZIP. Exact archive size/count/SHA256 are returned separately to avoid a self-hash cycle.
