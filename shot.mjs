// Screenshot + smoke-test driver for APEX RUSH over Chrome DevTools Protocol.
// Usage:
//   node shot.mjs shots     — capture every shot in shots.json to screenshots/
//   node shot.mjs playtest  — load the game, drive with keys, report console
//                             errors and confirm laps advance and the loop runs
// Chrome must already run headless with --remote-debugging-port=9223, and
// `node serve.ts` must serve game/ on http://127.0.0.1:8080.
import { readFileSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';

const DEBUG_PORT = 9223;
const BASE = 'http://127.0.0.1:8080';
const SHOTS = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One shared browser-level connection; each page gets a flattened session. */
async function connectBrowser() {
  const version = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  let id = 0;
  const pending = new Map();
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const callId = ++id;
      pending.set(callId, { resolve, reject });
      ws.send(JSON.stringify({ id: callId, method, params, sessionId }));
    });
  return { ws, send };
}

async function openPage(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const events = [];
  const listener = (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.sessionId === sessionId && msg.method) events.push(msg);
  };
  browser.ws.on('message', listener);
  const send = (method, params = {}) => browser.send(method, params, sessionId);
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(`page exception: ${JSON.stringify(result.exceptionDetails).slice(0, 600)}`);
    return result.result.value;
  };
  const evaluateAsync = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(`page exception: ${JSON.stringify(result.exceptionDetails).slice(0, 600)}`);
    return result.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  // Screenshots are 1280x754: the 1280x720 game plus the status line below it.
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 754, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  return {
    targetId,
    sessionId,
    events,
    send,
    evaluate,
    evaluateAsync,
    close: async () => {
      browser.ws.off('message', listener);
      await browser.send('Target.closeTarget', { targetId });
    },
  };
}

async function waitForShotReady(page, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await page.evaluate('window.__shotReady === true')) return true;
    } catch {
      // The page is still loading; keep waiting.
    }
    await sleep(300);
  }
  return false;
}

function consoleErrors(events) {
  return events
    .filter(
      (e) =>
        (e.method === 'Runtime.exceptionThrown' && e.params?.exceptionDetails) ||
        (e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'),
    )
    .map((e) => JSON.stringify(e.params).slice(0, 500));
}

async function captureShots() {
  const browser = await connectBrowser();
  try {
    for (const shot of SHOTS) {
      const page = await openPage(browser, `${BASE}/index.html${shot.query}`);
      const ready = await waitForShotReady(page);
      const errors = consoleErrors(page.events);
      if (!ready) {
        console.error(`${shot.name}: __shotReady never became true; errors: ${errors.join(' | ')}`);
        await page.close();
        process.exitCode = 1;
        continue;
      }
      const shotData = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
      const buffer = Buffer.from(shotData.data, 'base64');
      writeFileSync(new URL(`./screenshots/${shot.name}`, import.meta.url), buffer);
      const status = await page.evaluate(`document.getElementById('status').textContent`);
      console.log(`${shot.name}: ${buffer.length} bytes · ${status}${errors.length ? `; console errors: ${errors.join(' | ')}` : ''}`);
      await page.close();
    }
  } finally {
    browser.ws.close();
  }
}

async function playtest() {
  const browser = await connectBrowser();
  try {
    const page = await openPage(browser, `${BASE}/index.html?seed=7&autopilot=1`);
    await sleep(1200);
    const key = async (type, code, keyName, vk = 32) => {
      await page.send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: vk });
    };
    const status = async () => page.evaluate(`document.getElementById('status').textContent`);
    const worldState = async () =>
      page.evaluate(`(() => { const w = window.__world; return w ? { screen: w.screen, lap: w.lap, pos: w.position, speed: w.speedKmh, score: w.score, lives: w.lives, progress: Math.round(w.player.progress), paused: !!w.paused } : null; })()`);
    // Pick the first circuit; the autopilot drives from there.
    await key('keyDown', 'Digit1', '1', 49);
    await key('keyUp', 'Digit1', '1', 49);
    await sleep(4000);
    console.log(`playtest: after countdown: ${await status()}`);
    // Pause check while racing: P freezes the race, P again resumes.
    await key('keyDown', 'KeyP', 'p', 80);
    await key('keyUp', 'KeyP', 'p', 80);
    await sleep(300);
    const paused = await page.evaluate(`window.__world.paused`);
    const frozen = await page.evaluate(`window.__world.player.progress`);
    await sleep(700);
    const stillFrozen = await page.evaluate(`window.__world.player.progress`);
    await key('keyDown', 'KeyP', 'p', 80);
    await key('keyUp', 'KeyP', 'p', 80);
    await sleep(300);
    const resumed = await page.evaluate(`!window.__world.paused`);
    console.log(`playtest: pause works: ${paused === true}, frozen while paused: ${frozen === stillFrozen}, resume works: ${resumed === true}`);
    for (const wait of [8000, 10000]) {
      await sleep(wait);
      console.log(`playtest: ${JSON.stringify(await worldState())}`);
    }
    const errors = consoleErrors(page.events);
    console.log(`playtest: console errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    const rafRunning = await page.evaluateAsync(
      `new Promise((resolve) => { let n = 0; const tick = () => { if (++n >= 3) resolve(true); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); setTimeout(() => resolve(false), 2000); })`,
    );
    console.log(`playtest: rAF loop running: ${rafRunning}`);
    const final = await worldState();
    console.log(`playtest: final: ${JSON.stringify(final)}`);
    await page.close();
    const drove = final && final.progress > 1000 && final.score >= 0;
    if (errors.length || !rafRunning || paused !== true || frozen !== stillFrozen || resumed !== true || !drove) process.exitCode = 1;
  } finally {
    browser.ws.close();
  }
}

const mode = process.argv[2] ?? 'shots';
if (mode === 'shots') await captureShots();
else if (mode === 'playtest') await playtest();
else {
  console.error('usage: node shot.mjs [shots|playtest]');
  process.exitCode = 2;
}
