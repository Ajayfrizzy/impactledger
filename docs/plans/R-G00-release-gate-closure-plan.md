# R-G00 release-gate closure plan

Proposal only. See [architecture](../architecture/R-G00-release-gate-closure-architecture.md)
and [full decision matrix](../reports/R-G00-evidence-and-decision-matrix.md).
No R-G01 implementation authorized. Existing accepted ADR-01/02/03/04/06 and B01 exception remain
unchanged. All new export, privacy, inventory, activation and dependency choices require review.

| Checkpoint | Dependencies and deliverables | Completion and review boundary |
| --- | --- | --- |
| R-G01 security and local accessibility | Separate implementation authorization; dependency path/range and bundle analysis; minimal reviewed lockfile remediation proposal; browser/AT scripts and manual evidence | Full/production audits at both boundaries, clean install, backend/frontend regression, format/lint/type/build/release checks; no forced fixes. Record manual defects and corrective review. Local evidence cannot close embedded F10 or platform gates |
| R-G02 portability and lifecycle policy | R-G01 security baseline; owner/privacy/legal dispositions for export categories, retention/holds, recovery/admin proof, raw/inbound inventory; exact query/index/cost feasibility proposal | Independently approve versioned export design, v2 equality, authorization/redaction, bounded snapshot/cursor semantics, freeze/idempotency/erasure threat tests. Stop if global completeness cannot be evidenced; no erasure selected by default |
| R-G03 platform and zero-spend assurance | R-G02 approved data obligations and OD decisions; owner-supplied read-only usage/installation/eligibility evidence; provider confirmation before any live plan | Independent financial/security approval of exact no-charge coverage and evidence lifetime. Then separate bounded platform-test authorization for identity/isolation, indexes, transactions, acknowledgement loss, permissions and host accessibility. If no safe entitlement, BLOCKED with no live execution |
| R-G04 integrated release decision | All prior evidence and explicit outstanding risk dispositions; final traceability reconciliation and authoritative documentation synchronization | Retain original 53 M2.4, 20 EG01-46 and 26 EG02 cases; distinguish executed/local/manual/provider results; review every ADR/OD/F10 and current audit. Independent code/security/privacy/owner release approval, followed by separately authorized Git publication/merge and separately authorized staging/main promotion. Deployment remains a separate authorization |

Each checkpoint starts from a verified clean approved baseline, using `develop` as the default development and integration branch unless the owner explicitly authorizes a different short-lived branch. Each checkpoint declares an exact file scope and records command/exit/count evidence. New schema, index, scope, dependency,
retention or lifecycle contracts require documented change control before implementation. Preserve
observed-only progress, one-page cursor behavior, B01 markers, freezes and historical replay.

Stop on baseline drift, unapproved schema changes, missing writer/backfill coverage, unauthorized
identity/access, privacy leak, exceeded operation/byte budgets, audit suppression, uncertain charge
eligibility, new spend requirement or failed required check. Do not repair policy gaps by weakening
tests or reclassifying scenarios. Every PR requires separate publication and merge authorization;
R-G00 creates neither. No checkpoint may infer production readiness from test counts.

## R-G00 documentation verification

Verify exactly the three R-G00 documents are new; no tracked file differs. Run targeted Prettier,
relative path/anchor and whitespace checks, and consistency checks for all register IDs and budgets.
Record audits as evidence only, not remediation. Runtime tests need not be rerun for these documents;
prior 1,020 backend/113 frontend results remain historical E-G02.B evidence, not new execution.
