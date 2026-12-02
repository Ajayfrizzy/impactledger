# E-G01 commitment-aware deletion inventory checkpoints

Date: 2026-11-17. **A documentation only is authorized. B/C below are proposals, not authorization.**
Normative owner direction is D1–D5 in the
[architecture amendment](../architecture/E-G01A-commitment-deletion-inventory.md).
The [M2.4 plan](./M2.4-implementation-plan.md) and its unresolved gates remain in force.

| Checkpoint | Proposed work / prerequisites                                                                                                                                                                                                                                                                     | Acceptance and stop                                                                                                                                                                                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E-G01.A    | Read M1.8/current contracts and actual planner/SDK-facing adapters; document D1–D5, bounded internal contract, policy register and scenarios                                                                                                                                                      | Documentation format/link/scope/whitespace passes; all executable files unchanged. Stop for independent architecture/policy review. This is not E-G01 closure                                                                                                                                                                  |
| E-G01.B    | Requires explicit separate owner authorization and independent acceptance of exact methods/result/privacy/budget/preconditions. Extend existing internal planner and add narrow internal candidate-read adapter using existing indexes; preserve five legacy categories and all public interfaces | Implement approved bounded observation and tests only; zero writes/Jira/resolver/schema/scope changes. Assert 14-call maximum, 12 single pages, 3 child participant pages, 600 raw rows, 256 KiB output, fail-closed results. If limits, raw-shape handling or supported APIs cannot fit, stop and report rather than redesign |
| E-G01.C    | Requires independently reviewed B and separate authorization. Integrated fixture/failure/compatibility verification; assess M24-46 and remaining policy/platform limitations                                                                                                                      | Record actual counts and exact source/tree; legacy B/C/D/E regressions retained, audits/F10 and ADR gates visible. Stop for independent review. No deployment, publication, erasure, complete inventory claim or activation unless separately authorized                                                                       |

## Implementation boundaries requiring review before B

The proposal extends the same createLifecyclePlanner/planDecisionDeletion path with an injected
commitmentInventory adapter, not a new public planner. Trusted installation-admin authorization
precedes storage. A valid requested deletion freeze is required for the extended plan; parent is
read again at the end. Existing legacy six-call behavior is the baseline; the proposed extended
planner's ceiling is separately **14**, without raising any existing resolver/mutation/evidence bound.

The adapter observes raw candidates through four decision-level queries and up to three per-child
participant pages. It does not change public committed-only query filtering. Raw missing-index-field
reservations are not discoverable by this design; direct-key probes, complete reconciliation,
inbound inventory, registry writers and schema/index additions are excluded pending separate design.
No automatic continuation/fill loop, account lookup, provider hydration or repair. All runtime
activation and cost controls remain ADR-09/E-G02 work, outside this corrective scope.

B must measure worst-case query page/memory and projection size, not only count API calls. The
proposed maximum new page values alone can reach 10,000 KiB at limit50 under valid record caps;
actual malformed storage/platform overhead is not bounded by the application output cap. If maximum
fixtures cannot run within the existing runtime/memory constraints, report a design blocker and
request reviewed budget reduction before implementation acceptance. Do not change runtime/manifest.

## Verification gates

The [M24-46 extension](../testing/M2.4-test-matrix.md#e-g01a-proposed-m24-46-verification-extension)
contains exact proposed B/C scenarios. They are **NOT RUN** and do not renumber/replace M24-01–53.
B should add focused SDK-faithful adapter/planner tests; C should add integrated cases preserving
existing suites. A adds no executable tests. Keep E4's current characterization evidence until an
explicitly reviewed B/C change replaces its omission assertion with positive coverage evidence;
never delete that evidence simply to get green checks.

For authorized B/C implementation, run root format/check/lint/all backend tests, frontend lint/
typecheck/tests/build, strict release/manifest checks, Forge lint from app root, root/frontend full
and production audits, whitespace, exact diff and privacy/budget checks. Record failing audits as
failures; no dependency remediation, schema or source-policy exception is implied. Tests must model
real post-limit filtering and original cursors rather than stronger fake completeness guarantees.

Stop for any unsupported API or need for a new index/entity, new scope/admin proof, altered lifecycle/
receipt/consent policy, output authority change, larger budget, destructive cleanup or retention
period. Propose change control; do not implement it speculatively. Missing raw enumeration is an
explicit completeness limitation, not authority for a workaround.

## Policy and acceptance decisions

Owner-approved D1–D5 do not decide RP-04/05/08–14. Before an erasure or activation milestone, owner/
privacy/legal/security must disposition retention duration, lawful holds, account erasure, immutable
receipt/replay implications, unavailable-manager recovery, installation support process and trusted
completeness mechanisms. Record who accepts each risk and the evidence required. No fixed period,
absence proof or deletion permission is selected here.

E-G01.B/C may establish a useful **bounded non-destructive observation**, including categories now
omitted by the legacy planner. That can address the category-awareness portion of E-G01/M24-46,
but cannot alone satisfy raw/inbound/global completeness or close ADR-07/08. If M24-46 requires
complete raw inventory, its disposition must stay PARTIAL/BLOCKED, not be weakened to make this
proposal pass. M2.4E partial closure, E-G02, five high findings, F10 PARTIAL and ADR-05/07/08/09/10
remain independent gates. Git publication/promotion and all Forge/Jira/billing operations require
separate authorization. Stop at the end of each checkpoint for review.
