# M1 Test Strategy

## Objectives

The test suite must prove domain correctness, authorization, tenant boundaries, storage behavior, resolver contracts, accessible UI states, and deployable Forge packaging. Local unit success is not a substitute for a development-site smoke test.

## Test layers

### Domain unit tests

- Decision lifecycle transition table, including every rejected transition.
- Commitment dependency validation: missing references, self-reference, duplicates, and cycles.
- Text, enum, ID, URL, and ISO date validators, including boundary lengths and unknown fields.
- Audit-diff creation and redaction of sensitive/internal fields.
- Pagination limit normalization and cursor validation.

### Authorization tests

Use explicit actor/record fixtures for creator, decision owner, commitment owner, unrelated authenticated user, and unauthenticated/missing-context cases.

- Prove read and write policy for each resolver.
- Prove client-supplied actor or tenant fields cannot impersonate the caller.
- Prove unauthorized mutations perform no storage or audit write.
- For product-link validation, mock `.asUser()`/Bridge responses for allowed, forbidden, missing, and app-access-blocked resources.

### Storage adapter tests

Keep Forge KVS behind a narrow adapter and test it with an in-memory fake plus contract fixtures.

- Entity serialization/deserialization.
- Query index selection, ordering, cursor propagation, and bounded page size.
- Atomic aggregate plus audit-event transaction.
- Conditional-version conflict behavior.
- No hard deletion of decisions or audit events.
- Installation context never comes from payload data.

### Resolver contract tests

- Valid command/query response shapes.
- Stable error codes for validation, unauthorized, forbidden, not found, conflict, rate limited, and internal failure.
- Unknown payload fields rejected.
- Internal exceptions and stack traces not exposed.
- Backend-generated IDs, timestamps, and actor IDs.

### Frontend tests

For every primary view test:

- loading state;
- empty state;
- populated state;
- field validation;
- resolver failure with visible recovery action;
- authorization-disabled controls;
- stale-version conflict messaging;
- keyboard navigation and accessible names;
- successful create/update flow without duplicate submission.

Continue testing Vite's generated `index.html` for relative Forge asset references.

### Manifest and packaging checks

- Assert the original app ID, Jira global page, resolver, resource path, and Node.js 24 runtime remain present.
- Assert scopes equal the approved minimum for the current slice.
- Run `forge lint` after each manifest change.
- Run clean `npm ci` for both package boundaries after dependency changes.
- Run root/frontend lint, typecheck, tests, production build, and audits.

### Development-site smoke tests

After explicit deployment authorization:

1. Verify the app shell renders in Jira.
2. Verify a decision can be created and appears after a full reload.
3. Verify audit history identifies the current user and correct action.
4. Verify validation and resolver failures are visible rather than blank.
5. Verify data does not appear on a separate test installation when such a site is available.
6. Check Forge logs for errors and ensure record bodies or tokens are not logged.
7. Record deployed version, environment, site, browser result, and exact scopes.

## Quality gates

- No skipped or focused tests in a checkpoint.
- No unreviewed scope or egress increase.
- No unresolved critical vulnerability; high findings require recorded reachability and remediation decisions.
- No deployment when the billing gate or storage schema review is unresolved.
- No M1 completion until persistence, authorization, audit history, loading/empty/error states, and live development verification all pass.
