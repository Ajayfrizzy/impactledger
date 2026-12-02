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
          active:document.activeElement.outerHTML}))()`,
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
    let observer; const check = () => { if(predicate()) { observer?.disconnect(); document.removeEventListener('focusin',check); clearTimeout(timer); resolve(true); } };
    const timer = setTimeout(() => { observer?.disconnect(); reject(Error('DOM journey timeout')); }, 10000);
    document.addEventListener('focusin',check); observer = new MutationObserver(check); observer.observe(document.body, {subtree:true,childList:true,attributes:true}); check();
  }); window.buttonHarness = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
  waitHarness(() => !!buttonHarness('View details'))`);
  const journeys = [];
  for (const scenario of ['permission','stale-retry','loading']) {
    const observed = await evaluate(`(async () => {
      const s = document.getElementById('scenario'); s.value=${JSON.stringify(scenario)};
      s.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if (${JSON.stringify(scenario)} === 'loading') {
        await waitHarness(()=>document.body.innerText.includes('Loading decisions'));
        buttonHarness('Release held responses').click();
        await waitHarness(()=>!!buttonHarness('View details'));
      } else {
        await waitHarness(()=>!!buttonHarness('Try again'));
        const previousRetry=buttonHarness('Try again'); previousRetry.focus(); previousRetry.click();
        if (${JSON.stringify(scenario)} === 'stale-retry') {
          await waitHarness(()=>!!buttonHarness('View details'));
          if (buttonHarness('Try again')) throw Error('Successful read retry left stale error');
        } else {
          await waitHarness(()=>!!buttonHarness('Try again') && document.activeElement === document.querySelector('.state-panel--error') && document.body.innerText.includes('Fictional permission denied.'));
          if (!document.body.innerText.includes('Fictional permission denied.')) throw Error('Lost persistent failure: '+document.body.innerText);
        }
      }
      return {scenario:${JSON.stringify(scenario)},text:document.body.innerText,active:document.activeElement.outerHTML};
    })()`); journeys.push(observed);
  }
  if(blocked.length) throw Error('Unexpected external request');
  await writeFile(path.join(dir,'evidence.json'),JSON.stringify({origin,requests,blocked,journeys,humanEvidence:false},null,2));
  console.log(dir); ws.close();
} finally {chrome.kill();}
