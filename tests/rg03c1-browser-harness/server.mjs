// Focused actual-App browser fixture: synthetic resolver responses, never hosted acceptance.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { build } from '../../static/hello-world/node_modules/vite/dist/node/index.js';
import react from '../../static/hello-world/node_modules/@vitejs/plugin-react/dist/index.js';
const root = new URL('../../', import.meta.url).pathname;
const out = '/tmp/impactledger-rg03c1-browser-build';
const evidence = root + 'docs/archive/reports/evidence/R-G03C.1/';
await mkdir(out, { recursive: true });
await build({
  configFile: false,
  root: root + 'static/hello-world',
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@forge\/bridge$/,
        replacement: new URL('../rg04a-browser-harness/bridge.ts', import.meta.url).pathname,
      },
    ],
  },
  build: { outDir: out, emptyOutDir: true },
});
const decision = (id, title) => ({
  id: 'decision_' + id.repeat(32),
  title,
  description: 'Fictional register browser fixture',
  rationale: 'Focused pagination regression',
  projectKey: 'IMP',
  status: 'draft',
  ownerAccountId: 'account-owner',
  createdByAccountId: 'account-owner',
  version: 1,
  createdAt: '2026-10-28T12:00:00.000Z',
  updatedAt: '2026-10-28T12:00:00.000Z',
});
const a = decision('1', 'Fictional decision A'),
  b = decision('2', 'Fictional decision B');
const event = (d, id, action = 'decision.created') => ({
  id: 'audit_' + id.repeat(32),
  decisionId: d.id,
  action,
  actorAccountId: 'account-owner',
  occurredAt: d.createdAt,
  decisionVersion: 1,
  changes: {},
});
let mode = 'empty',
  releaseAudit;
const ledger = [];
const ok = (data) => ({ ok: true, data });
const server = createServer(async (req, res) => {
  try {
    if (req.headers.host !== '127.0.0.1:5195') {
      res.writeHead(403);
      res.end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self';connect-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';img-src 'self' data:;object-src 'none';frame-src 'none'",
    );
    let data;
    if (req.url === '/context')
      data = {
        accountId: 'account-owner',
        cloudId: '11111111-1111-4111-8111-111111111111',
        environmentId: 'synthetic-register-only',
      };
    else if (req.url === '/control' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      if (input.mode) {
        if (!['empty', 'filters', 'audit'].includes(input.mode))
          throw Error('Invalid fixed scenario');
        mode = input.mode;
      }
      if (input.releaseAudit) {
        releaseAudit?.();
        releaseAudit = undefined;
      }
      data = { mode, ledger };
    } else if (req.url === '/invoke' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 65536) throw Error('Fixture request ceiling');
      }
      const { name, payload: p } = JSON.parse(body);
      ledger.push({ name, payload: p, mode });
      if (name === 'listDecisions') {
        data = ok(
          mode === 'empty'
            ? p.cursor === 'empty-2'
              ? { values: [a, b] }
              : { values: [], nextCursor: p.cursor ? 'empty-2' : 'empty-1' }
            : mode === 'filters'
              ? p.status === 'approved'
                ? { values: [b] }
                : p.cursor
                  ? { values: [b] }
                  : { values: [a], nextCursor: 'draft-page' }
              : { values: [a, b] },
        );
      } else if (name === 'getDecision') {
        const d = p.decisionId === a.id ? a : b;
        data = ok({
          decision: d,
          capabilities: {
            canEditDecision: true,
            allowedTransitions: ['proposed'],
            canExportDecision: false,
            canCreateWorkLink: false,
            canRemoveWorkLink: false,
            canReactivateWorkLink: false,
            canRequestDeletionReview: false,
            canCancelDeletionReview: false,
          },
          auditEvents: [event(d, '1')],
          auditNextCursor: 'older-' + d.id,
        });
      } else if (name === 'listDecisionAudit') {
        if (mode === 'audit' && p.decisionId === a.id)
          await new Promise((resolve) => {
            releaseAudit = resolve;
          });
        data = ok({ values: [event(p.decisionId === a.id ? a : b, '9', 'decision.updated')] });
      } else if (name === 'listDecisionChanges')
        data = ok({ values: [], coverage: 'bounded-observation', hasMore: false, complete: false });
      else data = ok({ values: [] });
      await writeFile(
        evidence + 'browser-resolver-ledger.json',
        JSON.stringify(
          { scope: 'Synthetic bounded response fixtures; no hosted acceptance', ledger },
          null,
          2,
        ) + '\n',
      );
    } else {
      const path = req.url === '/' ? '/index.html' : req.url;
      if (!/^\/(index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(path)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        'Content-Type',
        path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html',
      );
      res.end(await readFile(out + path));
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: String(error) }));
  }
});
server.listen(5195, '127.0.0.1', () =>
  console.log('Focused register fixture http://127.0.0.1:5195'),
);
process.once('SIGTERM', () => server.close());
