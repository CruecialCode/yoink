import path from 'node:path';
import { decodePng } from '../lib/png.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, writeBytes, writeJson, writeText } from '../lib/fsx.mjs';
import { DEFAULT_VIEWPORTS, findRun, loadTarget, paths, rel } from '../lib/run.mjs';
import { gate, logAction } from '../lib/safety.mjs';
import { scrubText } from '../lib/secrets.mjs';
import { stageNumber } from '../lib/stages.mjs';
import { emit, note } from '../lib/out.mjs';
import { attach, delay, launchChrome, openPage, pickTarget } from '../lib/cdp.mjs';
import { withLib } from '../lib/selectors.mjs';
import { stripUrl } from '../lib/netlog.mjs';

export const usage = `Y measure <url> [--out taste/measure] [--viewport ID]... [--dark] [--no-hover] [--side source|clone]
          [--chrome PATH] [--headed] [--run D] [--json]
Y measure --attach <endpoint> [--target-id ID] [--out DIR]
Measures what actually renders, read-only (it accepts nothing and clicks nothing): digest.json,
styles.css, dom.html, copy.json, assets.json, viewport slices and the full page under shots/, and rest, hover
and focus shots of up to 12 first-screen controls under hover/. The first viewport (desktop by
default) is measured; each further viewport gets its first three screens. --dark re-measures with
prefers-color-scheme: dark into <out>-dark when the palette changes. --side clone writes to
parity/measure by default.`;

const MAX_ELEMENTS = 20000;
const MAX_SLICES = 12;
const FULL_CAP = 12000;
const HOVER_MAX = 12;
const QUIET_MS = 500;
const QUIET_CAP_MS = 10000;
// Under this many characters of rendered text, a page is usually a login wall or an app shell
// that had not finished rendering.
export const THIN_TEXT_CHARS = 200;

export const DOM_JS = `(() => { const d = document.doctype; return (d ? '<!doctype ' + d.name + '>\\n' : '') + document.documentElement.outerHTML; })()`;
export const TEXT_LENGTH_JS = `(document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim().length`;

// The rendered DOM keeps every URL's query names and drops their values (rule: no query value is
// ever written), and has secret shapes scrubbed.
export function domText(html) {
  return scrubText(String(html).replace(/([?&](?:amp;)?[\w.%-]+=)[^&#"'\s<>]+/g, '$1')).text;
}

export function thinWarning(chars) {
  return `the page rendered only ${chars} characters of text: it may need a login, or more time to render`;
}

// ---------------------------------------------------------------------------------------------
// In-page walk. Serialised with toString(): it may use only its arguments and the page.

function digestWalk(Y, opts) {
  const MAX = opts.max;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  const hex2 = (n) => n.toString(16).padStart(2, '0');
  // Any CSS colour (rgb, hsl, oklch, color()) -> #rrggbb, rgba(r, g, b, a), or null when transparent.
  function color(v) {
    if (!v) return null;
    if (colorCache.has(v)) return colorCache.get(v);
    let out = null;
    const m = v.match(/^rgba?\(\s*(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
    let r; let g; let b; let a = 1;
    if (m) {
      [r, g, b] = [m[1], m[2], m[3]].map((x) => Math.round(Number(x)));
      if (m[4] !== undefined) a = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    } else {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      [r, g, b] = [d[0], d[1], d[2]];
      a = d[3] / 255;
      if (a > 0 && a < 1) [r, g, b] = [r, g, b].map((c) => Math.round(c / a));
    }
    if (a <= 0) out = null;
    else if (a >= 0.999) out = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
    else out = `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
    colorCache.set(v, out);
    return out;
  }
  const colorsIn = (s) => (String(s).match(/(rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi) || []).map(color).filter(Boolean);
  const normColors = (s) => String(s).replace(/(rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/gi, (c) => color(c) || 'transparent');

  const px = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };
  const ms = (v) => {
    const s = String(v).trim();
    if (s.endsWith('ms')) return Math.round(parseFloat(s));
    if (s.endsWith('s')) return Math.round(parseFloat(s) * 1000);
    return 0;
  };
  // Split a computed list on top-level commas only: cubic-bezier(0.4, 0, 0.2, 1) stays whole.
  const splitList = (s) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of String(s)) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };

  function tally(map, key, init, el) {
    let e = map.get(key);
    if (!e) {
      e = { ...init(), count: 0 };
      map.set(key, e);
      if (el) e.sample = sampleOf(el);
    }
    e.count++;
    return e;
  }
  function sampleOf(el) {
    const t = Y.ownText(el) || Y.norm(el.textContent);
    return t ? t.slice(0, 40) : Y.cssPath(el).slice(0, 80);
  }
  const sorted = (map, strip = []) => [...map.values()]
    .map((e) => { const o = { ...e }; for (const k of strip) delete o[k]; return o; })
    .sort((a, b) => b.count - a.count || JSON.stringify(a).localeCompare(JSON.stringify(b)));

  const types = new Map();
  const families = new Map();
  const textColors = new Map();
  const fills = new Map();
  const borderColors = new Map();
  const borders = new Map();
  const radii = new Map();
  const shadows = new Map();
  const gradients = new Map();
  const space = new Map();
  const widths = new Map();
  const transitions = new Map();
  const animationsUsed = new Map();
  const classes = new Map();
  const iconSizes = new Map();
  const strokes = new Map();
  const libraries = new Map();
  const iconFonts = new Map();
  const counts = { elements: 0, text_nodes: 0, words: 0, bordered: 0, pills: 0 };
  const warnings = [];
  let svgCount = 0;
  const vh = innerHeight;
  const vw = innerWidth;

  const ICON_FONT = /font ?awesome|material (icons|symbols)|icomoon|tabler-icons|phosphor|glyphicons|ionicons|remixicon|bootstrap-icons/i;
  function library(el) {
    const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
    if (/\blucide\b/.test(cls)) return 'lucide';
    if (/\bfeather\b/.test(cls)) return 'feather';
    if (/(^|\s)(fa|fas|far|fab|fal|fad|fa-solid|fa-regular|fa-brands)(\s|$)|\bfa-[a-z]/.test(cls)) return 'fontawesome';
    if (/\bmaterial-(symbols|icons)/.test(cls)) return 'material';
    if (/(^|\s)ph(-[a-z]+)?(\s|$)|\bph-[a-z]/.test(cls)) return 'phosphor';
    if (/(^|\s)ti(\s|$)/.test(cls) && /\bti-[a-z]/.test(cls)) return 'tabler';
    if (el.tagName === 'svg') {
      const a = (n) => el.getAttribute(n);
      if (a('data-slot') === 'icon' || (a('viewBox') === '0 0 24 24' && a('fill') === 'none' && a('stroke-width') === '1.5' && a('stroke') === 'currentColor' && a('aria-hidden') === 'true')) return 'heroicons';
      if (a('viewBox') === '0 0 24 24' && a('fill') === 'none' && a('stroke') === 'currentColor' && a('stroke-width') === '2'
        && a('stroke-linecap') === 'round' && a('stroke-linejoin') === 'round' && !/\blucide\b/.test(cls)) return 'feather';
    }
    return null;
  }

  const elements = Y.all();
  let walked = 0;
  for (const el of elements) {
    if (walked >= MAX) {
      warnings.push(`stopped after ${MAX} visible elements`);
      break;
    }
    if (el.closest('svg') && el.tagName !== 'svg') continue;
    if (!Y.visible(el)) continue;
    walked++;
    counts.elements++;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();

    let own = 0;
    let ownWords = 0;
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.nodeValue.trim()) {
        own++;
        ownWords += n.nodeValue.trim().split(/\s+/).length;
      }
    }
    if (own) {
      counts.text_nodes += own;
      counts.words += ownWords;
      const stack = cs.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''));
      const family = stack[0] || '';
      // The fallback the stack ends on: sans-serif for "system-ui, -apple-system, sans-serif"; the
      // only family when the stack is one keyword. A build-time alias (__Inter_a1b2c3, Mono) says
      // little on its own, so the stack as written is kept beside it.
      const generic = stack.slice().reverse().find((f) => /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|ui-serif|ui-monospace|ui-rounded)$/i.test(f))?.toLowerCase() || null;
      const fam = families.get(family) || { family, generic, declared: cs.fontFamily, count: 0 };
      fam.count += own;
      families.set(family, fam);
      const size = px(cs.fontSize);
      const line = cs.lineHeight === 'normal' ? null : px(cs.lineHeight);
      const weight = Number(cs.fontWeight) || 400;
      const tracking = cs.letterSpacing === 'normal' ? 0 : Math.round((parseFloat(cs.letterSpacing) / (size || 1)) * 1000) / 1000;
      const col = color(cs.color);
      const key = [family, size, line, weight, tracking, cs.textTransform, col].join('|');
      const t = types.get(key) || {
        family, size_px: size, line_px: line, weight, tracking_em: tracking, transform: cs.textTransform, color: col,
        count: 0, sample: Y.ownText(el).slice(0, 40), tags: [],
      };
      t.count += own;
      if (!t.tags.includes(tag) && t.tags.length < 8) t.tags.push(tag);
      types.set(key, t);
      if (col) tally(textColors, col, () => ({ value: col }));
      if (ICON_FONT.test(cs.fontFamily)) tally(iconFonts, family, () => ({ family }));
    }

    const bg = color(cs.backgroundColor);
    if (bg) tally(fills, bg, () => ({ value: bg }));
    if (cs.backgroundImage && cs.backgroundImage.includes('gradient(')) {
      const clipText = /text/.test(cs.backgroundClip || cs.webkitBackgroundClip || '');
      const value = normColors(cs.backgroundImage);
      tally(gradients, value, () => ({ value, stops: colorsIn(cs.backgroundImage), on: clipText ? 'text' : 'background' }));
    }

    let bordered = false;
    const seenBorders = new Set();
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = px(cs[`border${side}Width`]);
      const style = cs[`border${side}Style`];
      const c = color(cs[`border${side}Color`]);
      if (w > 0 && style !== 'none' && style !== 'hidden' && c) {
        bordered = true;
        const key = `${w}|${style}|${c}`;
        if (!seenBorders.has(key)) {
          seenBorders.add(key);
          tally(borders, key, () => ({ width_px: w, style, color: c }));
          tally(borderColors, c, () => ({ value: c }));
        }
      }
    }
    if (bordered) counts.bordered++;

    const corner = (v) => (String(v).includes('%') ? (parseFloat(v) / 100) * Math.min(r.width, r.height) : px(v));
    const radius = Math.max(corner(cs.borderTopLeftRadius), corner(cs.borderTopRightRadius), corner(cs.borderBottomRightRadius), corner(cs.borderBottomLeftRadius));
    if (radius > 0) {
      const pill = radius >= r.height / 2 - 0.5;
      const value = pill ? 9999 : Math.round(radius * 100) / 100;
      tally(radii, value, () => ({ px: value }));
      if (pill && r.width > r.height) counts.pills++;
    }

    if (cs.boxShadow && cs.boxShadow !== 'none') {
      const value = normColors(cs.boxShadow);
      tally(shadows, value, () => ({ value }));
    }

    const addSpace = (v, kind) => {
      const n = Math.abs(px(v));
      if (n > 0) tally(space, `${n}|${kind}`, () => ({ px: n, kind }));
    };
    if (/flex|grid/.test(cs.display)) {
      if (cs.rowGap !== 'normal') addSpace(cs.rowGap, 'gap');
      if (cs.columnGap !== 'normal' && cs.columnGap !== cs.rowGap) addSpace(cs.columnGap, 'gap');
    }
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) addSpace(cs[`padding${s}`], 'padding');
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) addSpace(cs[`margin${s}`], 'margin');
    for (const what of ['max-width', 'min-width']) {
      const v = cs.getPropertyValue(what);
      if (v && v !== 'none' && v !== 'auto' && v !== '0px' && v.endsWith('px')) {
        const n = px(v);
        tally(widths, `${n}|${what}`, () => ({ px: n, what }));
      }
    }

    const props = splitList(cs.transitionProperty);
    const durs = splitList(cs.transitionDuration);
    const delays = splitList(cs.transitionDelay);
    const eases = splitList(cs.transitionTimingFunction);
    props.forEach((p, i) => {
      const d = ms(durs[i % durs.length]);
      if (!d || p === 'none') return;
      const dl = ms(delays[i % delays.length]);
      const e = eases[i % eases.length];
      tally(transitions, `${p}|${d}|${dl}|${e}`, () => ({ property: p, duration_ms: d, delay_ms: dl, easing: e, sample: tag }));
    });
    if (cs.animationName && cs.animationName !== 'none') {
      const names = splitList(cs.animationName);
      const ad = splitList(cs.animationDuration);
      const ae = splitList(cs.animationTimingFunction);
      const ai = splitList(cs.animationIterationCount);
      names.forEach((n, i) => {
        if (n === 'none') return;
        tally(animationsUsed, n, () => ({ name: n, duration_ms: ms(ad[i % ad.length]), easing: ae[i % ae.length], iteration: ai[i % ai.length] }));
      });
    }

    for (const c of el.classList) tally(classes, c, () => ({ name: c }));

    if (tag === 'svg') {
      svgCount++;
      const size = Math.round(Math.max(r.width, r.height));
      tally(iconSizes, size, () => ({ px: size }));
      const sw = el.getAttribute('stroke-width') || (cs.strokeWidth && cs.strokeWidth !== '1px' ? cs.strokeWidth : null);
      if (sw) {
        const v = Math.round(parseFloat(sw) * 100) / 100;
        if (Number.isFinite(v)) tally(strokes, v, () => ({ value: v }));
      }
    }
    const lib = library(el);
    if (lib) tally(libraries, lib, () => ({ name: lib }));

    if ((tag === 'canvas' || tag === 'iframe') && r.top < vh && r.bottom > 0 && r.width * r.height > vw * vh * 0.1) {
      let kind = tag;
      if (tag === 'canvas') {
        try {
          kind = el.getContext('webgl2') || el.getContext('webgl') ? 'WebGL canvas' : 'canvas';
        } catch {
          kind = 'canvas';
        }
      }
      warnings.push(`the first screen holds a ${kind} (${Math.round(r.width)}x${Math.round(r.height)}): its pixels are not in the digest`);
    }
  }

  const sheetsUnread = [];
  const keyframeRules = {};
  const rootVars = new Set();
  const faceUrls = [];
  const walkRules = (rules) => {
    for (const rule of rules) {
      if (rule.type === CSSRule.KEYFRAMES_RULE) keyframeRules[rule.name] = rule.cssText;
      else if (rule.type === CSSRule.STYLE_RULE && /(^|,)\s*(:root|html)\s*(,|$)/.test(rule.selectorText)) {
        for (const p of rule.style) if (p.startsWith('--')) rootVars.add(p);
      } else if (rule.type === CSSRule.FONT_FACE_RULE) {
        const src = rule.style.getPropertyValue('src');
        const m = src.match(/url\(["']?([^"')]+)["']?\)/);
        faceUrls.push({
          family: rule.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim(),
          weight: rule.style.getPropertyValue('font-weight') || '400', style: rule.style.getPropertyValue('font-style') || 'normal',
          url: m ? new URL(m[1], rule.parentStyleSheet.href || location.href).href : null,
        });
      } else if (rule.cssRules) walkRules(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      sheetsUnread.push(sheet.href);
      continue;
    }
    walkRules(rules);
  }

  const keyframes = [...animationsUsed.values()].map((a) => ({ ...a, rule: keyframeRules[a.name] ?? null }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const faces = [];
  for (const f of document.fonts) {
    const fam = f.family.replace(/^["']|["']$/g, '');
    const url = faceUrls.find((u) => u.family === fam && String(u.weight) === String(f.weight) && u.style === f.style)?.url
      ?? faceUrls.find((u) => u.family === fam)?.url ?? null;
    faces.push({ family: fam, weight: String(f.weight), style: f.style, url, loaded: f.status === 'loaded' });
  }

  const textTotal = [...families.values()].reduce((s, f) => s + f.count, 0) || 1;
  const famList = [...families.values()].map((f) => ({ family: f.family, generic: f.generic, declared: f.declared, share: Math.round((f.count / textTotal) * 1000) / 1000, count: f.count }))
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));

  const typeList = [...types.values()].sort((a, b) => b.count - a.count || a.size_px - b.size_px);
  const allColors = new Set([...textColors.keys(), ...fills.keys(), ...borderColors.keys()]);

  return {
    title: document.title,
    fonts: { families: famList, faces },
    type: typeList,
    color: { text: sorted(textColors), fill: sorted(fills), border: sorted(borderColors) },
    border: sorted(borders),
    radius: sorted(radii),
    shadow: sorted(shadows),
    gradient: sorted(gradients),
    space: sorted(space),
    width: sorted(widths),
    transition: sorted(transitions),
    keyframes,
    rootVars: [...rootVars],
    classes: sorted(classes).slice(0, 300),
    icons: {
      svg_count: svgCount, sizes: sorted(iconSizes), stroke_widths: sorted(strokes),
      libraries: sorted(libraries), icon_fonts: sorted(iconFonts),
    },
    counts: {
      ...counts,
      text_styles: typeList.length,
      text_sizes: new Set(typeList.map((t) => t.size_px)).size,
      min_text_px: typeList.length ? Math.min(...typeList.map((t) => t.size_px)) : null,
      colors: allColors.size,
      shadows: shadows.size,
      animations: transitions.size + animationsUsed.size,
    },
    sheetsUnread,
    warnings,
  };
}

// Controls on the first screen, for the hover pairs.
function firstScreenControls(Y, max) {
  const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [tabindex]:not([tabindex="-1"])';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (out.length >= max) break;
    if (!Y.visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    out.push({ selector: Y.cssPath(el), name: Y.name(el).slice(0, 80), role: Y.role(el), tag: el.tagName.toLowerCase() });
  }
  return out;
}

const HOVER_PROPS = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'box-shadow', 'transform', 'opacity', 'text-decoration-line', 'text-decoration-color', 'outline-style', 'outline-color'];

function controlState(selector, props) {
  const el = document.querySelector(selector);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const values = {};
  for (const p of props) values[p] = cs.getPropertyValue(p);
  return {
    values, transition: cs.transition,
    box: { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }, centre: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
  };
}

// The copy: every visible string with a selector, role and tag, in document order.
function copyWalk(Y) {
  const out = [];
  for (const el of Y.all()) {
    const t = Y.ownText(el);
    if (!t || !Y.visible(el)) continue;
    out.push({ text: t, tag: el.tagName.toLowerCase(), role: Y.role(el), selector: Y.cssPath(el) });
  }
  return out;
}

function assetUses() {
  const imgs = [];
  for (const img of document.images) {
    if (img.currentSrc) imgs.push({ url: img.currentSrc, used_by: img.alt ? `img "${img.alt.slice(0, 40)}"` : `img ${img.className ? `.${String(img.className).split(' ')[0]}` : ''}`.trim() });
  }
  for (const m of document.querySelectorAll('video, audio, source')) {
    const src = m.currentSrc || m.src;
    if (src) imgs.push({ url: src, used_by: m.tagName.toLowerCase() });
  }
  const bgs = [];
  for (const el of document.querySelectorAll('body *')) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || !bg.includes('url(')) continue;
    for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) bgs.push({ url: new URL(m[1], location.href).href, used_by: `background of ${el.tagName.toLowerCase()}` });
  }
  const timing = performance.getEntriesByType('resource').map((e) => ({ url: e.name, bytes: e.transferSize || e.encodedBodySize || null, type: e.initiatorType }));
  return { uses: [...imgs, ...bgs], timing };
}

function perfNow() {
  return new Promise((resolve) => {
    let lcp = null;
    try {
      const po = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) lcp = e.renderTime || e.loadTime || e.startTime;
      });
      po.observe({ type: 'largest-contentful-paint', buffered: true });
      setTimeout(() => { po.disconnect(); done(); }, 100);
    } catch {
      done();
    }
    function done() {
      const nav = performance.getEntriesByType('navigation')[0];
      const paint = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
      const res = performance.getEntriesByType('resource');
      const size = (e) => e.transferSize || 0;
      const round = (n) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n));
      resolve({
        ttfb_ms: nav ? round(nav.responseStart - nav.startTime) : null,
        fcp_ms: paint ? round(paint.startTime) : null,
        lcp_ms: round(lcp),
        load_ms: nav && nav.loadEventEnd ? round(nav.loadEventEnd - nav.startTime) : null,
        requests: res.length + (nav ? 1 : 0),
        transfer_bytes: res.reduce((s, e) => s + size(e), 0) + (nav ? size(nav) : 0),
        script_bytes: res.filter((e) => e.initiatorType === 'script').reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0),
      });
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Node side

const SETTLE_JS = `(async () => {
  await document.fonts.ready;
  const end = performance.now() + 3000;
  const busy = () => document.getAnimations().some((a) => {
    if (a.playState !== 'running' && a.playState !== 'pending') return false;
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    return t && Number.isFinite(t.endTime);
  });
  while (busy() && performance.now() < end) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
})()`;

const call = (fn, ...args) => withLib(`(${fn.toString()})(Y, ${args.map((a) => JSON.stringify(a)).join(', ')})`);
const callPlain = (fn, ...args) => `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`;

// The largest of 4, 8, 5, 6, 10 that divides at least 70 percent of the values, by use.
export function spaceUnit(values) {
  const total = values.reduce((s, v) => s + v.count, 0);
  if (!total) return null;
  let best = null;
  for (const u of [4, 8, 5, 6, 10]) {
    const hit = values.filter((v) => Math.abs(v.px / u - Math.round(v.px / u)) < 0.01).reduce((s, v) => s + v.count, 0);
    if (hit / total >= 0.7 && (best === null || u > best)) best = u;
  }
  return best;
}

export function breakpointsIn(css) {
  const out = new Set();
  for (const m of css.matchAll(/@media[^{]*/g)) {
    for (const w of m[0].matchAll(/(?:min|max)-width\s*:\s*([\d.]+)(px|em|rem)/g)) {
      const n = Number(w[1]) * (w[2] === 'px' ? 1 : 16);
      if (Number.isFinite(n)) out.add(Math.round(n * 100) / 100);
    }
    for (const w of m[0].matchAll(/width\s*(?:<=|>=|<|>)\s*([\d.]+)(px|em|rem)/g)) out.add(Number(w[1]) * (w[2] === 'px' ? 1 : 16));
  }
  return [...out].sort((a, b) => a - b);
}

// @keyframes <name> { … } out of stylesheet text, braces balanced.
export function keyframesRule(css, name) {
  const re = new RegExp(`@(?:-webkit-)?keyframes\\s+["']?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?\\s*\\{`, 'g');
  const m = re.exec(css);
  if (!m) return null;
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(m.index, i + 1).replace(/\s+/g, ' ').trim();
  }
  return null;
}

export function rootVarNames(css) {
  const out = new Set();
  for (const m of css.matchAll(/(?:^|[},;\s])(?::root|html)\s*(?:,[^{]*)?\{([^}]*)\}/g)) {
    for (const v of m[1].matchAll(/(--[\w-]+)\s*:/g)) out.add(v[1]);
  }
  return out;
}

function kebab(s, max = 5) {
  const w = String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, max);
  return w.length ? w.join('-') : 'control';
}

function stripQuery(url) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return String(url).split(/[?#]/)[0];
  }
}

export function groundShares(pngBuffer) {
  const { width, height, data } = decodePng(pngBuffer);
  // Near colours are grouped (4 bits a channel) so anti-aliasing does not splinter the list, but
  // each group reports its most common exact colour, never its average: the mean of a #fcfcfc
  // page and its #ffffff cards is #fefefe, a colour that is nowhere on the page.
  const buckets = new Map();
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const key = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
    let b = buckets.get(key);
    if (!b) { b = { n: 0, exact: new Map() }; buckets.set(key, b); }
    b.n++;
    const rgb = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2];
    b.exact.set(rgb, (b.exact.get(rgb) || 0) + 1);
  }
  const mode = (m) => {
    let best = 0;
    let at = 0;
    for (const [rgb, c] of m) if (c > at) { at = c; best = rgb; }
    return `#${best.toString(16).padStart(6, '0')}`;
  };
  const shares = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 8)
    .map((b) => ({ value: mode(b.exact), share: Math.round((b.n / n) * 1000) / 1000 }));
  return { shares };
}

// Requests in flight and the bytes of every response, from the Network domain.
export function trackNetwork(page) {
  let inflight = 0;
  let last = Date.now();
  const open = new Set();
  const responses = new Map();
  page.on('Network.requestWillBeSent', (p) => {
    if (/^data:|^blob:/.test(p.request.url)) return;
    if (!open.has(p.requestId)) { open.add(p.requestId); inflight++; }
    last = Date.now();
    responses.set(p.requestId, { url: p.request.url, type: p.type, mime: null, bytes: null });
  });
  page.on('Network.responseReceived', (p) => {
    const r = responses.get(p.requestId);
    if (r) { r.mime = p.response.mimeType; r.type = p.type || r.type; r.status = p.response.status; }
  });
  const end = (p, ok) => {
    if (open.delete(p.requestId)) inflight--;
    last = Date.now();
    const r = responses.get(p.requestId);
    if (r && ok) r.bytes = p.encodedDataLength;
  };
  page.on('Network.loadingFinished', (p) => end(p, true));
  page.on('Network.loadingFailed', (p) => end(p, false));
  return {
    responses: () => [...responses.values()],
    async quiet(quietMs = QUIET_MS, capMs = QUIET_CAP_MS) {
      const start = Date.now();
      while (Date.now() - start < capMs) {
        if (inflight <= 0 && Date.now() - last >= quietMs) return true;
        await delay(50);
      }
      return false;
    },
  };
}

async function settle(page) {
  await page.evaluate(SETTLE_JS, { awaitPromise: true });
}

async function loadAndWait(page, net, url) {
  if (url) await page.goto(url);
  await page.evaluate(`(async () => {
    if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
    await document.fonts.ready;
    return true;
  })()`, { awaitPromise: true });
  return net.quiet();
}

async function collectStyles(page) {
  const sheets = [];
  const off = page.on('CSS.styleSheetAdded', ({ header }) => sheets.push(header));
  // Re-enabling replays styleSheetAdded for every sheet already in the document.
  await page.send('CSS.disable');
  await page.send('CSS.enable');
  await delay(50);
  off();
  const pageUrl = await page.evaluate('location.href');
  const parts = [];
  for (const h of sheets) {
    if (h.origin === 'injected' || h.origin === 'user-agent') continue;
    let text = '';
    try {
      ({ text } = await page.send('CSS.getStyleSheetText', { styleSheetId: h.styleSheetId }));
    } catch { continue; }
    const src = h.sourceURL && h.sourceURL !== pageUrl ? stripQuery(h.sourceURL) : `${stripQuery(pageUrl)} (inline)`;
    parts.push(`/* source: ${src} */\n${text.replace(/\s+$/, '')}\n`);
  }
  return parts.join('\n');
}

async function slices(page, outDir, prefix, max, { full = false, settleEach = true } = {}) {
  const files = [];
  const { h, vh } = await page.evaluate('({ h: document.documentElement.scrollHeight, vh: innerHeight })');
  const count = Math.min(max, Math.max(1, Math.ceil(h / vh)));
  for (let i = 0; i < count; i++) {
    await page.evaluate(`(window.scrollTo(0, ${i * vh}), true)`);
    if (settleEach) await settle(page);
    const png = await page.screenshot();
    const file = path.join(outDir, 'shots', `${prefix}-${String(i + 1).padStart(2, '0')}.png`);
    writeBytes(file, png);
    files.push({ file, png });
  }
  await page.evaluate('(window.scrollTo(0, 0), true)');
  if (full) {
    await settle(page);
    const png = await page.screenshot({ full: true, maxHeight: FULL_CAP });
    const file = path.join(outDir, 'shots', `${prefix}-full.png`);
    writeBytes(file, png);
    files.push({ file, png, full: true });
  }
  return files;
}

async function hoverPairs(page, outDir) {
  const controls = await page.evaluate(call(firstScreenControls, HOVER_MAX));
  const index = [];
  const away = async () => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0, button: 'none' });
    await page.evaluate('(document.activeElement && document.activeElement.blur && document.activeElement.blur(), true)');
  };
  for (let i = 0; i < controls.length; i++) {
    const c = controls[i];
    const n = String(i + 1).padStart(2, '0');
    const base = `${n}-${kebab(c.name || c.tag)}`;
    const shotOf = async (state, st) => {
      const pad = 16;
      const box = st.box;
      const clip = { x: Math.max(0, Math.floor(box.x - pad)), y: Math.max(0, Math.floor(box.y - pad)), w: Math.ceil(box.w + pad * 2), h: Math.ceil(box.h + pad * 2) };
      const file = path.join(outDir, 'hover', `${base}.${state}.png`);
      writeBytes(file, await page.screenshot({ clip }));
      return file;
    };
    await away();
    await settle(page);
    const rest = await page.evaluate(callPlain(controlState, c.selector, HOVER_PROPS));
    if (!rest) continue;
    const restFile = await shotOf('rest', rest);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rest.centre.x, y: rest.centre.y, button: 'none' });
    await settle(page);
    const hover = await page.evaluate(callPlain(controlState, c.selector, HOVER_PROPS));
    const hoverFile = await shotOf('hover', hover);
    await away();
    await page.evaluate(`(document.querySelector(${JSON.stringify(c.selector)}).focus({ focusVisible: true }), true)`);
    await settle(page);
    const focus = await page.evaluate(callPlain(controlState, c.selector, HOVER_PROPS));
    const focusFile = await shotOf('focus', focus);
    const changed = [];
    for (const p of HOVER_PROPS) {
      if (p.startsWith('outline')) continue;
      if (rest.values[p] !== hover.values[p]) changed.push({ property: p, rest: rest.values[p], hover: hover.values[p] });
    }
    const focusChanged = HOVER_PROPS.filter((p) => rest.values[p] !== focus.values[p])
      .map((p) => ({ property: p, rest: rest.values[p], focus: focus.values[p] }));
    index.push({
      n: i + 1, selector: c.selector, name: scrubText(c.name).text, role: c.role, tag: c.tag,
      transition: rest.transition, changed, focus_changed: focusChanged,
      files: { rest: path.basename(restFile), hover: path.basename(hoverFile), focus: path.basename(focusFile) },
    });
  }
  await away();
  return index;
}

function viewportsFor(target, ids) {
  const defined = target ? target.viewports : DEFAULT_VIEWPORTS;
  const byId = new Map(defined.map((v) => [String(v.id), v]));
  if (ids && ids.length) {
    return ids.map((id) => {
      const v = byId.get(id);
      if (!v) throw new YoinkError(`viewport "${id}" is not defined${target ? ' in target.yaml' : ''}`, 2);
      return v;
    });
  }
  const list = ['desktop', 'phone'].map((id) => byId.get(id)).filter(Boolean);
  return list.length ? list : defined.slice(0, 2);
}

// Measure one URL and write the measure folder. opts: {out, viewports: [{id, width, height, dpr,
// mobile}], dark, hover, chrome, headed, attach, targetId, scheme}. -> {digest, out, files, dark}
export async function measurePage(url, opts = {}) {
  const out = opts.out;
  if (!out) throw new YoinkError('measurePage needs opts.out', 2);
  const viewports = opts.viewports && opts.viewports.length ? opts.viewports : DEFAULT_VIEWPORTS;
  const scheme = opts.scheme || 'light';
  const warnings = [];
  ensureDir(out);
  let browser;
  let page;
  const pages = [];
  try {
    let net;
    let vp;
    if (opts.attach) {
      browser = await attach(opts.attach);
      const t = await pickTarget(browser, opts.targetId);
      page = await openPage(browser, { targetId: t.id, existing: true });
      pages.push(page);
      net = trackNetwork(page);
      const win = await page.evaluate('({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })');
      vp = { id: viewports[0].id, ...win };
      page.viewport = { ...win, mobile: false };
      if (scheme === 'dark') await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      await loadAndWait(page, net, null);
    } else {
      browser = opts.browser || await launchChrome({ headed: opts.headed, chrome: opts.chrome });
      vp = viewports[0];
      page = await openPage(browser, { width: vp.width, height: vp.height, dpr: vp.dpr ?? 1, mobile: !!vp.mobile });
      pages.push(page);
      net = trackNetwork(page);
      if (scheme === 'dark') await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      const quiet = await loadAndWait(page, net, url);
      if (!quiet) warnings.push(`the network never went quiet for ${QUIET_MS} ms within ${QUIET_CAP_MS / 1000} s`);
    }
    const pageUrl = await page.evaluate('location.href');
    const perf = await page.evaluate(callPlain(perfNow), { awaitPromise: true });
    await settle(page);
    const raw = await page.evaluate(call(digestWalk, { max: MAX_ELEMENTS }));
    const styles = await collectStyles(page);
    writeText(path.join(out, 'styles.css'), styles);
    writeText(path.join(out, 'dom.html'), domText(await page.evaluate(DOM_JS)));
    const textChars = await page.evaluate(TEXT_LENGTH_JS);
    if (textChars < THIN_TEXT_CHARS) warnings.push(thinWarning(textChars));

    for (const href of raw.sheetsUnread) {
      warnings.push(`cross-origin stylesheet ${stripQuery(href)} could not be read in the page; searched its text instead`);
    }
    for (const k of raw.keyframes) if (!k.rule) k.rule = keyframesRule(styles, k.name);
    const varNames = new Set([...raw.rootVars, ...rootVarNames(styles)]);
    const vars = varNames.size ? await page.evaluate(`(() => { const cs = getComputedStyle(document.documentElement); return ${JSON.stringify([...varNames].sort())}.map((name) => ({ name, value: cs.getPropertyValue(name).trim() })); })()`) : [];

    const copy = await page.evaluate(call(copyWalk));
    writeJson(path.join(out, 'copy.json'), { strings: copy.map((s) => ({ ...s, text: scrubText(s.text).text })) });

    const files = [];
    const main = await slices(page, out, vp.id, MAX_SLICES, { full: true });
    files.push(...main.map((f) => f.file));
    if (opts.hover !== false) {
      const index = await hoverPairs(page, out);
      writeJson(path.join(out, 'hover', 'index.json'), { controls: index });
      files.push(path.join(out, 'hover', 'index.json'));
    }

    const uses = await page.evaluate(callPlain(assetUses));
    const assets = [];
    const seen = new Set();
    const faces = raw.fonts.faces;
    for (const r of net.responses()) {
      const mime = r.mime || '';
      let kind = null;
      if (r.type === 'Font' || /^font\/|woff|truetype|opentype/.test(mime)) kind = 'font';
      else if (/svg/.test(mime)) kind = 'svg';
      else if (r.type === 'Image' || /^image\//.test(mime)) kind = 'image';
      else if (/^audio\//.test(mime)) kind = 'audio';
      else if (/^video\//.test(mime) || r.type === 'Media') kind = 'video';
      if (!kind) continue;
      const u = stripQuery(r.url);
      if (seen.has(u)) continue;
      seen.add(u);
      let usedBy = uses.uses.find((x) => stripQuery(x.url) === u)?.used_by ?? null;
      if (kind === 'font') {
        const f = faces.find((x) => x.url && stripQuery(x.url) === u);
        usedBy = f ? `${f.family} ${f.weight} ${f.style}` : 'font';
      }
      const bytes = r.bytes ?? uses.timing.find((t) => stripQuery(t.url) === u)?.bytes ?? null;
      assets.push({ kind, url: u, bytes, used_by: usedBy });
    }
    writeJson(path.join(out, 'assets.json'), { assets });

    const ground = groundShares(main[0].png);

    const extra = [];
    if (!opts.attach) {
      for (const other of viewports.slice(1)) {
        const p2 = await openPage(browser, { width: other.width, height: other.height, dpr: other.dpr ?? 1, mobile: !!other.mobile });
        pages.push(p2);
        const n2 = trackNetwork(p2);
        if (scheme === 'dark') await p2.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
        await loadAndWait(p2, n2, pageUrl);
        await settle(p2);
        const s = await slices(p2, out, other.id, 3);
        extra.push(...s.map((f) => f.file));
        await p2.close();
        pages.pop();
      }
    }
    files.push(...extra);

    const digest = {
      meta: {
        url: stripUrl(pageUrl), title: scrubText(raw.title).text, at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), scheme,
        viewport: { id: vp.id, width: vp.width, height: vp.height, dpr: vp.dpr ?? 1 }, perf,
      },
      fonts: raw.fonts,
      type: raw.type,
      color: { ...raw.color, ground_shares: ground.shares },
      border: raw.border,
      radius: raw.radius,
      shadow: raw.shadow,
      gradient: raw.gradient,
      space: { unit: spaceUnit(raw.space), values: raw.space },
      width: raw.width,
      transition: raw.transition,
      keyframes: raw.keyframes,
      vars,
      classes: raw.classes,
      breakpoints: breakpointsIn(styles),
      icons: raw.icons,
      counts: raw.counts,
      warnings: [...raw.warnings, ...warnings],
    };
    writeJson(path.join(out, 'digest.json'), digest);
    files.push(path.join(out, 'digest.json'), path.join(out, 'styles.css'), path.join(out, 'dom.html'), path.join(out, 'copy.json'), path.join(out, 'assets.json'));

    let dark = null;
    if (opts.dark && scheme === 'light') {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      await settle(page);
      const darkRaw = await page.evaluate(call(digestWalk, { max: MAX_ELEMENTS }));
      await page.send('Emulation.setEmulatedMedia', { features: [] });
      const palette = (d) => JSON.stringify([d.color.text, d.color.fill, d.color.border].map((l) => l.map((c) => c.value).sort()));
      if (palette(darkRaw) !== palette(raw)) {
        for (const p of pages.splice(0)) await p.close();
        page = null;
        dark = await measurePage(url, { ...opts, dark: false, scheme: 'dark', out: `${out.replace(/[\\/]+$/, '')}-dark`, browser });
      } else {
        dark = { unchanged: true };
      }
    }
    return { digest, out, files, dark };
  } finally {
    for (const p of pages) await p.close().catch(() => {});
    if (browser && browser !== opts.browser) await browser.close();
  }
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: {
      out: 'string', viewport: 'list', dark: 'boolean', 'no-hover': 'boolean', side: 'string', attach: 'string',
      'target-id': 'string', chrome: 'string', headed: 'boolean', run: 'string', json: 'boolean',
    },
  });
  const side = flags.side || 'source';
  if (!['source', 'clone'].includes(side)) throw new YoinkError('--side must be source or clone', 2);
  if (!flags.attach && positionals.length !== 1) throw new YoinkError('usage: Y measure <url> [--out DIR] (Y measure --help)', 2);
  if (flags.attach && positionals.length > 1) throw new YoinkError('usage: Y measure --attach <endpoint> [--target-id ID]', 2);
  const url = positionals[0] || null;
  if (url && !/^https?:\/\//.test(url) && !/^file:\/\//.test(url)) throw new YoinkError(`${url} is not an http(s) URL`, 2);

  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run || !flags.out) throw err;
  }
  const target = runDir ? loadTarget(runDir) : null;
  let out;
  // A relative --out is inside the run when there is one, like the default.
  if (flags.out) out = path.resolve(runDir || ctx.cwd, flags.out);
  else out = side === 'clone' ? path.join(paths(runDir, target).parity, 'measure') : paths(runDir, target).measure;
  const viewports = viewportsFor(target, flags.viewport);

  if (runDir) {
    const action = {
      stage: stageNumber(side === 'source' ? 'taste' : 'parity'), instrument: 'yoink-measure',
      target: url ? stripUrl(url) : flags.attach, action: 'measure', on: null, class: 'read',
      label: 'measure the page: read only, no clicks',
    };
    if (side === 'clone') {
      logAction(runDir, { ...action, account: 'clone', decision: 'allowed', reason: 'clone side: our own build', ack: null });
    } else {
      const acct = target.accounts.find((a) => a.kind === 'none') || target.accounts[0];
      const entry = gate(runDir, target, { ...action, account: acct ? acct.id : null });
      if (entry.decision !== 'allowed') {
        note(`yoink: blocked: ${entry.reason}`);
        return 1;
      }
    }
  }

  const res = await measurePage(url, {
    out, viewports, dark: flags.dark, hover: !flags['no-hover'], chrome: flags.chrome, headed: flags.headed,
    attach: flags.attach, targetId: flags['target-id'],
  });
  const d = res.digest;
  const base = runDir || ctx.cwd;
  for (const w of d.warnings) note(`yoink: warning: ${w}`);
  const c = d.counts;
  const lines = [
    `measured ${d.meta.url} (${d.meta.viewport.id} ${d.meta.viewport.width}x${d.meta.viewport.height}) -> ${rel(base, out)}`,
    `  ${c.elements} elements, ${c.text_nodes} text nodes, ${c.text_styles} text styles in ${c.text_sizes} sizes (smallest ${c.min_text_px}px), ${c.colors} colours, ${c.bordered} bordered, ${c.pills} pills, ${c.shadows} shadows, ${c.animations} animations`,
    `  perf: ttfb ${d.meta.perf.ttfb_ms} ms, fcp ${d.meta.perf.fcp_ms} ms, lcp ${d.meta.perf.lcp_ms} ms, load ${d.meta.perf.load_ms} ms, ${d.meta.perf.requests} requests`,
    `  ${res.files.filter((f) => f.endsWith('.png')).length} shots`,
  ];
  if (res.dark) lines.push(res.dark.unchanged ? '  dark: the palette does not change' : `  dark: re-measured into ${rel(base, res.dark.out)}`);
  emit(ctx, lines, {
    url: d.meta.url, out: rel(base, out), counts: d.counts, perf: d.meta.perf, warnings: d.warnings,
    files: res.files.map((f) => rel(base, f)),
    dark: res.dark ? (res.dark.unchanged ? { unchanged: true } : { out: rel(base, res.dark.out) }) : null,
  });
  return 0;
}
