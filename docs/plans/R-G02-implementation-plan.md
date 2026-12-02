# R-G02 proposed implementation plan

Planning only. [Architecture](../architecture/R-G02A-portability-and-data-lifecycle.md),
[policy](../security/R-G02A-privacy-and-lifecycle-policy.md) and
[register](../reports/R-G02A-requirements-and-decision-register.md) require independent review
and explicit owner approval before any implementation. No automatic progression.

| Milestone | Exact proposed scope/dependencies | Acceptance and stop boundary |
| --- | --- | --- |
| R-G02.A | Four documentation deliverables; verified approved baseline; sequencing amendment | Documentation checks only; return for review; no implementation |
| R-G02.B contract | Approved categories/access/budgets; separate export schema, resolver/capability, safe projections and repository read contracts; no v2 changes | Contract fixtures cover every category, omission and denied actor; exact call ledger; stop on unapproved schema/index need |
| R-G02.C bounded export | Approved B; backend collector and Custom UI download, explicit partial/retry/stale states; existing package boundaries | V2 fixture equality; trusted tenant/actor tests, revoked access, historical actor isolation, 403/404 equality, sanitization, child/parent drift, cursor loops, raw-row/read/byte ceilings, Unicode/envelope sizing and oversize roots; no writes |
| R-G02.D inventory feasibility | Approved source capabilities and writer map; local design/prototype only unless separately authorized | Enumerate every writer/recovery path; prove missing-index/raw/inbound limits; reviewed schema/index/backfill proposal before migrations; safeToDelete:false |
| R-G02.E policy closure | Owner/privacy/legal/security decisions, supported complete inventory and recovery authority | Decision-specific threat/race/replay/hold/erasure criteria approved; no cleanup implied by documentation closure |
| Final system verification | Security remediation disposition and comprehensive accessibility evidence; platform/financial clearance before separately authorized live checks | Full relevant format/build/type/lint/tests/audits; preserve all original case IDs; independent review and release decision remain separate |

Future code work must test freeze races, lost acknowledgement, reserved versus completed receipt
handling and no resurrection before any lifecycle change. No physical erasure, takeover, expiry,
worker, dependency, scope or egress belongs to B/C. Continuation/snapshots require a separate milestone
and approved cursor/security/storage policy; they are not fallback scope when bounds are reached.

R-G01 remains incomplete. The owner defers remaining comprehensive human accessibility testing to
final system verification, without waiving security or accessibility gates. No accessibility server
troubleshooting or modification is included. Production remains BLOCKED throughout this proposal.
