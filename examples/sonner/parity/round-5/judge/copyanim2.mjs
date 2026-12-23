// Round 5: the authored animation behind the copy-icon swap, read from document.getAnimations()
// on both sides (start time relative to the click, duration, easing, keyframes), plus a sampler
// that reads the icon after each frame has been produced, to tell painted frames from stale reads.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const runs = [];
  for (const idx of [0, 1]) {
    const pos = await P.ev(`(() => { window.__btns = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || '')); const b = window.__btns[${idx}]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await delay(300);
    await P.ev(`(() => {
      const b = window.__btns[${idx}]; window.__run = true; window.__click = null; window.__anims = new Map(); window.__post = [];
      b.addEventListener('click', () => { window.__click = performance.now(); }, { capture: true, once: true });
      const read = () => { const s = b.querySelector('svg'); if (!s) return ['none']; let o = 1, sc = 1, n = s; while (n && n !== b) { const c = getComputedStyle(n); o *= Number(c.opacity); if (c.transform !== 'none') sc *= Number(c.transform.replace(/matrix\\(([^,]+),.*/, '$1')); n = n.parentElement; } return [s.outerHTML.length, Math.round(o * 1000) / 1000, Math.round(sc * 1000) / 1000]; };
      const ch = new MessageChannel(); ch.port1.onmessage = () => { window.__post.push([performance.now(), read()]); };
      const tick = () => { if (!window.__run) return;
        for (const a of document.getAnimations()) { const t = a.effect && a.effect.target; if (!t || !b.contains(t)) continue; const key = (a.id || '') + '|' + a.constructor.name + '|' + (a.transitionProperty || a.animationName || '') + '|' + t.tagName + '|' + Math.round(a.startTime || -1);
          if (!window.__anims.has(key)) { const tm = a.effect.getTiming(); window.__anims.set(key, { type: a.constructor.name, prop: a.transitionProperty || a.animationName || null, target: t.tagName + (t.className && t.className.baseVal === undefined ? '.' + String(t.className).split(' ')[0] : ''), start: a.startTime, seenAt: performance.now(), duration: tm.duration, delay: tm.delay, easing: tm.easing, fill: tm.fill, keyframes: a.effect.getKeyframes().map((k) => ({ offset: k.offset, easing: k.easing, opacity: k.opacity, transform: k.transform, scale: k.scale })) }); } }
        ch.port2.postMessage(0); requestAnimationFrame(tick); };
      requestAnimationFrame(tick); return true; })()`);
    P.log('click', `copy button ${idx}`, `click copy-code button ${idx} and read the animations that run on its icon`);
    await P.move(pos.x, pos.y); await delay(300); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
    await delay(2700);
    const d = await P.ev(`(() => { window.__run = false; return { click: window.__click, anims: [...window.__anims.values()], post: window.__post }; })()`);
    const first = d.post[0][1][0];
    runs.push({ idx, anims: d.anims.map((a) => ({ ...a, start: a.start == null ? null : Math.round((a.start - d.click) * 10) / 10, seenAt: Math.round(a.seenAt - d.click) })).sort((p, q) => p.seenAt - q.seenAt), post: d.post.filter((x) => x[0] >= d.click - 20 && (x[0] - d.click < 380 || (x[0] - d.click > 1990 && x[0] - d.click < 2400))).map((x) => [Math.round(x[0] - d.click), x[1][0] === first ? 'A' : x[1][0] === 'none' ? '-' : 'B', x[1][1], x[1][2]]) });
    await P.move(700, 10); await delay(300);
  }
  P.save('copyanim2', runs);
  return runs;
});
for (const s of ['source', 'clone']) for (const r of out[s]) { console.log('==', s, 'button', r.idx); for (const a of r.anims) console.log('  ', a.type, a.prop, a.target, 'start', a.start, 'seen', a.seenAt, 'dur', a.duration, 'delay', a.delay, a.easing, a.fill, JSON.stringify(a.keyframes)); console.log('   post-frame:', r.post.map((p) => p.join('/')).join('  ')); }
