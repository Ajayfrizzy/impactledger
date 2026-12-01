// Additional test-only verification: CDP request containment and actual Chromium render evidence.
import { setTimeout } from 'node:timers';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const artifacts = '/Users/oluwaseun/Desktop/impactledger/docs/reports/evidence/R-G01H-local-accessibility';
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
  const observations = [];
  const capture = async (name) => {
    const screenshot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, sessionId);
    await writeFile(path.join(artifacts, name + '.png'), Buffer.from(screenshot.data, 'base64'));
  };
  const record = async (name, details = {}) => {
    console.log('Observation: ' + name);
    const dom = await evaluate(`({
      text:document.body.innerText,
      active:{tag:document.activeElement?.tagName,id:document.activeElement?.id,text:document.activeElement?.textContent?.trim().slice(0,180),
        outline:getComputedStyle(document.activeElement).outline,outlineOffset:getComputedStyle(document.activeElement).outlineOffset,
        focusVisible:document.activeElement?.matches(':focus-visible')},
      regions:[...document.querySelectorAll('[role="status"],[role="alert"],[aria-live]')].map(e=>({role:e.getAttribute('role'),live:e.getAttribute('aria-live'),text:e.textContent.trim()})),
      viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scrollWidth:document.documentElement.scrollWidth},
      fields:[...document.querySelectorAll('input,textarea,select')].map(e=>({id:e.id,labels:[...e.labels||[]].map(l=>l.textContent.trim()),
        invalid:e.getAttribute('aria-invalid'),describedby:e.getAttribute('aria-describedby'),required:e.required,disabled:e.matches(':disabled')}))
    })`);
    observations.push({ name, details, dom });
    await writeFile(path.join(artifacts,'observations.partial.json'),JSON.stringify({observations},null,2));
  };
  const choose = async (name, ready) => {
    await call('Target.activateTarget',{targetId});await call('Page.bringToFront',{},sessionId);
    await evaluate(`(async()=>{const s=document.getElementById('scenario');s.value=${JSON.stringify(name)};
      s.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      await waitHarness(()=>${ready});return true;})()`);
  };
  const click = async label => evaluate(`buttonHarness(${JSON.stringify(label)}).click()`);
  const wait = async expression => evaluate(`waitHarness(()=>${expression})`);
  const key = async (name,code,virtual,modifiers=0) => {
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:name,code,windowsVirtualKeyCode:virtual,
      ...(['Enter','Space'].includes(code)?{text:code==='Enter'?'\r':' ',unmodifiedText:code==='Enter'?'\r':' '}:{}),modifiers},sessionId);
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,windowsVirtualKeyCode:virtual,modifiers},sessionId);
  };
  const detail = async () => { await click('View details'); await wait(`!!document.querySelector('[aria-label="Close decision details"]')`); };
  const fill = async (id,value) => evaluate(`(async()=>{const e=document.getElementById(${JSON.stringify(id)});
    const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});
    e.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>requestAnimationFrame(r));return true;})()`);

  await choose('populated', `!!buttonHarness('View details')`);
  await evaluate(`buttonHarness('Create decision').focus()`);
  const order = [];
  for (let i=0;i<12;i++) {
    order.push(await evaluate(`({tag:document.activeElement.tagName,id:document.activeElement.id,
      name:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent?.trim().slice(0,80),
      labels:[...document.activeElement.labels||[]].map(l=>l.textContent.trim()),focusVisible:document.activeElement.matches(':focus-visible')})`));
    await key('Tab','Tab',9);
  }
  const reverse = [];
  for (let i=0;i<6;i++) {
    await key('Tab','Tab',9,8);
    reverse.push(await evaluate(`({tag:document.activeElement.tagName,id:document.activeElement.id,
      name:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent?.trim().slice(0,80)})`));
  }
  await record('automated-tab-order',{forward:order,reverse});
  await call('Page.bringToFront',{},sessionId);
  await evaluate(`buttonHarness('View details').focus()`);
  await key('Enter','Enter',13);
  await wait(`!!document.querySelector('[aria-label="Close decision details"]')`);
  await record('enter-opens-decision');
  await capture('01-register-detail');
  await key('Escape','Escape',27);
  await record('escape-on-nonmodal-decision');

  await choose('review', `!!buttonHarness('View details')`);
  await detail();await click('Open follow-through');await wait(`!!buttonHarness('Fictional follow-through')`);
  await evaluate(`buttonHarness('Fictional follow-through').focus()`);
  await key(' ','Space',32);
  await wait(`document.querySelector('[aria-label="Commitment details"] h4')?.textContent==='Fictional follow-through'`);
  await wait(`document.activeElement===document.querySelector('[aria-label="Commitment details"] h4')`);
  await record('space-opens-commitment-focus');
  await capture('02-commitment-focus');
  await call('Accessibility.getFullAXTree',{},sessionId).then(tree=>writeFile(path.join(artifacts,'commitment-accessibility-tree.json'),JSON.stringify(tree,null,2)));
  await key('Escape','Escape',27);
  await wait(`!document.querySelector('[aria-label="Commitment details"]')`);
  await record('commitment-escape-restoration');

  await choose('validation', `!!buttonHarness('View details')`);
  await click('Create decision');await wait(`!!document.getElementById('Create decision-title')`);
  await evaluate(`document.querySelector('.decision-form button[type="submit"]').click()`);
  await record('empty-form-native-validation',await evaluate(`({validationMessage:document.getElementById('Create decision-title').validationMessage,
    valid:document.getElementById('Create decision-title').validity.valid})`));
  await fill('Create decision-title','reject');await fill('Create decision-description','Only deterministic fictional data.');
  await fill('Create decision-rationale','Accessibility verification.');
  await evaluate(`document.querySelector('.decision-form button[type="submit"]').click()`);
  await wait(`!!document.getElementById('Create decision-title-error')`);
  await record('scripted-validation-rejection',await evaluate(`({title:document.getElementById('Create decision-title').value,
    description:document.getElementById('Create decision-description').value,rationale:document.getElementById('Create decision-rationale').value})`));
  await capture('03-validation-error');
  await fill('Create decision-title','Fictional revised');
  await record('corrected-input-not-submitted',{reason:'Successful creation unsupported; no corrected create mutation invoked.'});
  await click('Cancel');await record('create-cancel-focus');

  await choose('loading', `document.body.textContent.includes('Loading decisions…')`);
  await record('loading-status');await capture('04-loading');
  await click('Release held responses');await wait(`!!buttonHarness('View details')`);
  await record('loading-explicit-release');
  await choose('permission', `!!document.querySelector('[role="alert"]')`);
  await record('permission-error');await capture('05-permission-error');
  const callsBefore = await evaluate(`import('/controller.ts').then(c=>c.ledger.length)`);
  await evaluate(`buttonHarness('Try again').focus()`);await key('Enter','Enter',13);
  await wait(`!!document.querySelector('[role="alert"]')`);
  await record('permission-explicit-retry',{before:callsBefore,after:await evaluate(`import('/controller.ts').then(c=>c.ledger.length)`),
    result:'The supported persistent permission denial remains an error; no success fabricated.'});
  await choose('stale-retry', `!!buttonHarness('View details')||!!buttonHarness('Try again')`);
  await record('stale-retry-visible-state');
  if(await evaluate(`!!buttonHarness('Try again')`)) {
    await click('Try again');await wait(`!!buttonHarness('View details')`);await record('stale-retry-explicit-recovery');
  }

  await choose('evidence-loading', `!!buttonHarness('View details')`);await detail();
  await click('Open follow-through');await wait(`!!buttonHarness('Fictional follow-through')`);await click('Fictional follow-through');
  await wait(`!!buttonHarness('Refresh Jira evidence')`);
  await click('Refresh Jira evidence');await click('Refresh observed progress');
  await wait(`document.body.textContent.includes('Verifying Jira evidence…')`);
  await record('evidence-progress-loading');
  await click('Release held responses');
  await wait(`!document.body.textContent.includes('Verifying Jira evidence…')&&!document.body.textContent.includes('Observing at most 150 records…')`);
  await record('evidence-progress-released');

  // Rendered computed-style colors on opaque, non-image backgrounds; no generic token-only audit.
  await choose('populated', `!!buttonHarness('View details')`);await detail();
  await call('Page.bringToFront',{},sessionId);
  await evaluate(`buttonHarness('View details').focus()`);await key('Tab','Tab',9,8);await key('Tab','Tab',9);
  const contrast = await evaluate(`(()=>{
    const rgb=c=>c.match(/[\\d.]+/g)?.map(Number)||[];
    const blend=(a,b)=>a.slice(0,3).map((v,i)=>v*(a[3]??1)+b[i]*(1-(a[3]??1)));
    const bg=e=>{const chain=[];for(let p=e;p;p=p.parentElement)chain.unshift(p);let c=[255,255,255];
      for(const p of chain){const s=getComputedStyle(p);if(s.backgroundImage!=='none')throw Error('Image background unsupported');c=blend(rgb(s.backgroundColor),c);}return c;};
    const lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
    const samples=[];
    for(const selector of ['.summary','.decision-card__footer span','.button--primary','.lozenge--approved','.export-warning','.button--link']){
      const e=document.querySelector(selector);if(!e)continue;const s=getComputedStyle(e);const background=bg(e);
      samples.push({selector,text:e.textContent.trim().slice(0,90),foreground:s.color,background,fontSize:s.fontSize,fontWeight:s.fontWeight,
        ratio:ratio(rgb(s.color),background),opacity:s.opacity});}
    const e=buttonHarness('View details');const s=getComputedStyle(e);samples.push({selector:'View details keyboard outline',
      focusVisible:e.matches(':focus-visible'),outline:s.outline,outlineOffset:s.outlineOffset,
      outlineColor:s.outlineColor,adjacentBackground:bg(e.parentElement),ratio:ratio(rgb(s.outlineColor),bg(e.parentElement))});
    return samples;})()`);
  await record('rendered-color-contrast',{samples:contrast});await capture('06-focus-contrast');
  await choose('permission', `!!document.querySelector('[role="alert"]')`);
  const errorContrast = await evaluate(`(()=>{const e=document.querySelector('[role="alert"] h2');const s=getComputedStyle(e);const p=getComputedStyle(e.closest('.register-column'));
    return {foreground:s.color,background:p.backgroundColor,fontSize:s.fontSize,fontWeight:s.fontWeight};})()`);
  await record('error-color-sample',errorContrast);

  const reflow=[];
  for(const width of [640,320]) {
    await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false},sessionId);
    for(const scenario of ['draft-edit','review']) {
      await choose(scenario, `!!buttonHarness('View details')`);await detail();
      if(scenario==='draft-edit'){await click('Edit');await wait(`!!document.getElementById('Save changes-title')`);}
      else {await click('Open follow-through');await wait(`!!buttonHarness('Fictional follow-through')`);await click('Fictional follow-through');await wait(`!!buttonHarness('Refresh Jira evidence')`);}
      const layout = await evaluate(`({width:innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
        overflowing:[...document.querySelectorAll('#root *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left < -1)}).map(e=>({tag:e.tagName,class:e.className,
          text:e.textContent.trim().slice(0,100),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right})).slice(0,30)})`);
      reflow.push({scenario,width,layout});await record('reflow-'+scenario+'-'+width,layout);
      await capture('07-reflow-'+scenario+'-'+width);
    }
  }
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},sessionId);
  await writeFile(path.join(artifacts,'observations.json'),JSON.stringify({observations,reflow,contrast},null,2));
  if (blocked.length) throw Error('External application requests: ' + blocked.join(','));
  await writeFile(
    path.join(artifacts, 'browser-evidence.json'),
    JSON.stringify({ environment, finishedAt:new Date().toISOString(), origin, requests, responses, blocked, websockets, consoleEvents, exceptions, logEntries, rendered: true, journeys }, null, 2),
  );
  console.log(artifacts);
  ws.close();
} finally {
  chrome.kill();
}
