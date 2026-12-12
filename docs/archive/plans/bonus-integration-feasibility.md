# Bonus Integration Feasibility Checklist

This plan is intentionally separate from M1. None of these integrations is enabled, scoped, deployed, or assumed available. Seeing an administration screen is not proof of product entitlement, API access, or permission.

## Common validation gate

Before any technical experiment:

- obtain explicit authorization for a development-only experiment;
- have the site or organization administrator confirm the relevant entitlement and feature status in writing;
- have the billing administrator confirm that the experiment cannot create out-of-pocket spend, including overage behavior and any Rovo credit setting;
- use only the existing Forge app and development environment;
- document the exact manifest diff, scopes, audience, data accessed, rollback, and success criteria before changing the manifest;
- keep external egress disabled and use read-only operations first;
- stop if an entitlement, organization-admin grant, cost control, or official support status is unclear.

## Teamwork Graph API

Current status: **Preview; not validated or approved for ImpactLedger**.

Prerequisites and risks:

- Teamwork Graph API is available only to Forge apps and requires an installation on Jira or Confluence.
- An organization administrator must approve access because graph queries can span organization-wide data.
- Add only object-specific granular scopes required by the validation query, such as `read:graph:issue:jira` or `read:graph:page:confluence`; do not request broad speculative access.
- Prefer Forge Remote Object access with no egress if a later use case requires graph data. Preview schemas and behavior may change.
- Teamwork Graph context used through Rovo can consume Rovo credits, so entitlement and credit controls must be verified separately.

Development-only validation:

1. Confirm Preview participation, eligible products, organization-admin approval, and zero-cost limits.
2. Define one read-only use case, expected object types, and the smallest granular scope set.
3. Review returned fields for personal or sensitive information and define retention rules.
4. Add scopes only after approval, deploy only with separate authorization, and run one bounded query.
5. Record authorization failures, query cost/limits, data provenance, and schema stability; then remove experimental scopes if the feature is not adopted.

References: [Teamwork Graph overview](https://developer.atlassian.com/platform/teamwork-graph/api-reference/overview/), [scopes](https://developer.atlassian.com/platform/teamwork-graph/scopes/), and [limitations and considerations](https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/).

## Rovo MCP tools

Current status: **Preview; entitlement and workspace enablement not validated**.

Prerequisites and risks:

- A Forge `rovo:mcp` module is workspace-scoped and exposes Forge actions as tools. Atlassian currently permits one MCP module per app with up to 50 action tools.
- Rovo access, product permissions, workspace installation, and any action-specific product scopes must all be confirmed.
- `read:chat:rovo` is relevant only when actions are made available to customer-created agents; it must not be added pre-emptively.
- External MCP access is an Early Access feature, disabled by default, and requires administrator enablement plus per-user OAuth. It is not part of the initial validation.
- Customer Rovo credits and developer-paid Forge function consumption are separate cost surfaces.

Development-only validation:

1. Confirm the site has an eligible Rovo plan, the feature is enabled, and a zero-spend credit cap/control is in effect.
2. Specify one read-only, non-sensitive action with a deterministic schema and no storage mutation.
3. Threat-model prompt injection and enforce authorization from Forge context, never from model-supplied identifiers.
4. Review the proposed module, scopes, logging, and data handling before any manifest change.
5. Test only inside the approved Atlassian workspace; do not enable external MCP clients.

References: [Forge Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/), [Forge scopes](https://developer.atlassian.com/platform/forge/manifest-reference/scopes-forge/), and [Rovo usage limits](https://support.atlassian.com/rovo/docs/rovo-usage-limits/).

## Rovo Agents

Current status: **not validated; outside M1**.

Prerequisites and risks:

- Confirm Rovo availability for the customer subscription and workspace. Atlassian documents eligibility controls including a verified business domain for activation in applicable cases.
- A `rovo:agent` delegates operations to declared Forge actions. The agent must not be treated as an authorization principal.
- Every action must derive the actor from trusted Forge context, re-check permissions, validate model-generated input, bound response size, and avoid sensitive output.
- Jira and Confluence access remains subject to product installation, app compatibility, user permissions, and approved scopes.
- Rovo credits may be included with eligible subscriptions, while extra usage can create charges unless capped or disabled; Forge action execution can also consume billable Forge resources.

Development-only validation:

1. Confirm entitlement, activation, verified-domain status, credit balance/control, and permitted test users.
2. Define a read-only assistant scenario that adds value beyond the normal Custom UI.
3. Create an abuse-case test set covering prompt injection, cross-user data access, fabricated IDs, oversized inputs, and unsafe mutations.
4. Validate action permissions independently of the model and record credit/Forge consumption.
5. Do not add write actions, cross-product access, or AI-generated decision content in the feasibility experiment.

References: [Rovo agent module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/), [Rovo action module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/), and [Rovo usage limits](https://support.atlassian.com/rovo/docs/rovo-usage-limits/).

## Marketplace listing

Current status: **not ready; no listing or publication is authorized**.

Readiness checklist:

- establish the Marketplace partner profile and complete required identity/business verification;
- prepare privacy policy, terms/EULA, support contact and process, user documentation, data-flow and retention disclosures, and security contact;
- justify every scope and remote host, with no unused permissions or egress;
- complete Atlassian security and privacy questionnaires and the required vulnerability-scanning/remediation workflow;
- resolve or obtain an acceptable remediation outcome for the five current high-severity transitive frontend advisories before submission;
- prepare accurate app description, media, compatibility, pricing, support, and installation information;
- decide whether distribution is private, shared, or Marketplace-listed before changing Forge distribution settings;
- re-evaluate cross-product compatibility: Atlassian currently documents Marketplace listing for multi-app compatible apps as paid-only;
- obtain explicit authorization before sharing, submitting, publishing, or enabling licensing.

References: [listing Forge apps](https://developer.atlassian.com/platform/marketplace/listing-forge-apps/), [approval guidelines](https://developer.atlassian.com/platform/marketplace/app-approval-guidelines/), [security workflow](https://developer.atlassian.com/platform/marketplace/app-approval-security-workflow/), [security requirements](https://developer.atlassian.com/platform/marketplace/security-requirements/), and [listing onboarding](https://developer.atlassian.com/platform/marketplace/onboarding-hub/launch/create-your-marketplace-listing-and-link-your-forge-app/).

## Feasibility decision

All four bonus areas remain gated experiments, not M1 dependencies. The recommended order after M1 is stable is Marketplace security readiness first, then a read-only Teamwork Graph validation, followed by a single internal Rovo action/agent experiment. External MCP access should remain disabled unless a concrete customer use case, entitlement, security review, and zero-cost guarantee are all approved.
