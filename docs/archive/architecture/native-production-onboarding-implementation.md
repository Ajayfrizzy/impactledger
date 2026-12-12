# Native production onboarding — proposed implementation patch

Status: implemented against the supplied source snapshot; simulated integration verified; disabled by default. This is not release approval or hosted acceptance.

## Trust and state transitions

The previously accepted clean production baseline is a release assumption, not exhaustive historical proof. The compiled native policy binds the release, production environment, version, lifecycle and resolver module keys, reviewed evidence digests, validity and operation/resource limits. The existing exact-installation path remains unchanged outside the explicitly enabled native production mode. Both server and presentation switches remain disabled.

The installation handler creates a positive, installation-bound eligibility receipt in the existing admission-control entity, only after trusted runtime and installation-event checks and absence of known bootstrap records. No browser resolver can create this receipt. Duplicate events cannot reset it. No product writer is admitted before publication and activation. An absent record alone never grants eligibility.

The first verified current Jira global administrator claims the receipt by conditional transaction. PREPARING permits only that administrator to resume deterministic creation of the CLOSED control and two idle leases using fail-if-exists and exact readback. A conditional transaction publishes BOUND only if the three expected records exist. Ambiguous outcomes require readback, not blind replacement. The controller uses the immutable receipt-derived configuration and existing maintenance, primitive verification, consistency initialization, fencing and resource controls. The administrator advances setup in bounded invocations. JUDGING enables ordinary authenticated actors through existing domain authorization; this removal of the compiled ordinary actor list is an explicit security decision requiring review. Explicit administrative closure is terminal for that receipt. Established missing/corrupt state fails closed; it is not automatically recreated.

The first claim requires an explicit acknowledgement of the installation-wide visibility disclosure;
the receipt records its version, the authenticated operator and claim time. ImpactLedger-authored
records follow the existing installation-wide collaboration policy. Provider-protected Jira and
Graph information remains subject to current-user authorization, and mutation rules are unchanged.

PREPARING admits at most 16 durable bootstrap attempts. Each attempt reserves its count by a
conditional receipt update and exact readback before creating bootstrap records; an uncertain or
exhausted reservation cannot be reset. Completion after exhaustion requires reviewed recovery.
Status, lifecycle and the initial receipt read are not covered by this allowance: the application
cannot meter the read needed to find its meter. Forge invocation and storage limits remain separate
platform safeguards, not a lifetime spending guarantee. Established operations and closure retain
their existing controller limits and reserved closure allowance. There is no automatic polling.

## Review and verification required

- Verify actual installed-event payload, trusted backend runtime/module/version, principal handling, current-user permission response, and SDK conditional and readback semantics on the locked Forge packages and approved environment. A missing lifecycle receipt or unavailable winning administrator may require controlled recovery; no automatic re-enrollment or takeover is implemented.
- Review domain authorization for ordinary actors, including cross-tenant/project access and provider permission checks. Confirm legacy staging and development regressions against the complete suite.
- Review the additional receipt/status/bootstrap reads against abuse controls and resource telemetry; they are not yet included in a complete aggregate resource accounting proof. Retain existing bounded operation limits and closure headroom. No guaranteed billing ceiling is claimed.
- Review finite validity (existing maximum 31-day policy), actual judging dates, upgrades, version binding, migration, restore handling and the new lifecycle trigger's deployment impact. Arbitrary restoration or complete loss of all installation-local state cannot be detected independently; the approved platform storage-integrity trust assumption remains necessary.
- Format, lint, typecheck, build and test on the supported Node 24 runtime with real dependencies. Update release tooling to validate the native policy, trigger and presentation flag; regenerate the ordinary release stamp with existing tooling after final edits. Never enable using invented production identifiers or review digests.
- Complete dependency disposition, diagnostic review, nine-screen functional acceptance, hosted observations and separate rollout approvals. F10 remains PARTIAL; M24-42 and maximum-scale hosted observations remain NOT RUN; unrestricted production remains BLOCKED.

The sandbox only had Node 22 and SDK-shaped adapters, not installed Forge dependencies. The patch does not include these adapters. No hosted mutation, deployment, distribution, or change to the owner's repository was performed.
