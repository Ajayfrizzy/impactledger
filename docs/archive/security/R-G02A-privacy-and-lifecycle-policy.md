# R-G02.A privacy and lifecycle policy proposal

Proposal only, 2026-11-28. Existing [M2.4 policy](M2.4-authorization-and-data-lifecycle.md)
remains authoritative. See [architecture](../architecture/R-G02A-portability-and-data-lifecycle.md)
and [decision register](../reports/R-G02A-requirements-and-decision-register.md).
No legal conclusion, retention duration or destructive policy is selected.

| Requirement | Proposed safeguard | Approval required |
| --- | --- | --- |
| Retention | Separate authored content, participant/cycle history, audit, reserved/completed receipts, ownership markers, exports and operational logs; document purpose, trigger, copies and exceptions per category | Owner/privacy/legal approve durations and lawful basis before timers or cleanup |
| Subject access | Verify requester and tenant through approved trusted procedure; map current/history/receipt copies; redact other subjects and Jira information; record coverage gaps rather than claim complete delivery | Privacy/legal/security approve identity proof, response process and disclosure boundary |
| Erasure | Treat edits, cancellation and deletion review as non-erasure; assess every copy and inbound dependency; no physical delete until completeness and non-resurrection proofs exist | Owner/privacy/legal/security; blocked today |
| Holds | Define authorized hold placement/release, scope, conflicts, access and audit before any destructive workflow | Legal/privacy/owner; no new hold entity now |
| Audit minimization | Allowlist fields; no Jira snapshots, tokens or arbitrary logs; assess pseudonymization against integrity and subject rights rather than silently rewriting immutable history | Privacy/security/legal |
| Freeze | Preserve transactional parent deletion/version guards on all mutations and reserved recovery; reads and authorized completed historical replay remain distinct | Existing invariant; any change requires security approval |
| Idempotency | Preserve completed immutable outcomes and original-actor/equivalent-request/current-readable-record checks; no new event/version on replay | Security/owner must approve any changed replay window |
| Reservations | Preserve actual-key claims, private ownership and collision safety; no TTL, expiry, takeover or marker repair | Separate security/platform proof and owner policy |
| Administrative recovery | No payload admin claim, directory role assumption, automatic reassignment or forged consent; define trusted authority, dual review, conflicts and audit first | Owner/security/privacy; platform identity proof required |
| Missing managers | Keep authored reads and already authorized resolution rules; leave unresolved work explicit; do not appoint a substitute automatically | Owner decides recovery alternatives after security review |
| Inbound protection | Preserve references until complete writer/backfill inventory and race-safe deletion protocol are proven | Security/data-integrity review; safeToDelete:false |
| Downloaded copies | Explain that local copies leave Forge access/deletion controls; no telemetry or external delivery service | Owner/privacy approve recipient guidance |

Retention without erasure preserves safety but accumulates personal data/storage obligations; it is
not a permanent compliance solution. Erasing snapshots or markers without redesign can destroy replay
or permit identifier reuse. Pseudonymization may break actor authorization and is not necessarily
anonymization. These alternatives need explicit decisions, not implementation assumptions.

## OD-04 and availability

Production admission remains BLOCKED. OBSERVE is absent, not an available configuration mode.
Option 1: continue denial; lowest implementation risk, but in-app subject-access/read workflows are
unavailable and retained data still has lifecycle obligations. Option 2: separately design an
OBSERVE allowlist for authored reads/export/historical replay; this still consumes resources and
exposes personal data, needs exact per-service authorization and zero-charge evidence, and must
never allow reserved recovery writes. Option 3: separately approved administrative/provider-assisted
request handling; requires trusted operator, complete source and financial/privacy proof, and is not
currently implemented. No option activates production or resolves retention obligations by itself.
Owner availability preference cannot waive privacy, authorization, financial or platform gates.
