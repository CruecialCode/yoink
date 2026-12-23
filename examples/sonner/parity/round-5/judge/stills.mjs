// Round 5: fresh stills of every captured state on both sides, taken by the judge against the
// clone as it runs now. 28 of the clone's 60 shots in clone-screens/shots were not re-taken after
// the 03:09 code change, so the machine passes for those compare the source with an older build.
// usage: node stills.mjs <desktop|phone>
import fs from 'node:fs';
import path from 'node:path';
import { session, delay, HERE } from './harness.mjs';
import { diffStats, load, px } from './img.mjs';
const vp = process.argv[2] || 'phone';
const one = (b) => [['click', b], ['wait', 900]];
const STATES = {
  'hero-default': one('Render a toast'),
  'type-default': one('Default'), 'type-description': one('Description'), 'type-success': one('Success'), 'type-info': one('Info'), 'type-warning': one('Warning'), 'type-error': one('Error'), 'type-action': one('Action'), 'type-custom': one('Custom'),
  'type-promise-loading': [['click', 'Promise'], ['wait', 900]],
  'type-promise-success': [['click', 'Promise'], ['wait', 2900]],
  'pos-top-left': one('top-left'), 'pos-top-center': one('top-center'), 'pos-top-right': one('top-right'), 'pos-bottom-left': one('bottom-left'), 'pos-bottom-center': one('bottom-center'), 'pos-bottom-right': one('bottom-right'),
  'rich-success': one('Rich Colors Success'), 'rich-error': one('Rich Colors Error'), 'rich-info': one('Rich Colors Info'), 'rich-warning': one('Rich Colors Warning'),
  'close-button': one('Close Button'), 'headless': one('Headless'),
  'stack-collapsed': [['click', 'Render a toast'], ['wait', 250], ['click', 'Render a toast'], ['wait', 250], ['click', 'Render a toast'], ['wait', 1000]],
  'stack-expanded': [['click', 'Render a toast'], ['wait', 250], ['click', 'Render a toast'], ['wait', 250], ['click', 'Render a toast'], ['wait', 700], ['hoverToast'], ['wait', 800]],
  'expand-prop': [['click', 'Expand'], ['wait', 250], ['click', 'Expand'], ['wait', 250], ['click', 'Expand'], ['wait', 1000]],
};
async function run(side) {
  return session(side, vp, async (P) => {
    const res = {};
    let first = true;
    for (const [name, steps] of Object.entries(STATES)) {
      if (!first) { P.log('navigate', P.S.base, 'open the home page again for a clean start'); await P.page.goto(P.S.base); await P.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Render a toast')`); await delay(1200); }
      first = false;
      await P.move(vp === 'desktop' ? 700 : 195, vp === 'desktop' ? 450 : 300);
      for (const st of steps) {
        if (st[0] === 'wait') await delay(st[1]);
        else if (st[0] === 'click') { await P.click(st[1], `press the demo button "${st[1]}" for the ${name} still`); await P.move(vp === 'desktop' ? 700 : 195, vp === 'desktop' ? 450 : 300); }
        else if (st[0] === 'hoverToast') { const r = await P.rect(P.S.toast, 0); P.log('hover', 'front toast', 'hover the front toast so the stack fans out'); await P.move(r.x, r.y); }
      }
      const info = await P.ev(`(() => ({ scrollY: Math.round(scrollY), toasts: [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => { const b = t.getBoundingClientRect(); return [Math.round(b.left * 100) / 100, Math.round(b.top * 100) / 100, Math.round(b.width * 100) / 100, Math.round(b.height * 10000) / 10000, getComputedStyle(t).opacity]; }) }))()`);
      res[name] = { ...info, shot: await P.shot('still-' + name) };
    }
    if (vp === 'desktop') {
      P.log('navigate', P.S.base, 'open the home page again for the hover, focus and copied crops'); await P.page.goto(P.S.base); await P.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Render a toast')`); await delay(1200);
      const cta = await P.hoverText('Render a toast', 'hover the dark button'); await delay(500);
      res['home-cta-hover'] = { shot: await P.shot('still-home-cta-hover', { x: Math.round(cta.left) - 20, y: Math.round(cta.top) - 20, w: 360, h: 80 }) };
      const gh = await P.hoverText('GitHub', 'hover the GitHub button'); await delay(600);
      res['home-github-hover'] = { shot: await P.shot('still-home-github-hover', { x: Math.round(gh.left) - 30, y: Math.round(gh.top) - 20, w: 220, h: 80 }) };
      await P.move(700, 600); await delay(500);
      let focused = null;
      for (let i = 0; i < 5 && focused !== 'GitHub'; i++) { await P.key('Tab', 'press Tab to move focus towards the GitHub button'); await delay(120); focused = await P.ev(`(document.activeElement ? document.activeElement.textContent.trim() : null)`); }
      await delay(500);
      res['home-first-focus'] = { focused, shot: await P.shot('still-home-first-focus', { x: Math.round(gh.left) - 30, y: Math.round(gh.top) - 20, w: 220, h: 80 }) };
      const cp = await P.ev(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || ''))[0]; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top }; })()`);
      P.log('click', 'copy button 0', 'click the install bar clipboard button for the copied still');
      await P.move(cp.x, cp.y); await P.down(cp.x, cp.y); await P.up(cp.x, cp.y); await delay(700);
      res['home-install-copied'] = { shot: await P.shot('still-home-install-copied', { x: Math.round(cp.left) - 40, y: Math.round(cp.top) - 20, w: 100, h: 66 }) };
    }
    P.save('stills', res);
    return res;
  });
}
const S = await run('source'), C = await run('clone');
const rows = [];
for (const name of Object.keys(S)) {
  const a = load(path.join(HERE, `still-${name}.source.${vp}.png`)), b = load(path.join(HERE, `still-${name}.clone.${vp}.png`));
  const d = diffStats(a, b, 0); let over2 = 0, over16 = 0;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const p = px(a, x, y), q = px(b, x, y); const m = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])); if (m > 2) over2++; if (m > 16) over16++; }
  const geo = JSON.stringify(S[name].toasts) === JSON.stringify(C[name].toasts) && S[name].scrollY === C[name].scrollY;
  rows.push({ name, n0: d.differing, max: d.maxDelta, over2, over16, bands: d.bands.filter((x) => x.pixels > 0).slice(0, 6).map((x) => `${x.y}+${x.h}:${x.pixels}`).join(' '), geometryEqual: S[name].toasts ? geo : null, toasts: S[name].toasts ? S[name].toasts.length : null, focused: S[name].focused ? [S[name].focused, C[name].focused] : undefined });
}
fs.writeFileSync(path.join(HERE, `stills.diff.${vp}.json`), JSON.stringify(rows, null, 1) + '\n');
for (const r of rows) console.log(r.name.padEnd(24), `n0=${String(r.n0).padStart(5)} max=${String(r.max).padStart(3)} over2=${String(r.over2).padStart(4)} over16=${String(r.over16).padStart(4)} geo=${r.geometryEqual} toasts=${r.toasts}${r.focused ? ' focus=' + r.focused.join('/') : ''} bands=${r.bands}`);
