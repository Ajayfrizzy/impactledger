# R-G00 consolidated release-gate closure architecture

## Authority and baseline

Documentation proposal only, 2026-11-19 (Africa/Lagos). Baseline commit
`aa67a9fe49efb5acd4f548a1b1a32d6e82adbb0e`, tree
`1f9c96170746fd6ba59eb1e799db0f4ea5f29aee`. No new gate PASS or release approval.
See the [decision matrix](../reports/R-G00-evidence-and-decision-matrix.md) and
[checkpoint plan](../plans/R-G00-release-gate-closure-plan.md).

Preserve Custom UI React/TypeScript/Vite, Forge app identity, Node runtime, all 27 resolver
contracts, eight entities/fourteen indexes, commitment attribute counts 25/12/13/14,
B01 actual-key claims and private ownership markers, positive atomic finalization guards,
consent cycles, parent deletion freeze and historical replay authorization. Export v2 is unchanged.
Production admission is BLOCKED; local-test ACTIVE is not deployable activation evidence.
OBSERVE is absent. No source or authoritative policy changes are approved by this proposal.

## Security remediation design

The five current high package findings trace to one advisory, not five distinct exploits:
[GHSA-c8x8-7fp4-3x9w](https://github.com/ProseMirror/prosemirror-view/security/advisories/GHSA-c8x8-7fp4-3x9w).
The upstream advisory identifies paste-handler XSS below prosemirror-view 1.42.3 and a patch
in 1.42.3. Lockfile contains 1.41.5. Candidate: resolve a patched transitive version through
compatible upstream ranges, subject to a separate approved dependency checkpoint and clean-install
lockfile review. Do not assume ranges permit it until verified. Prefer a supported bridge/Atlaskit
release incorporating the fix if transitive ranges prevent resolution. No override is selected.
The registry's suggested bridge 5.8.0 is a major downgrade from installed 7.2.1, not a proven
compatible remediation; reject automatic audit fix/force. Check bridge API compatibility, ADF
schema identity, duplicate editor versions, peer dependencies, bundle size and runtime behavior.

Reachability requires a ProseMirror editor receiving attacker-controlled pasted HTML. Mere presence
in bridge's dependency graph does not prove an executing editor in ImpactLedger. Review application
imports, Vite chunks/source maps and bridge internals before making an exploitability disposition;
no claim of unreachable or accepted risk is made. Test malicious paste in a local isolated fixture,
text escaping, existing rich-text behavior, all bridge resolvers, export snapshots and UI focus.
Acceptance requires all graph findings resolved or independently documented risk disposition;
absence from an updated registry feed alone is not remediation of historical findings.

## Accessibility evidence design

F10 remains PARTIAL and M24-42 NOT RUN. Historical automated checks cover logical DOM order,
focusable names, status/alert/note semantics and recovery controls; no physical keyboard or actual
screen-reader evidence exists. Use a local browser build with explicit local mocks, never activate
production to run these procedures. Record OS/browser/AT versions, viewport, zoom, build SHA,
steps, expected/actual output, screenshots or transcript and independent tester sign-off.

| Procedure | Reproducible steps and required result |
| --- | --- |
| Keyboard | Unplug/ignore mouse; Tab/Shift-Tab all register, detail, commitment, participant, evidence, export and pagination controls; Enter/Space operates each; visible focus, no traps or duplicate submit |
| Focus | Open then close each panel/dialog; focus starts meaningfully, follows reading order, returns to invoking control; validation moves to useful error/summary without losing edits |
| Dialog | Traverse forward/backward, press Escape, cancel and confirm separately; advertised modal behavior enforced and background not accidentally operable; restoration survives async completion |
| Screen reader | NVDA/Firefox or VoiceOver/Safari: inspect names/roles/states, headings and form errors; loading/status announcements audible once, failure alerts intelligible, disabled reasons discoverable |
| Async | Delay/reject reads, change decision/assignee/view, then release response; stale results never announced/rendered; explicit retry usable with keyboard and no automatic duplicate work |
| Responsive | At 320 CSS px and 200%/400% zoom, verify reflow, readable labels/errors, no clipped actions, navigation and dialogs remain operable |
| Contrast | Measure text/background and focus/control states, including hover, error and disabled context; document WCAG 2.2 AA applicable thresholds (4.5:1 normal text, 3:1 large text/non-text controls) and failures |
| Embedded | Separately authorized eligible Forge/Jira iframe: repeat keyboard, AT announcements, focus escape/restoration, bridge dialogs/downloads and viewport tests; no local substitute for host behavior |

Automated JSDOM checks supplement these procedures. Manual completion requires real evidence;
embedded testing additionally depends on financial/platform clearance and separate live authorization.

## Portability and lifecycle alternatives

Propose a separately versioned export, never an extension that changes v2 output. Categories:
commitment content/status/disposition/versions; participant roles and current/historical consent cycles;
assignment offers/confirmations/withdrawals/revocations/replacements; completion submissions/reviews,
ordinary cancellation versus unverified closure; privacy-safe audit chronology; authorized receipt
outcomes where historically permissible; evidence references only as currently authorized, with
403/404 indistinguishability. Exclude creation tokens, private ownership identity, internal keys,
unauthorized account/link identifiers and raw Jira content. Define schema/version, omissions,
observed-only completeness, bounded pages/bytes, continuation consistency and download authorization.
Current disclosure must continue to explain that v2 excludes follow-through data and is not its backup.

Alternative A: bounded user export using current parent/participant/audit indexes; lowest change,
but cannot promise global/raw completeness or stable snapshots across concurrent changes.
Alternative B: separately approved snapshot/stream protocol with exact authorization, cursor/version
binding and explicit truncation; additional indexes or storage may be required after measured query
planning. Do not silently add an entity, index, scope, worker or service.

Current deletion planning has five legacy and four commitment categories, at most 14 reads,
600 raw rows, three child samples, 256 KiB output. It is not raw unindexed reservation enumeration
or complete inbound-reference discovery. Preserve non-destructive `safeToDelete: false`.
A future creation-time registry could improve prospective inventory but requires approved schema,
atomic writer coverage and migration/backfill proof; cannot retrospectively discover unknown keys.
A supported provider inventory/export is another candidate, subject to actual CES coverage evidence.
Key guessing, query fill loops and trusting a bounded empty page are rejected completeness proofs.
Any inbound index must cover every writer and historical backfill before a negative result is trusted.

Privacy/owner approval must separately define retention categories and duration, legal holds,
subject-access/erasure rules, durable audit minimization, trusted administrator proof, recovery when
managers disappear and conflict handling. No retention duration, takeover, reservation expiry,
physical erasure or automatic cleanup selected. Destroying receipts/markers may break historical
idempotency and collision safety; any erasure design must prove non-resurrection and race behavior
under deletion freeze, retries and delayed providers before approval. Retained reservations may
remain indefinitely, with explicit storage/cost consequences.

## Platform and financial assurance

Official evidence reviewed 2026-11-19:
[Forge pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/),
[platform limits](https://developer.atlassian.com/platform/forge/platform-quotas-and-limits/),
[usage metrics](https://developer.atlassian.com/platform/forge/monitor-usage-metrics/),
[CES transactions](https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/).
Pricing describes monthly per-app allowances and overages; limits protect reliability, not a
zero-dollar ceiling. Current pricing conditionally exempts the first five associated sandboxes;
development/staging environment names alone do not establish that exemption. Its application to
this exact app, site, installation, traffic and billing period is unverified. Published conditions
can change; capture current terms again before any activation review.

Jira/Confluence seat subscriptions and sandbox entitlements are customer product costs. Forge
Developer Space consumption is a separate developer liability. Product pay-as-you-go meters
(including customer Rovo credits where used) are separate again; ImpactLedger adds no such feature.
Free allowances are not prepaid safety guarantees. Admission still consumes invocation/platform
resources, cannot cancel already submitted atomic operations, and cannot constrain older installed
versions, other apps, residual storage or provider billing. No verified hard zero-dollar cap exists.

Owner read-only collection checklist, requiring separate Console access authorization: record
app ID, Space and payer, dated billing terms/period/currency, all app versions/installations/sites/
environments, existing balances and pending usage, each meter and remaining allowance, sandbox
association/order/eligibility, stored data and logs, old-version traffic, permissions to inspect,
and provider-written exemption coverage including residual/in-flight work. Redact credentials,
payment data and customer records. Obtain independent platform/financial review and an evidence
expiry/revalidation decision. Do not add payment methods, purchase/create sandboxes, change plans,
install/deploy, invoke endpoints, or incur charges to test the claim.

Release is not currently demonstrably achievable under absolute zero-out-of-pocket constraints.
If provider evidence cannot establish no-charge coverage, activation/platform verification stays
BLOCKED. Safe alternative: retain non-deployment and local documentation/test artifacts; do not
weaken the financial policy or treat simulated platform checks as release closure.
