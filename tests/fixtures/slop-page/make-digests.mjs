#!/usr/bin/env node
// Regenerates the fixture inputs from the rendered pages, so the digests are measured rather than
// invented: <page>.digest.json, <page>.copy.json, <page>.dom.html and <page>.live.json (the layout
// script's result and the catalog's dom selector counts, as a live scan would see them).
// Dev tool, not a test: node tests/fixtures/slop-page/make-digests.mjs [--chrome PATH]
// It speaks CDP over a loopback debugging port with Node 22's WebSocket; the real measure command
// (browser track) supersedes it. Shapes follow references/formats.md "taste/measure/".

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { start } from './server.mjs';
import { decodePng } from '../../../scripts/lib/png.mjs';
import { LAYOUT_SCRIPT, SETTLE_SCRIPT, selectorScript } from '../../../scripts/lib/slop/page.mjs';
import { loadCatalog } from '../../../scripts/lib/slop/catalog.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.argv.includes('--chrome') ? process.argv[process.argv.indexOf('--chrome') + 1]
  : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1440;
const H = 900;

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yoink-fixture-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
  const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message));
      else resolve(m.result);
    } else for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const msg = { id: ++id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    pending.set(msg.id, { resolve, reject });
    ws.send(JSON.stringify(msg));
  });
  return {
    send, listeners,
    close() {
      ws.close();
      proc.kill();
      setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 300);
    },
  };
}

async function evaluate(b, sid, expression) {
  const r = await b.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sid);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

// Runs in the page: the digest minus ground_shares, plus copy strings and the DOM.
function measureInPage() {
  const hex = (c) => {
    const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : +m[4];
    if (a === 0) return null;
    if (a < 1) return `rgba(${+m[1]}, ${+m[2]}, ${+m[3]}, ${a})`;
    return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
  };
  const tally = (map, key, extra) => {
    const e = map.get(key) || { ...extra, count: 0 };
    e.count++;
    map.set(key, e);
  };
  const sorted = (map) => [...map.values()].sort((a, b) => b.count - a.count);
  const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  const fams = new Map(); const types = new Map(); const ctext = new Map(); const cfill = new Map(); const cborder = new Map();
  const borders = new Map(); const radii = new Map(); const shadows = new Map(); const grads = new Map();
  const trans = new Map(); const anims = new Map(); const classes = new Map(); const sizes = new Map(); const strokes = new Map();
  const space = new Map();
  const c = { elements: 0, text_nodes: 0, words: 0, bordered: 0, pills: 0, shadows: 0, animations: 0 };
  let svg = 0; let lucide = 0;
  const strings = [];
  const isBlockText = new WeakSet();
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || (r.width === 0 && r.height === 0)) continue;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    c.elements++;
    const tag = el.tagName.toLowerCase();
    const cls = el.getAttribute('class') || '';
    for (const t of cls.split(/\s+/).filter(Boolean)) tally(classes, t, { name: t });
    if (tag === 'svg') {
      svg++;
      if (/\blucide\b/.test(cls)) lucide++;
      tally(sizes, Math.round(r.width), { px: Math.round(r.width) });
      const sw = el.getAttribute('stroke-width');
      if (sw) tally(strokes, +sw, { value: +sw });
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    for (const n of own) {
      c.text_nodes++;
      c.words += words(n.textContent);
      const family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      const generic = cs.fontFamily.split(',').pop().replace(/["']/g, '').trim();
      tally(fams, family, { family, generic });
      const size = parseFloat(cs.fontSize);
      const line = cs.lineHeight === 'normal' ? null : Math.round(parseFloat(cs.lineHeight) * 100) / 100;
      const tracking = cs.letterSpacing === 'normal' ? 0 : Math.round((parseFloat(cs.letterSpacing) / size) * 1000) / 1000;
      const color = hex(cs.color) || 'transparent';
      const key = [family, size, line, cs.fontWeight, tracking, cs.textTransform, color].join('|');
      const e = types.get(key) || { family, size_px: size, line_px: line, weight: +cs.fontWeight, tracking_em: tracking, transform: cs.textTransform, color, count: 0, sample: n.textContent.trim().slice(0, 40), tags: [] };
      e.count++;
      if (!e.tags.includes(tag)) e.tags.push(tag);
      types.set(key, e);
      if (hex(cs.color)) tally(ctext, hex(cs.color), { value: hex(cs.color) });
    }
    if (own.length) {
      isBlockText.add(el);
      let a = el.parentElement;
      while (a && !isBlockText.has(a)) a = a.parentElement;
      if (!a) {
        const heading = /^h[1-6]$/.test(tag);
        const btnLike = tag === 'button' || (tag === 'a' && (hex(cs.backgroundColor) || parseFloat(cs.borderTopWidth) >= 1) && /inline/.test(cs.display));
        strings.push({ text: el.innerText.replace(/\s+/g, ' ').trim(), tag, role: heading ? 'heading' : btnLike ? 'button' : tag === 'a' ? 'link' : 'text', selector: tag + (cls ? '.' + cls.split(/\s+/)[0].replace(/[^\w-]/g, '\\$&') : '') });
      }
    }
    if (hex(cs.backgroundColor)) tally(cfill, hex(cs.backgroundColor), { value: hex(cs.backgroundColor) });
    const side = ['Top', 'Right', 'Bottom', 'Left'].find((s) => parseFloat(cs[`border${s}Width`]) >= 1 && cs[`border${s}Style`] !== 'none' && hex(cs[`border${s}Color`]));
    if (side) {
      c.bordered++;
      const bc = hex(cs[`border${side}Color`]);
      tally(cborder, bc, { value: bc });
      const w = parseFloat(cs[`border${side}Width`]);
      tally(borders, `${w}|${cs[`border${side}Style`]}|${bc}`, { width_px: w, style: cs[`border${side}Style`], color: bc });
    }
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    if (rad > 0) {
      const pill = r.height > 0 && rad >= r.height / 2;
      if (pill && r.width > r.height) c.pills++;
      tally(radii, pill ? 9999 : rad, { px: pill ? 9999 : rad });
    }
    if (cs.boxShadow !== 'none') { c.shadows++; tally(shadows, cs.boxShadow, { value: cs.boxShadow }); }
    if (/gradient/.test(cs.backgroundImage)) {
      const stops = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(hex).filter(Boolean);
      const on = cs.webkitBackgroundClip === 'text' ? 'text' : 'background';
      tally(grads, cs.backgroundImage, { value: cs.backgroundImage, stops, on });
    }
    const props = cs.transitionProperty.split(',').map((s) => s.trim());
    const durs = cs.transitionDuration.split(',').map((s) => parseFloat(s) * 1000);
    const dels = cs.transitionDelay.split(',').map((s) => parseFloat(s) * 1000);
    const eases = cs.transitionTimingFunction.split(/,(?![^(]*\))/).map((s) => s.trim());
    props.forEach((p, i) => {
      const d = durs[i % durs.length];
      if (!(d > 0)) return;
      const e = eases[i % eases.length];
      const dl = dels[i % dels.length];
      tally(trans, `${p}|${d}|${e}|${dl}`, { property: p, duration_ms: Math.round(d), delay_ms: Math.round(dl), easing: e, sample: tag });
    });
    if (cs.animationName !== 'none') {
      c.animations++;
      cs.animationName.split(',').map((s) => s.trim()).forEach((name, i) => {
        tally(anims, name, { name, duration_ms: Math.round(parseFloat(cs.animationDuration.split(',')[i] || cs.animationDuration) * 1000), easing: cs.animationTimingFunction.split(/,(?![^(]*\))/)[i]?.trim() || cs.animationTimingFunction, iteration: (cs.animationIterationCount.split(',')[i] || '1').trim() });
      });
    }
    for (const [k, kind] of [['paddingTop', 'padding'], ['paddingLeft', 'padding'], ['marginTop', 'margin'], ['rowGap', 'gap'], ['columnGap', 'gap']]) {
      const v = parseFloat(cs[k]);
      if (v > 0) tally(space, `${v}|${kind}`, { px: v, kind });
    }
  }
  const rules = [];
  const vars = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.type === CSSRule.KEYFRAMES_RULE) rules.push(rule);
      if (rule.selectorText === ':root') {
        for (const name of rule.style) if (name.startsWith('--')) vars.push({ name, value: rule.style.getPropertyValue(name).trim() });
      }
    }
  }
  const keyframes = sorted(anims).map((k) => ({ ...k, rule: rules.find((r) => r.name === k.name)?.cssText || '' }));
  const famList = sorted(fams);
  const total = famList.reduce((a, f) => a + f.count, 0);
  const typeList = sorted(types);
  const colorSet = new Set([...ctext.keys(), ...cfill.keys(), ...cborder.keys()]);
  const spaceList = sorted(space);
  return {
    digest: {
      meta: { url: location.href, title: document.title, at: '2026-12-10T00:00:00Z', scheme: 'light', viewport: { id: 'desktop', width: innerWidth, height: innerHeight, dpr: 1 } },
      fonts: { families: famList.map((f) => ({ family: f.family, generic: f.generic, share: Math.round((f.count / total) * 1000) / 1000, count: f.count })), faces: [] },
      type: typeList,
      color: { text: sorted(ctext), fill: sorted(cfill), border: sorted(cborder), ground_shares: [] },
      border: sorted(borders), radius: sorted(radii), shadow: sorted(shadows), gradient: sorted(grads),
      space: { unit: 4, values: spaceList },
      width: [], transition: sorted(trans), keyframes, vars, classes: sorted(classes).slice(0, 300), breakpoints: [],
      icons: { svg_count: svg, sizes: sorted(sizes), stroke_widths: sorted(strokes), libraries: lucide ? [{ name: 'lucide', count: lucide }] : [], icon_fonts: [] },
      counts: { ...c, text_styles: typeList.length, text_sizes: new Set(typeList.map((t) => t.size_px)).size, min_text_px: Math.min(...typeList.map((t) => t.size_px)), colors: colorSet.size },
      warnings: [],
    },
    copy: { strings },
    html: '<!doctype html>\n' + document.documentElement.outerHTML + '\n',
  };
}

function groundShares(png) {
  const { width, height, data } = decodePng(png);
  const bins = new Map();
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const q = [0, 1, 2].map((k) => (data[i * 4 + k] >> 4) * 17);
    const key = '#' + q.map((v) => v.toString(16).padStart(2, '0')).join('');
    bins.set(key, (bins.get(key) || 0) + 1);
  }
  return [...bins].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, c]) => ({ value, share: Math.round((c / n) * 1000) / 1000 }));
}

const domSelectors = [...new Set(loadCatalog().entries.flatMap((e) => (e.detect || []).filter((d) => d.kind === 'dom').map((d) => d.selector)))];

const server = await start({ port: 0 });
const b = await launch();
try {
  for (const name of ['generated', 'crafted']) {
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: sid } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    await b.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sid);
    await b.send('Page.enable', {}, sid);
    await b.send('Page.navigate', { url: `${server.url}${name}.html` }, sid);
    await evaluate(b, sid, SETTLE_SCRIPT);
    const shot = await b.send('Page.captureScreenshot', { format: 'png' }, sid);
    const m = await evaluate(b, sid, `(${measureInPage.toString()})()`);
    m.digest.meta.url = `https://fixture.test/${name}.html`;
    m.digest.color.ground_shares = groundShares(Buffer.from(shot.data, 'base64'));
    const layout = await evaluate(b, sid, LAYOUT_SCRIPT);
    const dom = {};
    for (const s of domSelectors) dom[s] = await evaluate(b, sid, selectorScript(s));
    fs.writeFileSync(path.join(DIR, `${name}.digest.json`), JSON.stringify(m.digest, null, 2) + '\n');
    fs.writeFileSync(path.join(DIR, `${name}.copy.json`), JSON.stringify(m.copy, null, 2) + '\n');
    fs.writeFileSync(path.join(DIR, `${name}.dom.html`), m.html.replace(new RegExp(server.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '/'));
    fs.writeFileSync(path.join(DIR, `${name}.live.json`), JSON.stringify({ layout, dom }, null, 2) + '\n');
    console.log(`${name}: ${m.digest.counts.elements} elements, ${m.copy.strings.length} strings`);
    await b.send('Target.closeTarget', { targetId });
  }
} finally {
  b.close();
  await server.close();
}
