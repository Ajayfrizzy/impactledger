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

  const schemes=[];
  await evaluate(`(async()=>{const m=document.createElement('meta');m.name='color-scheme';m.content='light dark';document.head.append(m);
    const sel=document.getElementById('scenario');sel.value='review';sel.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await waitHarness(()=>!!buttonHarness('View details'));
    buttonHarness('View details').click();await waitHarness(()=>!!buttonHarness('Open follow-through'));buttonHarness('Open follow-through').click();
    await waitHarness(()=>!!buttonHarness('Fictional follow-through'));buttonHarness('Fictional follow-through').click();
    await waitHarness(()=>!!buttonHarness('Refresh Jira evidence')&&!document.body.textContent.includes('Loading participants and history'));return true;})()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
  for(const preference of ['light','dark']){
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:preference}]},sessionId);
    const measurements=await evaluate(`(()=>{
      const rgb=c=>c.match(/[\\d.]+/g).map(Number),lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
      const bg=e=>{let c=[255,255,255],chain=[];for(let p=e;p;p=p.parentElement)chain.unshift(p);for(const p of chain){const s=getComputedStyle(p);if(s.backgroundImage!=='none')throw Error('Image background');const a=rgb(s.backgroundColor);c=a.slice(0,3).map((v,i)=>v*(a[3]??1)+c[i]*(1-(a[3]??1)));}return c;};
      return [...document.querySelectorAll('#root button,#root input,#root select,#root textarea')].filter(e=>!e.matches(':disabled')&&e.getBoundingClientRect().width>0).map(e=>{
        e.focus();const s=getComputedStyle(e),adjacent=bg(e.parentElement),a=lum(rgb(s.outlineColor)),b=lum(adjacent);return{tag:e.tagName,name:e.getAttribute('aria-label')||e.textContent.trim().slice(0,100),
          outline:s.outline,focusVisible:e.matches(':focus-visible'),background:s.backgroundColor,adjacentBackground:adjacent,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};});})()`);
    if(measurements.some(x=>x.contrast<3||!x.focusVisible))throw Error('Native commitment focus regression');
    schemes.push({preference,measurements});
    const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true},sessionId);
    await writeFile(path.join(artifacts,'10-commitment-'+preference+'-focus.png'),Buffer.from(shot.data,'base64'));
  }
  if(blocked.length)throw Error('External request');
  await writeFile(path.join(artifacts,'commitment-focus-measurements.json'),JSON.stringify({environment,schemes,requests,blocked,exceptions,consoleEvents,logEntries},null,2));
  ws.close();console.log('Commitment focus styles passed');
} finally {chrome.kill();}
