// The round's desktop shots for top-right, bottom-left and bottom-center are byte-identical to
// top-center (the toast covered the buttons). Re-capture all six with the button kept clear.
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const res = {};
  for (const pos of ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']) {
    await P.move(700, 450);
    await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
    await P.click(pos, `set the toaster to ${pos}`);   // locate() centres the button in the viewport first
    await P.move(700, 620);
    await delay(700);
    const info = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const l = document.querySelector(${JSON.stringify(P.S.list)}); const b = t ? t.getBoundingClientRect() : null; const active = [...document.querySelectorAll('button')].filter((x) => x.getAttribute('data-active') === 'true').map((x) => x.textContent.trim()); return { pos: l.getAttribute('data-y-position') + '-' + l.getAttribute('data-x-position'), rect: b ? [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 100) / 100) : null, active, scrollY: Math.round(scrollY) }; })()`);
    info.shot = await P.shot('pos-' + pos);
    res[pos] = info;
  }
  return res;
});
for (const k of Object.keys(out.source)) console.log(k, JSON.stringify(out.source[k]), '\n   ', JSON.stringify(out.clone[k]));
