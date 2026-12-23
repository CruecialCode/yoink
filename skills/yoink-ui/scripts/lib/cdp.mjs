import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { YoinkError } from './errors.mjs';

export const PROFILE_PREFIX = 'yoink-chrome-';
export const DEADLINE_MS = 30000;

const MAC_APPS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
];
const PATH_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge'];

function isExecutable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function findChrome(explicit) {
  if (explicit) return isExecutable(explicit) ? explicit : null;
  if (process.env.CHROME_PATH && isExecutable(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const home = os.homedir();
  for (const app of MAC_APPS) {
    if (isExecutable(app)) return app;
    const mine = path.join(home, app);
    if (isExecutable(mine)) return mine;
  }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const name of PATH_NAMES) {
      const p = path.join(dir, name);
      if (isExecutable(p)) return p;
    }
  }
  return null;
}

export function requireChrome(explicit) {
  const found = findChrome(explicit);
  if (found) return found;
  if (explicit) throw new YoinkError(`no Chrome at --chrome ${explicit}`, 2);
  throw new YoinkError('Chrome or Chromium not found: install it, or pass --chrome PATH or set $CHROME_PATH', 2);
}

// One CDP connection, over a pipe or a WebSocket. Events go to listeners as (params, sessionId).
export class Connection {
  constructor(write) {
    this.write = write;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.closeReason = null;
  }

  dispatch(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new YoinkError(`${p.method}: ${msg.error.message}${msg.error.data ? ` (${msg.error.data})` : ''}`));
      else p.resolve(msg.result || {});
      return;
    }
    if (!msg.method) return;
    for (const key of [msg.method, '*']) {
      const set = this.listeners.get(key);
      if (!set) continue;
      for (const fn of [...set]) {
        try {
          fn(msg.params || {}, msg.sessionId, msg.method);
        } catch (err) {
          process.stderr.write(`yoink: CDP listener for ${msg.method} failed: ${err.message}\n`);
        }
      }
    }
  }

  send(method, params = {}, sessionId) {
    if (this.closed) return Promise.reject(new YoinkError(`${method}: browser connection closed${this.closeReason ? ` (${this.closeReason})` : ''}`));
    const id = this.nextId++;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new YoinkError(`${method}: no answer from the browser within ${DEADLINE_MS / 1000} seconds`));
      }, DEADLINE_MS);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.write(JSON.stringify(msg));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new YoinkError(`${method}: ${err.message}`));
      }
    });
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  fail(reason) {
    if (this.closed) return;
    this.closed = true;
    this.closeReason = reason;
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new YoinkError(`${p.method}: browser connection closed (${reason})`));
      this.pending.delete(id);
    }
  }
}

// Launched browsers still alive, so an exit or a signal can kill them and remove their profiles.
const LIVE = new Set();
let hooksInstalled = false;

function killGroup(pid, signal = 'SIGKILL') {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch { /* already gone */ }
  }
}

function removeProfile(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch { /* best effort on exit */ }
}

function emergencyCleanup() {
  for (const b of LIVE) {
    killGroup(b.pid);
    removeProfile(b.profile);
  }
  LIVE.clear();
}

function onSignal(signal) {
  emergencyCleanup();
  process.exit(signal === 'SIGINT' ? 130 : 143);
}

function installHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  process.on('exit', emergencyCleanup);
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
}

function uninstallHooksIfIdle() {
  if (!hooksInstalled || LIVE.size) return;
  hooksInstalled = false;
  process.off('exit', emergencyCleanup);
  process.off('SIGINT', onSignal);
  process.off('SIGTERM', onSignal);
}

export const CHROME_FLAGS = [
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
  '--mute-audio', '--force-color-profile=srgb', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  // No traffic of Chrome's own: tests and captures must reach only the page under test.
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--disable-default-apps', '--disable-domain-reliability', '--no-pings', '--metrics-recording-only',
  '--disable-client-side-phishing-detection', '--disable-features=Translate,MediaRouter,OptimizationHints',
  // macOS asks for keychain access otherwise.
  '--use-mock-keychain', '--password-store=basic',
];

export function makeProfile() {
  return fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
}

/** @param {{headed?: boolean, chrome?: string, args?: string[]}} [options] */
export async function launchChrome({ headed = false, chrome, args = [] } = {}) {
  const exe = requireChrome(chrome);
  const profile = makeProfile();
  const argv = [
    `--user-data-dir=${profile}`, '--remote-debugging-pipe',
    ...(headed ? [] : ['--headless=new']),
    ...CHROME_FLAGS, ...args, 'about:blank',
  ];
  // Detached: Chrome leads its own process group, so close() can kill its helpers with it. It
  // still exits by itself when the pipe closes, so a killed node cannot orphan it.
  const child = spawn(exe, argv, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], detached: true });
  const writer = /** @type {import('node:stream').Writable} */ (child.stdio[3]);
  const reader = child.stdio[4];
  let stderrTail = '';
  child.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-2000); });

  const conn = new Connection((text) => writer.write(text + '\0'));
  let buf = Buffer.alloc(0);
  reader.on('data', (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    let i;
    while ((i = buf.indexOf(0)) !== -1) {
      const text = buf.subarray(0, i).toString('utf8');
      buf = buf.subarray(i + 1);
      conn.dispatch(text);
    }
  });
  writer.on('error', () => {});
  reader.on('error', () => {});

  const entry = { pid: child.pid, profile };
  LIVE.add(entry);
  installHooks();

  let exited = false;
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exited = true;
      conn.fail(`Chrome exited${signal ? ` on ${signal}` : ` with code ${code}`}`);
      resolve();
    });
  });
  child.on('error', (err) => conn.fail(err.message));

  let closing = null;
  const browser = {
    kind: 'launched',
    pid: child.pid,
    profile,
    executable: exe,
    send: (method, params, sessionId) => conn.send(method, params, sessionId),
    on: (event, fn) => conn.on(event, fn),
    close() {
      if (closing) return closing;
      closing = (async () => {
        if (!exited) {
          conn.send('Browser.close').catch(() => {});
          await Promise.race([exitPromise, delay(1500)]);
        }
        killGroup(child.pid);
        if (!exited) await Promise.race([exitPromise, delay(2000)]);
        try { writer.destroy(); } catch { /* closed */ }
        try { reader.destroy(); } catch { /* closed */ }
        removeProfile(profile);
        LIVE.delete(entry);
        uninstallHooksIfIdle();
      })();
      return closing;
    },
  };

  try {
    const v = await Promise.race([
      conn.send('Browser.getVersion'),
      exitPromise.then(() => { throw new YoinkError(`Chrome exited at start: ${stderrTail.trim().split('\n').slice(-3).join(' | ')}`); }),
    ]);
    browser.version = v.product;
  } catch (err) {
    await browser.close();
    throw err;
  }
  return browser;
}

export async function pickTarget(browser, targetId) {
  const list = browser.targets ? await browser.targets() : (await browser.send('Target.getTargets')).targetInfos
    .map((t) => ({ id: t.targetId, type: t.type, url: t.url, title: t.title }));
  const pages = list.filter((t) => t.type === 'page');
  if (targetId) {
    const t = list.find((x) => x.id === targetId);
    if (!t) throw new YoinkError(`no target ${targetId} at ${browser.endpoint || 'the browser'}`, 2);
    return t;
  }
  if (!pages.length) throw new YoinkError(`no page targets at ${browser.endpoint || 'the browser'}`);
  return pages[0];
}

// ---------------------------------------------------------------------------------------------
// Pages

function delay(ms) {
  return new Promise((r) => { setTimeout(r, ms); });
}

export { delay };

/**
 * @param {Pick<Connection, 'send' | 'on'>} browser
 * @param {{width?:number,height?:number,dpr?:number,mobile?:boolean,url?:string,targetId?:string,existing?:boolean}} [options]
 */
export async function openPage(browser, options = {}) {
  const { width, height, dpr = 1, mobile = false, url, targetId, existing = false } = options;
  let tid = targetId;
  let created = false;
  if (!tid) {
    ({ targetId: tid } = await browser.send('Target.createTarget', { url: 'about:blank' }));
    created = true;
  }
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId: tid, flatten: true });
  const offs = [];
  const page = {
    targetId: tid,
    sessionId,
    existing: existing || !created,
    viewport: null,
    send: (method, params) => browser.send(method, params, sessionId),
    on(event, fn) {
      const off = browser.on(event, (params, sid) => { if (sid === sessionId) fn(params); });
      offs.push(off);
      return off;
    },
    async evaluate(expression, { awaitPromise = false, userGesture = true } = {}) {
      const r = await page.send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise, userGesture,
      });
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        const text = d.exception?.description || d.exception?.value || d.text || 'exception';
        throw new YoinkError(`page threw: ${String(text).split('\n')[0]}`);
      }
      return r.result?.value;
    },
    async setViewport({ width: w, height: h, dpr: d = 1, mobile: m = false }) {
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: w, height: h, deviceScaleFactor: d, mobile: !!m,
        screenWidth: w, screenHeight: h,
      });
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: !!m, maxTouchPoints: m ? 5 : 1 }).catch(() => {});
      page.viewport = { width: w, height: h, dpr: d, mobile: !!m };
    },
    async goto(target, { timeoutMs = DEADLINE_MS } = {}) {
      const loaded = waitEvent(page, 'Page.loadEventFired', timeoutMs, `load of ${target}`);
      const r = await page.send('Page.navigate', { url: target });
      if (r.errorText) {
        loaded.cancel();
        throw new YoinkError(`could not open ${target}: ${r.errorText}`);
      }
      // Same-document navigations (a hash change) fire no load event.
      if (!r.loaderId) {
        loaded.cancel();
        return;
      }
      await loaded;
    },
    /** @param {{clip?:object,full?:boolean,maxHeight?:number}} [options] */
    async screenshot({ clip, full = false, maxHeight = 16384 } = {}) {
      const params = { format: 'png', fromSurface: true };
      if (full) {
        const m = await page.send('Page.getLayoutMetrics');
        const size = m.cssContentSize || m.contentSize;
        const vp = page.viewport || { width: Math.ceil(size.width) };
        params.clip = { x: 0, y: 0, width: Math.max(1, Math.ceil(vp.width)), height: Math.max(1, Math.min(maxHeight, Math.ceil(size.height))), scale: 1 };
        params.captureBeyondViewport = true;
      } else if (clip) {
        // clip is in page coordinates whatever the scroll. Beyond-viewport capture resizes the
        // view for the shot, so use it only when the clip leaves the visible area.
        params.clip = { x: clip.x, y: clip.y, width: clip.width ?? clip.w, height: clip.height ?? clip.h, scale: 1 };
        const v = (await page.send('Page.getLayoutMetrics')).cssVisualViewport;
        const inside = v && params.clip.x >= v.pageX && params.clip.y >= v.pageY
          && params.clip.x + params.clip.width <= v.pageX + v.clientWidth + 0.5
          && params.clip.y + params.clip.height <= v.pageY + v.clientHeight + 0.5;
        params.captureBeyondViewport = !inside;
      }
      const r = await page.send('Page.captureScreenshot', params);
      return Buffer.from(r.data, 'base64');
    },
    async close() {
      for (const off of offs.splice(0)) off();
      if (page.existing) {
        await browser.send('Target.detachFromTarget', { sessionId }).catch(() => {});
      } else {
        await browser.send('Target.closeTarget', { targetId: tid }).catch(() => {});
      }
    },
  };

  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable', { maxTotalBufferSize: 64 * 1024 * 1024, maxResourceBufferSize: 4 * 1024 * 1024 }).catch(() => page.send('Network.enable'));
  await page.send('DOM.enable');
  await page.send('CSS.enable');
  if (width && height) await page.setViewport({ width, height, dpr, mobile });
  if (url) await page.goto(url);
  return page;
}

// A promise for the next `event` on `page`, with a deadline and a cancel().
export function waitEvent(page, event, timeoutMs, what, predicate = (_params) => true) {
  let off;
  let timer;
  const p = new Promise((resolve, reject) => {
    off = page.on(event, (params) => {
      if (!predicate(params)) return;
      clearTimeout(timer);
      off();
      resolve(params);
    });
    timer = setTimeout(() => {
      off();
      reject(new YoinkError(`timed out after ${Math.round(timeoutMs / 1000)} s waiting for ${what || event}`));
    }, timeoutMs);
  });
  p.catch(() => {});
  return Object.assign(p, { cancel() {
    clearTimeout(timer);
    off();
  }});
}
