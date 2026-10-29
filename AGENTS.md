# ImpactLedger Engineering Instructions

## Project and architecture

- Work only in this existing Atlassian Forge application. Never create or register a replacement app unless the user explicitly changes this instruction.
- Preserve the Forge app ID in `manifest.yml`.
- The Jira global page is a Forge Custom UI application built with React, TypeScript, and Vite. Standard semantic HTML and React APIs are supported in the frontend.
- Do not migrate this application to UI Kit or import `@forge/react` unless a later, explicitly approved architecture change requires it.
- Keep the `jira:globalPage` resource path aligned with Vite's complete production output directory, including its generated `index.html`.
- Prefer simple, maintainable solutions and avoid introducing business logic, external platforms, or infrastructure before a milestone requires them.

## Code quality

- Use idiomatic TypeScript for frontend code and idiomatic JavaScript for Forge backend code.
- Use the root Prettier configuration as the permanent formatting standard: two-space indentation, single quotes for JavaScript and TypeScript, semicolons, trailing commas, and a 100-character print width.
- Run `npm run format` after changing maintained source, tests, or configuration. Run `npm run format:check` as part of final verification. Do not format generated assets, dependency directories, lockfiles, or unrelated historical milestone documents.
- Keep ESLint focused on code correctness and Prettier focused on formatting. Do not add conflicting stylistic ESLint rules.
- Add explanatory comments where Forge-specific behavior, security decisions, or non-obvious trade-offs need context. Do not add comments that merely restate the code.
- Use reputable npm packages only when the platform or standard library does not provide a simpler solution.
- Use the project's existing npm package boundaries and commit their lockfiles whenever dependencies change.
- Never install dependencies with `--force` or `--legacy-peer-deps`. Resolve peer dependency conflicts deliberately.
- Add or update tests for changed behavior. Before handing work over, run the relevant formatting check, build, typecheck, lint, tests, and dependency audits.

## Git and release workflow

- Use `develop` as the active development and integration branch unless the user explicitly requests
  a different short-lived branch.
- Promote releases only through reviewed pull requests using `develop -> staging -> main`.
- Keep Git promotion separate from Forge deployment. A branch update never authorizes a Forge deploy,
  install, upgrade, or Marketplace submission.
- Never force-push, rewrite, or directly reset `staging` or `main`. Do not update either branch unless
  the user explicitly authorizes that promotion.
- Require the repository CI checks and an independent review before promotion to `staging` or `main`.

## Cost and external services

- All development and runtime choices must require zero out-of-pocket spending unless the user explicitly approves a budget and the exact paid service.
- Never add a payment method, start a paid trial, activate a paid service, or use paid AI on the user's behalf.
- Do not add external hosted services when Forge capabilities or local code can satisfy the requirement.
- Do not introduce Teamwork Graph, Rovo, MCP, analytics, telemetry, or other external integrations unless the user explicitly requests and approves them.

## Security and permissions

- Keep Forge API scopes to the absolute minimum. Add a scope only when a concrete feature and API require it.
- Prefer product REST requests made with `.asUser()` because Forge applies the current user's authorization.
- If `.asApp()` is used for a user-initiated operation, perform the relevant product permission checks before accessing or changing data.
- Treat all resolver input as untrusted. Validate inputs and return only the data the frontend needs.
- Do not add egress permissions or external network calls unless they are necessary, documented, and explicitly approved.
- Store secrets only through supported Forge secret facilities; never commit credentials or tokens.
- Use entity property REST APIs for Jira or Confluence entity properties. Forge storage APIs are backend-only and must be called from Forge functions with appropriate authorization.

## Forge CLI and manifest

- Run `pwd` before using the Forge CLI and use the resulting app root as the command working directory.
- Except for `forge create`, `forge version`, and `forge login`, run Forge commands only from the root of a valid Forge app.
- Use `forge lint` after every manifest change and as part of final verification.
- Display Forge CLI failure output. Use `--verbose` when additional failure diagnostics are needed.
- Use `--non-interactive` for `forge deploy`, `forge environments`, and `forge install`, and not for other Forge commands.
- Never use `--no-verify` for deployment unless the user explicitly requests it.
- Do not deploy, install, publish, or otherwise mutate remote Atlassian resources without explicit user authorization for that action.
- If scopes or egress controls change, deployment must happen before reinstall or upgrade. Do neither automatically.
- Preserve the Node.js runtime and existing module and resolver registrations unless the requested work explicitly requires a change.

## Deployment, installation, and tunnelling

- Default to the development environment only when a user has explicitly requested deployment.
- Deploy with `forge deploy --non-interactive -e <environment-name>`.
- Install with `forge install --non-interactive --site <site-url> --product <product-name> --environment <environment-name>`.
- Upgrade an installation only after permission or scope changes, using the Forge `install --upgrade` flow.
- A manifest change requires redeployment and a tunnel restart. Code-only changes are hot reloaded while a tunnel remains active.
- If a tunnel is closed after local changes, ask whether the user wants those changes deployed; do not assume permission.

## Debugging and dependency findings

- Use `forge logs` for deployed-function diagnostics. Unless another interval is relevant, begin with development logs from the last 15 minutes.
- Do not run automatic breaking dependency upgrades merely to silence audit warnings.
- Document unresolved vulnerabilities, affected dependency paths, available remediation, and their actual production relevance.
