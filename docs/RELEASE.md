# Release and verification

[Documentation home](README.md)

## Submitted production release

The project README identifies Forge production **2.0.0** as the submitted release. Production installation and administrator onboarding have been demonstrated. The hosted dependency approval/activation path and ordinary-user production access remain unverified.

The repository includes the native onboarding implementation, but the public checkout retains disabled admission policy defaults. Enabled production policy, release-specific identity and private recovery records remain with the sealed deployment. The [production UI patch](releases/production-2.0.0-ui.patch) records the deployed onboarding entry point.

This documentation reorganization does not change the deployed release.

## Local verification

Use Node.js 24, npm 11 and the Forge CLI. Follow the [project README](../README.md) for setup.

```bash
npm ci
npm --prefix static/hello-world ci
npm run format:check
npm test
npm --prefix static/hello-world test
npm --prefix static/hello-world run build
npm run verify:release-config
forge lint
```

Forge CLI verification may require an authenticated environment. These are repository verification commands, not instructions to deploy or activate a new release. Historical logs are preserved in the archive and existing evidence paths; their results are scoped to the original candidate and environment.

## Evaluation limitations

- Hosted dependency approval/activation and ordinary-user production access are not yet verified.
- Graph coverage depends on available provider data and permissions.
- Exports are bounded observations, not complete transactional backups.
- Evaluation access is scheduled to end on February 4, 2027 at 01:00 UTC, subject to earlier resource or security limits.

Historical release-gate records describe earlier candidates, not the submitted production state. See the [archive](archive/README.md) for engineering history.
