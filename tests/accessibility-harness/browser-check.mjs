// Additional test-only verification: CDP request containment and actual Chromium render evidence.
import { setTimeout } from 'node:timers';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const origin = process.argv[2] ?? 'http://127.0.0.1:5173';
if (new URL(origin).hostname !== '127.0.0.1') throw Error('Loopback only');
const dir = await mkdtemp(path.join(tmpdir(), 'harness-browser-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless',
  '--disable-gpu',
  '--disable-background-networking',
  '--no-first-run',
  `--user-data-dir=${dir}`,
  '--remote-debugging-port=0',
  'about:blank',
]);
try {
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    chrome.stderr.on('data', (b) => {
      log += b;
      const match = log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1]);
    });
    chrome.on('error', reject);
    setTimeout(() => reject(Error('Chrome endpoint timeout')), 15000).unref();
  });
  const ws = new globalThis.WebSocket(endpoint);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let sequence = 0;
  const pending = new Map();
  const requests = [];
  const blocked = [];
  const call = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.reject(Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
    }
    if (m.method === 'Fetch.requestPaused') {
      const url = m.params.request.url;
      requests.push(url);
      const allowed =
        url.startsWith(origin + '/') ||
        url.startsWith('data:') ||
        url.startsWith('blob:' + origin + '/');
      if (!allowed) blocked.push(url);
      void call(
        allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest',
        allowed
          ? { requestId: m.params.requestId }
          : { requestId: m.params.requestId, errorReason: 'BlockedByClient' },
        m.sessionId,
      );
    }
  };
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, sessionId);
  await call('Page.enable', {}, sessionId);
  await call('Page.navigate', { url: origin }, sessionId);
  const evaluate = async (expression) => {
    const r = await call(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (r.exceptionDetails) {
      const diagnostic = await call(
        'Runtime.evaluate',
        {
          expression: `(async () => ({body:document.body.innerText, phase:window.harnessPhase,
          ledger:(await import('/controller.ts')).ledger}))()`,
          returnByValue: true,
          awaitPromise: true,
        },
        sessionId,
      );
      await writeFile(
        path.join(dir, 'failure.json'),
        JSON.stringify(
          { error: r.exceptionDetails, diagnostic: diagnostic.result.value, requests, blocked },
          null,
          2,
        ),
      );
      console.error('Browser failure evidence: ' + path.join(dir, 'failure.json'));
      ws.close();
      throw Error(JSON.stringify(r.exceptionDetails));
    }
    return r.result.value;
  };
  // Await actual DOM updates, not fixed race-simulation sleeps. Timeout only bounds a broken journey.
  await evaluate(`window.waitHarness = predicate => new Promise((resolve, reject) => {
    let observer; const check = () => { if(predicate()) { observer?.disconnect(); clearTimeout(timer); resolve(true); } };
    const timer = setTimeout(() => { observer?.disconnect(); reject(Error('DOM journey timeout')); }, 10000);
    observer = new MutationObserver(check); observer.observe(document.body, {subtree:true,childList:true,attributes:true}); check();
  }); window.buttonHarness = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
  waitHarness(() => !!buttonHarness('View details'))`);
  const journeys = [];
  for (const scenario of [
    'review',
    'review-revoked',
    'review-old-cycle',
    'review-replaced',
    'review-wrong-role',
    'review-not-independent',
    'review-frozen',
    'review-withdrawn',
  ]) {
    const result = await evaluate(`(async () => {
      window.harnessPhase = 'scenario:' + ${JSON.stringify(scenario)};
      const select = document.getElementById('scenario'); select.value = ${JSON.stringify(scenario)};
      select.dispatchEvent(new Event('change', {bubbles:true}));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await waitHarness(() => !!buttonHarness('View details'));
      buttonHarness('View details').click();
      await waitHarness(() => !!buttonHarness('Open follow-through'));
      buttonHarness('Open follow-through').click();
      await waitHarness(() => !!buttonHarness('Fictional follow-through'));
      buttonHarness('Fictional follow-through').click();
      await waitHarness(() => document.body.textContent.includes('Current authority:') &&
        !document.body.textContent.includes('Loading participants and history'));
      const controller = await import('/controller.ts');
      const accept = buttonHarness('Accept completion independently');
      if (${JSON.stringify(scenario)} === 'review') {
        if(!accept) throw Error('Current reviewer action absent');
        accept.click();
        await waitHarness(() => document.body.textContent.includes('Change recorded. Refreshing current server state.'));
        if(controller.state.commitment.status !== 'fulfilled') throw Error('Expected fictional fulfilled snapshot');
      } else {
        if(accept && !accept.matches(':disabled')) throw Error('Ineligible fixture exposes enabled completion action');
        if(controller.state.commitment.status !== 'submitted') throw Error('Fictional completion state changed');
        if(controller.ledger.some(x => x.name === 'actOnDecisionCommitment')) throw Error('Unexpected mutation request');
      }
      return {scenario:${JSON.stringify(scenario)}, status:controller.state.commitment.status,
        acceptanceVisible:!!accept, requests:controller.ledger.map(x => x.name)};
    })()`);
    journeys.push(result);
  }
  for (const scenario of [
    'draft-edit',
    'proposed-edit',
    'populated',
    'immutable-superseded',
    'immutable-archived',
    'draft-edit-unauthorized',
  ]) {
    journeys.push(
      await evaluate(`(async () => {
      window.harnessPhase = 'scenario:' + ${JSON.stringify(scenario)};
      const select = document.getElementById('scenario'); select.value = ${JSON.stringify(scenario)};
      select.dispatchEvent(new Event('change', {bubbles:true}));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await waitHarness(() => !!buttonHarness('View details'));
      buttonHarness('View details').click();
      await waitHarness(() => document.querySelector('[aria-label="Close decision details"]'));
      const controller = await import('/controller.ts');
      const edit = buttonHarness('Edit');
      if (['draft-edit','proposed-edit'].includes(${JSON.stringify(scenario)})) {
        if(!edit) throw Error('Draft/proposed edit capability absent');
        window.harnessPhase += ':edit';
        edit.click();
        await waitHarness(() => !!document.getElementById('Save changes-title'));
        const input = document.getElementById('Save changes-title');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Fictional revised');
        input.dispatchEvent(new Event('input', {bubbles:true}));
        await new Promise(resolve => requestAnimationFrame(resolve));
        window.harnessPhase += ':save';
        buttonHarness('Save changes').click();
        await waitHarness(() => document.body.textContent.includes('Decision updated.'));
        await waitHarness(() => [...document.querySelectorAll('h2')].some(h => h.textContent === 'Fictional revised'));
        if(controller.state.decision.version !== 2 || controller.state.decisionAudit.length !== 1)
          throw Error('Incorrect fictional edit snapshot');
      } else {
        if(edit) throw Error('Immutable/unauthorized decision exposes edit');
        const before = JSON.stringify(controller.state);
        const bridge = await import('/bridge.ts');
        const response = await bridge.invoke('updateDecision', {
          decisionId:controller.state.decision.id, expectedVersion:1,
          patch:{title:'Fictional revised'}, clientRequestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
        const expected = ${JSON.stringify(scenario)} === 'draft-edit-unauthorized' ? 'FORBIDDEN' : 'INVALID_TRANSITION';
        if(response.ok || response.error.code !== expected || JSON.stringify(controller.state) !== before)
          throw Error('Decision rejection/context mismatch');
      }
      return {scenario:${JSON.stringify(scenario)}, decisionStatus:controller.state.decision.status,
        version:controller.state.decision.version, auditCount:controller.state.decisionAudit.length,
        editVisible:!!edit};
    })()`),
    );
  }
  const result = await call(
    'Runtime.evaluate',
    { expression: 'document.body.innerText', returnByValue: true },
    sessionId,
  );
  if (!result.result.value.includes('Fictional local decision'))
    throw Error('App fixture not rendered');
  if (blocked.length) throw Error('External application requests: ' + blocked.join(','));
  await writeFile(
    path.join(dir, 'evidence.json'),
    JSON.stringify({ origin, requests, blocked, rendered: true, journeys }, null, 2),
  );
  console.log(dir);
  ws.close();
} finally {
  chrome.kill();
}
