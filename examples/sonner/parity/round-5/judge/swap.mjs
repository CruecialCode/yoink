// Promise swap, second pass: sample the spinner wrapper itself (the first pass's selector missed it on the source).
import { both, delay } from './harness.mjs';
const sampler = (body) => `(() => { window.__s = []; const t0 = performance.now(); window.__run = true; const tick = () => { if (!window.__run) return; try { window.__s.push({ t: Math.round((performance.now() - t0) * 10) / 10, v: (${body})() }); } catch (e) { window.__s.push({ t: -1, e: String(e) }); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`;
const out = await both('desktop', async (P) => {
  await P.click('Promise', 'start the promise toast to watch the spinner hand over to the icon');
  await delay(400);
  const dom = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const ic = t.querySelector('[data-icon]'); return ic ? ic.outerHTML.replace(/<div class="[^"]*loading-bar[^"]*"[^>]*><\\/div>/g, '<bar/>').slice(0, 700) : null; })()`);
  await P.ev(sampler(`() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return null; const w = t.querySelector('[class*="loading-wrapper"]'); const icon = t.querySelector('[data-icon] > svg'); const ws = w ? getComputedStyle(w) : null; const is = icon ? getComputedStyle(icon) : null; const b = w ? w.getBoundingClientRect() : null; return { type: t.getAttribute('data-type'), vis: w ? w.getAttribute('data-visible') : null, wo: ws ? ws.opacity : null, wt: ws ? ws.transform : null, wpos: ws ? ws.position : null, wx: b ? Math.round(b.left * 10) / 10 : null, wy: b ? Math.round(b.top * 10) / 10 : null, ww: b ? Math.round(b.width * 10) / 10 : null, io: is ? is.opacity : null, it: is ? is.transform : null }; }`));
  await P.waitFor(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return t && t.getAttribute('data-type') === 'success'; })()`, 6000);
  await delay(700);
  const s = await P.ev(`(() => { window.__run = false; return window.__s; })()`);
  const i0 = s.findIndex((x) => x.v && x.v.type === 'success');
  const sc = (m) => { if (!m || m === 'none') return 1; const p = m.match(/matrix\(([^)]+)\)/); return p ? Math.round(Number(p[1].split(',')[0]) * 1000) / 1000 : null; };
  const rows = s.slice(i0 - 2, i0 + 18).map((x) => ({ t: Math.round(x.t - s[i0].t), vis: x.v?.vis, wo: x.v?.wo == null ? null : Math.round(x.v.wo * 1000) / 1000, ws: sc(x.v?.wt), wx: x.v?.wx, wy: x.v?.wy, ww: x.v?.ww, io: x.v?.io == null ? null : Math.round(x.v.io * 1000) / 1000, is: sc(x.v?.it) }));
  const after = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const ic = t.querySelector('[data-icon]'); return ic ? ic.outerHTML.replace(/<div class="[^"]*loading-bar[^"]*"[^>]*><\\/div>/g, '<bar/>').slice(0, 500) : null; })()`);
  const r = { dom, after, rows };
  P.save('swap', r);
  return r;
});
for (const s of ['source', 'clone']) { console.log('==', s); console.log(out[s].dom); console.log(out[s].after); for (const r of out[s].rows) console.log(JSON.stringify(r)); }
