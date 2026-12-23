// Round 5: every request the source page makes while the judge loads it, renders toasts, copies a
// snippet and switches position: method and host+path only (no query, headers or bodies).
import { session, delay } from './harness.mjs';
const r = await session('source', 'desktop', async (P) => {
  await P.click('Render a toast', 'render a toast while recording request methods'); await delay(600);
  await P.click('top-left', 'switch position while recording request methods'); await delay(600);
  const pos = await P.ev(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || ''))[0]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  P.log('click', 'copy button 0', 'click the install bar clipboard button while recording request methods');
  await P.move(pos.x, pos.y); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y); await delay(2500);
  P.log('scroll', 'window', 'scroll to the bottom of the page while recording request methods');
  await P.ev(`(window.scrollTo(0, document.documentElement.scrollHeight), true)`); await delay(2000);
  const by = {}; for (const q of P.reqs) { let u = q.url; try { const x = new URL(q.url); u = x.host + x.pathname.replace(/[A-Za-z0-9_-]{16,}/g, '…'); } catch (e) {} const k = q.method + ' ' + u; by[k] = (by[k] || 0) + 1; }
  P.save('netcheck', by); return by;
});
const methods = {}; for (const k of Object.keys(r)) { const m = k.split(' ')[0]; methods[m] = (methods[m] || 0) + r[k]; }
console.log(JSON.stringify(methods)); for (const k of Object.keys(r).filter((k) => !k.startsWith('GET '))) console.log('NON-GET', k, r[k]);
console.log(Object.keys(r).map((k) => k.split(' ')[1].split('/')[0]).filter((v, i, a) => a.indexOf(v) === i).join(', '));
