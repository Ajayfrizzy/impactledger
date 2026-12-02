# R-G02.C implementation report

Local implementation only, 2026-11-28. Approved develop HEAD/tree verified earlier in this session:
`1f509e291f12a341d67b5fc0317059399a91ea3e` /
`146a8d03ea69b1fb9e6638e598f081fa09043fcc`. Existing checkpoint/harness artifacts preserved.
No deployment/publication/activation or R-G02.D authorized or performed.

## Implementation and inventory

Changed/created implementation files:

- `src/follow-through-export/contract.mjs`: semantic deep comparison, no insertion-order drift.
- `src/follow-through-export/repository.mjs`: dedicated one-operation SDK page adapters, raw counts.
- `src/follow-through-export/service.mjs`: bounded collector, initial and final manager checks,
  direct child/participant revalidation, explicit parent projection, sanitized public projectors,
  complete:false metadata and whole-record UTF-8 truncation.
- `src/admission/registry.mjs`: dedicated authored-export/service classification.
- `src/index.js`: protected 28th resolver exportDecisionFollowThrough.
- `src/decisions/service.mjs`: additive backend canExportFollowThrough capability.
- `scripts/verify-release-config.mjs`: approved resolver inventory addition.
- `static/hello-world/src/decisions/types.ts`: additive optional capability for old fixture compatibility.
- `static/hello-world/src/App.tsx`: capability-gated separate export surface.
- `static/hello-world/src/data-export/FollowThroughExport.tsx`: types, typed bridge request and
  separate interface; keyed selection, request invalidation, synchronous busy guard, accessible
  status/focus, preparation/download retries and URL cleanup.
- `tests/follow-through-export-service.test.mjs`: collector security/shape/drift/positive fixtures.
- `static/hello-world/src/data-export/FollowThroughExport.test.tsx`: retry/stale selection fixtures.

Documentation: this report, R-G02.A register addendum, evidence directory below. B contract remains
historical; C refinements put final parent authorization after child/participant checks and use
semantic comparisons. No manifest/schema/index/package/lockfile changes. Eight entities/fourteen
indexes retained. Existing v2 source, component and golden fixture unchanged.

## Resource and consistency evidence

Designed maximum remains 18 SDK operations: 7 getMany queries (203 raw rows maximum), 11 direct
record instances (two parent, six child and three participant gets). No slot recycling. Dedicated
page wrappers each issue one SDK getMany; inherited direct methods issue one SDK get. Page ledger
rejects negative/noninteger/mismatching counts, invalid hasMore and over-limit pages. Candidate rows
are counted before projection; protected counts never leave collector. No cursors exported or
followed. Zero code paths call Jira/write/transactions. Empty fixture actually executes three
repository operations (two direct reads and one query); positive single-child fixture exercises
committed content/participant/audit projections. Maximum-volume SDK instrumentation remains an
unexecuted test, not an observed 18-operation measurement.

512 KiB includes envelope and recomputed metadata; oversized Unicode decision test returns
EXPORT_TOO_LARGE. Complete:false and bounded participant/history disclosures always retained.
No global completeness, complete role/consent history, receipt outcomes or evidence-reference
portability. Child/participant comparisons cover public committed content and identities. Mandatory
final parent read follows all child checks; access loss returns FORBIDDEN, absence NOT_FOUND,
other drift EXPORT_CHANGED. Separate reads remain non-atomic despite revalidation.

## Verification and remaining review work

Saved existing execution output under `docs/reports/evidence/R-G02C/`:

| Command                                                                                                          | Actual result                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| npm run format                                                                                                   | Exit 0                                                                       |
| node --test tests/follow-through-export*.test.mjs tests/export-service.test.mjs tests/export-resilience.test.mjs | Exit 0; 47 tests PASS                                                        |
| npm test --prefix static/hello-world -- src/data-export/FollowThroughExport.test.tsx                             | Exit 0; 2 tests PASS                                                         |
| npm run typecheck --prefix static/hello-world                                                                    | Exit 0 after correcting bridge response narrowing                            |
| npm run build --prefix static/hello-world                                                                        | Exit 0; verified two relative assets                                         |
| node scripts/verify-release-config.mjs                                                                           | Exit 0; 8 entities, 14 indexes, 28 resolvers                                 |
| npm run lint                                                                                                     | Exit 0 before final documentation; repeated at handoff                       |
| npm run lint --prefix static/hello-world                                                                         | Initially 0 errors/1 fast-refresh warning; removed exported helper and rerun |

Not executed: maximum-volume actual SDK accounting, all cross-tenant/admission integration cases,
full positive history/cycle combinations, race fault injection for every sampled participant/child,
all truncation ordering/dependent removal cases, full frontend success/download failure/loading
matrix, comprehensive historical regression, audits, human accessibility and live Forge verification.
Current focused fixtures do not substitute for these remaining acceptance tests. No blanket claim
that the complete requested critical verification matrix passed. Independent review must address
these gaps before publication or progression. No remote test or financial assurance implied.

Proposed D: separately authorized inventory feasibility/writer/backfill proof and outstanding policy
decisions, only after C review and critical verification gaps are closed. No raw discovery, erasure,
cleanup, retention timer, takeover or OBSERVE mode added. F10 PARTIAL/M24-42 NOT RUN and unresolved
security/privacy/platform/zero-spend gates remain unchanged. Production BLOCKED.
