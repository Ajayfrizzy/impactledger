// Additional test-only verification: CDP request containment and actual Chromium render evidence.
import { setTimeout } from 'node:timers';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const artifacts = '/Users/oluwaseun/Desktop/impactledger/docs/reports/evidence/R-G01I-accessibility-remediation';
await mkdir(artifacts, { recursive:true });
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
  const consoleEvents = [], exceptions = [], logEntries = [], responses = [], websockets = [];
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
    if(m.method==='Runtime.consoleAPICalled')consoleEvents.push(m.params);
    if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params);
    if(m.method==='Log.entryAdded')logEntries.push(m.params.entry);
    if(m.method==='Network.responseReceived')responses.push({url:m.params.response.url,status:m.params.response.status,type:m.params.type});
    if(m.method==='Network.webSocketCreated') {websockets.push(m.params.url);if(!m.params.url.startsWith('ws://127.0.0.1:5173/'))blocked.push(m.params.url);}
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
  for(const method of ['Runtime.enable','Network.enable','Log.enable','Accessibility.enable'])await call(method,{},sessionId);
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},sessionId);
  const environment = { browser:await call('Browser.getVersion'), startedAt:new Date().toISOString(), viewport:{width:1280,height:900,deviceScaleFactor:1} };

  await call('Page.navigate', { url: origin }, sessionId);
  await call('Target.activateTarget',{targetId});
  await call('Page.bringToFront',{},sessionId);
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
          ledger:(await import('/controller.ts')).ledger, focusEvents:window.iFocusEvents, save:window.iSave,active:document.activeElement.outerHTML,hasFocus:document.hasFocus()}))()`,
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
  await evaluate(`window.iFocusEvents=[];document.addEventListener('focusin',e=>iFocusEvents.push({tag:e.target.tagName,role:e.target.getAttribute('role'),text:e.target.textContent.slice(0,80),at:performance.now()}));true`);
  await evaluate(`window.waitFocusHarness=predicate=>new Promise((resolve,reject)=>{
    const done=()=>{document.removeEventListener('focusin',check);clearTimeout(timer);resolve(true)};
    const check=()=>{if(predicate())done()};
    const timer=setTimeout(()=>{document.removeEventListener('focusin',check);reject(Error('Focus target timeout'))},10000);
    document.addEventListener('focusin',check);check();});true`);

  const measurements=[];
  for(const width of [320,400,640,1280])for(const scenario of ['draft-edit','review']){
    await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false},sessionId);
    const data=await evaluate(`(async()=>{
      const sel=document.getElementById('scenario');sel.value=${JSON.stringify(scenario)};sel.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await waitHarness(()=>!!buttonHarness('View details'));
      buttonHarness('View details').click();await waitHarness(()=>!!document.querySelector('[aria-label="Close decision details"]'));
      if(${JSON.stringify(scenario)}==='draft-edit'){buttonHarness('Edit').click();await waitHarness(()=>!!document.getElementById('Save changes-title'));}
      else {buttonHarness('Open follow-through').click();await waitHarness(()=>!!buttonHarness('Fictional follow-through'));buttonHarness('Fictional follow-through').click();await waitHarness(()=>!!buttonHarness('Refresh Jira evidence'));}
      const bounds=e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,width:r.width,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth}};
      return {viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,
        gridTracks:getComputedStyle(document.querySelector('.workspace')).gridTemplateColumns,
        elements:['.workspace','.register-column','.detail-column','.detail-panel','[aria-label="Commitment details"]'].map(selector=>{
          const e=document.querySelector(selector);return e&&{selector,...bounds(e),minWidth:getComputedStyle(e).minWidth}}).filter(Boolean),
        controls:[...document.querySelectorAll('#root button,#root input,#root select,#root textarea')].filter(e=>e.getBoundingClientRect().width>0).map(e=>({tag:e.tagName,id:e.id,name:e.getAttribute('aria-label')||e.textContent.trim().slice(0,100),disabled:e.matches(':disabled'),...bounds(e)}))};})()`);
    if(data.documentWidth!==width||data.controls.some(e=>e.left < -1||e.right>width+1))throw Error('Control/geometry overflow');
    measurements.push({scenario,...data});
  }
  if(blocked.length)throw Error('External request');
  await writeFile(path.join(artifacts,'layout-element-bounds.json'),JSON.stringify({environment,measurements,requests,blocked,exceptions,logEntries},null,2));
  console.log('Eight layout/control bounds checks passed');ws.close();
} finally {chrome.kill();}
