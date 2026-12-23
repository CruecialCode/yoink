// Round 4 additions: things no row covers. Read-only on the source.
// usage: node explore2.mjs <copyanim|a11y|links|footer|selection|scheme|reduced|interrupt|all>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
const which = process.argv[2] || 'all';
const want = (n) => which === 'all' || which === n;
const R = {};

if (want('copyanim')) R.copyanim = await both('desktop', async (P) => {
  const pos = await P.ev(`(() => { const b = document.querySelectorAll('button[aria-label="Copy code"]')[0]; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, html: b.outerHTML.slice(0, 600) }; })()`);
  await P.ev(`(() => { window.__s = []; window.__run = true; const t0 = performance.now(); window.__t0 = t0; window.__click = null; const b = document.querySelectorAll('button[aria-label="Copy code"]')[0]; b.addEventListener('click', () => { window.__click = performance.now(); }, { capture: true, once: true }); const tick = () => { if (!window.__run) return; const svgs = [...b.querySelectorAll('svg')]; window.__s.push([performance.now(), svgs.map((s) => { const chain = []; let n = s; while (n && n !== b) { const c = getComputedStyle(n); chain.push([c.opacity, c.transform === 'none' ? '' : c.transform, c.filter === 'none' ? '' : c.filter]); n = n.parentElement; } return { len: s.outerHTML.length, chain }; })]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  P.log('click', 'button[aria-label="Copy code"]', 'click the install bar clipboard button and watch the icon change frame by frame');
  await P.move(pos.x, pos.y); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
  const shots = [];
  for (const ms of [60, 120, 200, 320]) { await delay(ms - (shots.length ? [60, 120, 200][shots.length - 1] : 0)); shots.push(await P.shot('copyanim-' + ms, { x: Math.round(pos.left) - 8, y: Math.round(pos.top) - 8, w: 42, h: 42 })); }
  await delay(2600);
  const d = await P.ev(`(() => { window.__run = false; return { click: window.__click, s: window.__s }; })()`);
  const rows = d.s.filter((x) => x[0] >= d.click - 20).map((x) => [Math.round(x[0] - d.click), x[1].map((s) => s.len + ':' + s.chain.map((c) => c[0] + (c[1] ? ' ' + c[1].replace(/matrix\(([^,]+),.*/, 's$1') : '') + (c[2] ? ' ' + c[2] : '')).join('>')).join(' || ')]);
  // collapse identical consecutive rows
  const out = []; for (const r of rows) { if (!out.length || out[out.length - 1][1] !== r[1]) out.push(r); }
  return { html: pos.html, frames: out.slice(0, 80), shots };
});

if (want('a11y')) R.a11y = await both('desktop', async (P) => {
  const before = await P.ev(`(() => { const sec = [...document.querySelectorAll('section')].find((s) => s.getAttribute('aria-label')); const ol = document.querySelector(${JSON.stringify(P.S.list)}); const attrs = (e) => e ? Object.fromEntries([...e.attributes].filter((a) => /^(aria-|role|tabindex|dir|lang)/.test(a.name)).map((a) => [a.name, a.value])) : null; return { section: attrs(sec), sectionTag: sec ? sec.tagName : null, listBefore: attrs(ol), title: document.title, lang: document.documentElement.lang }; })()`);
  await P.click('Action', 'render the action toast to read its accessibility attributes');
  await delay(600);
  const during = await P.ev(`(() => { const attrs = (e) => e ? Object.fromEntries([...e.attributes].filter((a) => /^(aria-|role|tabindex|dir|lang)/.test(a.name)).map((a) => [a.name, a.value])) : null; const sec = [...document.querySelectorAll('section')].find((s) => s.getAttribute('aria-label')); const ol = document.querySelector(${JSON.stringify(P.S.list)}); const t = document.querySelector(${JSON.stringify(P.S.toast)}); const btns = [...t.querySelectorAll('button')].map((b) => ({ text: b.textContent.trim(), attrs: attrs(b), cursor: getComputedStyle(b).cursor })); return { section: attrs(sec), list: attrs(ol), listTag: ol.tagName, toast: attrs(t), toastTag: t.tagName, toastCursor: getComputedStyle(t).cursor, touchAction: getComputedStyle(t).touchAction, userSelect: getComputedStyle(t).userSelect, btns, zIndex: getComputedStyle(ol).zIndex, listPointerEvents: getComputedStyle(ol).pointerEvents }; })()`);
  await P.click('Close Button', 'render the toast that has a close control to read its accessibility attributes');
  await delay(600);
  const close = await P.ev(`(() => { const attrs = (e) => e ? Object.fromEntries([...e.attributes].filter((a) => /^(aria-|role|tabindex|title)/.test(a.name)).map((a) => [a.name, a.value])) : null; const t = document.querySelector(${JSON.stringify(P.S.toast)}); const b = t.querySelector('button'); const c = b ? getComputedStyle(b) : null; return b ? { attrs: attrs(b), cursor: c.cursor, w: c.width, h: c.height, transition: c.transition } : null; })()`);
  return { before, during, close };
});

if (want('links')) R.links = await both('desktop', async (P) => P.ev(`(() => [...document.querySelectorAll('a')].map((a) => ({ text: a.textContent.trim().slice(0, 40), href: a.getAttribute('href'), target: a.getAttribute('target'), cursor: getComputedStyle(a).cursor, title: a.getAttribute('title') })).concat([...document.querySelectorAll('img')].map((i) => ({ img: true, alt: i.getAttribute('alt'), loading: i.getAttribute('loading'), w: i.getAttribute('width'), h: i.getAttribute('height'), nat: i.naturalWidth + 'x' + i.naturalHeight, shown: Math.round(i.getBoundingClientRect().width) + 'x' + Math.round(i.getBoundingClientRect().height) }))))()`));

if (want('footer')) R.footer = await both('desktop', async (P) => {
  P.log('scroll', 'footer', 'scroll to the bottom of the page to see the footer');
  await P.ev(`(window.scrollTo(0, document.documentElement.scrollHeight), true)`);
  await delay(1500);
  const info = await P.ev(`(() => { const i = document.querySelector('footer img, img'); const b = i ? i.getBoundingClientRect() : null; return { scrollY: Math.round(scrollY), docH: document.documentElement.scrollHeight, img: b ? [Math.round(b.left), Math.round(b.top), b.width, b.height] : null, complete: i ? i.complete : null, radius: i ? getComputedStyle(i).borderRadius : null }; })()`);
  info.shot = await P.shot('footer-bottom', { x: 380, y: 800, w: 700, h: 100 });
  return info;
});

if (want('selection')) R.selection = await both('desktop', async (P) => {
  await P.click('Custom', 'render the persistent custom toast, then select text in it and in the page');
  await delay(700);
  const out = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const banner = document.querySelector('a'); const p = document.querySelector('p'); const sel = (e) => { const c = getComputedStyle(e, '::selection'); return { bg: c.backgroundColor, color: c.color }; }; return { toast: sel(t.querySelector('[data-title]') || t), banner: sel(banner), para: sel(p), code: sel(document.querySelector('pre') || document.querySelector('code')) }; })()`);
  // Select the hero paragraph and a toast title for a picture.
  await P.ev(`(() => { const p = document.querySelector('h1').parentElement.querySelector('p') || document.querySelector('p'); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
  await delay(200);
  const pr = await P.ev(`(() => { const p = document.querySelector('h1').parentElement.querySelector('p') || document.querySelector('p'); const b = p.getBoundingClientRect(); return { x: Math.round(b.left) - 10, y: Math.round(b.top) - 6, w: Math.round(b.width) + 20, h: Math.round(b.height) + 12 }; })()`);
  out.shotPara = await P.shot('selection-para', pr);
  await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const r = document.createRange(); r.selectNodeContents(t.querySelector('[data-title]') || t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
  await delay(200);
  const tr = await P.rect(P.S.toast);
  out.shotToast = await P.shot('selection-toast', { x: Math.round(tr.left) - 10, y: Math.round(tr.top) - 10, w: Math.round(tr.w) + 20, h: Math.round(tr.h) + 20 });
  await P.ev(`(() => { const a = document.querySelector('a'); const r = document.createRange(); r.selectNodeContents(a); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
  await delay(200);
  out.shotBanner = await P.shot('selection-banner', { x: 500, y: 0, w: 440, h: 40 });
  return out;
});

if (want('scheme')) R.scheme = await both('desktop', async (P) => {
  P.log('emulate', 'prefers-color-scheme: dark', 'ask our own browser to prefer a dark colour scheme');
  await P.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await delay(500);
  await P.click('Render a toast', 'render a toast with a dark colour scheme preferred');
  await delay(700);
  const info = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const l = document.querySelector(${JSON.stringify(P.S.list)}); return { bodyBg: getComputedStyle(document.body).backgroundColor, htmlBg: getComputedStyle(document.documentElement).backgroundColor, toastBg: getComputedStyle(t).backgroundColor, toastColor: getComputedStyle(t).color, theme: l.getAttribute('data-sonner-theme') || l.getAttribute('data-theme') || l.getAttribute('data-toast-theme'), h1: getComputedStyle(document.querySelector('h1')).color }; })()`);
  info.shot = await P.shot('scheme-dark');
  return info;
});

if (want('reduced')) R.reduced = await both('desktop', async (P) => {
  P.log('emulate', 'prefers-reduced-motion: reduce', 'ask our own browser to prefer reduced motion');
  await P.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await delay(400);
  const el = await P.locate('Render a toast');
  await P.ev(`(() => { window.__s = []; window.__run = true; const t0 = performance.now(); const tick = () => { if (!window.__run) return; const ts = [...document.querySelectorAll(${JSON.stringify(P.S.toast)})]; window.__s.push([Math.round(performance.now() - t0), ts.map((t) => { const c = getComputedStyle(t); const b = t.getBoundingClientRect(); return [Math.round(b.top * 10) / 10, Math.round(c.opacity * 100) / 100, c.transitionDuration, c.animationName !== 'none' ? c.animationDuration : '']; })]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  P.log('click', 'text=Render a toast', 'render a toast with reduced motion preferred and watch how it arrives', { elementText: el.text });
  await P.move(el.x, el.y); await P.down(el.x, el.y); await P.up(el.x, el.y);
  await delay(700);
  const enter = await P.ev(`(() => { const s = window.__s; window.__s = []; return s; })()`);
  const r = await P.rect(P.S.toast);
  P.log('hover', P.S.toast, 'hover the toast with reduced motion preferred');
  await P.down(el.x, el.y); await P.up(el.x, el.y); await delay(120); await P.down(el.x, el.y); await P.up(el.x, el.y); await delay(600);
  await P.ev(`(window.__s = [], true)`);
  await P.move(r.x, r.y); await delay(600);
  const expand = await P.ev(`(() => { const s = window.__s; window.__s = []; return s; })()`);
  const rr = await P.rect(P.S.toast + '[data-front="true"]');
  P.log('drag', P.S.toast, 'swipe the front toast right with reduced motion preferred and watch it leave');
  const X = rr.right - 6, Y = rr.top + 5;
  await P.down(X, Y); for (let i = 1; i <= 8; i++) { await P.move(X + i * 10, Y, 1); await delay(25); }
  await P.ev(`(window.__s = [], true)`);
  await P.up(X + 80, Y); await delay(500);
  const leave = await P.ev(`(() => { window.__run = false; return window.__s; })()`);
  const first = (s) => { const i = s.findIndex((x) => x[1].length); const t0 = i >= 0 ? s[i][0] : 0; return s.slice(Math.max(0, i)).slice(0, 14).map((x) => [x[0] - t0, x[1].map((v) => v.join('/')).join(' ; ')]); };
  const spinner = await P.ev(`(() => { return true; })()`);
  return { enter: first(enter), expand: expand.slice(0, 14).map((x) => [x[0] - expand[0][0], x[1].map((v) => v.slice(0, 2).join('/')).join(' ; ')]), leave: leave.slice(0, 16).map((x) => [x[0] - leave[0][0], x[1].map((v) => v.slice(0, 2).join('/') + (v[3] ? ' anim ' + v[3] : '')).join(' ; ')]) };
});

if (want('interrupt')) R.interrupt = await both('desktop', async (P) => {
  // Things a person does without thinking: hover mid-entrance, dismiss during entrance, click the action twice.
  const traj = `(() => [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const c = getComputedStyle(t); const b = t.getBoundingClientRect(); return [Math.round(b.top * 10) / 10, Math.round(b.height * 10) / 10, Math.round(c.opacity * 100) / 100, t.getAttribute('data-expanded'), t.getAttribute('data-removed')].join('/'); }).join(' ; '))()`;
  const out = {};
  const el = await P.locate('Render a toast');
  // A: three toasts, then hover the stack 120 ms after the third click (while it is still arriving).
  for (let i = 0; i < 3; i++) { await P.click('Render a toast', 'render three toasts quickly, then hover while the last is still arriving'); await delay(90); }
  await delay(30);
  const r = { x: 1238, y: 840 };
  await P.ev(`(() => { window.__s = []; window.__run = true; const t0 = performance.now(); const tick = () => { if (!window.__run) return; window.__s.push([Math.round(performance.now() - t0), ${traj}]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  P.log('hover', P.S.toast, 'hover the stack while the newest toast is still arriving');
  await P.move(r.x, r.y); await delay(150);
  P.log('hover', '300,300', 'leave the stack part-way through its fan-out');
  await P.move(300, 300); await delay(900);
  const a = await P.ev(`(() => { window.__run = false; return window.__s; })()`);
  out.hoverMidEnter = [0, 50, 100, 150, 200, 300, 450, 700].map((ms) => { const x = a.filter((q) => q[0] <= ms).pop(); return [ms, x ? x[1] : null]; });
  await P.move(300, 300);
  await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
  // B: action toast, press Undo twice 60 ms apart.
  await P.click('Action', 'render the action toast');
  await delay(600);
  const btn = await P.ev(`(() => { const b = document.querySelector(${JSON.stringify(P.S.toast)} + ' button'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.textContent.trim() }; })()`);
  P.log('click', 'toast button Undo', 'press the toast Undo button twice quickly', { ack: 'Undo is a demo button that only logs to the console' });
  await P.move(btn.x, btn.y); await P.down(btn.x, btn.y); await P.up(btn.x, btn.y); await delay(60); await P.down(btn.x, btn.y); await P.up(btn.x, btn.y);
  const seq = []; const t0 = Date.now();
  while (Date.now() - t0 < 900) { seq.push([Date.now() - t0, await P.ev(traj)]); await delay(60); }
  out.undoTwice = seq.filter((x, i) => i === 0 || x[1] !== seq[i - 1][1]).slice(0, 12);
  await P.move(300, 300);
  await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
  // C: Promise pressed twice 300 ms apart.
  await P.click('Promise', 'start the promise toast'); await delay(300); await P.click('Promise', 'start a second promise toast 300 ms later');
  const seq2 = []; const t1 = Date.now();
  while (Date.now() - t1 < 7500) { seq2.push([Date.now() - t1, await P.ev(`[...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => (t.getAttribute('data-type') || '-') + ':' + t.textContent.trim().slice(0, 14)).join(' ; ')`)]); await delay(100); }
  out.promiseTwice = seq2.filter((x, i) => i === 0 || x[1] !== seq2[i - 1][1]);
  // D: switch position while a toast is on screen.
  await P.click('Render a toast', 'render a toast, then switch the toaster position while it is showing'); await delay(500);
  await P.click('top-left', 'switch to top-left while a toast is showing'); await delay(120);
  const d1 = await P.ev(`[...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const b = t.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), t.textContent.trim().slice(0, 12)].join('/'); }).join(' ; ')`);
  await delay(700);
  const d2 = await P.ev(`[...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const b = t.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), t.textContent.trim().slice(0, 12)].join('/'); }).join(' ; ')`);
  out.positionSwitch = { at120: d1, at820: d2, shot: await P.shot('interrupt-position-switch') };
  return out;
});

fs.writeFileSync(path.join(HERE, `explore2.${which}.json`), JSON.stringify(R, null, 1) + '\n');
console.log('done', which);
