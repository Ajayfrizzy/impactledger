# Architecture

[Documentation home](README.md)

ImpactLedger runs as a Jira global application using Atlassian Forge. The frontend is React and TypeScript Custom UI; the backend is implemented as Forge resolvers with application authorization, product services and storage adapters.

```mermaid
flowchart TD
    U[Jira users] --> UI[React and TypeScript Custom UI]
    UI --> R[Forge resolver]
    R --> A[Admission and authorization]
    A --> P[Product services]
    P --> S[Forge KVS and custom entities]
    P --> J[Jira REST API]
    P --> G[Teamwork Graph API]
    L[Forge installation event] --> A
```

## Application responsibilities

| Layer                                   | Responsibility                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Frontend](../static/hello-world/src/)  | Decision, impact, commitment, dependency, monitoring, timeline and lifecycle experiences.          |
| [Backend](../src/)                      | Resolver operations, validation, authorization, domain state transitions and evidence projections. |
| [Admission controls](../src/admission/) | Installation eligibility, release policy, resource controls and guarded access.                    |
| [Forge manifest](../manifest.yml)       | Application modules, declared permissions and storage configuration.                               |
| [Tests](../tests/)                      | Backend verification, failure cases and integration fixtures.                                      |

## Decision-to-outcome loop

1. Record a decision and its rationale, ownership and linked work.
2. Inspect current Jira relationship evidence and authorized Teamwork Graph context.
3. Record an accountable response using resolution cases, participant actions and commitments.
4. Organize dependencies and track readiness, completion and independent review.
5. Preserve authored outcomes, flag changes requiring reassessment and expose bounded timeline and export records.

Jira and Graph supply provider evidence; ImpactLedger stores its own decisions, commitments, cases and related application records. Provider evidence is an observation under the current viewer's permissions, not a guarantee of complete organizational coverage or causal impact.

## Design history

The [historical archive](archive/README.md) preserves the milestone-level architecture and design records. The source and manifest, rather than historical proposals, define the current checkout.
