# M1 Product Foundation Architecture

## Goals and boundaries

M1 establishes a secure, testable system for structured decisions, commitments, explicit dependencies, external Jira/Confluence references, and immutable audit history. It retains the existing Jira global-page Custom UI and Forge-hosted backend.

The impact engine, automated change detection, resolution workflow, notifications, Teamwork Graph, Rovo, MCP, agents, and AI-generated content are outside the initial M1 implementation. The domain model should allow those capabilities later without implementing them now.

## System shape

```text
Jira global page
  └─ React + TypeScript + Vite Custom UI
       ├─ accessible application shell and feature views
       ├─ typed resolver client
       └─ explicit loading, empty, success, and error states
            │ Forge Bridge invoke
            ▼
Forge resolver boundary
  ├─ authenticate from trusted Forge context
  ├─ authorize operation against record policy
  ├─ validate and normalize untrusted input
  ├─ execute domain command/query
  └─ map internal errors to stable response codes
            │ @forge/kvs (backend only)
            ▼
Forge Custom Entity Store
  ├─ decisions
  ├─ commitments
  ├─ external links
  └─ append-only audit events
```

There is no external backend, database, telemetry service, or egress. This keeps data on Atlassian infrastructure and minimizes cost and operational surface.

## Typed domain contracts

These are target contracts for a shared TypeScript domain module. Runtime validation is still mandatory because TypeScript types do not validate resolver payloads.

```ts
type DecisionId = string;
type CommitmentId = string;
type ExternalLinkId = string;
type AccountId = string;
type ISODate = string; // YYYY-MM-DD
type ISODateTime = string; // RFC 3339 UTC

type DecisionStatus =
  | 'draft'
  | 'proposed'
  | 'accepted'
  | 'superseded'
  | 'archived';

interface DecisionRecord {
  id: DecisionId;
  title: string;
  context: string;
  decision: string;
  rationale: string;
  status: DecisionStatus;
  ownerAccountId: AccountId;
  createdByAccountId: AccountId;
  supersedesDecisionId?: DecisionId;
  reviewDate?: ISODate;
  version: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

type CommitmentStatus = 'open' | 'at-risk' | 'fulfilled' | 'cancelled';

interface Commitment {
  id: CommitmentId;
  decisionId: DecisionId;
  title: string;
  description: string;
  ownerAccountId: AccountId;
  dueDate?: ISODate;
  status: CommitmentStatus;
  dependencyIds: CommitmentId[];
  version: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

type LinkTarget = 'jira-issue' | 'confluence-page';
type LinkedAggregate = 'decision' | 'commitment';

interface ExternalLink {
  id: ExternalLinkId;
  aggregateType: LinkedAggregate;
  aggregateId: string;
  targetType: LinkTarget;
  resourceId: string;
  resourceKey?: string;
  canonicalUrl: string;
  displayTitle?: string;
  createdByAccountId: AccountId;
  createdAt: ISODateTime;
}

type AuditAction =
  | 'decision.created'
  | 'decision.updated'
  | 'decision.transitioned'
  | 'commitment.created'
  | 'commitment.updated'
  | 'link.created'
  | 'link.removed';

interface AuditEvent {
  id: string;
  aggregateType: LinkedAggregate;
  aggregateId: string;
  action: AuditAction;
  actorAccountId: AccountId;
  occurredAt: ISODateTime;
  aggregateVersion: number;
  changes: Record<string, { from: unknown; to: unknown }>;
}
```

IDs must be generated on the backend. Timestamps must be generated on the backend. Account IDs must come from trusted Forge invocation context, never from client payloads.

## Lifecycle rules

Allowed decision transitions:

```text
draft → proposed → accepted → superseded
  │         │          └────────→ archived
  │         └───────────────────→ archived
  └─────────────────────────────→ archived
```

- An accepted decision is not edited silently; material change creates a new version or successor decision.
- `superseded` requires `supersedesDecisionId` on the successor and an auditable transition on the prior decision.
- Archived records remain readable and are not physically deleted in M1.
- Commitment dependencies must reference existing commitments in the same installation, cannot reference themselves, cannot contain duplicates, and must remain acyclic. Cycle detection occurs before persistence.
- Fulfilling or cancelling a commitment does not automatically change dependent commitments in M1.

## Storage design

Use Forge Custom Entity Store through the current `@forge/kvs` API. It provides structured attributes and query indexes and requires the `storage:app` scope. Forge storage is already isolated per app installation, so client-supplied tenant identifiers must not be accepted or used to select storage.

Four entities are proposed, leaving room under the platform limit of 20:

### `impact-decision`

Attributes: `title`, `context`, `decision`, `rationale`, `status`, `ownerAccountId`, `createdById`, `supersedesId`, `reviewDate`, `version`, `createdAt`, `updatedAt`.

Indexes:

- `by-status-updated`: partition `status`, range `updatedAt`
- `by-owner-updated`: partition `ownerAccountId`, range `updatedAt`
- `updatedAt` for the default recent-decisions view

### `impact-commitment`

Attributes: `decisionId`, `title`, `description`, `ownerAccountId`, `dueDate`, `status`, `dependencyIds` (`any`), `version`, `createdAt`, `updatedAt`.

Indexes:

- `by-decision-due`: partition `decisionId`, range `dueDate`
- `by-owner-due`: partition `ownerAccountId`, range `dueDate`
- `by-status-due`: partition `status`, range `dueDate`

### `impact-link`

Attributes: `aggregateType`, `aggregateId`, `targetType`, `resourceId`, `resourceKey`, `canonicalUrl`, `displayTitle`, `createdById`, `createdAt`.

Indexes:

- `by-aggregate-created`: partition `aggregateType`, `aggregateId`, range `createdAt`
- `by-target-resource`: partition `targetType`, `resourceId`, range `createdAt`

### `impact-audit-event`

Attributes: `aggregateType`, `aggregateId`, `action`, `actorAccountId`, `occurredAt`, `aggregateVersion`, `changes` (`any`).

Indexes:

- `by-aggregate-time`: partition `aggregateType`, `aggregateId`, range `occurredAt`
- `by-actor-time`: partition `actorAccountId`, range `occurredAt`

Custom Entity Store transactions should atomically write each aggregate mutation and its audit event, with conditional version checks for optimistic concurrency. Events are append-only. Because deployed entity attributes cannot currently be deleted, schemas and query patterns must be validated in development before any production deployment.

Official references: [custom entity definitions](https://developer.atlassian.com/platform/forge/storage-reference/entities-manifest/), [Custom Entity Store API](https://developer.atlassian.com/platform/forge/storage-reference/entities-api/), [transactions](https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/), and [limits](https://developer.atlassian.com/platform/forge/limits-kvs-ce/).

## Resolver boundaries

Use narrow resolvers instead of one generic CRUD endpoint.

Queries:

- `listDecisions({ status?, ownerAccountId?, cursor?, limit? })`
- `getDecision({ decisionId })`
- `listCommitments({ decisionId, cursor?, limit? })`
- `getAuditHistory({ aggregateType, aggregateId, cursor?, limit? })`

Commands:

- `createDecision(input)`
- `updateDecision({ decisionId, expectedVersion, patch })`
- `transitionDecision({ decisionId, expectedVersion, status, successorId? })`
- `createCommitment(input)`
- `updateCommitment({ commitmentId, expectedVersion, patch })`
- `createExternalLink(input)`
- `removeExternalLink({ linkId })`

Every boundary must:

1. derive the actor from Forge context;
2. reject unknown fields and malformed IDs, dates, enums, URLs, and oversized text;
3. perform record-level authorization before reads and writes;
4. return stable typed results such as `{ ok: true, data }` or `{ ok: false, error: { code, message, fieldErrors? } }`;
5. avoid returning stack traces or internal storage details;
6. emit the audit event in the same transaction as a successful mutation.

## Authorization and isolation

- Forge installation-scoped storage provides the tenant boundary. No resolver accepts `tenantId`, `cloudId`, or installation ID as an authorization selector.
- Resolver context `accountId` is the trusted actor identity. Payload account IDs are data only and cannot impersonate the caller.
- Initial policy: authenticated app users may list and read records; record creators and decision owners may edit their decisions; commitment owners may update their commitment status; decision owners may manage commitments and links belonging to their decision.
- Product links are validated with user-context product REST calls where enabled, so Jira/Confluence enforce the current user's product permissions.
- Administrative override is deferred until a concrete permission API and policy are selected and tested.
- Logs contain event IDs and error codes, not decision bodies, tokens, or raw resolver payloads.

## External links and scopes

Scopes must be introduced only with their feature slice:

| Capability | Candidate scope | M1 decision |
| --- | --- | --- |
| Forge Custom Entity Store | `storage:app` | Required for the first persistence slice |
| Jira issue metadata validation | `read:jira-work` (classic, officially recommended where available) | Add only with Jira-link validation |
| Confluence page metadata validation | `read:page:confluence` | Defer; initial M1 stores normalized page references without reading content |

The current app is Jira-only. Calling Confluence APIs as the app would require multi-app compatibility and an optional Confluence connection. Atlassian documents that capability as Preview and currently permits Marketplace listing only as a paid app. M1 therefore supports safe Confluence reference capture without fetching page content until product compatibility, distribution, and cost decisions are resolved. References: [app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/), [Jira scopes](https://developer.atlassian.com/cloud/jira/platform/scopes-for-oauth-2-3LO-and-forge-apps/), and [Confluence page API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page).

## Frontend architecture

- Keep React, TypeScript, Vite, Forge Bridge, and relative Vite assets.
- Organize by feature (`decisions`, `commitments`, `links`, `audit`) with a small shared resolver client and domain-contract module.
- Use semantic HTML, accessible labels, keyboard interaction, clear focus states, Atlassian-compatible spacing/color/typography, and no external component dependency unless a concrete need justifies it.
- Provide page-level loading and failure states, list empty states, inline validation, non-destructive confirmation for lifecycle transitions, and retry for recoverable queries.
- Preserve server state as the source of truth. Do not rely on optimistic mutation until concurrency and rollback behavior are tested.

## Cost posture

Forge became consumption-priced above monthly free allowances in 2026. KVS/Custom Entity reads and writes, functions, and logs can incur overage. M1 must use pagination, indexed queries, bounded audit payloads, and minimal logs, and must not begin persistent-storage deployment until the pending billing behavior is clarified under the project's zero-out-of-pocket rule. Official reference: [Forge platform pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/).
