# Release and verification

[Documentation home](README.md)

## Submitted production release

The project README identifies Forge production **2.0.0** as the submitted release. Production installation and administrator onboarding have been demonstrated. The hosted dependency approval/activation path and ordinary-user production access remain unverified.

The repository includes the native onboarding implementation, but the public checkout retains disabled admission policy defaults. Enabled production policy, release-specific identity and private recovery records remain with the sealed deployment. The [production UI patch](archive/releases/production-2.0.0-ui.patch) records the deployed onboarding entry point.

This documentation reorganization does not change the deployed release.

## Local verification

Use Node.js 24, npm 11 and the Forge CLI. Follow the [project README](../README.md) for setup.

```bash
npm ci
npm --prefix static/hello-world ci
npm run format:check
npm run lint
npm test
npm --prefix static/hello-world run lint
npm --prefix static/hello-world run typecheck
npm --prefix static/hello-world test -- --no-file-parallelism
npm --prefix static/hello-world run build
npm run verify:release-config
forge lint
```

Forge CLI verification may require an authenticated environment. These are repository verification commands, not instructions to deploy or activate a new release. Historical logs are preserved in the archive; their results are scoped to the original candidate and environment.

## Evaluation limitations

- Hosted dependency approval/activation and ordinary-user production access are not yet verified.
- Graph coverage depends on available provider data and permissions.
- Exports are bounded observations, not complete transactional backups.
- Evaluation access is scheduled to end on February 4, 2027 at 01:00 UTC, subject to earlier resource or security limits.

Historical release-gate records describe earlier candidates, not the submitted production state. See the [archive](archive/README.md) for engineering history.

## Post-submission documentation checkout

The submitted Git baseline is `f5ea0686f9dd5ec6867d688d62ffbca288487eb2`. Its public checkout identity is `eddef79ac0a8dfa3dceb9ff668894dcb25e3cd2949072a0c49e233134035efdd`, preserved in Git history and the [historical input inventory](archive/reports/evidence/development-test/release-input-inventory.json).

The documentation consolidation updates filesystem references in formatting commands, evidence writers and predecessor metadata. These files are canonical release-digest inputs. With explicit owner authorization, the unchanged canonical algorithm generated a new public checkout identity:

`e4bc2d9038915de74e38b0b407fde8532e03103ec1e7326bfe113b9fcc1116c7`

Its [separate input inventory](archive/reports/evidence/post-submission-documentation/release-input-inventory.json) belongs only to this post-submission documentation checkout. The consolidation commit is the commit introducing that inventory; obtain its exact SHA with:

```bash
git log --diff-filter=A --format=%H -- docs/archive/reports/evidence/post-submission-documentation/release-input-inventory.json
```

Neither public checkout identity is asserted to be the sealed production deployment identity. Production **2.0.0**, its private deployment records and its enabled production policy are unchanged. Public admission policies and hosted verification presentation remain disabled. Regenerating the checkout identity does not authorize deployment, activation or spending.

Historical evidence files retain their original bytes and hashes. Run tests in an isolated copy because evidence writers can overwrite archived fixtures; newly generated results are not historical release evidence. The stamping script writes new inventories to the documentation-checkout directory rather than overwriting the historical inventory.

Local consolidation checks pass identity verification, release configuration, formatting, backend/frontend lint, frontend typechecking, the production build, Forge lint, documentation links and relocation integrity. The backend suite passes 1,507 of 1,509 tests; both failures also occur on the submitted baseline (contract-hash compatibility and a consequence self-response case) and are accepted pre-existing findings for this maintenance task. All 53 M2.4 requirement IDs and their compatibility gate remain intact.

Frontend serial execution passes all 250 tests. Earlier parallel runs intermittently failed UI assertions in Commitments and ResolutionCases; targeted retries and a baseline full run passed. Serial success does not establish that the parallel suite is stable, and no test assertions were weakened.

Dependency audits report five moderate backend findings and five moderate plus five high frontend findings, also with development dependencies omitted. Dependency versions and lockfiles are unchanged. The moderate chain runs through Forge manifest utilities, Cheerio and `css-what`; the high chain runs through Forge Bridge, Atlaskit and `prosemirror-view`. Advisory fixes require `css-what` 8.1.0 or later and `prosemirror-view` 1.42.3 or later; npm proposes a major Bridge downgrade for part of the frontend chain. No dependency remediation is included. Build verification finds no ProseMirror/editor bundle marker; exploitability of the transitive CSS parser paths was not established by this documentation task.

These maintenance checks do not expand the demonstrated hosted installation/onboarding coverage or remove the evaluation limitations above.
