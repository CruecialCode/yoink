// Round 4: change the toaster position while a toast is on screen; watch every toast frame by frame.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const runs = [];
  for (const [from, to, wait] of [['bottom-right', 'top-left', 500], ['top-left', 'bottom-center', 1500], ['bottom-center', 'bottom-right', 2500]]) {
    await P.move(700, 450);
    await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
    await P.click('Render a toast', `render a toast at ${from}, then switch the toaster to ${to} after ${wait} ms`);
    await delay(wait);
    const el = await P.locate(to);
    await P.ev(`(() => { window.__s = []; window.__run = true; window.__click = null; window.addEventListener('click', () => { window.__click = performance.now(); }, { capture: true, once: true }); const tick = () => { if (!window.__run) return; const l = document.querySelector(${JSON.stringify(P.S.list)}); window.__s.push([performance.now(), (l ? l.getAttribute('data-y-position') + '-' + l.getAttribute('data-x-position') : 'nolist') + ' n' + document.querySelectorAll(${JSON.stringify(P.S.list)}).length, [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const c = getComputedStyle(t); const b = t.getBoundingClientRect(); return t.textContent.trim().slice(0, 5) + ' ' + Math.round(b.left) + ',' + Math.round(b.top) + ' o' + Math.round(c.opacity * 100) / 100 + (t.getAttribute('data-removed') === 'true' ? ' rm' : '') + (t.getAttribute('data-mounted') === 'true' ? '' : ' unmounted') + (t.getAttribute('data-front') === 'true' ? ' F' : ''); }).join(' ; ')]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
    P.log('click', `text=${to}`, `switch the toaster to ${to} while a toast is showing`, { elementText: el.text });
    await P.move(el.x, el.y); await P.down(el.x, el.y); await P.up(el.x, el.y);
    await P.move(700, 450);
    const shots = [];
    await delay(100); shots.push(await P.shot(`posswitch-${to}-100ms`));
    await delay(1000);
    const d = await P.ev(`(() => { window.__run = false; return { click: window.__click, s: window.__s }; })()`);
    const rows = d.s.filter((x) => x[0] >= d.click - 20).map((x) => [Math.round(x[0] - d.click), x[1] + ' | ' + x[2]]);
    runs.push({ from, to, wait, frames: rows.filter((r, i) => i < 8 || i % 4 === 0).slice(0, 26), shots });
  }
  P.save('posswitch', runs);
  return runs;
});
for (let k = 0; k < 3; k++) for (const s of ['source', 'clone']) { console.log('==', s, out[s][k].from, '->', out[s][k].to, 'after', out[s][k].wait); for (const f of out[s][k].frames) console.log('  ', f[0], f[1]); }
