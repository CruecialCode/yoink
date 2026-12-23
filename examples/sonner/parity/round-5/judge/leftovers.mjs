// Round 5: the three P2 rows opened in round 4, measured on both sides: code token spans, the
// footer avatar, and the two-line toast height with the fanned-out tops.
// usage: node leftovers.mjs <desktop|phone>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
import { diffStats, load } from './img.mjs';
const vp = process.argv[2] || 'desktop';
const out = await both(vp, async (P) => {
  const r = {};
  // 1. code tokens of the Usage block's first line
  r.code = await P.ev(`(() => { const pre = [...document.querySelectorAll('pre, code')].find((e) => e.textContent.includes("from 'sonner'")); const line = pre; const spans = [...line.querySelectorAll('span')].filter((s) => !s.querySelector('span')).slice(0, 12); const b = pre.getBoundingClientRect(); return { box: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], spans: spans.map((s) => { const q = s.getBoundingClientRect(); return [JSON.stringify(s.textContent), Math.round(q.left * 100) / 100, Math.round(q.width * 100) / 100]; }), font: getComputedStyle(pre).fontFamily.split(',')[0] + ' ' + getComputedStyle(pre).fontSize, ws: getComputedStyle(pre).whiteSpace, tab: getComputedStyle(pre).tabSize }; })()`);
  r.codeShot = await P.shot('code-usage', { x: r.code.box[0] - 8, y: r.code.box[1] - 8, w: Math.min(r.code.box[2] + 16, vp === 'desktop' ? 700 : 390), h: 60 });
  // 2. fan out three two-line toasts and read their boxes
  for (let i = 0; i < 3; i++) { await P.click('Expand', 'press Expand to put a two-line toast in an always-expanded list'); await delay(260); }
  await P.move(vp === 'desktop' ? 700 : 195, 300); await delay(1000);
  r.toasts = await P.ev(`([...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const b = t.getBoundingClientRect(); return { top: Math.round(b.top * 10000) / 10000, h: Math.round(b.height * 10000) / 10000, initial: t.style.getPropertyValue('--initial-height'), offset: t.style.getPropertyValue('--offset') }; }))`);
  r.expandShot = await P.shot('expanded-three');
  // 3. footer avatar
  P.log('scroll', 'footer', 'scroll to the bottom of the page so the lazy avatar loads');
  await P.ev(`(window.scrollTo(0, document.documentElement.scrollHeight), true)`);
  await P.waitFor(`(() => { const i = document.querySelector('img'); return i && i.complete && i.naturalWidth > 0; })()`, 10000);
  await delay(1200);
  r.avatar = await P.ev(`(() => { const i = document.querySelector('img'); const b = i.getBoundingClientRect(); const c = getComputedStyle(i); let p = ''; try { const u = new URL(i.currentSrc); p = u.pathname + (u.searchParams.get('w') ? ' w=' + u.searchParams.get('w') + ' q=' + u.searchParams.get('q') : ''); } catch (e) {} return { box: [Math.round(b.left), Math.round(b.top), b.width, b.height], natural: i.naturalWidth + 'x' + i.naturalHeight, loading: i.getAttribute('loading'), decoding: i.getAttribute('decoding'), srcset: !!i.getAttribute('srcset'), srcPath: p, radius: c.borderRadius, fit: c.objectFit, rendering: c.imageRendering, attrW: i.getAttribute('width'), attrH: i.getAttribute('height') }; })()`);
  r.avatarShot = await P.shot('avatar', { x: r.avatar.box[0] - 8, y: r.avatar.box[1] - 8, w: 40, h: 40 });
  P.save('leftovers', r);
  return r;
});
const S = out.source, C = out.clone;
console.log('code font', S.code.font, '|', C.code.font, ' ws', S.code.ws, C.code.ws, ' tab', S.code.tab, C.code.tab);
for (let i = 0; i < Math.max(S.code.spans.length, C.code.spans.length); i++) console.log('  span', i, JSON.stringify(S.code.spans[i]), ' | ', JSON.stringify(C.code.spans[i]));
console.log('toasts S', JSON.stringify(S.toasts)); console.log('toasts C', JSON.stringify(C.toasts));
console.log('avatar S', JSON.stringify(S.avatar)); console.log('avatar C', JSON.stringify(C.avatar));
for (const n of ['code-usage', 'expanded-three', 'avatar']) console.log(n, JSON.stringify(diffStats(load(path.join(HERE, `${n}.source.${vp}.png`)), load(path.join(HERE, `${n}.clone.${vp}.png`)), 0)).slice(0, 330));
