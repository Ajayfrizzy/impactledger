# ImpactLedger

ImpactLedger is an Atlassian Forge app with a Jira global page. Its Custom UI frontend uses React, TypeScript, and Vite, while the Forge resolver remains in the root package.

## Requirements

- Node.js 24 (the repository pins 24.22.1 in `.nvmrc`)
- npm 11
- Forge CLI for manifest linting and explicitly authorized Atlassian operations

## Install

Install each npm package from a clean lockfile:

```sh
npm ci
npm --prefix static/hello-world ci
```

Do not use `--force` or `--legacy-peer-deps`.

## Local verification

```sh
npm run lint
npm test
npm --prefix static/hello-world run lint
npm --prefix static/hello-world run typecheck
npm --prefix static/hello-world test
npm --prefix static/hello-world run build
forge lint
```

The Vite build is written to `static/hello-world/build`, which is the resource directory registered in `manifest.yml`.

## Development

Run the Vite development server from the repository root:

```sh
npm --prefix static/hello-world run dev
```

Remote Forge deployment, installation, and publishing are separate operations. Run them only when they are explicitly intended and authorized; local development and verification do not require them.
