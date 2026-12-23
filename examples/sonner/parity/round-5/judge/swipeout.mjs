// Swipe-out, measured from the release rather than from the first drag movement.
import { both, delay, VIEWPORTS } from './harness.mjs';
const vp = process.argv[2] || 'desktop';
const out = await both(vp, async (P) => {
  const runs = [];
  for (let k = 0; k < 3; k++) {
    await P.move(300, 300);
    await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
    await P.click('Render a toast', 'render a toast to time its swipe-out from the moment of release');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`); await delay(650);
    const r = await P.rect(P.S.toast);
    P.log('drag', P.S.toast, 'drag the toast 60 px down in six steps and let go');
    // per-move record: what the toast did after each pointer move
    await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); window.__t = t; window.__f = []; window.__rel = null; window.__go = true; const tick = () => { if (!window.__go) return; const c = getComputedStyle(t); const m = c.transform.match(/matrix\\(([^)]+)\\)/); window.__f.push([performance.now(), m ? Number(m[1].split(',')[5]) : 0, Number(c.opacity), c.animationName !== 'none']); if (t.isConnected) requestAnimationFrame(tick); }; requestAnimationFrame(tick); window.addEventListener('pointerup', () => { window.__rel = performance.now(); }, { capture: true, once: true }); return true; })()`);
    const X = r.right - 6, Y = r.top + 5; // the toast's own padding, clear of any text
    await P.down(X, Y);
    const moves = [];
    for (let i = 1; i <= 6; i++) { await P.move(X, Y + i * 10, 1); await delay(25); moves.push(await P.ev(`window.__t.style.getPropertyValue('--swipe-amount-y')`)); }
    await P.up(X, Y + 60);
    await delay(450);
    const d = await P.ev(`(() => { window.__go = false; return { rel: window.__rel, f: window.__f }; })()`);
    const after = d.f.filter((x) => x[0] >= d.rel - 20).map((x) => [Math.round((x[0] - d.rel) * 10) / 10, Math.round(x[1] * 100) / 100, Math.round(x[2] * 1000) / 1000, x[3]]);
    const firstAnim = after.find((x) => x[3]); const last = after[after.length - 1];
    runs.push({ moves, after: after.slice(0, 18), animStartsAfterReleaseMs: firstAnim ? firstAnim[0] : null, lastSample: last });
  }
  P.save('swipeout', runs);
  return runs;
});
for (const s of ['source', 'clone']) for (const r of out[s]) { console.log(s, 'moves', r.moves.join(' '), '| anim first seen', r.animStartsAfterReleaseMs, 'ms after release | last', JSON.stringify(r.lastSample)); console.log('   ', r.after.map((x) => `${x[0]}:${x[1]}/${x[2]}`).join('  ')); }
