# M1 Scoped Implementation Plan

## Delivery principles

- Build vertical slices that include types, validation, authorization, storage, UI states, tests, and documentation.
- Add scopes only when the slice requiring them begins.
- Keep the current Forge app ID, Jira global page, Custom UI resource, resolver, and Node.js 24 runtime.
- Do not add external infrastructure, paid AI, telemetry, Teamwork Graph, Rovo, or Marketplace distribution in M1 foundation work.
- Stop before deployment or installation and request explicit authorization.

## M1.0 — Foundation readiness gate

Deliverables:

- Confirm the zero-cost behavior for Forge usage above free allowances; document who monitors usage and what prevents out-of-pocket charges.
- Review and approve the proposed Custom Entity schemas and irreversible manifest implications.
- Decide the initial record-level authorization policy.
- Create shared TypeScript domain and resolver result contracts.
- Establish dependency-free runtime validators for IDs, bounded text, enums, ISO dates, and URLs.
- Define domain error codes and pagination envelopes.

Exit criteria:

- Billing gate resolved in writing.
- Storage design approved before manifest mutation.
- No unresolved choice that would force destructive entity-schema changes.

## M1.1 — Recommended first slice: decision register

Implement one end-to-end decision workflow:

1. Add `@forge/kvs` to the backend using the existing package manager.
2. Add only `storage:app` and the `impact-decision` plus `impact-audit-event` entities to the manifest.
3. Implement `createDecision`, `listDecisions`, and `getDecision` with runtime validation and context-derived actor identity.
4. Atomically create the decision and `decision.created` audit event.
5. Build the application shell, decision list, create form, detail view, loading state, empty state, validation state, and retryable error state.
6. Add unit, resolver-boundary, storage-adapter, and frontend interaction tests.

Exit criteria:

- A user can create and retrieve a draft decision within one app installation.
- A different installation cannot access that data by construction.
- Invalid and oversized input is rejected without storage writes.
- Every created decision has an immutable audit event.
- No Jira or Confluence API scope is needed yet.

## M1.2 — Decision lifecycle and concurrency

- Add update and transition commands.
- Enforce allowed lifecycle transitions.
- Add optimistic concurrency using `expectedVersion` and conditional transactions.
- Add audit-history view and conflict/error UI.
- Test stale-update rejection and immutable archived/superseded behavior.

## M1.3 — Commitments and explicit dependencies

- Add the commitment entity and queries/commands.
- Add owner, optional due date, status, and dependencies.
- Validate referenced commitments and reject self-links, duplicates, missing records, and dependency cycles.
- Add decision-detail commitment UI with loading, empty, overdue, and error states.
- Keep impact propagation and automated change detection out of scope.

## M1.4 — External references

- Add the external-link entity.
- Support normalized Jira issue and Confluence page URLs on decisions and commitments.
- Begin with safe URL/reference storage only.
- Add Jira metadata validation as a separate sub-slice only after approving `read:jira-work`; use user-context REST access so Jira permissions remain authoritative.
- Defer Confluence metadata validation until multi-app compatibility, installation, Marketplace model, and `read:page:confluence` are explicitly approved.

## M1.5 — Product hardening

- Accessibility and keyboard review.
- Pagination and query-limit tests.
- Error-message and logging review for data leakage.
- Tenant-isolation and authorization test matrix.
- Dependency audit and Marketplace readiness gap update.
- Development deployment and live smoke test only after explicit authorization.

## Explicitly deferred

- Impact scoring or dependency propagation.
- Automated Jira/Confluence change detection.
- Resolution and acknowledgement workflows.
- Scheduled processing, notifications, and event triggers.
- Teamwork Graph, Rovo MCP, Rovo Agents, Forge LLMs, and external AI.
- Marketplace distribution, licensing, or billing activation.

## Decision gates and unresolved questions

1. What should happen when Forge free usage is exhausted: hard-stop, admin-visible warning, or another platform-supported zero-cost control?
2. Who may edit a decision: creator only, named owner, all site users, or users satisfying a Jira project permission?
3. Are decisions site-wide or associated with a Jira project? This changes indexes and authorization.
4. Must commitment dependencies cross decisions, or remain within one decision for M1?
5. Is a stored Confluence URL sufficient for M1, or is live title/permission validation mandatory?
6. What retention rule applies to audit events and archived decisions?
