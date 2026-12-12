// Reuses the historical isolated Chromium/CDP approach. All page requests are loopback-contained.
import { spawn } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { setTimeout, clearTimeout } from 'node:timers';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const evidence = new URL('../../docs/archive/reports/evidence/R-G03C.1/', import.meta.url).pathname;
const profile = await mkdtemp(join(tmpdir(), 'impactledger-rg03c1-chrome-')),
  downloads = await mkdtemp(join(tmpdir(), 'impactledger-rg03c1-downloads-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless',
  '--disable-gpu',
  '--disable-background-networking',
  '--no-first-run',
  `--user-data-dir=${profile}`,
  '--remote-debugging-port=0',
  'about:blank',
]);
process.once('SIGTERM', () => {
  chrome.kill();
  process.exit(143);
});
const result = {
  scope: 'Actual corrected React App; bounded synthetic resolver fixtures; no hosted acceptance',
  screens: [],
  viewports: [],
  journeys: [],
  requests: [],
  blocked: [],
  errors: [],
};
let ws, sessionId, readPage;
const pending = new Map();
let sequence = 0;
try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(Error('Chrome startup timeout')), 15000);
    chrome.stderr.on('data', (b) => {
      output += b;
      const m = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chrome.on('error', reject);
  });
  ws = new globalThis.WebSocket(endpoint);
  await new Promise((yes, no) => {
    ws.onopen = yes;
    ws.onerror = no;
  });
  const call = (method, params = {}, sid = sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('CDP timeout ' + method));
      }, 12000);
      pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
    });
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (!p) return;
      m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
    if (m.method === 'Fetch.requestPaused') {
      const url = m.params.request.url;
      result.requests.push(url);
      const allowed =
        url.startsWith('http://127.0.0.1:5195/') ||
        url.startsWith('data:') ||
        url.startsWith('blob:http://127.0.0.1:5195/');
      if (!allowed) result.blocked.push(url);
      void call(
        allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest',
        allowed
          ? { requestId: m.params.requestId }
          : { requestId: m.params.requestId, errorReason: 'BlockedByClient' },
        m.sessionId,
      );
    }
    if (m.method === 'Runtime.exceptionThrown') result.errors.push(m.params.exceptionDetails.text);
  };
  ws.onclose = () => {
    for (const p of pending.values()) p.reject(Error('Local CDP connection closed'));
    pending.clear();
  };
  const target = await call('Target.createTarget', { url: 'about:blank' }, undefined);
  sessionId = (
    await call('Target.attachToTarget', { targetId: target.targetId, flatten: true }, undefined)
  ).sessionId;
  await call('Target.activateTarget', { targetId: target.targetId }, undefined);
  await call('Page.bringToFront');
  await call('Emulation.setFocusEmulationEnabled', { enabled: true });
  for (const method of ['Page.enable', 'Runtime.enable', 'Accessibility.enable'])
    await call(method);
  await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await call(
    'Browser.setDownloadBehavior',
    { behavior: 'allow', downloadPath: downloads, eventsEnabled: true },
    undefined,
  );
  const evaluate = async (expression) => {
    const v = await call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (v.exceptionDetails)
      throw Error(v.exceptionDetails.exception?.description ?? v.exceptionDetails.text);
    return v.result.value;
  };
  readPage = evaluate;
  const wait = async (expression) =>
    evaluate(
      `(async()=>{const end=Date.now()+10000;while(Date.now()<end){if(${expression})return true;await new Promise(r=>setTimeout(r,30));}throw Error('Wait failed: '+${JSON.stringify(expression)});})()`,
    );
  const visible = "e=>e.getClientRects().length&&!e.closest('[hidden]')";
  const click = async (label) => {
    await wait(
      `[...document.querySelectorAll('button,summary,a')].filter(${visible}).some(e=>(e.getAttribute('aria-label')??e.textContent.trim())===${JSON.stringify(label)}&&!e.disabled)`,
    );
    return evaluate(
      `(()=>{const e=[...document.querySelectorAll('button,summary,a')].filter(${visible}).find(e=>(e.getAttribute('aria-label')??e.textContent.trim())===${JSON.stringify(label)});if(!e)throw Error('Missing control '+${JSON.stringify(label)});if(e.disabled)throw Error('Disabled control '+${JSON.stringify(label)});e.click();return true;})()`,
    );
  };
  const select = async (label, text) =>
    evaluate(
      `(()=>{const l=[...document.querySelectorAll('label')].filter(${visible}).find(e=>e.textContent.trim().startsWith(${JSON.stringify(label)}));const e=l?.querySelector('select')??document.getElementById(l?.htmlFor);const option=[...e.options].find(o=>o.textContent.includes(${JSON.stringify(text)}));if(!option)throw Error('Missing option');e.value=option.value;e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  const control = async (input) =>
    (
      await globalThis.fetch('http://127.0.0.1:5195/control', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })
    ).json();
  const navigate = async () => {
    await call('Page.navigate', { url: 'http://127.0.0.1:5195/' });
    await wait("document.querySelector('.filters')");
  };
  await control({ mode: 'empty' });
  await navigate();
  await wait("document.body.innerText.includes('No matching decisions on this page')");
  assert.equal(await evaluate("document.body.innerText.includes('No decisions yet')"), false);
  const count = () =>
    control({}).then((x) => x.ledger.filter((y) => y.name === 'listDecisions').length);
  const initial = await count();
  await call('Accessibility.getFullAXTree');
  assert.equal(await count(), initial, 'No automatic continuation');
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent==='Load more').focus()",
  );
  await click('Load more');
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent==='Load more'&&!e.disabled)",
  );
  assert.equal(await evaluate('document.activeElement.textContent'), 'Load more');
  await click('Load more');
  await wait("document.body.innerText.includes('Fictional decision A')");
  assert.equal(
    await evaluate("document.activeElement.getAttribute('aria-label')"),
    'Decision register results',
  );
  result.journeys.push({
    name: 'A: multiple empty pages, explicit continuation, no automatic fetch, focus restoration',
    status: 'PASS',
  });
  await control({ mode: 'filters' });
  await navigate();
  await wait("document.body.innerText.includes('Fictional decision A')");
  await select('Status', 'Draft');
  await click('Apply filters');
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent==='Load more'&&!e.disabled)",
  );
  await select('Status', 'Approved');
  await click('Load more');
  await wait("document.body.innerText.includes('Fictional decision B')");
  let calls = (await control({})).ledger.filter((x) => x.name === 'listDecisions');
  assert.equal(calls.at(-1).payload.status, 'draft');
  assert.equal(calls.at(-1).payload.cursor, 'draft-page');
  await click('Apply filters');
  await wait(
    "!document.body.innerText.includes('Fictional decision A')&&document.body.innerText.includes('Fictional decision B')",
  );
  calls = (await control({})).ledger.filter((x) => x.name === 'listDecisions');
  assert.equal(calls.at(-1).payload.status, 'approved');
  assert.equal(calls.at(-1).payload.cursor, undefined);
  result.journeys.push({
    name: 'C: applied A continuation while draft B; explicit B resets cursor and results',
    status: 'PASS',
  });
  await control({ mode: 'audit' });
  await navigate();
  await click('View details');
  await wait("document.querySelector('#audit-heading')");
  await click('Load older events');
  await evaluate(
    "[...document.querySelectorAll('article')].find(e=>e.textContent.includes('Fictional decision B')).querySelector('button').click()",
  );
  await wait(
    "document.querySelector('aside[aria-label=\"Decision details\"] h2')?.textContent==='Fictional decision B'",
  );
  await control({ releaseAudit: true });
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent==='Load older events'&&!e.disabled)",
  );
  assert.equal(
    await evaluate(
      'document.querySelector(\'aside[aria-label="Decision details"] h2\').textContent',
    ),
    'Fictional decision B',
  );
  assert.equal(
    await evaluate(
      "document.querySelector('aside[aria-label=\"Decision details\"]').innerText.includes('decision.updated')",
    ),
    false,
  );
  await click('Load older events');
  await wait(
    "![...document.querySelectorAll('button')].some(e=>e.textContent==='Load older events')",
  );
  result.journeys.push({
    name: 'B: delayed A audit cannot replace B; B continuation still works',
    status: 'PASS',
  });
  await click('Close decision details');
  await wait(
    "document.querySelector('aside[aria-label=\"Decision details\"]').innerText.includes('Select a decision')",
  );
  assert.equal(await evaluate('document.activeElement.textContent'), 'View details');
  result.journeys.push({ name: 'Detail closure restores opener focus', status: 'PASS' });
  const ax = await call('Accessibility.getFullAXTree');
  await writeFile(evidence + 'focused-accessibility-tree.json', JSON.stringify(ax, null, 2) + '\n');
  const unnamed = ax.nodes.filter(
    (n) =>
      !n.ignored && ['button', 'combobox', 'textbox'].includes(n.role?.value) && !n.name?.value,
  );
  assert.equal(unnamed.length, 0);
  const shot = await call('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  await writeFile(evidence + 'register-corrected.png', Buffer.from(shot.data, 'base64'));
  assert.equal(result.errors.length, 0);
  assert.equal(result.blocked.length, 0);
  result.status = 'PASS LOCAL';
} catch (error) {
  result.status = 'FAIL';
  result.failure = String(error.stack ?? error);
  if (readPage) result.lastState = await readPage('document.body.innerText').catch(() => '');
  process.exitCode = 1;
} finally {
  await mkdir(evidence, { recursive: true });
  await writeFile(evidence + 'browser-results.json', JSON.stringify(result, null, 2) + '\n');
  ws?.close();
  chrome.kill();
}
