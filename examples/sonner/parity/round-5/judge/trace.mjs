// Round 5: things a person does that no row covers, traced frame by frame on both sides.
// Each scenario is a list of timed steps; every toast's box, opacity, colours and controls are
// sampled each animation frame. The clone is run twice so its run-to-run noise is known, then the
// source is compared with the clone segment by segment (time since the step that began the segment).
// usage: node trace.mjs <scenario|all> [desktop|phone]
import fs from 'node:fs';
import path from 'node:path';
import { session, delay, HERE } from './harness.mjs';

const which = process.argv[2] || 'all';
const vp = process.argv[3] || 'desktop';

const SAMPLER = (toastSel, listSel) => `(() => {
  window.__f = []; window.__marks = []; window.__run = true;
  window.__mark = (n) => { window.__marks.push([performance.now(), n]); return true; };
  const r = (n) => Math.round(n * 100) / 100;
  const tick = () => {
    if (!window.__run) return;
    const ts = [...document.querySelectorAll(${JSON.stringify(toastSel)})].map((t) => {
      const c = getComputedStyle(t); const b = t.getBoundingClientRect(); const k = t.firstElementChild; const kc = k ? getComputedStyle(k) : null;
      return { text: t.textContent.trim().slice(0, 14), l: r(b.left), t: r(b.top), w: r(b.width), h: r(b.height), o: r(Number(c.opacity)), bg: c.backgroundColor, color: c.color, bc: c.borderTopColor, nb: t.querySelectorAll('button').length, ko: kc ? r(Number(kc.opacity)) : null, z: c.zIndex };
    });
    window.__f.push([performance.now(), ts]);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick); return true;
})()`;

// Steps: ['click', text, nth] | ['wait', ms] | ['hover', x, y] | ['clickSel', selector-on-source, selector-on-clone, label]
const BR = vp === 'desktop' ? [1238, 838] : [195, 800];
const TC = vp === 'desktop' ? [720, 60] : [195, 60];
const AWAY = vp === 'desktop' ? [700, 450] : [195, 420];
const SCENARIOS = {
  'pos-stack': [['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 700], ['click', 'top-center'], ['wait', 1600]],
  'pos-double': [['click', 'Render a toast'], ['wait', 500], ['click', 'top-left'], ['wait', 150], ['click', 'bottom-center'], ['wait', 1600]],
  'pos-during-enter': [['click', 'Render a toast'], ['wait', 100], ['click', 'bottom-left'], ['wait', 1600]],
  'pos-top-stack-hover': [['click', 'top-center'], ['wait', 300], ['click', 'top-center'], ['wait', 300], ['click', 'top-center'], ['wait', 800], ['hover', ...TC], ['wait', 800], ['hover', ...AWAY], ['wait', 900]],
  'expand-live': [['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 700], ['click', 'Expand'], ['wait', 1300], ['click', 'Default', 1], ['wait', 1300]],
  'other-live': [['click', 'Render a toast'], ['wait', 400], ['click', 'Close Button'], ['wait', 800], ['click', 'Rich Colors Error'], ['wait', 800], ['click', 'Headless'], ['wait', 800], ['click', 'Render a toast'], ['wait', 1000], ['hover', ...BR], ['wait', 800], ['hover', ...AWAY], ['wait', 600]],
  'types-rapid': [['click', 'Default'], ['wait', 120], ['click', 'Description'], ['wait', 120], ['click', 'Success'], ['wait', 120], ['click', 'Info'], ['wait', 120], ['click', 'Warning'], ['wait', 120], ['click', 'Error'], ['wait', 120], ['click', 'Action'], ['wait', 900], ['hover', ...BR], ['wait', 800], ['hover', ...AWAY], ['wait', 5200]],
  'promise-hover': [['click', 'Promise'], ['wait', 150], ['click', 'Promise'], ['wait', 150], ['click', 'Promise'], ['wait', 1500], ['hover', ...BR], ['wait', 1200], ['hover', ...AWAY], ['wait', 1200]],
  'exit-then-new': [['click', 'Render a toast'], ['wait', 3950], ['click', 'Render a toast'], ['wait', 150], ['click', 'Render a toast'], ['wait', 1500]],
  'top-stack-hover': [['click', 'top-center'], ['wait', 450], ['click', 'Render a toast'], ['wait', 250], ['click', 'Render a toast'], ['wait', 800], ['hover', ...TC], ['wait', 800], ['hover', ...AWAY], ['wait', 900]],
  'swipe-up-top': [['click', 'top-center'], ['wait', 700], ['drag', TC[0], TC[1], 0, -60, 6], ['wait', 700]],
  'swipe-down-top': [['click', 'top-center'], ['wait', 700], ['drag', TC[0], TC[1], 0, 60, 6], ['wait', 700]],
  'swipe-left-bottom-left': [['click', 'bottom-left'], ['wait', 700], ['drag', 200, 838, -80, 0, 8], ['wait', 700]],
  'swipe-right-bottom-left': [['click', 'bottom-left'], ['wait', 700], ['drag', 200, 838, 80, 0, 8], ['wait', 700]],
  'swipe-mid-expanded': [['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 220], ['click', 'Render a toast'], ['wait', 700], ['hover', ...BR], ['wait', 600], ['drag', BR[0], BR[1] - 88, 120, 0, 8], ['wait', 900], ['hover', ...AWAY], ['wait', 800]],
  'swipe-during-enter': [['click', 'Render a toast'], ['wait', 120], ['drag', BR[0], BR[1] + 20, 0, 50, 5], ['wait', 900]],
  'swipe-diagonal': [['click', 'Render a toast'], ['wait', 700], ['drag', BR[0], BR[1], 45, 45, 9], ['wait', 800]],
  'swipe-slow-short': [['click', 'Render a toast'], ['wait', 700], ['drag', BR[0], BR[1], 0, 30, 10, 60], ['wait', 800]],
  'hover-during-exit': [['click', 'Render a toast'], ['wait', 300], ['click', 'Render a toast'], ['wait', 3760], ['hover', ...BR], ['wait', 1500], ['hover', ...AWAY], ['wait', 4600]],
};

async function run(side, steps) {
  return session(side, vp, async (P) => {
    await P.move(...AWAY);
    await P.ev(SAMPLER(P.S.toast, P.S.list));
    for (const st of steps) {
      if (st[0] === 'wait') { await delay(st[1]); continue; }
      if (st[0] === 'hover') { P.log('hover', `${st[1]},${st[2]}`, `move the pointer to ${st[1]},${st[2]} (over or away from the toasts)`); await P.move(st[1], st[2]); await P.ev(`__mark(${JSON.stringify('hover ' + st[1] + ',' + st[2])})`); continue; }
      if (st[0] === 'drag') {
        const [, x0, y0, dx, dy, n, stepMs = 16] = st;
        P.log('drag', `${x0},${y0}`, `drag the toast under ${x0},${y0} by ${dx},${dy} in ${n} steps and let go (dismissing a demo toast changes nothing outside the screen)`);
        await P.move(x0, y0); await delay(60); await P.down(x0, y0); await P.ev(`__mark('down')`);
        for (let i = 1; i <= n; i++) { await P.move(x0 + (dx * i) / n, y0 + (dy * i) / n, 1); await delay(stepMs); }
        await P.ev(`__mark('held')`); await delay(80);
        await P.up(x0 + dx, y0 + dy); await P.ev(`__mark('up')`);
        continue;
      }
      if (st[0] === 'click') {
        const nth = st[2] || 0;
        const el = await P.ev(`(() => { const els = [...document.querySelectorAll('button,a')].filter((e) => e.textContent.trim() === ${JSON.stringify(st[1])} && e.getClientRects().length); const el = els[${nth}]; if (!el) return null; const b0 = el.getBoundingClientRect(); if (b0.top < 60 || b0.bottom > innerHeight - 200) el.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, text: el.textContent.trim() }; })()`);
        if (!el) throw new Error('no ' + st[1]);
        P.log('click', `text=${st[1]}`, `press the demo button "${st[1]}"`, { elementText: el.text });
        await P.move(el.x, el.y); await P.down(el.x, el.y); await P.up(el.x, el.y);
        await P.ev(`__mark(${JSON.stringify('click ' + st[1])})`);
      }
    }
    const d = await P.ev(`(() => { window.__run = false; return { f: window.__f, marks: window.__marks }; })()`);
    return d;
  });
}

// Split frames into segments by mark; time is ms since the mark.
function segments(d) {
  const out = [];
  for (let i = 0; i < d.marks.length; i++) {
    const [t0, name] = d.marks[i]; const t1 = i + 1 < d.marks.length ? d.marks[i + 1][0] : Infinity;
    out.push({ name, frames: d.f.filter((x) => x[0] >= t0 && x[0] < t1).map((x) => ({ t: x[0] - t0, ts: x[1] })) });
  }
  return out;
}
const NUM = ['l', 't', 'w', 'h', 'o', 'ko'];
function compare(A, B) {
  const sa = segments(A), sb = segments(B); const res = [];
  for (let i = 0; i < sa.length; i++) {
    const fa = sa[i].frames, fb = sb[i] ? sb[i].frames : [];
    const max = Object.fromEntries(NUM.map((k) => [k, [0, null]])); let countMis = 0; const misT = []; let attr = new Set(); let n = 0;
    for (const a of fa) {
      // neighbours in B around a.t
      let j = fb.findIndex((b) => b.t >= a.t); if (j <= 0 || j === -1) continue;
      const b0 = fb[j - 1], b1 = fb[j]; const u = (a.t - b0.t) / (b1.t - b0.t || 1);
      if (a.ts.length !== b0.ts.length || a.ts.length !== b1.ts.length) { if (a.ts.length !== b0.ts.length && a.ts.length !== b1.ts.length) { countMis++; misT.push(Math.round(a.t)); } continue; }
      n++;
      a.ts.forEach((ta, k) => {
        const x0 = b0.ts[k], x1 = b1.ts[k];
        for (const key of NUM) { if (ta[key] == null || x0[key] == null) continue; const v = x0[key] + (x1[key] - x0[key]) * u; const dlt = Math.abs(ta[key] - v); if (dlt > max[key][0]) max[key] = [Math.round(dlt * 100) / 100, Math.round(a.t)]; }
        for (const key of ['text', 'bg', 'color', 'bc', 'nb', 'z']) if (ta[key] !== x0[key] && ta[key] !== x1[key]) attr.add(`${key}@${Math.round(a.t)}: ${ta[key]} vs ${x0[key]}`);
      });
    }
    res.push({ seg: sa[i].name, frames: n, countMismatchFrames: countMis, countMismatchAt: misT.slice(0, 6), max, attr: [...attr].slice(0, 6), last: { a: fa.length ? fa[fa.length - 1].ts.map((t) => `${t.text}|${t.l},${t.t},${t.w}x${t.h}|o${t.o}|nb${t.nb}|${t.bg}`) : null, b: fb.length ? fb[fb.length - 1].ts.map((t) => `${t.text}|${t.l},${t.t},${t.w}x${t.h}|o${t.o}|nb${t.nb}|${t.bg}`) : null } });
  }
  return res;
}
const fmt = (r) => `${r.seg.padEnd(22)} n=${String(r.frames).padStart(3)} count≠ ${r.countMismatchFrames}${r.countMismatchAt.length ? ' @' + r.countMismatchAt.join(',') : ''}  ` + NUM.map((k) => `${k}:${r.max[k][0]}${r.max[k][0] > 0.6 ? '@' + r.max[k][1] : ''}`).join(' ') + (r.attr.length ? '  ATTR ' + r.attr.join(' ; ') : '') + (JSON.stringify(r.last.a) !== JSON.stringify(r.last.b) ? '\n      END source ' + JSON.stringify(r.last.a) + '\n      END clone  ' + JSON.stringify(r.last.b) : '');

const all = {};
for (const [name, steps] of Object.entries(SCENARIOS)) {
  if (which !== 'all' && which !== name) continue;
  const c1 = await run('clone', steps); const s = await run('source', steps); const c2 = await run('clone', steps);
  const noise = compare(c1, c2), diff = compare(s, c2);
  all[name] = { noise, diff };
  fs.writeFileSync(path.join(HERE, `trace.${name}.${vp}.json`), JSON.stringify({ steps, source: { marks: s.marks, segments: segments(s) }, clone: { marks: c2.marks, segments: segments(c2) }, noise, diff }) + '\n');
  console.log(`\n#### ${name} (${vp})`);
  console.log('  clone vs clone (noise):'); for (const r of noise) console.log('   ', fmt(r));
  console.log('  source vs clone:'); for (const r of diff) console.log('   ', fmt(r));
}
