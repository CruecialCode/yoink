// Using both sides the way a person would: tab, hover, mash the button, resize, select, copy.
// usage: node explore.mjs <tab|hover|rapid|resize|copy|snippets|top|select|keys|all>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
const which = process.argv[2] || 'all';
const want = (n) => which === 'all' || which === n;
const R = {};
const desc = `(() => { const e = document.activeElement; if (!e || e === document.body) return { tag: 'BODY' }; const c = getComputedStyle(e); const b = e.getBoundingClientRect(); return { tag: e.tagName, text: (e.textContent || '').trim().slice(0, 40), aria: e.getAttribute('aria-label'), toast: e.hasAttribute('data-sonner-toast') || e.hasAttribute('data-toast-item'), fv: e.matches(':focus-visible'), shadow: c.boxShadow, outline: c.outlineStyle + ' ' + c.outlineWidth + ' ' + c.outlineColor + ' ' + c.outlineOffset, opacity: c.opacity, x: Math.round(b.left), y: Math.round(b.top + scrollY), scrollY: Math.round(scrollY) }; })()`;

if (want('tab')) R.tab = await both('desktop', async (P) => {
  const seq = [];
  for (let i = 0; i < 46; i++) { await P.key('Tab', 'press Tab to walk the focus order'); await delay(120); seq.push(await P.ev(desc)); }
  const shot = await P.shot('focus-after-46-tabs');
  const back = [];
  for (let i = 0; i < 3; i++) { await P.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 }); await P.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 }); await delay(120); back.push(await P.ev(desc)); }
  return { seq, back, shot };
});

if (want('hover')) R.hover = await both('desktop', async (P) => {
  const read = (sel) => `(() => { const el = ${sel}; if (!el) return null; const c = getComputedStyle(el); const a = getComputedStyle(el, '::after'); return { bg: c.backgroundColor, bgImg: c.backgroundImage.slice(0, 80), color: c.color, border: c.borderTopColor, shadow: c.boxShadow, deco: c.textDecorationLine + ' ' + c.textDecorationColor, opacity: c.opacity, transition: c.transition, cursor: c.cursor, transform: c.transform, afterT: a.content !== 'none' ? a.transform : null }; })()`;
  const T = {
    'Render a toast': `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Render a toast')`,
    'GitHub': `[...document.querySelectorAll('a')].find((b) => b.textContent.trim() === 'GitHub')`,
    'Documentation': `[...document.querySelectorAll('a')].find((b) => b.textContent.trim() === 'Documentation')`,
    'copy-install': `document.querySelectorAll('button[aria-label="Copy code"]')[0]`,
    'copy-usage': `document.querySelectorAll('button[aria-label="Copy code"]')[1]`,
    'Description': `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Description')`,
    'Default(active)': `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Default')`,
    'top-left': `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'top-left')`,
    'course-link': `[...document.querySelectorAll('a')].find((b) => /animations course/.test(b.textContent))`,
    'course-span': `[...document.querySelectorAll('a span, a')].filter((b) => b.textContent.trim() === 'Check out my animations course').pop()`,
    'footer-link': `[...document.querySelectorAll('a')].find((b) => b.textContent.trim() === 'Emil Kowalski')`,
  };
  const out = {};
  for (const [name, sel] of Object.entries(T)) {
    await P.move(3, 450); await delay(250);
    const pos = await P.ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    if (!pos) { out[name] = 'missing'; continue; }
    await delay(150);
    const rest = await P.ev(read(sel));
    P.log('hover', name, `hover ${name} to read its hover state`);
    await P.move(pos.x, pos.y); await delay(450);
    const hov = await P.ev(read(sel));
    const d = {}; for (const k of Object.keys(rest)) if (rest[k] !== hov[k]) d[k] = hov[k];
    out[name] = { rest, hoverChanges: d };
    if (name === 'copy-usage' || name === 'course-link' || name === 'footer-link') out[name].shot = await P.shot('hover-' + name, { x: Math.max(0, Math.round(pos.x) - 160), y: Math.max(0, Math.round(pos.y) - 30), w: 320, h: 60 });
  }
  return out;
});

const traj = (P) => `(() => [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const c = getComputedStyle(t); const m = c.transform.match(/matrix\\(([^)]+)\\)/); const v = m ? m[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0]; return { i: t.getAttribute('data-index'), s: Math.round(v[0] * 1000) / 1000, y: Math.round(v[5] * 10) / 10, o: Math.round(c.opacity * 100) / 100, h: Math.round(parseFloat(c.height) * 10) / 10, vis: t.getAttribute('data-visible'), front: t.getAttribute('data-front'), exp: t.getAttribute('data-expanded'), rm: t.getAttribute('data-removed') }; }))()`;
const sampler = (body) => `(() => { window.__s = []; const t0 = performance.now(); window.__run = true; const tick = () => { if (!window.__run) return; window.__s.push({ t: Math.round(performance.now() - t0), v: (${body.replace(/^\(\(\) => /, '() => ').replace(/\)\(\)$/, '')})() }); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`;

if (want('rapid')) R.rapid = await both('desktop', async (P) => {
  const el = await P.locate('Render a toast');
  P.log('click', 'text=Render a toast', 'click Render a toast six times, 70 ms apart', { elementText: el.text });
  await P.move(el.x, el.y);
  await P.ev(sampler(traj(P)));
  const t0 = Date.now(); const clicks = [];
  for (let i = 0; i < 6; i++) { await P.down(el.x, el.y); await P.up(el.x, el.y); clicks.push(Date.now() - t0); await delay(70); }
  await delay(1300);
  const s = await P.ev(`(() => { window.__run = false; return window.__s; })()`);
  const first = s.find((x) => x.v.length > 0)?.t ?? 0;
  const at = (ms) => { const x = s.filter((q) => q.t - first <= ms).pop(); return x ? x.v : null; };
  const settled = await P.ev(traj(P));
  const shot = await P.shot('rapid-six-settled');
  // Hover the stack: expanded layout with more than three.
  const front = await P.rect(P.S.toast + '[data-front="true"]');
  P.log('hover', P.S.toast, 'hover the stack after six rapid toasts');
  await P.move(front.x, front.y); await delay(700);
  const expanded = await P.ev(traj(P));
  const shotExp = await P.shot('rapid-six-expanded');
  await P.move(200, 300); await delay(700);
  const collapsed = await P.ev(traj(P));
  // Let them all expire: how long until the list is empty, and do they leave one by one?
  const tLeave = Date.now(); const leave = [];
  let last = -1;
  while (Date.now() - tLeave < 9000) { const n = await P.ev(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length`); if (n !== last) { leave.push([Date.now() - tLeave, n]); last = n; } if (n === 0) break; await delay(40); }
  return { clicks, frames: { 100: at(100), 250: at(250), 400: at(400), 600: at(600), 900: at(900) }, settled, expanded, collapsed, leave, shots: [shot, shotExp] };
});

if (want('resize')) R.resize = await both('desktop', async (P) => {
  await P.click('Custom', 'render the persistent custom toast, then resize the window');
  await delay(700);
  const out = {};
  for (const w of [1440, 900, 700, 601, 600, 599, 480, 390, 320]) {
    await P.page.setViewport({ width: w, height: 800, dpr: 1, mobile: false });
    await delay(350);
    out[w] = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const l = document.querySelector(${JSON.stringify(P.S.list)}); const b = t ? t.getBoundingClientRect() : null; const lb = l.getBoundingClientRect(); const lc = getComputedStyle(l); const h1 = document.querySelector('h1').getBoundingClientRect(); const hw = document.querySelector('h1').parentElement.firstElementChild.getBoundingClientRect(); const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Default').parentElement; const bc = getComputedStyle(btn); return { toast: b ? [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 10) / 10) : null, list: [lb.left, lb.top, lb.width, lb.height].map((n) => Math.round(n * 10) / 10), listCss: { left: lc.left, right: lc.right, bottom: lc.bottom, width: lc.width }, h1: [Math.round(h1.left * 10) / 10, Math.round(h1.top * 10) / 10, Math.round(h1.width * 10) / 10], heroStackW: Math.round(hw.width * 10) / 10, buttonsMask: (bc.maskImage || bc.webkitMaskImage).slice(0, 60), buttonsH: Math.round(btn.getBoundingClientRect().height * 10) / 10, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth }; })()`);
    if (w === 480) out.shot480 = await P.shot('resize-480');
  }
  return out;
});

if (want('copy')) R.copy = await both('desktop', async (P) => {
  const st = `(() => { const b = document.querySelectorAll('button[aria-label="Copy code"]')[0]; const svg = b.querySelector('svg'); return (svg ? svg.outerHTML.length : 0) + ':' + b.querySelectorAll('svg path, svg polyline, svg rect, svg line').length + ':' + (svg ? svg.getAttribute('viewBox') : ''); })()`;
  const before = await P.ev(st);
  const pos = await P.ev(`(() => { const b = document.querySelectorAll('button[aria-label="Copy code"]')[0]; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  P.log('click', 'button[aria-label="Copy code"]', 'click the install bar clipboard button to watch the icon change and return');
  await P.move(pos.x, pos.y); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
  const t0 = Date.now(); const changes = []; let last = before;
  while (Date.now() - t0 < 4500) { const s = await P.ev(st); if (s !== last) { changes.push([Date.now() - t0, s]); last = s; } await delay(20); }
  // click the code text itself (cursor: copy on the bar)
  const bar = await P.ev(`(() => { const b = document.querySelectorAll('button[aria-label="Copy code"]')[0].parentElement; const c = getComputedStyle(b); const r = b.getBoundingClientRect(); return { cursor: c.cursor, x: r.left + 60, y: r.top + r.height / 2, tag: b.tagName }; })()`);
  P.log('click', 'install bar', 'click the install command text to see whether the bar itself reacts');
  await P.move(bar.x, bar.y); await P.down(bar.x, bar.y); await P.up(bar.x, bar.y);
  const t1 = Date.now(); const changes2 = []; last = await P.ev(st);
  const s0 = last;
  while (Date.now() - t1 < 3000) { const s = await P.ev(st); if (s !== last) { changes2.push([Date.now() - t1, s]); last = s; } await delay(20); }
  const toasts = await P.ev(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length`);
  return { before, changes, bar, barClickChanges: changes2, barIconRightAfterClick: s0, toastsAfter: toasts };
});

if (want('snippets')) R.snippets = await both('desktop', async (P) => {
  const out = {};
  const codeNear = (label) => `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); let n = b.parentElement; while (n && !n.querySelector('pre, code[class], [class*="code"]')) n = n.parentElement; let sec = b.parentElement; while (sec && !sec.querySelector('pre')) sec = sec.parentElement; const pre = sec ? sec.querySelector('pre') : null; const active = [...b.parentElement.querySelectorAll('button')].filter((x) => x.getAttribute('data-active') === 'true').map((x) => x.textContent.trim()); return { code: pre ? pre.innerText : null, active, toast: [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => (t.getAttribute('data-type') || '') + '|' + t.innerText.replace(/\\n/g, ' / ')).slice(0, 2), pos: document.querySelector(${JSON.stringify(P.S.list)})?.getAttribute('data-y-position') + '-' + document.querySelector(${JSON.stringify(P.S.list)})?.getAttribute('data-x-position') }; })()`;
  for (const label of ['Description', 'Success', 'Info', 'Warning', 'Error', 'Action', 'Promise', 'Custom', 'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right', 'Expand', 'Rich Colors Success', 'Rich Colors Error', 'Rich Colors Info', 'Rich Colors Warning', 'Close Button', 'Headless']) {
    await P.click(label, `press ${label} to read the snippet and toast it produces`);
    await delay(450);
    out[label] = await P.ev(codeNear(label));
  }
  return out;
});

if (want('top')) R.top = await both('desktop', async (P) => {
  await P.click('top-center', 'switch the toaster to top-center');
  await delay(5200);
  await P.move(200, 500);
  const el = await P.locate('Render a toast');
  await P.ev(sampler(traj(P)));
  await P.click('Render a toast', 'render a toast at top-center and watch it come down');
  await delay(700);
  const s = await P.ev(`(() => { window.__run = false; return window.__s; })()`);
  const first = s.find((x) => x.v.length > 0)?.t ?? 0;
  const enter = s.filter((x) => x.v.length).slice(0, 30).map((x) => [x.t - first, x.v[0].y, x.v[0].o]);
  const r = await P.rect(P.S.toast);
  const st = `(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return { present: false }; return { present: true, y: t.style.getPropertyValue('--swipe-amount-y'), x: t.style.getPropertyValue('--swipe-amount-x'), out: t.getAttribute('data-swipe-out'), dir: t.getAttribute('data-swipe-direction') }; })()`;
  P.log('drag', P.S.toast, 'drag the top-center toast 40 px down (against its exit) and hold');
  await P.down(r.x, r.y);
  for (let i = 1; i <= 8; i++) { await P.move(r.x, r.y + i * 5, 1); await delay(30); }
  const down = await P.ev(st);
  await P.up(r.x, r.y + 40); await delay(500);
  const afterDown = await P.ev(st);
  P.log('drag', P.S.toast, 'drag the top-center toast 60 px up slowly, then let go');
  const r2 = await P.rect(P.S.toast);
  await P.down(r2.x, r2.y);
  for (let i = 1; i <= 12; i++) { await P.move(r2.x, r2.y - i * 5, 1); await delay(40); }
  const up = await P.ev(st);
  await P.up(r2.x, r2.y - 60); await delay(60);
  const afterUp60 = await P.ev(st);
  await delay(500);
  const afterUp = await P.ev(st);
  // x swipe at top-center: both left and right?
  await P.click('Render a toast', 'render another toast at top-center to try a sideways drag');
  await delay(600);
  const r3 = await P.rect(P.S.toast);
  P.log('drag', P.S.toast, 'drag the top-center toast 60 px left slowly, then let go');
  await P.down(r3.x, r3.y);
  for (let i = 1; i <= 12; i++) { await P.move(r3.x - i * 5, r3.y, 1); await delay(40); }
  const left = await P.ev(st);
  await P.up(r3.x - 60, r3.y); await delay(600);
  const afterLeft = await P.ev(st);
  return { rect: r, enter, down, afterDown, up, afterUp60, afterUp, left, afterLeft };
});

if (want('select')) R.select = await both('desktop', async (P) => {
  await P.click('Custom', 'render the persistent custom toast to try selecting its text');
  await delay(700);
  const r = await P.rect(P.S.toast);
  const us = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const c = getComputedStyle(t); return { userSelect: c.userSelect, touchAction: c.touchAction, cursor: c.cursor, willChange: c.willChange }; })()`);
  P.log('click', P.S.toast, 'double-click a word in the toast to select it');
  const tx = r.left + 60, ty = r.y;
  await P.move(tx, ty);
  await P.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tx, y: ty, button: 'left', buttons: 1, clickCount: 1 });
  await P.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', buttons: 0, clickCount: 1 });
  await P.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tx, y: ty, button: 'left', buttons: 1, clickCount: 2 });
  await P.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', buttons: 0, clickCount: 2 });
  await delay(200);
  const sel = await P.ev(`window.getSelection().toString()`);
  P.log('drag', P.S.toast, 'with a word selected, drag the toast 50 px right and hold');
  await P.down(tx, ty);
  for (let i = 1; i <= 10; i++) { await P.move(tx + i * 5, ty, 1); await delay(30); }
  const held = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return t ? { x: t.style.getPropertyValue('--swipe-amount-x'), swiping: t.getAttribute('data-swiping'), sel: window.getSelection().toString() } : null; })()`);
  await P.up(tx + 50, ty); await delay(500);
  const after = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return t ? { present: true, x: t.style.getPropertyValue('--swipe-amount-x'), swiping: t.getAttribute('data-swiping') } : { present: false }; })()`);
  return { us, sel, held, after };
});

if (want('keys')) R.keys = await both('desktop', async (P) => {
  for (let i = 0; i < 3; i++) { await P.click('Render a toast', 'render three toasts, then reach them from the keyboard'); await delay(200); }
  await delay(500);
  // Focus is on the Render a toast button. Shift+Tab / Tab around to find when the toaster takes focus.
  const seq = [];
  for (let i = 0; i < 6; i++) { await P.key('Tab', 'press Tab with toasts on screen'); await delay(200); const d = await P.ev(desc); const exp = await P.ev(`[...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => t.getAttribute('data-expanded')).join(',')`); seq.push({ tag: d.tag, text: d.text, toast: d.toast, fv: d.fv, shadow: d.shadow, outline: d.outline, expanded: exp }); }
  const shot = await P.shot('keys-after-tabs');
  await P.key('Escape', 'press Escape');
  await delay(500);
  const afterEsc = { focus: await P.ev(desc), expanded: await P.ev(`[...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => t.getAttribute('data-expanded')).join(',')`), count: await P.ev(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length`) };
  return { seq, afterEsc, shot };
});

fs.writeFileSync(path.join(HERE, `explore.${which}.json`), JSON.stringify(R, null, 1) + '\n');
console.log('done', which);
