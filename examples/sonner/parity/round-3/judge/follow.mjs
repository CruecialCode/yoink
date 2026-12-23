// Follow-ups: touch cancel on phone, the 480 px wrap, focus ring pictures.
import { both, delay, VIEWPORTS } from './harness.mjs';
const which = process.argv[2];
if (which === 'touch') {
  const out = await both('phone', async (P) => {
    await P.page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const st = `(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return { present: false }; const b = t.getBoundingClientRect(); return { present: true, x: t.style.getPropertyValue('--swipe-amount-x'), y: t.style.getPropertyValue('--swipe-amount-y'), swiping: t.getAttribute('data-swiping'), swiped: t.getAttribute('data-swiped'), out: t.getAttribute('data-swipe-out'), left: Math.round(b.left * 10) / 10, top: Math.round(b.top * 10) / 10 }; })()`;
    const tap = async (text, label) => { const el = await P.locate(text); P.log('click', `text=${text}`, label, { elementText: el.text }); await P.page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: el.x, y: el.y }] }); await P.page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const T = (type, pts) => P.page.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const res = {};
    await tap('Render a toast', 'tap Render a toast on the phone');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`); await delay(600);
    let r = await P.rect(P.S.toast);
    res.rect = [r.left, r.top, r.w, r.h];
    P.log('drag', P.S.toast, 'touch the toast, drag 30 px down, then the system cancels the touch');
    await T('touchStart', [{ x: r.x, y: r.y }]);
    for (let i = 1; i <= 6; i++) { await T('touchMove', [{ x: r.x, y: r.y + i * 5 }]); await delay(40); }
    res.held = await P.ev(st);
    await T('touchCancel', []);
    await delay(120); res.cancel120 = await P.ev(st);
    await delay(900); res.cancel1000 = await P.ev(st);
    await delay(4500); res.cancel5500 = await P.ev(st);
    // a clean touch swipe down, 70 px
    if (res.cancel5500.present) { await T('touchStart', [{ x: 20, y: 300 }]); await T('touchEnd', []); await delay(5000); }
    await P.page.goto(P.S.base); await P.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Render a toast')`); await delay(900);
    await tap('Render a toast', 'tap Render a toast again for a full touch swipe');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`); await delay(600);
    r = await P.rect(P.S.toast);
    P.log('drag', P.S.toast, 'touch-swipe the toast 70 px down and lift');
    await T('touchStart', [{ x: r.x, y: r.y }]);
    for (let i = 1; i <= 7; i++) { await T('touchMove', [{ x: r.x, y: r.y + i * 10 }]); await delay(30); }
    res.swipeHeld = await P.ev(st);
    await T('touchEnd', []); await delay(60); res.swipe60 = await P.ev(st); await delay(400); res.swipe460 = await P.ev(st);
    await delay(300);
    await tap('Render a toast', 'tap Render a toast for a sideways touch swipe');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`); await delay(600);
    r = await P.rect(P.S.toast);
    P.log('drag', P.S.toast, 'touch-swipe the toast 80 px right from its text and lift');
    await T('touchStart', [{ x: r.left + 80, y: r.y + 8 }]);
    for (let i = 1; i <= 8; i++) { await T('touchMove', [{ x: r.left + 80 + i * 10, y: r.y + 8 }]); await delay(30); }
    res.sideHeld = await P.ev(st);
    await T('touchEnd', []); await delay(500); res.sideAfter = await P.ev(st);
    P.save('touch', res);
    return res;
  });
  for (const s of ['source', 'clone']) console.log(s, JSON.stringify(out[s], null, 0));
}
if (which === 'w480') {
  VIEWPORTS.w480 = { width: 480, height: 800, dpr: 1, mobile: false };
  const out = await both('w480', async (P) => P.ev(`(() => [...document.querySelectorAll('h1,h2,p,pre,button,a,footer')].map((e) => { const b = e.getBoundingClientRect(); return [e.tagName, (e.textContent || '').trim().slice(0, 28), Math.round(b.top + scrollY), Math.round(b.height), Math.round(b.width)]; }).concat([['DOC', '', document.documentElement.scrollHeight, 0, 0]]))()`));
  const S = out.source, C = out.clone; let shown = 0;
  const cm = new Map(); for (const c of C) { const k = c[0] + '|' + c[1]; if (!cm.has(k)) cm.set(k, []); cm.get(k).push(c); }
  for (const s of S) { const k = s[0] + '|' + s[1]; const c = (cm.get(k) || []).shift(); if (!c) { console.log('only source', s); continue; } if (Math.abs(s[2] - c[2]) > 1 || Math.abs(s[3] - c[3]) > 1 || Math.abs(s[4] - c[4]) > 1) { if (shown++ < 14) console.log('diff', s, c); } }
}
if (which === 'focus') {
  const out = await both('desktop', async (P) => {
    const active = `(() => { const e = document.activeElement; return (e.textContent || '').trim().slice(0, 20) + '|' + (e.getAttribute('aria-label') || ''); })()`;
    const shots = {};
    let copies = 0;
    for (let i = 0; i < 40; i++) {
      await P.key('Tab', 'press Tab to picture each focus ring'); await delay(380);
      const a = await P.ev(active);
      const r = await P.ev(`(() => { const b = document.activeElement.getBoundingClientRect(); return { x: Math.max(0, Math.round(b.left) - 30), y: Math.max(0, Math.round(b.top) - 20), w: Math.round(b.width) + 60, h: Math.round(b.height) + 40 }; })()`);
      if (a.startsWith('Documentation')) shots.documentation = await P.shot('focus-documentation', r);
      if (a === '|Copy code') { copies++; if (copies === 1) shots.copyInstall = await P.shot('focus-copy-install', r); if (copies === 2) shots.copyUsage = await P.shot('focus-copy-usage', r); }
      if (a.startsWith('Description')) shots.description = await P.shot('focus-description', r);
      if (a.startsWith('Check out')) shots.course = await P.shot('focus-course', r);
      if (a.startsWith('Emil')) { shots.footer = await P.shot('focus-footer', r); break; }
    }
    return shots;
  });
  console.log(JSON.stringify(out));
}
