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

  await call('Emulation.setDeviceMetricsOverride',{width:320,height:900,deviceScaleFactor:1,mobile:false},sessionId);
  const data=await evaluate(`(async()=>{
    const sel=document.getElementById('scenario');sel.value='review';sel.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    await waitHarness(()=>!!buttonHarness('View details'));buttonHarness('View details').click();
    await waitHarness(()=>!!buttonHarness('Open follow-through'));buttonHarness('Open follow-through').click();
    await waitHarness(()=>!!buttonHarness('Fictional follow-through'));buttonHarness('Fictional follow-through').click();
    await waitHarness(()=>!!buttonHarness('Refresh Jira evidence'));
    const result={before:{viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
      columns:getComputedStyle(document.querySelector('.workspace')).gridTemplateColumns},probes:[]};
    for(const [selector,property,value] of [['.detail-column','min-width','0'],['.workspace','grid-template-columns','minmax(0,1fr)']]){
      const e=document.querySelector(selector),old=e.getAttribute('style');e.style.setProperty(property,value);
      result.probes.push({selector,property,value,scrollWidth:document.documentElement.scrollWidth,
        columns:getComputedStyle(document.querySelector('.workspace')).gridTemplateColumns,
        bounds:{left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right},
        overflowing:[...document.querySelectorAll('#root *')].filter(x=>x.getBoundingClientRect().right>innerWidth+1).map(x=>({tag:x.tagName,class:x.className,text:x.textContent.slice(0,80)})).slice(0,10)});
      if(old===null)e.removeAttribute('style');else e.setAttribute('style',old);
    }
    return result;})()`);
  await writeFile('/tmp/rg01i-reflow-cause.json',JSON.stringify({data,blocked},null,2));
  if(blocked.length)throw Error('External request');ws.close();
} finally { chrome.kill(); }
