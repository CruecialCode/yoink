// Round 4: the banner link at rest, hovered and focused, on both sides.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const read = `(() => { const a = document.querySelector('a'); const all = [a, ...a.querySelectorAll('*')]; return all.map((e) => { const c = getComputedStyle(e); return [e.tagName, (e.textContent || '').trim().slice(0, 12), c.color, c.textDecorationLine, c.textDecorationColor, c.opacity, c.transform === 'none' ? '' : c.transform, c.backgroundColor, c.transitionDuration].join('|'); }); })()`;
  const rest = await P.ev(read);
  const shotRest = await P.shot('banner-rest', { x: 440, y: 0, w: 560, h: 40 });
  P.log('hover', 'banner link', 'hover the announcement banner link to read its hover state');
  await P.move(720, 19); await delay(500);
  const hov = await P.ev(read);
  const shotHover = await P.shot('banner-hover', { x: 440, y: 0, w: 560, h: 40 });
  await P.move(720, 300); await delay(300);
  await P.key('Tab', 'press Tab once to focus the banner link');
  await delay(400);
  const foc = await P.ev(`(() => { const e = document.activeElement; const c = getComputedStyle(e); return [e.tagName, c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset, c.boxShadow].join('|'); })()`);
  const shotFocus = await P.shot('banner-focus', { x: 0, y: 0, w: 1440, h: 48 });
  const r = { rest, hov, foc, shots: [shotRest, shotHover, shotFocus] };
  P.save('bannerhover', r);
  return r;
});
const j = (o) => JSON.stringify(o);
for (const k of ['rest', 'hov', 'foc']) console.log(k, j(out.source[k]) === j(out.clone[k]) ? 'SAME ' + j(out.source[k]).slice(0, 700) : '\n S ' + j(out.source[k]) + '\n C ' + j(out.clone[k]));
