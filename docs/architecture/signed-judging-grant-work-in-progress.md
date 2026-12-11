# Signed judging grant: implementation boundary

Status: incomplete, not an authorization to deploy, distribute or activate. This documents the
consequential design decision before implementation. A signed grant is an input to the existing
admission controller, not an independent admission subsystem. A signature alone is insufficient for
admission: the eventual controller must also require owner-mediated issuance, durable aggregate
allocation, installation-specific replay prevention, trusted Forge runtime identity, first-installation
and writer-drain evidence, valid release and approvals, ordinary admission, leases and closure.

The initial change implements only strict Ed25519 signature and claim validation as a reusable
component. It is deliberately not connected to the controller; it cannot enable judging or production.
The signing key is held by the issuer and never included in the application. Runtime identities and
expectations supplied to this component must eventually come from trusted controller context and
reviewed configuration, not request payloads. A future reviewed integration must atomically bind a
grant to existing installation authority and must fail closed on missing or ambiguous accounting.

Installation-local storage cannot prove aggregate allocation across installations, nor prevent budget
replenishment following restore or reinstall. A local issuance ledger alone also cannot detect its own
rollback without a trusted monotonic external anchor. A viable owner-mediated procedure must provide
and review such an anchor or enforce an equivalent non-reissuable finite allocation; neither is
implemented or assumed here. Unknown liabilities are never automatically reclaimed. This boundary
retains the existing production denial and does not change current admission authorization.
