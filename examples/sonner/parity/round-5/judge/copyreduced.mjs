// Round 5: the copy-icon swap with prefers-reduced-motion: reduce, both sides, sampled after each frame.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  await P.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  P.log('emulate', 'prefers-reduced-motion', 'set reduced motion in our own browser');
  await delay(300);
  const mq = await P.ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  const pos = await P.ev(`(() => { window.__b = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || ''))[0]; const r = window.__b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await P.ev(`(() => { const b = window.__b; window.__run = true; window.__click = null; window.__post = []; b.addEventListener('click', () => { window.__click = performance.now(); }, { capture: true, once: true });
    const read = () => { const s = b.querySelector('svg'); if (!s) return ['none']; let o = 1, sc = 1, n = s; while (n && n !== b) { const c = getComputedStyle(n); o *= Number(c.opacity); if (c.transform !== 'none') sc *= Number(c.transform.replace(/matrix\\(([^,]+),.*/, '$1')); n = n.parentElement; } return [s.outerHTML.length, Math.round(o * 1000) / 1000, Math.round(sc * 1000) / 1000]; };
    const ch = new MessageChannel(); ch.port1.onmessage = () => { window.__post.push([performance.now(), read()]); };
    const tick = () => { if (!window.__run) return; ch.port2.postMessage(0); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  P.log('click', 'copy button 0', 'click the install bar clipboard button under reduced motion and watch its icon');
  await P.move(pos.x, pos.y); await delay(300); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
  await delay(2700);
  const d = await P.ev(`(() => { window.__run = false; return { click: window.__click, post: window.__post }; })()`);
  const first = d.post[0][1][0];
  const rows = d.post.filter((x) => x[0] >= d.click - 20).map((x) => [Math.round(x[0] - d.click), x[1][0] === first ? 'A' : 'B', x[1][1], x[1][2]]);
  const dedup = []; for (const r of rows) { const k = r.slice(1).join('/'); if (!dedup.length || dedup[dedup.length - 1].slice(1).join('/') !== k) dedup.push(r); }
  const r = { mq, frames: dedup.slice(0, 60) };
  P.save('copyreduced', r); return r;
});
for (const s of ['source', 'clone']) console.log('==', s, 'reduced', out[s].mq, '\n  ', out[s].frames.map((f) => f.join('/')).join('  '));
