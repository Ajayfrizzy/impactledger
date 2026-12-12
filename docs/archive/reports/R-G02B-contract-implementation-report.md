# R-G02.B scoped contract implementation report

2026-11-28. Baseline commit/tree verified as owner supplied; develop retained. Existing research,
harness and evidence preserved. No server started. Production BLOCKED; all unresolved gates retained.

Changed files:

- `docs/architecture/R-G02A-portability-and-data-lifecycle.md`: explicit correction that v2 access
  checks occur before/after collection, not every page.
- [Final contract and approved decisions](../architecture/R-G02B-follow-through-export-contract.md):
  protocol, projections, 18-operation/203-row allocation, consistency and exact proposed C scope.
- `src/follow-through-export/contract.mjs`: pure request/auth/projection/drift/UTF-8 contract helpers;
  not imported by production services, no collector or resolver wiring.
- `tests/follow-through-export-contract.test.mjs`: focused executable contract fixtures.
- This report.

Owner approval covers contract/schema identifier, bounded authored export, exclusions, manager access
and planned resolver addition. It does not close privacy/legal/platform/security gates or approve C.
Current runtime resolver inventory remains 27; the approved target is 28 when C registers the
protected resolver. No ineffective stub or placeholder download was introduced.

## Executed verification

| Command                                                                                                                  | Actual result                                                                              |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| git rev-parse HEAD HEAD^{tree}; git status --short --branch                                                              | Approved commit/tree; develop with pre-existing untracked work                             |
| npm run format                                                                                                           | Exit 0; initial maintained files formatted                                                 |
| node --test tests/follow-through-export-contract.test.mjs tests/export-service.test.mjs tests/export-resilience.test.mjs | Exit 0; 40 tests passed                                                                    |
| npm run format:check                                                                                                     | Exit 0 before final report; repeated at handoff                                            |
| npm run lint                                                                                                             | Initial exit 1: missing explicit Buffer import in new test; corrected and rerun at handoff |
| git diff --check                                                                                                         | Exit 0; tracked production unchanged                                                       |

Helpers exercise owner/creator denial, deletion-review read eligibility, malformed/reserved and
cross-parent exclusions, observation drift and UTF-8 envelope measurement. Existing v2 tests pass;
its source and golden fixture remain byte-identical to approved Git baseline. These helpers do not
prove a complete export service. Full actor/installation integration, positive committed fixtures,
consent-history collection, page/cursor instrumentation, truncation and production admission wiring
are C acceptance requirements, not falsely marked executed here. Existing v2 tests provide current
export integration regressions only. No externally callable new surface exists in B.

No build/typecheck/full regression/audit/Forge commands run for these isolated contract helpers;
no dependencies, manifest, entity/index, scope, writes, Jira calls, activation or expenditure.
Stop here for independent review before C.
