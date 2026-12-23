import { both, delay, VIEWPORTS } from './harness.mjs';
VIEWPORTS.w480 = { width: 480, height: 800, dpr: 1, mobile: false };
const out = await both('w480', async (P) => {
  const r = await P.ev(`(() => { const p = [...document.querySelectorAll('p')].find((e) => e.textContent.startsWith('You can customize')); const c = getComputedStyle(p); const rg = document.createRange(); rg.selectNodeContents(p); const lines = [...rg.getClientRects()].map((b) => [Math.round(b.left * 10) / 10, Math.round(b.top + scrollY), Math.round(b.width * 10) / 10]); return { html: p.innerHTML, codes: [...p.textContent].filter((ch) => ch.charCodeAt(0) > 127 || ch === '\\n').map((ch) => ch.charCodeAt(0)), w: p.getBoundingClientRect().width, textWrap: c.textWrap, wordBreak: c.wordBreak, ws: c.whiteSpace, ls: c.letterSpacing, kern: c.fontKerning, feat: c.fontFeatureSettings, vari: c.fontVariationSettings, opt: c.fontOpticalSizing, hyph: c.hyphens, lines }; })()`);
  P.log('scroll', 'p', 'scroll the Types paragraph into view at 480 px');
  await P.ev(`([...document.querySelectorAll('p')].find((e) => e.textContent.startsWith('You can customize')).scrollIntoView({ block: 'center', behavior: 'instant' }), true)`);
  await delay(300);
  r.shot = await P.shot('wrap-480');
  return r;
});
console.log(JSON.stringify(out, null, 1));
