// Round 5: what the banner says in the first frames after a page load, both sides. The source's
// server HTML carries the day count from its last build; the live count replaces it on hydration.
import { both, delay } from './harness.mjs';
const init = `(() => { window.__load = []; let last = null; const tick = () => { const a = document.querySelector('a'); const h = document.querySelector('h1'); const t = (a ? a.innerText.replace(/\\s+/g, ' ').trim() : '(no banner)') + ' | h1 ' + (h ? 'yes' : 'no'); if (t !== last) { window.__load.push([Math.round(performance.now()), t]); last = t; } if (performance.now() < 6000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`;
const out = await both('desktop', async (P) => {
  const first = await P.ev('window.__load');
  P.log('navigate', P.S.base, 'load the home page a second time (warm cache) to watch the banner text in the first frames');
  await P.page.goto(P.S.base); await delay(2500);
  const second = await P.ev('window.__load');
  const r = { cold: first, warm: second };
  P.save('load', r); return r;
}, { init });
for (const s of ['source', 'clone']) { console.log('==', s); console.log('  cold', JSON.stringify(out[s].cold)); console.log('  warm', JSON.stringify(out[s].warm)); }
