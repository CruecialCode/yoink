// Round 5: what each of the six copy buttons puts on the clipboard, on both sides, for several
// demo selections. The clipboard call is recorded inside our own browser; nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
const init = `(() => { window.__clip = []; try { const orig = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText.bind(navigator.clipboard) : null; if (navigator.clipboard) navigator.clipboard.writeText = (t) => { window.__clip.push(['writeText', String(t)]); return Promise.resolve(); }; } catch (e) { window.__clip.push(['err', String(e)]); } const ex = document.execCommand.bind(document); document.execCommand = (c, ...r) => { if (c === 'copy') window.__clip.push(['execCommand', String(getSelection())]); return ex(c, ...r); }; })()`;
const out = await both('desktop', async (P) => {
  const res = {};
  const copyAll = async (tag) => {
    const n = await P.ev(`(() => { window.__btns = [...document.querySelectorAll('button')].filter((b) => /copy/i.test(b.getAttribute('aria-label') || '')); return window.__btns.length; })()`);
    const texts = [];
    for (let i = 0; i < n; i++) {
      const pos = await P.ev(`(() => { const b = window.__btns[${i}]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); window.__clip.length = 0; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      P.log('click', `copy button ${i}`, `click copy-code button ${i} (${tag}) to read what it places on our own clipboard`);
      await P.move(pos.x, pos.y); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
      await delay(250);
      texts.push(await P.ev(`JSON.parse(JSON.stringify(window.__clip))`));
    }
    await delay(2300);
    res[tag] = texts;
  };
  await copyAll('initial');
  for (const [btn, nth] of [['Action', 0], ['top-left', 0], ['Expand', 0], ['Headless', 0]]) {
    const el = await P.ev(`(() => { const el = [...document.querySelectorAll('button')].filter((e) => e.textContent.trim() === ${JSON.stringify(btn)})[${nth}]; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, text: el.textContent.trim() }; })()`);
    P.log('click', `text=${btn}`, `press the demo button "${btn}" so its snippet shows`, { elementText: el.text });
    await P.move(el.x, el.y); await P.down(el.x, el.y); await P.up(el.x, el.y); await delay(300);
  }
  await copyAll('after-action-topleft-expand-headless');
  for (const btn of ['Promise', 'Custom', 'Rich Colors Info', 'Close Button']) {
    const el = await P.ev(`(() => { const el = [...document.querySelectorAll('button')].filter((e) => e.textContent.trim() === ${JSON.stringify(btn)})[0]; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, text: el.textContent.trim() }; })()`);
    P.log('click', `text=${btn}`, `press the demo button "${btn}" so its snippet shows`, { elementText: el.text });
    await P.move(el.x, el.y); await P.down(el.x, el.y); await P.up(el.x, el.y); await delay(300);
  }
  await copyAll('after-promise-custom-richinfo-closebutton');
  P.save('clipboard', res);
  return res;
}, { init });
let same = 0, diff = 0;
for (const tag of Object.keys(out.source)) out.source[tag].forEach((s, i) => { const c = out.clone[tag][i]; if (JSON.stringify(s) === JSON.stringify(c)) same++; else { diff++; console.log('DIFF', tag, i, '\n  S', JSON.stringify(s).slice(0, 500), '\n  C', JSON.stringify(c).slice(0, 500)); } });
console.log('same', same, 'diff', diff);
console.log('sample', JSON.stringify(out.source.initial).slice(0, 600));
