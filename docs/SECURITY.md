# Security and data handling

[Documentation home](README.md)

## Trust and access boundaries

- Forge provides the authenticated application context and installation-scoped storage.
- Administrator onboarding binds installation eligibility to trusted lifecycle and administrator checks.
- Application-authored records follow the installation-wide collaboration policy disclosed during onboarding. Read access is not authority to perform every mutation.
- Jira and Teamwork Graph information is subject to current-viewer provider authorization. Persisted private references must not be treated as public metadata.
- Independent review, participant consent and versioned state transitions are application-level controls.

The [provider confidentiality coverage record](https://github.com/Ajayfrizzy/impactledger/blob/f5ea0686f9dd5ec6867d688d62ffbca288487eb2/docs/architecture/provider-confidentiality-coverage.md) documents local resolver-family verification, including two-actor and revocation cases. Local test evidence does not establish complete hosted provider acceptance.

## Data lifecycle

Exports are bounded application observations, not complete transactional backups. Provider context can change or become unavailable. Use fictional or non-sensitive data for judging. Administrative closure is distinct from ordinary navigation and ends evaluation access for the installation.

The [privacy policy](https://github.com/Ajayfrizzy/impactledger-legal/blob/main/PRIVACY.md) and [terms of service](https://github.com/Ajayfrizzy/impactledger-legal/blob/main/TERMS.md) are maintained separately.

## Assurance boundaries

Resource controls limit covered application operations; they are not a guarantee of a lifetime billing ceiling. Historical security reviews and dependency dispositions are preserved in the [archive](archive/README.md). No claim of independent security certification, unrestricted production readiness or complete hosted verification is made.

Report security or access concerns through the support contact in the [project README](../README.md).
