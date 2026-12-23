// The named tests of references/slop.md. Each is (args, inputs) -> null | {found, count, ...}.
// Thresholds come from the catalog entry's arguments; nothing here has a built-in threshold.
// Tests marked `page` read the result of the one in-page layout script (page.mjs).

import { colorsIn, contrast, hueIn, isSaturated, luminance, parseColor, toHsl } from './color.mjs';

export const LIBRARIES = ['lucide', 'heroicons', 'feather', 'fontawesome', 'material'];

// args: name -> type. Every argument listed is required unless it is in `optional`;
// `oneOf` names a set of which exactly one must be given.
export const TEST_SPECS = {
  'accent-hue': { needs: 'digest', args: { from: 'number', to: 'number', min_sat: 'share' } },
  'gradient-hue': { needs: 'digest', args: { from: 'number', to: 'number', min: 'count' } },
  'font-default': { needs: 'digest', args: { families: 'list', share_gte: 'share' } },
  'radius-uniform': { needs: 'digest', args: { min_px: 'number', share_gte: 'share' } },
  'text-min-below': { needs: 'digest', args: { px: 'number' } },
  'grey-small-text': { needs: 'digest', args: { max_px: 'number', share_gte: 'share' } },
  'boxed-containers': { needs: 'page', args: { min: 'count' } },
  'pill-count': { needs: 'digest', args: { min: 'count' } },
  'dark-glow': { needs: 'digest', args: { min: 'count' } },
  'em-dash-rate': { needs: 'copy', args: { per_1000_words: 'number' } },
  'triplet-rate': { needs: 'copy', args: { per_1000_words: 'number' } },
  'not-x-but-y': { needs: 'copy', args: { min: 'count' } },
  'word-list': { needs: 'copy', args: { words: 'list', per_1000_words: 'number', min: 'count' }, oneOf: ['per_1000_words', 'min'] },
  'eyebrow-headings': { needs: 'page', args: { share_gte: 'share' } },
  'icon-card-row': { needs: 'page', args: { min: 'count' } },
  'cards-in-cards': { needs: 'page', args: { min: 'count' } },
  'centered-hero': { needs: 'page', args: {} },
  'accent-word': { needs: 'page', args: {} },
  'emoji-icons': { needs: 'page', args: { min: 'count' } },
  'icon-library': { needs: 'digest', args: { library: 'library', share_gte: 'share' } },
  'cta-repeat': { needs: 'page', args: { min: 'count' } },
  'infinite-pulse': { needs: 'digest', args: { min: 'count' } },
  'uniform-fade': { needs: 'digest', args: { share_gte: 'share' } },
  'counter-jump': { needs: 'page', args: {} },
  'dead-control': { needs: 'page', args: { min: 'count' } },
};

export const PAGE_TESTS = Object.keys(TEST_SPECS).filter((n) => TEST_SPECS[n].needs === 'page');

const MAX_SAMPLES = 5;
const SAMPLE_CHARS = 120;

export function clip(s, n = SAMPLE_CHARS) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export function samples(list) {
  const out = [];
  for (const s of list) {
    const c = clip(s);
    if (c && !out.includes(c)) out.push(c);
    if (out.length === MAX_SAMPLES) break;
  }
  return out;
}

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const sum = (list, f) => list.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const arr = (v) => (Array.isArray(v) ? v : []);

// ---------------------------------------------------------------------------------------------
// Digest helpers

// Text, fill and border colours merged by value, as slop.md renders the `colors` list.
export function digestColors(digest) {
  const by = new Map();
  for (const group of ['text', 'fill', 'border']) {
    for (const e of arr(digest?.color?.[group])) {
      if (!e || e.value === undefined) continue;
      const v = String(e.value).toLowerCase();
      by.set(v, (by.get(v) || 0) + (Number(e.count) || 0));
    }
  }
  return [...by].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
}

export function groundOf(digest) {
  const g = arr(digest?.color?.ground_shares)[0];
  return parseColor(g?.value) || { r: 255, g: 255, b: 255, a: 1 };
}

function over(c, ground) {
  if (c.a >= 1) return c;
  const mix = (x, y) => Math.round(x * c.a + y * (1 - c.a));
  return { r: mix(c.r, ground.r), g: mix(c.g, ground.g), b: mix(c.b, ground.b), a: 1 };
}

// Shadow layers split on top-level commas; each layer's lengths and its colour.
export function shadowLayers(value) {
  const layers = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(value ?? '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      layers.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) layers.push(cur);
  return layers.map((l) => {
    const color = colorsIn(l)[0] || null;
    const rest = l.replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi, ' ');
    const lengths = (rest.match(/-?\d*\.?\d+(?:px)?/g) || []).map(parseFloat);
    return { inset: /\binset\b/.test(l), x: lengths[0] || 0, y: lengths[1] || 0, blur: lengths[2] || 0, spread: lengths[3] || 0, color };
  });
}

// ---------------------------------------------------------------------------------------------
// Copy helpers

export function copyStrings(copy) {
  return arr(copy?.strings).filter((s) => s && typeof s.text === 'string');
}

export function wordCount(text) {
  return (String(text).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
}

function countMatches(strings, re) {
  let count = 0;
  const found = [];
  for (const s of strings) {
    for (const m of s.matchAll(re)) {
      count++;
      found.push(excerpt(s, m.index, m[0].length));
      if (m[0] === '') break;
    }
  }
  return { count, found };
}

// The string itself when it is short, else a window around the match.
export function excerpt(s, index, length) {
  const t = String(s);
  if (t.length <= SAMPLE_CHARS) return t;
  const pad = Math.max(0, Math.floor((SAMPLE_CHARS - Math.min(length, SAMPLE_CHARS)) / 2));
  const start = Math.max(0, index - pad);
  return t.slice(start, start + SAMPLE_CHARS);
}

function rate(count, words) {
  return words > 0 ? (count / words) * 1000 : 0;
}

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "A, B, and C" and "A, B or C": up to three words per item.
const TRIPLET = /(?<![\p{L}\p{N}])[\p{L}\p{N}'’-]+(?:\s+[\p{L}\p{N}'’-]+){0,2},\s+[\p{L}\p{N}'’-]+(?:\s+[\p{L}\p{N}'’-]+){0,2},?\s+(?:and|or)\s+[\p{L}\p{N}'’-]+/giu;

// Negative parallelism: "not just X, it's Y", "it's not about X, it's about Y", "Not a X. A Y.",
// "isn't X, it's Y". The frames are kept apart so one sentence counts once.
const NOT_X_BUT_Y = new RegExp([
  String.raw`\bit[’']?s not about [^,.;!?]{1,40}[,;.—–-]\s*it[’']?s about\b`,
  String.raw`\bnot (?:just |only |merely |simply )?(?:a |an |the |another )?[^,.;:!?—–]{1,40}(?:[,;—–]|\s-)\s*(?:but|it[’']?s|it is|we[’']?re|this is|they[’']?re)\b`,
  String.raw`(?:^|[.!?]\s+)not (?:just )?(?:a|an|another) [^.!?]{1,30}\.\s+(?:a|an|it[’']?s|the|just)\b`,
  String.raw`\b(?:isn[’']?t|aren[’']?t|wasn[’']?t) (?:just |only |merely |simply )?[^,.;!?—–]{1,40}[,;—–]\s*(?:it[’']?s|they[’']?re|but|it is)\b`,
].join('|'), 'gi');

// ---------------------------------------------------------------------------------------------
// The tests

const D = 'digest';

export const TESTS = {
  'accent-hue'(args, { digest }) {
    const minSat = args.min_sat;
    for (const e of digestColors(digest)) {
      const c = parseColor(e.value);
      if (!isSaturated(c, minSat)) continue;
      const { h } = toHsl(c);
      if (!hueIn(h, args.from, args.to)) return null;
      return { found: [`${e.value} hue ${Math.round(h)}, used ${e.count} times`], count: e.count, evidence: `${D}#color` };
    }
    return null;
  },

  'gradient-hue'(args, { digest }) {
    const hits = arr(digest?.gradient).filter((g) => {
      const stops = arr(g.stops).length ? arr(g.stops).map((s) => parseColor(s)).filter(Boolean) : colorsIn(g.value);
      return stops.some((c) => isSaturated(c, 0.3) && hueIn(toHsl(c).h, args.from, args.to));
    });
    const count = sum(hits, (g) => g.count ?? 1);
    if (count < args.min) return null;
    return { found: samples(hits.map((g) => g.value)), count, evidence: `${D}#gradient` };
  },

  'font-default'(args, { digest }) {
    const fams = arr(digest?.fonts?.families);
    const wanted = new Set(arr(args.families).map((f) => String(f).toLowerCase()));
    const total = sum(fams, (f) => f.count);
    const name = (f) => String(f.family ?? '').replace(/^["']|["']$/g, '').trim().toLowerCase();
    const shareOf = (f) => (typeof f.share === 'number' ? f.share : total ? (Number(f.count) || 0) / total : 0);
    const match = fams.filter((f) => wanted.has(name(f)));
    const share = sum(match, shareOf);
    if (!match.length || share < args.share_gte) return null;
    return { found: samples(match.map((f) => `${f.family} ${Math.round(shareOf(f) * 100)}%`)), count: sum(match, (f) => f.count), share: round(share), evidence: `${D}#fonts` };
  },

  'radius-uniform'(args, { digest }) {
    const rounded = arr(digest?.radius).filter((r) => Number(r.px) > 0);
    const total = sum(rounded, (r) => r.count);
    // A pill (9999) is its own tell (pill-count); here only one stamped corner radius counts.
    const best = rounded.filter((r) => r.px >= args.min_px && r.px < 9999).sort((a, b) => b.count - a.count)[0];
    if (!best || !total) return null;
    const share = best.count / total;
    if (share < args.share_gte) return null;
    return { found: [`${best.px}px on ${best.count} of ${total} rounded elements`], count: best.count, share: round(share), evidence: `${D}#radius` };
  },

  'text-min-below'(args, { digest }) {
    const sizes = arr(digest?.type).map((t) => Number(t.size_px)).filter((n) => n > 0);
    const min = Number.isFinite(digest?.counts?.min_text_px) ? digest.counts.min_text_px : (sizes.length ? Math.min(...sizes) : null);
    if (min === null || !(min < args.px)) return null;
    const small = arr(digest?.type).filter((t) => Number(t.size_px) === min);
    return { found: [`${min}px`, ...samples(small.map((t) => t.sample))].slice(0, 5), count: sum(small, (t) => t.count) || 1, evidence: `${D}#counts` };
  },

  // Muted grey: low saturation and under 7:1 against the ground (WCAG AAA for body text), so the
  // usual slate-400 on slate-900 and zinc-500 on white both count, and the page's ink does not.
  'grey-small-text'(args, { digest }) {
    const types = arr(digest?.type);
    const total = sum(types, (t) => t.count);
    if (!total) return null;
    const ground = groundOf(digest);
    // Code is not copy: syntax colours in a monospace face are small and grey by design. And text
    // whose colour is nearly the ground's is not faint text on the ground: it sits on another
    // fill (a light label on a dark button), which the digest cannot see.
    const mono = new Set(arr(digest?.fonts?.families).filter((f) => /mono/i.test(String(f.generic || ''))).map((f) => f.family));
    const isCode = (t) => mono.has(t.family) || /mono|code|courier|consolas|menlo/i.test(String(t.family || ''));
    const grey = types.filter((t) => {
      if (!(Number(t.size_px) <= args.max_px) || isCode(t)) return false;
      const c = parseColor(t.color);
      if (!c) return false;
      const solid = over(c, ground);
      const ratio = contrast(solid, ground);
      return toHsl(solid).s < 0.25 && ratio >= 1.5 && ratio < 7;
    });
    const share = sum(grey, (t) => t.count) / total;
    if (!grey.length || share < args.share_gte) return null;
    return { found: samples(grey.map((t) => `${t.size_px}px ${t.color}: ${t.sample ?? ''}`)), count: sum(grey, (t) => t.count), share: round(share), evidence: `${D}#type` };
  },

  'boxed-containers'(args, { layout }) {
    const n = arr(layout.boxedContainers);
    if (n.length < args.min || !n.length) return null;
    return { found: samples(n), count: n.length, evidence: 'page' };
  },

  'pill-count'(args, { digest }) {
    const n = Number(digest?.counts?.pills);
    if (!Number.isFinite(n) || n < args.min) return null;
    return { found: [`${n} pill-shaped elements`], count: n, evidence: `${D}#counts` };
  },

  'dark-glow'(args, { digest }) {
    const ground = groundOf(digest);
    if (luminance(ground) >= 0.06) return null;
    const found = [];
    let count = 0;
    for (const s of arr(digest?.shadow)) {
      if (shadowLayers(s.value).some((l) => !l.inset && l.blur >= 16 && l.color && isSaturated(l.color, 0.3))) {
        count += Number(s.count) || 1;
        found.push(s.value);
      }
    }
    for (const g of arr(digest?.gradient)) {
      if (!/^radial-gradient/i.test(String(g.value))) continue;
      if (colorsIn(g.value).some((c) => isSaturated(c, 0.3))) {
        count += Number(g.count) || 1;
        found.push(g.value);
      }
    }
    if (count < args.min) return null;
    return { found: samples(found), count, evidence: `${D}#shadow` };
  },

  'em-dash-rate'(args, { copy }) {
    const strings = copyStrings(copy).map((s) => s.text);
    const words = sum(strings, wordCount);
    const { count, found } = countMatches(strings, /—/g);
    const r = rate(count, words);
    if (!count || r < args.per_1000_words) return null;
    return { found: samples(found), count, rate: round(r, 1), evidence: 'copy' };
  },

  'triplet-rate'(args, { copy }) {
    const strings = copyStrings(copy).map((s) => s.text);
    const words = sum(strings, wordCount);
    const { count, found } = countMatches(strings, TRIPLET);
    const r = rate(count, words);
    if (!count || r < args.per_1000_words) return null;
    return { found: samples(found), count, rate: round(r, 1), evidence: 'copy' };
  },

  'not-x-but-y'(args, { copy }) {
    const strings = copyStrings(copy).map((s) => s.text);
    const { count, found } = countMatches(strings, NOT_X_BUT_Y);
    if (count < args.min) return null;
    return { found: samples(found), count, evidence: 'copy' };
  },

  'word-list'(args, { copy }) {
    const words = arr(args.words).map((w) => escapeRe(String(w).toLowerCase()));
    if (!words.length) return null;
    const re = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${words.join('|')})(?![\\p{L}\\p{N}_-])`, 'giu');
    const strings = copyStrings(copy).map((s) => s.text);
    const total = sum(strings, wordCount);
    const { count, found } = countMatches(strings, re);
    if (!count) return null;
    const r = rate(count, total);
    if (args.per_1000_words !== undefined ? r < args.per_1000_words : count < args.min) return null;
    const which = new Set();
    for (const s of strings) for (const m of s.matchAll(re)) which.add(m[0].toLowerCase());
    return { found: samples([[...which].join(', '), ...found]), count, rate: round(r, 1), evidence: 'copy' };
  },

  'icon-library'(args, { digest }) {
    const icons = digest?.icons;
    if (!icons) return null;
    const libs = arr(icons.libraries);
    const lib = libs.find((l) => String(l.name).toLowerCase() === args.library);
    if (!lib) return null;
    const total = Math.max(Number(icons.svg_count) || 0, sum(libs, (l) => l.count));
    if (!total) return null;
    const share = (Number(lib.count) || 0) / total;
    if (share < args.share_gte) return null;
    return { found: [`${lib.count} of ${total} icons from ${lib.name}`], count: Number(lib.count) || 0, share: round(share), evidence: `${D}#icons` };
  },

  'infinite-pulse'(args, { digest }) {
    const loops = arr(digest?.keyframes).filter((k) => String(k.iteration) === 'infinite' && /pulse|ping|bounce/i.test(String(k.name)));
    const count = sum(loops, (k) => k.count ?? 1);
    if (!loops.length || count < args.min) return null;
    return { found: samples(loops.map((k) => `${k.name} ${k.duration_ms}ms infinite on ${k.count ?? 1}`)), count, evidence: `${D}#keyframes` };
  },

  // Entrance animations are keyframes whose first frame has opacity 0. The largest group that
  // also translates, sharing one duration and easing, over all entrances.
  'uniform-fade'(args, { digest }) {
    const entrances = [];
    for (const k of arr(digest?.keyframes)) {
      const first = String(k.rule ?? '').match(/(?:\bfrom|(?<![\d.])0%)\s*\{([^}]*)\}/i);
      if (!first || !/opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(first[1])) continue;
      entrances.push({ k, translate: /translate/i.test(first[1]) });
    }
    const total = sum(entrances, (e) => e.k.count ?? 1);
    if (!total) return null;
    const groups = new Map();
    for (const e of entrances.filter((x) => x.translate)) {
      const key = `${e.k.duration_ms}ms ${e.k.easing}`;
      const g = groups.get(key) || { key, count: 0, names: [] };
      g.count += e.k.count ?? 1;
      g.names.push(e.k.name);
      groups.set(key, g);
    }
    const best = [...groups.values()].sort((a, b) => b.count - a.count)[0];
    if (!best) return null;
    const share = best.count / total;
    if (share < args.share_gte) return null;
    return { found: [`${best.names.join(', ')}: fade and translate, ${best.key}, ${best.count} of ${total} entrances`], count: best.count, share: round(share), evidence: `${D}#keyframes` };
  },

  // ----- page tests: read the layout result -----

  'eyebrow-headings'(args, { layout }) {
    const e = layout.eyebrows;
    if (!e || !e.headings) return null;
    const share = e.with / e.headings;
    if (share < args.share_gte) return null;
    return { found: samples(e.samples), count: e.with, share: round(share), evidence: 'page' };
  },

  'icon-card-row'(args, { layout }) {
    const rows = arr(layout.iconCardRows);
    if (rows.length < args.min || !rows.length) return null;
    return { found: samples(rows), count: rows.length, evidence: 'page' };
  },

  'cards-in-cards'(args, { layout }) {
    const n = arr(layout.nestedCards);
    if (n.length < args.min || !n.length) return null;
    return { found: samples(n), count: n.length, evidence: 'page' };
  },

  'centered-hero'(_args, { layout }) {
    const h = layout.centeredHero;
    if (!h || !h.fires) return null;
    return { found: [h.why], count: 1, evidence: 'page' };
  },

  'accent-word'(_args, { layout }) {
    const a = arr(layout.accentWords);
    if (!a.length) return null;
    return { found: samples(a), count: a.length, evidence: 'page' };
  },

  'emoji-icons'(args, { layout }) {
    const e = arr(layout.emojiIcons);
    if (!e.length || e.length < args.min) return null;
    return { found: samples(e), count: e.length, evidence: 'page' };
  },

  'cta-repeat'(args, { layout }) {
    const best = arr(layout.ctas).filter((c) => c.sections >= args.min);
    if (!best.length) return null;
    return { found: samples(best.map((c) => `"${c.text}" in ${c.sections} sections`)), count: best[0].sections, evidence: 'page' };
  },

  'counter-jump'(_args, { layout }) {
    const c = arr(layout.counters);
    if (!c.length) return null;
    return { found: samples(c), count: c.length, evidence: 'page' };
  },

  'dead-control'(args, { layout }) {
    const d = arr(layout.deadControls);
    if (!d.length || d.length < args.min) return null;
    return { found: samples(d), count: d.length, evidence: 'page' };
  },
};
