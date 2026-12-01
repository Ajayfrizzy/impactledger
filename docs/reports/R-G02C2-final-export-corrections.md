# R-G02.C.2 final export corrections

2026-11-28. Approved commit/tree verified; develop retained, accumulated artifacts preserved.
Phase A focused checks passed before Phase B assessment. No known reproduced corrective defect left
open. This is local evidence, not production release approval. Production BLOCKED.

## Corrections and finding disposition

C-01: historic audit endpoints now distinguish literal unset from actual record integer fields.
Integers remain 1..2147483647; participant effect from values permit zero, to values require positive.
Exact authorized sentinel accepted for audited optional strings/cycles, not raw record integers.
Creation's unset status/title/assignee endpoints remain valid. Established enums, identifier shapes,
canonical timestamps, audit actions, full effect fields/states/causes, per-child 1/50 limits,
category-specific reason/coverage and required limitation/truncation consistency are checked.
Parent projection rejects nested/string-type violations and invalid status before success.
C-02/C-03: existing local-retry/stale suppression/conditional-focus fixes preserved; valid stale
response and duplicate-preparation/unmount fixtures strengthen evidence.
C-04: safe generic wrapper preserves caught exception as Error cause without rendering its content;
known errors still use controlled guidance. Prior C.1 lint violation log preserved unchanged;
previous clean claim was inaccurate. New standalone frontend lint exits 0.
C-05/C-06: adapter/audit checks and measured allocation unchanged; naturally repeated focused suite
retains 18 actual SDK operations/203 raw rows, not live Forge consumption.
C-07: targeted checks pass below; exhaustive permutations and comprehensive browser/human sessions
remain deferred to R-G04. No gate waived.

## Changed files in this checkpoint

- `src/follow-through-export/service.mjs`: parent projection scalar/status checks.
- `static/hello-world/src/data-export/follow-through-validation.ts`: historical endpoint/domain/metadata validation and safe cause preservation.
- `static/hello-world/src/data-export/follow-through-fixture.ts`: complete required limitations.
- `static/hello-world/src/data-export/lifecycle-export.fixture.json`: actual backend-produced populated export fixture.
- `tests/helpers/generate-export-compatibility.mjs`: reproducible local real-writer fixture generator.
- `static/hello-world/src/data-export/follow-through-validation.test.ts`: sentinel and invalid semantic fixtures.
- `static/hello-world/src/data-export/FollowThroughExport.test.tsx`: genuinely valid delayed old response, awaited suppression, duplicate/unmount protection.
- `static/hello-world/src/App.test.tsx`: actual App capability-removal/reopen while export outstanding.
- `tests/follow-through-export-service.test.mjs`: local namespace routing and unauthorized reader fixture.
- This report, three R-G02.D documents and evidence/R-G02C2 plus evidence/R-G02D source-search outputs.

## Actual verification

| Command                                                                                                                                | Result                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| node tests/helpers/generate-export-compatibility.mjs                                                                                   | 0; actual create, reviewer offer/confirm, acceptance, submission, unverified cancellation and reopen writers produce exported fixture |
| node --test tests/follow-through-export*.test.mjs tests/export-service.test.mjs tests/export-resilience.test.mjs                       | 0; 49 PASS; v2 preserved, SDK allocation naturally included                                                                           |
| npm test --prefix static/hello-world -- src/data-export/FollowThroughExport.test.tsx src/data-export/follow-through-validation.test.ts | Final 0; 9 PASS                                                                                                                       |
| npm test --prefix static/hello-world -- src/App.test.tsx -t R-G02C2                                                                    | 0; 1 PASS, 56 intentionally unselected                                                                                                |
| npm run format / npm run format:check                                                                                                  | 0 / 0                                                                                                                                 |
| npm run lint / npm run lint --prefix static/hello-world                                                                                | 0 / 0; standalone clean logs                                                                                                          |
| npm run typecheck --prefix static/hello-world                                                                                          | Final 0                                                                                                                               |
| npm run build --prefix static/hello-world                                                                                              | 0                                                                                                                                     |
| node scripts/verify-release-config.mjs                                                                                                 | 0; 8 entities,14 indexes,28 resolvers                                                                                                 |

Initial compatibility assertion failed because assignee reopen advances numeric cycle rather than
clearing it. Corrected fixture adds real reviewer offer/confirmation; reviewer cycle resets to unset
on reopen, so both endpoint directions are now proven without inventing writer behavior. Initial
TypeScript negative-test assignment error corrected via explicit malformed-object assignment. Final
logs saved under evidence/R-G02C2; earlier C.1 failed lint remains historical, unedited.

Populated fixture exercises creation/consent/submission/cancellation/reopen and reviewer confirmation;
existing lifecycle writer/public validator inspection covers reassignment/reviewer replacement/review
shapes. Exhaustive per-action frontend fixture permutations are deferred, not claimed executed.
No comprehensive suite, human accessibility, live Forge, deployment, billing or erasure operation.
F10 PARTIAL/M24-42 NOT RUN. No source changes to lifecycle writers, schema, manifest or v2.

Phase B deliverables recommend bounded built-in by-key feasibility assessment, not registry or
physical erasure implementation. No complete historical inventory proof or live storage scan.
Stop for independent review; R-G02.E/M3 not implemented.
