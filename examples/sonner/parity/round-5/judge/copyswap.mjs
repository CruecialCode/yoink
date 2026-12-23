// Round 5: the copy-icon swap on every copy button, twice each, plus a second click part-way through.
// Records, per frame, which icon is in the button and its effective opacity and scale.
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';

const SEL = 'button[aria-label="Copy code"], button[aria-label="Copied"], button[aria-label*="opy"]';
const sampler = (i) => `(() => { window.__s = []; window.__run = true; window.__clicks = []; const b = window.__btns[${i}]; b.addEventListener('click', () => { window.__clicks.push(performance.now()); }, { capture: true }); const tick = () => { if (!window.__run) return; const svgs = [...b.querySelectorAll('svg')]; window.__s.push([performance.now(), b.getAttribute('aria-label'), svgs.map((s) => { let o = 1, sc = 1; let n = s; while (n && n !== b) { const c = getComputedStyle(n); o *= Number(c.opacity); if (c.transform !== 'none') sc *= Number(c.transform.replace(/matrix\\(([^,]+),.*/, '$1')); n = n.parentElement; } return [s.outerHTML.length, Math.round(o * 1000) / 1000, Math.round(sc * 1000) / 1000]; })]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`;

function summarise(d) {
  const c0 = d.clicks[0];
  const f = d.s.filter((x) => x[0] >= c0 - 20).map((x) => ({ t: Math.round(x[0] - c0), label: x[1], icons: x[2] }));
  const first = f[0].icons[0][0];
  const at = (pred) => { const r = f.find(pred); return r ? r.t : null; };
  const one = (r) => r.icons[0];
  return {
    nIconsMax: Math.max(...f.map((r) => r.icons.length)),
    firstChange: at((r) => one(r)[1] < 1 || one(r)[2] < 1),
    outHalf: at((r) => one(r)[0] === first && one(r)[1] <= 0.5),
    swap: at((r) => one(r)[0] !== first),
    inHalf: at((r) => one(r)[0] !== first && one(r)[1] >= 0.5),
    inDone: at((r) => one(r)[0] !== first && one(r)[1] >= 0.999 && one(r)[2] >= 0.999),
    minScale: Math.min(...f.map((r) => one(r)[2])),
    backStart: at((r) => r.t > 1000 && one(r)[0] !== first && (one(r)[1] < 1 || one(r)[2] < 1)),
    backSwap: at((r) => r.t > 1000 && one(r)[0] === first),
    backDone: at((r) => r.t > 1000 && one(r)[0] === first && one(r)[1] >= 0.999 && one(r)[2] >= 0.999),
    labels: [...new Set(f.map((r) => r.label))],
    flashes: f.filter((r, i) => i > 0 && i < f.length - 1 && Math.abs(one(r)[1] - one(f[i - 1])[1]) > 0.5 && Math.abs(one(r)[1] - one(f[i + 1])[1]) > 0.5 && one(f[i-1])[0] === one(r)[0] && one(f[i+1])[0] === one(r)[0]).map((r) => r.t),
    clicks: d.clicks.map((c) => Math.round(c - c0)),
    curve: f.filter((r) => r.t <= 380 || (r.t >= 1990 && r.t <= 2400)).map((r) => [r.t, one(r)[0] === first ? 'A' : 'B', one(r)[1], one(r)[2]]),
  };
}

const out = await both('desktop', async (P) => {
  const n = await P.ev(`(() => { window.__btns = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || '')); return window.__btns.length; })()`);
  const runs = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    const pos = await P.ev(`(() => { const b = window.__btns[${i}]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height }; })()`);
    await delay(250);
    await P.ev(sampler(i));
    P.log('click', `copy button ${i}`, `click copy-code button ${i} (run ${k + 1}) and watch its icon change frame by frame`);
    await P.move(pos.x, pos.y); await delay(250); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
    await delay(2750);
    const d = await P.ev(`(() => { window.__run = false; return { clicks: window.__clicks, s: window.__s }; })()`);
    runs.push({ button: i, run: k, w: pos.w, h: pos.h, ...summarise(d) });
    await P.move(700, 10); await delay(200);
  }
  // A second click while the check is showing: at 300 ms (during the fade-in) and at 1000 ms.
  const again = [];
  for (const gap of [80, 300, 1000]) {
    const pos = await P.ev(`(() => { const b = window.__btns[1]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await delay(250);
    await P.ev(sampler(1));
    P.log('click', 'copy button 1', `click the Usage copy-code button, then again ${gap} ms later`);
    await P.move(pos.x, pos.y); await delay(250); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
    await delay(gap);
    P.log('click', 'copy button 1', `second click on the Usage copy-code button ${gap} ms after the first`);
    await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
    await delay(3600);
    const d = await P.ev(`(() => { window.__run = false; return { clicks: window.__clicks, s: window.__s }; })()`);
    const c0 = d.clicks[0]; const first = d.s[0][2][0][0];
    const f = d.s.filter((x) => x[0] >= c0 - 20).map((x) => [Math.round(x[0] - c0), x[2].map((ic) => (ic[0] === first ? 'A' : 'B') + ic[1] + '/' + ic[2]).join('+')]);
    const dedup = []; for (const r of f) { if (!dedup.length || dedup[dedup.length - 1][1] !== r[1]) dedup.push(r); }
    again.push({ gap, clicks: d.clicks.map((c) => Math.round(c - c0)), frames: dedup });
    await P.move(700, 10); await delay(200);
  }
  const r = { n, runs, again };
  P.save('copyswap', r);
  return r;
});
const cols = ['firstChange', 'outHalf', 'swap', 'inHalf', 'inDone', 'minScale', 'backStart', 'backSwap', 'backDone', 'nIconsMax'];
for (const s of ['source', 'clone']) { console.log('==', s, 'buttons', out[s].n); console.log('  btn run ' + cols.join(' ')); for (const r of out[s].runs) console.log('  ', r.button, r.run, cols.map((c) => String(r[c]).padStart(c.length)).join(' '), JSON.stringify(r.labels), 'flash', JSON.stringify(r.flashes), r.w + 'x' + r.h); }
for (const s of ['source', 'clone']) for (const a of out[s].again) { console.log('== again', s, a.gap, JSON.stringify(a.clicks)); console.log('  ', a.frames.filter((f) => f[0] < 700 || f[0] > 1900).map((f) => f[0] + ':' + f[1]).join('  ').slice(0, 1800)); }
