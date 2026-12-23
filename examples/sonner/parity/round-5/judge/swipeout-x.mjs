// Sideways swipe-out, measured from the release, frame by frame. Round 5 addition.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const runs = [];
  for (let k = 0; k < 4; k++) {
    await P.move(300, 300);
    await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
    await P.click('Render a toast', 'render a toast to time its sideways swipe-out from the moment of release');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`); await delay(650);
    const r = await P.rect(P.S.toast);
    P.log('drag', P.S.toast, 'drag the toast 80 px right in eight steps and let go');
    await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); window.__t = t; window.__f = []; window.__rel = null; window.__go = true; const tick = () => { if (!window.__go) return; const c = getComputedStyle(t); const b = t.getBoundingClientRect(); window.__f.push([performance.now(), b.left, Number(c.opacity), c.animationName !== 'none', t.getAttribute('data-swiping'), t.getAttribute('data-swipe-out'), t.isConnected]); if (t.isConnected) requestAnimationFrame(tick); }; requestAnimationFrame(tick); window.addEventListener('pointerup', () => { window.__rel = performance.now(); }, { capture: true, once: true }); return true; })()`);
    const X = r.right - 6, Y = r.top + 5;
    await P.down(X, Y);
    for (let i = 1; i <= 8; i++) { await P.move(X + i * 10, Y, 1); await delay(25); }
    await P.up(X + 80, Y);
    await delay(500);
    const d = await P.ev(`(() => { window.__go = false; return { rel: window.__rel, f: window.__f }; })()`);
    const after = d.f.filter((x) => x[0] >= d.rel - 20).map((x) => [Math.round((x[0] - d.rel) * 10) / 10, Math.round(x[1] * 10) / 10, Math.round(x[2] * 1000) / 1000, x[3], x[4], x[5]]);
    runs.push({ left0: r.left, after: after.slice(0, 20) });
  }
  P.save('swipeout-x', runs);
  return runs;
});
for (const s of ['source', 'clone']) for (const r of out[s]) console.log(s, r.after.map((x) => `${x[0]}:${x[1]}/${x[2]}${x[3] ? 'A' : ''}${x[4] === 'true' ? 's' : ''}`).join('  '));
