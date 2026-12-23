// Round 4: selection highlight picture (banner vs page), and the code-block copy button's icon swap.
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
const R = {};
R.selpic = await both('desktop', async (P) => {
  await P.page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  P.log('select', 'banner link + hero paragraph', 'select the banner text and the hero paragraph in our own browser to picture the highlight colour');
  await P.ev(`(() => { const a = document.querySelector('a'); const p = document.querySelector('h1').parentElement.querySelector('p') || document.querySelector('p'); const r = document.createRange(); r.setStartBefore(a.firstChild); r.setEndAfter(p.lastChild); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString().length; })()`);
  await delay(300);
  const shot = await P.shot('selpic', { x: 400, y: 0, w: 640, h: 330 });
  const px = await P.ev(`(() => { const a = document.querySelector('a'); const inWrapper = (e) => { let n = e; const chain = []; while (n && n !== document.body) { chain.push(n.tagName + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ')[0] : '')); n = n.parentElement; } return chain.join(' < '); }; return { bannerChain: inWrapper(a), toasterChain: (() => { const s = [...document.querySelectorAll('section')].find((x) => x.getAttribute('aria-label')); return s ? inWrapper(s) : null; })() }; })()`);
  return { shot, ...px };
});
R.copy2 = await both('desktop', async (P) => {
  const pos = await P.ev(`(() => { const b = document.querySelectorAll('button[aria-label="Copy code"]')[1]; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await delay(200);
  await P.ev(`(() => { window.__s = []; window.__run = true; window.__click = null; const b = document.querySelectorAll('button[aria-label="Copy code"]')[1]; b.addEventListener('click', () => { window.__click = performance.now(); }, { capture: true, once: true }); const tick = () => { if (!window.__run) return; const svgs = [...b.querySelectorAll('svg')]; window.__s.push([performance.now(), getComputedStyle(b).opacity, svgs.map((s) => { const chain = []; let n = s; while (n && n !== b) { const c = getComputedStyle(n); chain.push(c.opacity + (c.transform === 'none' ? '' : ' s' + c.transform.replace(/matrix\\(([^,]+),.*/, '$1'))); n = n.parentElement; } return s.outerHTML.length + ':' + chain.join('>'); }).join(' || ')]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  P.log('click', 'button[aria-label="Copy code"][1]', 'click the Usage code block clipboard button and watch the icon change frame by frame');
  await P.move(pos.x, pos.y); await delay(300); await P.down(pos.x, pos.y); await P.up(pos.x, pos.y);
  await delay(2700);
  const d = await P.ev(`(() => { window.__run = false; return { click: window.__click, s: window.__s }; })()`);
  const rows = d.s.filter((x) => x[0] >= d.click - 20).map((x) => [Math.round(x[0] - d.click), x[1] + ' | ' + x[2]]);
  const out = []; for (const r of rows) { if (!out.length || out[out.length - 1][1] !== r[1]) out.push(r); }
  return { frames: out.slice(0, 50) };
});
fs.writeFileSync(path.join(HERE, 'explore3.json'), JSON.stringify(R, null, 1) + '\n');
for (const s of ['source', 'clone']) { console.log('==', s, JSON.stringify(R.selpic[s])); for (const f of R.copy2[s].frames.slice(0, 26)) console.log('  ', f[0], f[1].slice(0, 160)); }
