# ImpactLedger

**From decisions to verified outcomes — inside Jira.**

Built for Atlassian Codegeist 2026 · Forge production 2.0.0

[Install for Jira][install] · [Privacy policy][privacy] · [Terms of service][terms]

## Demo video

[![ImpactLedger Demo](docs/media/impactledger-demo.png)](https://youtu.be/P4nQGtBCRCY)

[Watch the demo on YouTube — 4:20](https://youtu.be/P4nQGtBCRCY)

## Why ImpactLedger?

Teams make decisions in meetings and track tasks in Jira, but often lose the connection between the original decision, its downstream impact and whether commitments were actually fulfilled.

ImpactLedger brings that accountability into Jira for project leads, delivery teams and decision owners. It connects decisions to work, makes consequences visible and records evidence of follow-through.

## Key capabilities

| Capability                | What it delivers                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Decision register         | Record rationale, ownership, status, versions and linked Jira work.                                              |
| Impact assessment         | Use Jira and Teamwork Graph context to understand affected work, projects, teams and goals.                      |
| Commitments               | Assign responsibilities, capture participation and review completion evidence independently.                     |
| Dependency workspaces     | Organize commitments and proposed dependency relationships.                                                      |
| Resolution and monitoring | Coordinate downstream exceptions, preserve verified historical outcomes and flag changes requiring reassessment. |
| Audit and exports         | Trace actions and download bounded decision, follow-through and consequence records.                             |

## Try it in Jira

1. Open the [installation link][install] and install ImpactLedger on a Jira Cloud site as an administrator.
2. In Jira, open **Apps → impactledger**. Continue installation setup and acknowledge the data visibility notice when prompted.
3. Create a fictional decision, link an existing Jira work item and inspect its impact context.
4. Add a commitment, explore a dependency workspace and use the resolution workflow to track a downstream issue. Independent review requires a second authorized participant.
5. Open **Data and lifecycle** to export the available records.

No developer credentials, staging profiles or terminal commands are needed. Use fictional or non-sensitive data. **Close access** ends access for the installation; do not select it during evaluation.

## Architecture

```mermaid
flowchart TD
    U[Jira users] --> UI[React + TypeScript Custom UI]
    UI --> B[Forge resolver]
    B --> A[Authorization and resource controls]
    A --> D[Decision, commitment, dependency and resolution services]
    D --> S[Forge KVS and custom entities]
    D --> J[Jira REST API]
    D --> G[Teamwork Graph API]
    L[Forge installation event] --> A
```

Forge hosts the application, handles installation events and provides persistent storage. Jira supplies work-item evidence; Teamwork Graph supplies authorized work-item, project, team and goal context. Provider-derived information is checked against viewer access, while ImpactLedger-authored records follow installation-wide application permissions.

## Local development

Production 2.0.0 opens the native administrator onboarding flow directly. This checkout includes that flow and its installation handler. The development UI selects its entry point by build configuration, and the checked-in backend policy disables admission. The enabled policy, release-specific identity and private recovery records stay with the sealed deployment. The [production UI patch](docs/archive/releases/production-2.0.0-ui.patch) records the deployed onboarding entry point.

Requires Node.js 24, npm 11 and the Forge CLI.

```bash
npm ci
npm --prefix static/hello-world ci
npm test
npm --prefix static/hello-world test
npm --prefix static/hello-world run build
forge lint
```

Frontend development: `npm --prefix static/hello-world run dev`.

## Evaluation notes

- Production installation and administrator onboarding have been demonstrated. Hosted dependency approval/activation and ordinary-user production access remain unverified.
- Exports are bounded observations, not complete transactional backups. Graph coverage depends on available provider data and permissions.
- Evaluation access is scheduled to end on **February 4, 2027 at 01:00 UTC**, subject to earlier resource or security limits.

[Judge guide](docs/JUDGE-GUIDE.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Release and verification](docs/RELEASE.md) · [Documentation archive](docs/archive/README.md) · [Contact support](mailto:ajayholuwaseun@gmail.com)

[privacy]: https://github.com/Ajayfrizzy/impactledger-legal/blob/main/PRIVACY.md
[terms]: https://github.com/Ajayfrizzy/impactledger-legal/blob/main/TERMS.md
[install]: https://developer.atlassian.com/console/install/4add4223-b8ce-4db0-a630-41e80e1a584f?signature=AYABeCHKhTaXp6IevLef0Htu3ogAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgLKNZWO78QeuKACoHO6VzwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOJUyXp3%2FXlhjTxn%2BQIBEIA7%2FducjgNASlserfmpeHQrdW2ECE6tGLccW%2FP8E%2BPGshzZpDnYZMvw9RcQW3vlScQqYK25%2BpBBxwjhzwoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF9FGGc90rL4%2FP3bj%2FkCamdAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMkjdbRw%2FajryRQKfvAgEQgDuetIUhAplB4sau3XaC%2FRM1eM%2FKsXE1yoKkdvuknBJzSE5HRb3vtnhbHYvA6KpcGueJw4Wo%2FzndnE1G1AAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd1bXPglL5vk9HG3brm4U0YAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy3eaPGfnfpfGYPLwACARCAO47a%2FwlXJ83fD%2FrYmRSWygea3SQs5lsldGnn%2Fhp3BKD5z0WX6hOsS%2BPEsgUvLaJ5tyn7jJzNr4cfkwvEAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGWW5Gt1tSn6QNWJvpa6%2B0L%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLnW72mX1RMzxr%2BXNBHSgvxRrVA06h4QANKP%2FtZJNxYmanhbEsuLl5S3ff67Az09Dv2RqARC3v2Ge%2Fild8HMTryKcw%3D&product=jira
