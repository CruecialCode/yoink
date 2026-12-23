// Full computed-style diff of a rendered toast and its descendants, per demo button, both sides.
// usage: node toaststyle.mjs <desktop|phone>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';
const vp = process.argv[2] || 'desktop';
const LABELS = ['Default', 'Description', 'Success', 'Info', 'Warning', 'Error', 'Action', 'Custom', 'Rich Colors Success', 'Rich Colors Error', 'Rich Colors Info', 'Rich Colors Warning', 'Close Button', 'Headless'];
const grab = (toastSel, listSel) => `(() => {
  const t = document.querySelector(${JSON.stringify(toastSel)}); if (!t) return null;
  const all = (el, pseudo) => { const c = getComputedStyle(el, pseudo); const o = {}; for (const p of c) { if (p.startsWith('--')) continue; o[p] = c.getPropertyValue(p); } return o; };
  const nodes = [t, ...t.querySelectorAll('*')];
  const list = document.querySelector(${JSON.stringify(listSel)});
  const b = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100); };
  return { list: { style: all(list), rect: b(list), attrs: [...list.attributes].filter((a) => a.name !== 'style' && !a.name.startsWith('data-')).map((a) => a.name + '=' + a.value) },
    nodes: nodes.map((el) => ({ tag: el.tagName.toLowerCase(), text: [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim().slice(0, 40), rect: b(el), attrs: [...el.attributes].filter((a) => !['style', 'class', 'd'].includes(a.name) && !/^data-(sonner-toast|toast-item)$/.test(a.name)).map((a) => a.name + '=' + a.value).sort(), style: all(el), before: getComputedStyle(el, '::before').content !== 'none' ? all(el, '::before') : null, after: getComputedStyle(el, '::after').content !== 'none' ? all(el, '::after') : null })) };
})()`;
const res = await both(vp, async (P) => {
  const out = {};
  for (const label of LABELS) {
    await P.move(5, 300);
    await P.click(label, `render the ${label} toast to read its computed styles`);
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
    const born = Date.now();
    await P.move(5, 300);
    await delay(700);
    out[label] = await P.ev(grab(P.S.toast, P.S.list));
    // How long it lives untouched (up to 9 s), then a fresh page for the next one.
    let life = null;
    try { await P.waitFor(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return !t || t.getAttribute('data-removed') === 'true'; })()`, 9000); life = Date.now() - born; } catch { life = 'still there after 9 s'; }
    out[label].lifeMs = life;
    P.log('navigate', P.S.base, 'reload the home page for a clean toaster');
    await P.page.goto(P.S.base);
    await P.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Render a toast')`);
    await delay(900);
  }
  return out;
});
const IGN = new Set(['perspective-origin', 'transform-origin', 'inline-size', 'block-size', 'animation-name', 'font-family']);
const report = {};
for (const label of LABELS) {
  const s = res.source[label], c = res.clone[label]; const r = { tags: null, nodes: [], list: {} };
  if (!s || !c) { report[label] = { missing: [!!s, !!c] }; continue; }
  const ts = s.nodes.map((n) => n.tag).join(' '), tc = c.nodes.map((n) => n.tag).join(' ');
  if (ts !== tc) r.tags = { source: ts, clone: tc };
  for (const p of Object.keys(s.list.style)) if (!IGN.has(p) && s.list.style[p] !== c.list.style[p]) r.list[p] = [s.list.style[p], c.list.style[p]];
  if (JSON.stringify(s.list.rect) !== JSON.stringify(c.list.rect)) r.list.rect = [s.list.rect, c.list.rect];
  if (JSON.stringify(s.list.attrs) !== JSON.stringify(c.list.attrs)) r.list.attrs = [s.list.attrs, c.list.attrs];
  if (ts === tc) s.nodes.forEach((sn, i) => {
    const cn = c.nodes[i]; const d = {};
    for (const p of Object.keys(sn.style)) if (!IGN.has(p) && sn.style[p] !== cn.style[p]) d[p] = [sn.style[p], cn.style[p]];
    if (sn.style['font-family'].split(',')[0] !== cn.style['font-family'].split(',')[0]) d['font-family'] = [sn.style['font-family'], cn.style['font-family']];
    if (sn.rect.some((v, k) => Math.abs(v - cn.rect[k]) > 0.3)) d.rect = [sn.rect, cn.rect];
    if (JSON.stringify(sn.attrs) !== JSON.stringify(cn.attrs)) d.attrs = [sn.attrs.filter((a) => !cn.attrs.includes(a)), cn.attrs.filter((a) => !sn.attrs.includes(a))];
    for (const ps of ['before', 'after']) { if (!!sn[ps] !== !!cn[ps]) d[ps] = [!!sn[ps], !!cn[ps]]; else if (sn[ps]) for (const p of Object.keys(sn[ps])) if (!IGN.has(p) && sn[ps][p] !== cn[ps][p]) d[ps + ':' + p] = [sn[ps][p], cn[ps][p]]; }
    if (Object.keys(d).length) r.nodes.push({ i, tag: sn.tag, text: sn.text, d });
  });
  r.lifeMs = [s.lifeMs, c.lifeMs];
  report[label] = r;
}
fs.writeFileSync(path.join(HERE, `toaststyle.diff.${vp}.json`), JSON.stringify(report, null, 1) + '\n');
for (const [k, v] of Object.entries(report)) console.log(k, 'life', JSON.stringify(v.lifeMs), 'tags', v.tags ? 'DIFF' : 'same', 'list', Object.keys(v.list || {}).length, 'nodes', (v.nodes || []).length);
