// Reuses the historical isolated Chromium/CDP approach. All page requests are loopback-contained.
import { spawn } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { setTimeout, clearTimeout } from 'node:timers';
import { mkdtemp, writeFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const evidence = new URL('../../docs/archive/reports/evidence/R-G03C/', import.meta.url).pathname;
const profile = await mkdtemp(join(tmpdir(), 'impactledger-rg04a-chrome-')),
  downloads = await mkdtemp(join(tmpdir(), 'impactledger-rg04a-downloads-'));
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
  scope:
    'Actual current React App + real local services/FakeStorage;Jira/Graph explicitly simulated;no human/hosted accessibility claim',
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
        url.startsWith('http://127.0.0.1:5194/') ||
        url.startsWith('data:') ||
        url.startsWith('blob:http://127.0.0.1:5194/');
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
      `[...document.querySelectorAll('button,summary,a')].filter(${visible}).some(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`,
    );
    return evaluate(
      `(()=>{const e=[...document.querySelectorAll('button,summary,a')].filter(${visible}).find(e=>e.textContent.trim()===${JSON.stringify(label)} && (${JSON.stringify(label)}!=='View details'||e.closest('article')?.textContent.includes('Fictional credential migration')));if(!e)throw Error('Missing control '+${JSON.stringify(label)});if(e.disabled)throw Error('Disabled control '+${JSON.stringify(label)});e.click();return true;})()`,
    );
  };
  const fill = async (label, text) => {
    await evaluate(
      `(()=>{const l=[...document.querySelectorAll('label')].filter(${visible}).find(e=>e.textContent.trim().startsWith(${JSON.stringify(label)}));const e=l?.querySelector('input,textarea');if(!e)throw Error('Missing field '+${JSON.stringify(label)});e.focus();e.select();})()`,
    );
    await call('Input.insertText', { text });
  };
  const select = async (label, text) =>
    evaluate(
      `(()=>{const l=[...document.querySelectorAll('label')].filter(${visible}).find(e=>e.textContent.trim().startsWith(${JSON.stringify(label)}));const e=l?.querySelector('select');const option=[...e.options].find(o=>o.textContent.includes(${JSON.stringify(text)}));if(!option)throw Error('Missing option');e.value=option.value;e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  const idleCase = () =>
    wait(
      "![...document.querySelectorAll('[role=status]')].filter(e=>e.getClientRects().length).some(e=>e.textContent.includes('Loading resolution case'))",
    );
  const nav = async (label) => {
    await wait(
      "!!document.querySelector('.product-shell')?.getClientRects().length && !document.body.innerText.includes('Checking current viewer context')",
    );
    await evaluate(
      `(()=>{const d=document.querySelector('.mobile-navigation');if(d&&getComputedStyle(d).display!=='none')d.open=true;})()`,
    );
    await wait(
      `[...document.querySelectorAll('.product-sidebar nav button')].filter(${visible}).some(e=>e.textContent.trim()===${JSON.stringify(label)})`,
    );
    await evaluate(
      `(()=>{const e=[...document.querySelectorAll('.product-sidebar nav button')].filter(${visible}).find(e=>e.textContent.trim()===${JSON.stringify(label)});if(!e)throw Error('Missing nav '+${JSON.stringify(label)});e.click();})()`,
    );
    await wait(
      `document.querySelector('#product-page-heading')?.textContent===${JSON.stringify(label)}`,
    );
  };
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await call('Page.navigate', { url: 'http://127.0.0.1:5194/' });
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.getClientRects().length && e.textContent==='View details')",
  );
  await click('View details');
  await wait("document.body.innerText.includes('Audit history')");
  for (const label of [
    'Overview',
    'Decisions',
    'Impact map',
    'Resolution cases',
    'Commitments',
    'Dependency workspaces',
    'My work',
    'Consequence timeline',
    'Data and lifecycle',
  ]) {
    await nav(label);
    console.log('Screen', label);
    await mkdir(evidence + 'screenshots', { recursive: true });
    const screenShot = await call('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    });
    await writeFile(
      evidence + 'screenshots/screen-' + label.toLowerCase().replaceAll(' ', '-') + '.png',
      Buffer.from(screenShot.data, 'base64'),
    );
    result.screens.push({
      screen: label,
      heading: await evaluate("document.querySelector('h1')?.textContent"),
      focus: await evaluate('document.activeElement?.id'),
      status: 'PASS',
    });
  }
  await nav('Overview');
  await click('Load selected overview panel');
  await wait("document.body.innerText.includes('Open decision')");
  await click('Open decision');
  await wait("document.querySelector('#product-page-heading')?.textContent === 'Decisions'");
  await nav('Decisions');
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Version '))",
  );
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Version '))",
  );
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Version ')).click()",
  );
  await wait("document.body.innerText.includes('Assess impact of this change')");
  await click('Assess impact of this change');
  await click('Generate assessment');
  await wait("!document.body.innerText.includes('Generating a bounded impact assessment')");
  result.journeys.push({
    step: 'Overview review queue -> actual proposed decision -> historical comparison -> explicit Jira assessment',
    status: 'PASS LOCAL',
    provider: 'SIMULATED',
  });
  await select('Selected decision', 'Fictional credential migration');
  await nav('Decisions');
  await wait("document.body.innerText.includes('Authored original decision')");
  await nav('Decisions');
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Version '))",
  );
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Version ')).click()",
  );
  await wait("document.body.innerText.includes('Assess impact of this change')");
  await click('Assess impact of this change');
  await nav('Impact map');
  await click('Generate assessment');
  await wait("!document.body.innerText.includes('Generating a bounded impact assessment')");
  result.journeys.push({
    step: 'Explicit Jira impact assessment',
    text: await evaluate('document.body.innerText'),
    provider: 'SIMULATED',
  });
  // Keep a complete textual control inventory to make genuine browser actions reviewable.
  await writeFile(evidence + 'browser-map.txt', await evaluate('document.body.innerText'));
  console.log('Graph context');
  await click('Discover organizational context');
  await wait("document.querySelector('.unified-impact-map svg')");
  await click('Use accessible list');
  await writeFile(
    evidence + 'browser-organizational-map.txt',
    await evaluate('document.body.innerText'),
  );
  await evaluate(
    `(()=>{const buttons=[...document.querySelectorAll('button')].filter(${visible});const e=buttons.find(e=>(e.getAttribute('aria-label')||e.textContent).startsWith('Inspect relationship')&&(e.getAttribute('aria-label')||e.textContent).toLowerCase().includes('goal'));if(!e)throw Error('No real local goal finding');e.click();})()`,
  );
  await click('Select resolution candidate');
  await wait("document.body.innerText.includes('Create authored case')");
  console.log('Case creation');
  const caseTitle = 'Browser verified consequence case';
  await fill('Case title', caseTitle);
  await fill(
    'Your impact assessment',
    'Current simulated Graph relationship was revalidated by the actual case service.',
  );
  await fill('Your proposed resolution', 'Coordinate accepted migration and independent review.');
  await click('Create authored case');
  await wait('document.querySelector(\'[aria-label="Resolution case detail"]\')');
  await idleCase();
  console.log('Case response');
  await click('Begin assessment');
  await idleCase();
  await fill('Participant to nominate or address', 'manager');
  await fill(
    'Participant management reason',
    'Manager explicitly requires this responsible participant',
  );
  await click('Nominate required participant');
  await idleCase();
  await click('Accept my responsibility for current terms');
  await idleCase();
  await fill(
    'Participant response reason',
    'Review the proposed migration before accepting a revision',
  );
  await click('Challenge impact with reason');
  await idleCase();
  await fill('Participant response reason', 'Current terms need an agreed replacement');
  await click('Decline responsibility with reason');
  await idleCase();
  await click('Accept my responsibility for current terms');
  await idleCase();
  console.log('Negotiation');
  await fill('Alternative case resolution', 'Revised explicitly accepted migration resolution');
  await click('Submit immutable proposal');
  await wait("document.body.innerText.includes('Accept these exact proposal terms myself')");
  await idleCase();
  await click('Accept these exact proposal terms myself');
  await wait("document.body.innerText.includes('Apply exact accepted terms atomically')");
  await idleCase();
  await wait(
    "[...document.querySelectorAll('button')].some((e)=>e.textContent==='Apply exact accepted terms atomically'&&!e.disabled)",
  );
  await click('Apply exact accepted terms atomically');
  await wait(
    "document.body.innerText.includes('Proposed resolution: Revised explicitly accepted migration resolution')",
  );
  await idleCase();
  await click('Accept my responsibility for current terms');
  await idleCase();
  result.journeys.push({
    step: 'Simulated Graph finding -> server-revalidated case -> challenge/decline -> proposal acceptance and atomic application',
    status: 'PASS LOCAL',
  });
  await writeFile(evidence + 'browser-negotiation.txt', await evaluate('document.body.innerText'));
  await nav('Resolution cases');
  await click('Load resolution cases');
  await wait("document.querySelector('[aria-labelledby=resolution-cases-heading] ul button')");
  await wait('document.querySelector(\'[aria-label="Resolution case detail"]\')');
  await writeFile(evidence + 'browser-cases.txt', await evaluate('document.body.innerText'));
  result.journeys.push({
    step: 'Actual case selection and protected evidence inspection',
    status: 'PASS LOCAL',
  });
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Assess service migration ·')).click()",
  );
  await idleCase();
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Open commitment commitment_')).click()",
  );
  await wait("document.body.innerText.includes('Participation and reviewer consent')");
  await writeFile(evidence + 'browser-commitments.txt', await evaluate('document.body.innerText'));
  result.journeys.push({
    step: 'Actual linked commitment detail and consent controls',
    status: 'PASS LOCAL',
  });
  await evaluate(
    "[...document.querySelectorAll('a')].find(e=>e.textContent==='Dependency workspaces').click()",
  );
  await wait(
    "document.querySelector('#product-page-heading')?.textContent==='Dependency workspaces'",
  );
  await click('Discover dependency workspaces');
  await wait("document.querySelector('.dependency-workspaces ul button')");
  await evaluate("document.querySelector('.dependency-workspaces ul button').click()");
  await wait("document.body.innerText.includes('Load dependency proposals and relationships')");
  await click('Load dependency proposals and relationships');
  await wait("document.body.innerText.includes('Approve my endpoint authority')");
  await click('Approve my endpoint authority');
  await wait(
    "document.body.innerText.includes('Dependency command confirmed by the server') && !document.body.innerText.includes('Approve my endpoint authority')",
  );
  await click('Load dependency proposals and relationships');
  await wait(
    "!document.body.innerText.includes('Working') && document.body.innerText.includes('Approvals: manager')",
  );
  await click('Activate approved dependency');
  await wait("!document.body.innerText.includes('Approve my endpoint authority')");
  result.journeys.push({
    step: 'Actual case-linked commitment -> workspace -> current endpoint approval -> dependency activation before dependent independent fulfillment',
    status: 'PASS LOCAL',
  });
  await nav('Commitments');
  const idleChild = () =>
    wait(
      "![...document.querySelectorAll('button')].filter(e=>e.getClientRects().length).some(e=>e.textContent.includes('Working')) && !document.body.innerText.includes('Loading participants and history')",
    );
  await click('Accept assignment');
  await wait("document.body.innerText.includes('Authored completion note')");
  await fill(
    'Authored completion note',
    'Browser-authored implementation completed after its prerequisite was independently reviewed.',
  );
  await click('Submit for independent review');
  await wait("document.body.innerText.includes('submitted')");
  const switchActor = async (actor) => {
    await evaluate(
      `fetch('/fixture-viewer?actor=${actor}').then(()=>window.dispatchEvent(new Event('focus')))`,
    );
    await wait(
      "document.querySelector('#product-page-heading')?.textContent === 'Decisions' && [...document.querySelectorAll('button')].some(e=>e.getClientRects().length && e.textContent==='View details')",
    );
    await click('View details');
    await wait("document.body.innerText.includes('Audit history')");
    await nav('Commitments');
    await click('Open follow-through');
    await wait(
      "[...document.querySelectorAll('button')].some(e=>e.textContent==='Dependent migration work')",
    );
    await click('Dependent migration work');
    await wait("document.body.innerText.includes('Participation and reviewer consent')");
    await idleChild();
  };
  await switchActor('reviewer');
  await select('Participation role', 'Independent reviewer');
  await click('Offer my participation');
  await wait("document.body.innerText.includes('reviewer: reviewer, offered')");
  await switchActor('manager');
  await select('Existing participant offer', 'reviewer — reviewer');
  await click('Nominate / replace independent reviewer');
  await wait("document.body.innerText.includes('reviewer: reviewer, confirmed')");
  await switchActor('reviewer');
  await select('Participation role', 'Independent reviewer');
  await click('Accept independent reviewer nomination');
  await wait("document.body.innerText.includes('Accept completion independently')");
  await click('Accept completion independently');
  await wait("document.body.innerText.includes('fulfilled')");
  await writeFile(
    evidence + 'browser-independent-review.txt',
    await evaluate('document.body.innerText'),
  );
  result.journeys.push({
    step: 'Actual assignee acceptance and submission, distinct trusted fixture actor offer, manager nomination, independent consent and prerequisite-fenced fulfillment',
    status: 'PASS LOCAL',
  });
  await switchActor('manager');
  await nav('Resolution cases');
  await click('Load resolution cases');
  await wait(
    "[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Assess service migration ·'))",
  );
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.startsWith('Assess service migration ·')).click()",
  );
  await idleCase();
  await fill('Participant to nominate or address', 'manager');
  await fill('Participant management reason', 'Required owner for actual verified closure');
  await click('Nominate required participant');
  await idleCase();
  await click('Accept my responsibility for current terms');
  await idleCase();
  await click('Agree current accepted terms');
  await idleCase();
  await click('Start execution');
  await idleCase();
  await click('Check current execution versions');
  await wait("document.body.innerText.includes('Request independently verified closure')");
  await click('Request independently verified closure');
  await idleCase();
  await wait("document.body.innerText.includes('Verified closure at case')");
  await writeFile(
    evidence + 'browser-verified-closure.txt',
    await evaluate('document.body.innerText'),
  );
  result.journeys.push({
    step: 'Case with genuine linked dependent and independently fulfilled prerequisite -> accepted terms -> execution -> consistency-fenced verified closure',
    status: 'PASS LOCAL',
  });
  await nav('Dependency workspaces');
  await click('Discover dependency workspaces');
  await wait("document.querySelector('.dependency-workspaces ul button')");
  await evaluate("document.querySelector('.dependency-workspaces ul button').click()");
  await wait(
    "document.querySelector('svg[aria-label]') || document.body.innerText.includes('Current dependency health')",
  );
  await writeFile(evidence + 'browser-dependencies.txt', await evaluate('document.body.innerText'));
  result.journeys.push({
    step: 'Workspace selection and approved prerequisite relationship',
    status: 'PASS LOCAL',
  });
  await nav('My work');
  await click('View my assignments');
  await wait("!document.body.innerText.includes('Loading my assignments')");
  await writeFile(evidence + 'browser-my-work.txt', await evaluate('document.body.innerText'));
  await click('Open decision source');
  await wait("document.querySelector('#product-page-heading')?.textContent==='Commitments'");
  result.journeys.push({
    step: 'My work actual assigned record -> corresponding decision and commitment source',
    status: 'PASS LOCAL',
  });
  result.journeys.push({
    step: 'Current actor personal queue through actual service',
    status: 'PASS LOCAL',
  });
  await nav('Consequence timeline');
  await click('Load consequence history');
  await wait("document.body.innerText.includes('observed events')");
  await writeFile(evidence + 'browser-timeline.txt', await evaluate('document.body.innerText'));
  await nav('Impact map');
  await click('Discover organizational context');
  await wait("document.body.innerText.includes('Reassess current-user providers')");
  await click('Reassess current-user providers');
  await wait(
    "!document.body.innerText.includes('Loading organizational context') && [...document.querySelectorAll('button')].some(e=>e.textContent==='Reassess current-user providers' && !e.disabled)",
  );
  result.journeys.push({
    step: 'Verified case closure -> historical timeline -> explicit current provider reassessment;historical proof retained',
    status: 'PASS LOCAL',
  });
  await nav('Data and lifecycle');
  for (const label of [
    'Download JSON',
    'Download follow-through JSON',
    'Download consequences JSON',
  ]) {
    await click(label);
    await wait(
      `![...document.querySelectorAll('button')].filter(${visible}).some(e=>e.disabled&&e.textContent.includes('Preparing'))`,
    );
  }
  await evaluate(
    "window.rg04aOriginalObjectURL=URL.createObjectURL;URL.createObjectURL=()=>{throw Error('Explicit local download fault')}",
  );
  await click('Refresh export');
  await wait("document.body.innerText.includes('Retry download')");
  const beforeRetry = result.requests.filter((u) => u.endsWith('/invoke')).length;
  await evaluate('URL.createObjectURL=window.rg04aOriginalObjectURL');
  await click('Retry download');
  assert.equal(result.requests.filter((u) => u.endsWith('/invoke')).length, beforeRetry);
  result.journeys.push({
    step: 'Actual browser download failure -> prepared local retry without a second resolver',
    status: 'PASS LOCAL',
  });
  await click('Request deletion review');
  await click('Confirm deletion request');
  await wait("document.body.innerText.includes('Cancel deletion request')");
  await writeFile(
    evidence + 'browser-deletion-freeze.txt',
    await evaluate('document.body.innerText'),
  );
  await click('Cancel deletion request');
  await wait("document.body.innerText.includes('Request deletion review')");
  result.journeys.push({
    step: 'Non-destructive deletion freeze and explicit cancellation through actual services',
    status: 'PASS LOCAL',
  });
  await nav('Decisions');
  await click('Edit');
  await wait(
    "document.querySelector('input[name=title]')||[...document.querySelectorAll('label')].some(e=>e.textContent.includes('Title'))",
  );
  // Real text entry via CDP input events, then keyboard cancel/focus restoration.
  await evaluate("[...document.querySelectorAll('input')].find(e=>e.maxLength===120)?.focus()");
  await call('Input.insertText', { text: 'Long authored migration context '.repeat(3) + '漢字' });
  await click('Cancel');
  assert.equal(await evaluate('document.activeElement?.textContent'), 'Edit');
  result.keyboard = [];
  for (let i = 0; i < 20; i++) {
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    await call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    result.keyboard.push(
      await evaluate(
        "({tag:document.activeElement?.tagName,name:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.trim().slice(0,100),hidden:!!document.activeElement?.closest('[hidden],[inert]')})",
      ),
    );
  }
  assert.ok(result.keyboard.every((k) => !k.hidden));
  result.journeys.push({ step: 'Authored edit cancel and focus restoration', status: 'PASS' });
  await mkdir(evidence + 'screenshots', { recursive: true });
  for (const width of [320, 375, 768, 1280])
    for (const theme of ['light', 'dark']) {
      await call('Emulation.setDeviceMetricsOverride', {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await call('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      });
      await nav('Decisions');
      await evaluate('window.scrollTo(0,0)');
      const check = await evaluate(
        `(()=>{const visible=${visible};const controls=[...document.querySelectorAll('button,input,select,textarea')].filter(visible);return {contentTop:document.querySelector('.product-content').getBoundingClientRect().top,sidebarLeft:document.querySelector('.product-sidebar').getBoundingClientRect().left,viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,heading:document.querySelector('h1')?.textContent,unnamedControls:controls.filter(e=>!(e.getAttribute('aria-label')||e.textContent?.trim()||e.labels?.length||e.getAttribute('aria-labelledby'))).map(e=>e.outerHTML),foreground:getComputedStyle(document.body).color,background:getComputedStyle(document.body).backgroundColor,mobile:!!document.querySelector('.mobile-navigation[open]'),overflowElements:[...document.querySelectorAll('body *')].filter(visible).filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(-15).map(e=>({tag:e.tagName,class:e.className,text:e.textContent.slice(0,90),width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right}))};})()`,
      );
      const shot = await call('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      await writeFile(
        evidence + `screenshots/decisions-${width}-${theme}.png`,
        Buffer.from(shot.data, 'base64'),
      );
      result.viewports.push({
        width,
        theme,
        ...check,
        status:
          check.documentWidth <= width + 1 &&
          check.unnamedControls.length === 0 &&
          (width < 1000 || (check.contentTop < 100 && check.sidebarLeft === 0))
            ? 'PASS'
            : 'FAIL',
      });
    }
  const ax = await call('Accessibility.getFullAXTree');
  await writeFile(evidence + 'browser-accessibility-tree.json', JSON.stringify(ax, null, 2));
  result.performance = await evaluate(
    "({navigation:performance.getEntriesByType('navigation').map(e=>({duration:e.duration,domContentLoaded:e.domContentLoadedEventEnd,load:e.loadEventEnd})),resources:performance.getEntriesByType('resource').filter(e=>e.initiatorType==='script').map(e=>({name:e.name,duration:e.duration,transferSize:e.transferSize}))})",
  );
  result.downloads = [];
  for (const name of await readdir(downloads)) {
    if (name.endsWith('.json')) {
      const data = JSON.parse(await readFile(join(downloads, name), 'utf8'));
      result.downloads.push({
        name,
        schema: data.schemaVersion ?? data.schema,
        bytes: (await readFile(join(downloads, name))).length,
      });
    }
  }
  assert.deepEqual(
    result.downloads.map((v) => v.schema).sort(),
    [
      'impactledger.decision-export.v2',
      'impactledger.follow-through-export.v1',
      'impactledger.consequence-export.v1',
    ].sort(),
    'All three actual export downloads must succeed',
  );
  result.status =
    result.viewports.some((v) => v.status === 'FAIL') ||
    result.errors.length ||
    result.blocked.length
      ? 'FAIL'
      : 'PASS LOCAL';
} catch (error) {
  result.status = 'FAIL';
  result.failure = String(error.stack ?? error);
  if (readPage)
    await writeFile(
      evidence + 'browser-last-state.txt',
      await readPage('document.body.innerText').catch(() => ''),
    );
  process.exitCode = 1;
} finally {
  await writeFile(evidence + 'browser-results.json', JSON.stringify(result, null, 2) + '\n');
  ws?.close();
  chrome.kill();
}
