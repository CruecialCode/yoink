// Structural diff: every visible element with its own text or a box, on both sides, compared in
// document order. Finds 1 px offsets and style differences the pixel threshold lets through.
// usage: node structure.mjs <desktop|phone>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';

const vp = process.argv[2] || 'desktop';
const collect = `(() => {
  const out = [];
  const root = document.body;
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'HEAD', 'META', 'LINK', 'TITLE', 'NEXT-ROUTE-ANNOUNCER']);
  const walk = (el, depth) => {
    if (skip.has(el.tagName)) return;
    const c = getComputedStyle(el);
    if (c.display === 'none') return;
    const b = el.getBoundingClientRect();
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\\s+/g, ' ').trim();
    const sy = window.scrollY;
    const r = (n) => Math.round(n * 100) / 100;
    const pe = (p) => { const s = getComputedStyle(el, p); if (s.content === 'none' || s.content === 'normal') return null; return { content: s.content, w: s.width, h: s.height, bg: s.backgroundImage === 'none' ? s.backgroundColor : 'img', opacity: s.opacity, transform: s.transform, transition: s.transition, inset: s.inset, position: s.position }; };
    if (b.width > 0 && b.height > 0) out.push({
      tag: el.tagName, depth, own: own.slice(0, 60), x: r(b.left), y: r(b.top + sy), w: r(b.width), h: r(b.height),
      color: c.color, bg: c.backgroundColor, bgImg: c.backgroundImage.slice(0, 200), font: c.fontWeight + ' ' + c.fontSize + '/' + c.lineHeight + ' ' + c.fontFamily.split(',')[0], ls: c.letterSpacing,
      border: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth].join(' ') + ' ' + c.borderTopStyle + ' ' + c.borderTopColor + '|' + c.borderBottomColor,
      radius: c.borderRadius, shadow: c.boxShadow, opacity: c.opacity, transform: c.transform, transition: c.transition, cursor: c.cursor,
      deco: c.textDecorationLine + ' ' + c.textDecorationColor + ' ' + c.textDecorationThickness + ' ' + c.textUnderlineOffset + ' ' + c.textDecorationStyle,
      pad: c.padding, margin: c.margin, mask: (c.maskImage || c.webkitMaskImage || '').slice(0, 120), overflow: c.overflow, outline: c.outlineStyle + ' ' + c.outlineWidth + ' ' + c.outlineColor,
      smoothing: c.webkitFontSmoothing, ws: c.whiteSpace, ta: c.textAlign, display: c.display, gap: c.gap, pos: c.position, z: c.zIndex, userSelect: c.userSelect, tabindex: el.getAttribute('tabindex'), href: el.getAttribute('href'), target: el.getAttribute('target'), rel: el.getAttribute('rel'), role: el.getAttribute('role'), aria: el.getAttribute('aria-label'), alt: el.getAttribute('alt'), src: el.tagName === 'IMG' ? { complete: el.complete, nw: el.naturalWidth, loading: el.getAttribute('loading') } : undefined, title: el.getAttribute('title'), type: el.getAttribute('type'),
      before: pe('::before'), after: pe('::after'),
    });
    for (const ch of el.children) walk(ch, depth + 1);
  };
  walk(root, 0);
  const d = document.documentElement; const bs = getComputedStyle(document.body); const hs = getComputedStyle(d);
  return { els: out, doc: { title: document.title, lang: d.lang, scrollH: d.scrollHeight, scrollW: d.scrollWidth, clientW: d.clientWidth, bodyBg: bs.backgroundColor, htmlBg: hs.backgroundColor, bodyFont: bs.fontFamily, bodyColor: bs.color, selection: getComputedStyle(document.body, '::selection').backgroundColor, scrollBehavior: hs.scrollBehavior, colorScheme: hs.colorScheme, themeColor: document.querySelector('meta[name="theme-color"]')?.content || null, favicon: [...document.querySelectorAll('link[rel~="icon"]')].map((l) => l.getAttribute('href')), metaDesc: document.querySelector('meta[name="description"]')?.content || null, viewport: document.querySelector('meta[name="viewport"]')?.content || null, fontsLoaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight).sort() } };
})()`;

const res = await both(vp, async (P) => {
  // Scroll through once so lazy content has a chance to load, then return to the top.
  const H = await P.ev('document.documentElement.scrollHeight');
  P.log('scroll', 'window', 'scroll down the page and back to the top');
  for (let y = 0; y < H; y += 600) { await P.ev(`(window.scrollTo(0, ${y}), true)`); await delay(120); }
  await P.ev('(window.scrollTo(0, 0), true)');
  await delay(1200);
  const data = await P.ev(collect);
  P.save('structure', data);
  return data;
});

const key = (e) => `${e.tag}|${e.own}`;
const S = res.source.els, C = res.clone.els;
const report = { viewport: vp, counts: { source: S.length, clone: C.length }, doc: {}, onlySource: [], onlyClone: [], diffs: [] };
for (const k of Object.keys(res.source.doc)) if (JSON.stringify(res.source.doc[k]) !== JSON.stringify(res.clone.doc[k])) report.doc[k] = { source: res.source.doc[k], clone: res.clone.doc[k] };
// Match elements that carry text by (tag, own text, occurrence index).
const index = (arr) => { const m = new Map(); const seen = new Map(); for (const e of arr) { if (!e.own) continue; const k = key(e); const n = seen.get(k) || 0; seen.set(k, n + 1); m.set(`${k}#${n}`, e); } return m; };
const si = index(S), ci = index(C);
const props = ['x', 'y', 'w', 'h', 'color', 'bg', 'bgImg', 'font', 'ls', 'border', 'radius', 'shadow', 'opacity', 'transform', 'transition', 'cursor', 'deco', 'pad', 'mask', 'overflow', 'smoothing', 'ws', 'ta', 'tabindex', 'href', 'target', 'rel', 'role', 'aria', 'title', 'type', 'before', 'after'];
for (const [k, s] of si) {
  const c = ci.get(k);
  if (!c) { report.onlySource.push({ k, y: s.y, x: s.x }); continue; }
  const d = {};
  for (const p of props) {
    const a = s[p], b = c[p];
    if (typeof a === 'number') { if (Math.abs(a - b) > 0.25) d[p] = [a, b]; }
    else if (JSON.stringify(a) !== JSON.stringify(b)) d[p] = [a, b];
  }
  if (Object.keys(d).length) report.diffs.push({ k, d });
}
for (const [k, c] of ci) if (!si.has(k)) report.onlyClone.push({ k, y: c.y, x: c.x });
// Textless boxes (images, svgs, decorative divs): compare by tag sequence and geometry.
const boxes = (arr) => arr.filter((e) => !e.own && ['IMG', 'SVG', 'svg', 'HR', 'INPUT', 'BUTTON', 'A'].includes(e.tag)).map((e) => ({ tag: e.tag, x: e.x, y: e.y, w: e.w, h: e.h, aria: e.aria, alt: e.alt, src: e.src, radius: e.radius, border: e.border, bg: e.bg, color: e.color, cursor: e.cursor, title: e.title }));
report.boxes = { source: boxes(S), clone: boxes(C) };
fs.writeFileSync(path.join(HERE, `structure.diff.${vp}.json`), JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify({ counts: report.counts, doc: report.doc, onlySource: report.onlySource.length, onlyClone: report.onlyClone.length, diffs: report.diffs.length }));
