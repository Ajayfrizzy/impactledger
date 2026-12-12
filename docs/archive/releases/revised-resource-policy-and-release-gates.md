# Revised resource policy and release gates

Owner direction, 4 December 2026: small hosting expenditure is acceptable in principle, subject to
controlled consumption; this is not an unlimited budget or authorization to add payment details.
Historical zero-spend planning requirements are superseded only to the extent that they exist solely
to prove zero cost. Existing source controls, allocations and security approvals are not silently
changed by this policy document. Actual release and hosted actions require their applicable approvals.

| Requirement | Classification | Disposition |
| --- | --- | --- |
| Exact minimum read-byte reservation and fitting the prior 54,168,960-byte planning balance | Cost-only | Superseded as unconditional release gates. Historical development and bootstrap reservations remain recorded, not refunded. |
| Exhaustive SDK serialized-envelope and storage-size proofs solely to lower billing estimates | Cost-only | Superseded as unconditional cost gates. Do not claim they were completed or use observed averages as safety maxima. |
| Per-operation bounds, execution deadlines, pagination, retry limits, data validation and abuse controls | Resource-abuse prevention and reliability | Retained; review their coverage and false-denial behavior under representative and maximum supported workloads. |
| Lease acquisition, conditional completion, recovery and emergency closure under exhausted limits | Security and reliability | Retained. A separate closure reservation now protects completion from business-meter exhaustion in local tests; unknown writes, corrupted records, concurrency and hosted behavior still require review. |
| Authentication, tenant binding, actor roles, provider authorization, idempotency, transaction fences, audit integrity and no-self-approval | Security and correctness | Retained unchanged. |
| First-installation identity, writer exclusion, primitive verification and consistency initialization | Security and reliability | Retained; no missing storage or empty log proves no prior writer. |
| Aggregate issuer accounting solely for a zero-expenditure guarantee | Cost-only | Superseded. Resource monitoring and a reasonable operational plan remain necessary; no automatic change to compiled authorization is implied. |
| Installation-specific JUDGING authorization and replay prevention | Security | Retained under the current approved architecture. The partial signed-grant verifier is not a working release mechanism. A practical independently installable judge model needs a separately reviewed authorization amendment; no unknown installation may self-authorize under the current contract. |
| Independent technical review of the exact enabled candidate; human acceptance at the appropriate checkpoint | Independent acceptance evidence | Retained. An owner-operated second account is not an independent human. |
| F10, M24-42 and maximum-scale hosted observations | Independent acceptance evidence | F10 PARTIAL, M24-42 NOT RUN and two maximum-scale hosted observations NOT RUN until their specific requirements are fulfilled and reviewed. |
| External production-environment distribution | Security and release authorization | No production deployment, sharing, installation or activation is authorized by this policy; unrestricted production remains BLOCKED. |

This amendment supersedes conflicting **cost-only** provisions of the existing staging plan and
`R-G03B.1-judge-facing-release-authorization-proposal.md`; its tenant, role, admission, first-install,
lease, review and independent-acceptance protections remain in force. Operational resource reservations remain enforced. The staging contract below implements
the revised financial basis. Console discrepancies and the
January 1 subscription warning are operational risks recorded privately and do not prevent local work.

## Staging compatibility update

New private staging releases require the exact financial basis
`owner-approved-staging-controlled-spend`, reviewed allocation, a release-bound digest,
an approved staging grant and judging approval disabled. Historical profiles retain their
original runtime validation. Operational reservations and independent closure remain enforced.
