// Judge harness for round 5 (copied from round 3; Shift+Tab now goes through the gate). Drives the source and the clone through the same steps over CDP.
// Every acting step is classified against target.yaml and appended to actions.jsonl BEFORE it runs.
// Read-only on the source: navigate, hover, click demo buttons, drag a toast, navigation keys.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = '/Users/cruecial/.yoink/repo/scripts/lib';
const { launchChrome, openPage, delay } = await import(`${REPO}/cdp.mjs`);
const { classify, logAction } = await import(`${REPO}/safety.mjs`);
const { loadTarget } = await import(`${REPO}/run.mjs`);

export { delay };
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RUN = path.resolve(HERE, '../../..');
const target = loadTarget(RUN);

export const SIDES = {
  source: { base: 'https://sonner.emilkowal.ski/', toast: '[data-sonner-toast]', list: '[data-sonner-toaster]' },
  clone: { base: 'http://127.0.0.1:4173/', toast: '[data-toast-item]', list: '[data-toast-list]' },
};
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900, dpr: 1, mobile: false },
  phone: { width: 390, height: 844, dpr: 2, mobile: true },
};

function gate(side, action, on, label, extra = {}) {
  const base = { stage: 8, instrument: 'judge-harness', target: SIDES[side].base, action, on };
  let entry;
  if (side === 'clone') {
    entry = logAction(RUN, { ...base, account: 'clone', class: 'read', decision: 'allowed', reason: 'clone side: our own build', label, ack: null, ...extra });
  } else {
    const v = classify({ class: 'read', account: 'none', label: [label, extra.elementText].filter(Boolean).join(' | '), on, keys: extra.keys }, target);
    entry = logAction(RUN, { ...base, account: v.account, class: v.class, decision: v.decision, reason: v.reason, label, ack: null, ...(extra.keys ? { keys: extra.keys } : {}) });
  }
  if (entry.decision !== 'allowed') throw new Error(`blocked: ${entry.reason} (${label})`);
}

export async function session(side, viewport, fn, { init = null } = {}) {
  const S = SIDES[side];
  const browser = await launchChrome({});
  try {
    const page = await openPage(browser, {});
    await page.setViewport(VIEWPORTS[viewport]);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Network.enable');
    if (init) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
    const net = [];
    page.on('Network.responseReceived', (p) => net.push({ url: p.response.url.split('?')[0], type: p.type, mime: p.response.mimeType, status: p.response.status }));
    const reqs = [];
    page.on('Network.requestWillBeSent', (p) => reqs.push({ method: p.request.method, url: p.request.url.split('?')[0] }));
    gate(side, 'navigate', S.base, 'open the home page');
    await page.goto(S.base);
    const P = {
      side, viewport, page, browser, S, net, reqs,
      ev: (js, opts) => page.evaluate(js, opts),
      async waitFor(js, ms = 8000) {
        const t0 = Date.now();
        for (;;) {
          const v = await page.evaluate(js);
          if (v) return v;
          if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${js}`);
          await delay(25);
        }
      },
      async move(x, y, buttons = 0) {
        await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons });
      },
      async down(x, y) {
        await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      },
      async up(x, y) {
        await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      },
      // Centre of the first visible button or link whose trimmed text is exactly `text`.
      async locate(text, tag = 'button,a') {
        const r = await page.evaluate(`(() => {
          const els = [...document.querySelectorAll(${JSON.stringify(tag)})].filter((e) => e.textContent.trim() === ${JSON.stringify(text)} && e.getClientRects().length);
          const el = els[0]; if (!el) return null;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const b = el.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, left: b.x, top: b.y, text: el.textContent.trim() };
        })()`);
        if (!r) throw new Error(`no element with text ${text}`);
        return r;
      },
      async rect(sel, index = 0) {
        return page.evaluate(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${index}]; if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, left: b.x, top: b.y, right: b.right, bottom: b.bottom }; })()`);
      },
      async click(text, label, tag) {
        const el = await P.locate(text, tag);
        gate(side, 'click', `text=${text}`, label, { elementText: el.text });
        await P.move(el.x, el.y);
        await P.down(el.x, el.y);
        await P.up(el.x, el.y);
        return el;
      },
      async hoverText(text, label, tag) {
        const el = await P.locate(text, tag);
        gate(side, 'hover', `text=${text}`, label, { elementText: el.text });
        await P.move(el.x, el.y);
        return el;
      },
      log(action, on, label, extra) { gate(side, action, on, label, extra); },
      async key(key, label) {
        gate(side, 'key', null, label, { keys: [key] });
        const codes = { Tab: 9, Escape: 27 };
        const shift = key === 'Shift+Tab';
        const k = shift ? 'Tab' : key;
        const mod = shift ? { modifiers: 8 } : {};
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: codes[k], ...mod });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: codes[k], ...mod });
      },
      // clip is given in viewport coordinates (from getBoundingClientRect); the screenshot helper wants
      // page coordinates, so the scroll offset is added here. Rounds 3 and 4 did not add it, so their
      // clipped shots taken after scrolling pictured the wrong region.
      async shot(name, clip) {
        const file = path.join(HERE, `${name}.${side}.${viewport}.png`);
        if (clip) { const sc = await page.evaluate('[window.scrollX, window.scrollY]'); clip = { x: clip.x + sc[0], y: clip.y + sc[1], w: clip.w ?? clip.width, h: clip.h ?? clip.height }; }
        fs.writeFileSync(file, await page.screenshot(clip ? { clip } : {}));
        return path.relative(RUN, file);
      },
      save(name, data) {
        const file = path.join(HERE, `${name}.${side}.${viewport}.json`);
        fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
        return path.relative(RUN, file);
      },
    };
    await P.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Render a toast')`);
    await delay(1300);
    return await fn(P);
  } finally {
    await browser.close();
  }
}

export async function both(viewport, fn, opts) {
  const out = {};
  for (const side of ['source', 'clone']) out[side] = await session(side, viewport, fn, opts);
  return out;
}
