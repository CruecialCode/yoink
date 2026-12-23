import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeJson } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel } from '../lib/run.mjs';
import { emit, note } from '../lib/out.mjs';
import { stripUrl } from '../lib/netlog.mjs';

export const usage = `Y css [--from <styles.css | url>]... [--out FILE] [--run D] [--json]
Summarises built CSS into css.json (references/formats.md): every @font-face with its sources and
whether the page renders it, how often each font family, colour, duration and easing is declared,
the custom properties grouped by prefix, light and dark pairs, and the frameworks it recognises.
Default input: taste/measure/styles.css (written by Y measure, one /* source: <url> */ line per
sheet). With a URL it fetches the page, every <link rel=stylesheet> and <style>, and their
@imports one level deep (15 s and 5 MB per sheet). Writes beside the first file input, else into
the run's taste/measure/, or to --out.`;

const FETCH_MS = 15000;
const MAX_BYTES = 5 * 1024 * 1024;
const FRAMEWORK_PREFIXES = { '--tw-': 'tailwind', '--radix-': 'radix', '--chakra-': 'chakra', '--mui-': 'mui', '--bs-': 'bootstrap' };

// ---------------------------------------------------------------------------------------------
// Tokenizer and parser. A rule is {type: 'rule', prelude, items} or {type: 'at', name, prelude,
// items | null}; a declaration is {type: 'decl', prop, value}. Strings, comments and url() are
// read whole, so a brace inside any of them never opens or closes a block.

function readString(text, i) {
  const q = text[i];
  let j = i + 1;
  while (j < text.length && text[j] !== q) {
    if (text[j] === '\\') j++;
    else if (text[j] === '\n') break;
    j++;
  }
  return j + 1;
}

// Reads up to (not including) a top-level ';', '{' or '}'; comments are dropped.
function readPrelude(text, i) {
  let out = '';
  let depth = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 2;
      out += ' ';
      continue;
    }
    if (c === '"' || c === "'") {
      const j = readString(text, i);
      out += text.slice(i, j);
      i = j;
      continue;
    }
    if (/^url\(/i.test(text.slice(i, i + 4)) && !/["']/.test(text.slice(i + 4).trimStart()[0] || '')) {
      const end = text.indexOf(')', i + 4);
      const j = end === -1 ? text.length : end + 1;
      out += text.slice(i, j);
      i = j;
      continue;
    }
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (depth === 0 && (c === ';' || c === '{' || c === '}')) break;
    out += c;
    i++;
  }
  return { text: out, end: i };
}

function parseBlock(text, i, nested) {
  const items = [];
  while (i < text.length) {
    const { text: pre, end } = readPrelude(text, i);
    const c = text[end];
    const prelude = pre.trim();
    if (c === '{') {
      const inner = parseBlock(text, end + 1, true);
      if (prelude.startsWith('@')) {
        const m = prelude.match(/^@([\w-]+)\s*([\s\S]*)$/);
        items.push({ type: 'at', name: m[1].toLowerCase(), prelude: m[2].trim(), items: inner.items });
      } else {
        items.push({ type: 'rule', prelude, items: inner.items });
      }
      i = inner.end;
      continue;
    }
    if (prelude) {
      if (prelude.startsWith('@')) {
        const m = prelude.match(/^@([\w-]+)\s*([\s\S]*)$/);
        items.push({ type: 'at', name: m[1].toLowerCase(), prelude: m[2].trim(), items: null });
      } else {
        const colon = prelude.indexOf(':');
        if (colon > 0) {
          const prop = prelude.slice(0, colon).trim();
          const value = prelude.slice(colon + 1).trim().replace(/\s*!important$/i, '');
          items.push({ type: 'decl', prop: prop.startsWith('--') ? prop : prop.toLowerCase(), value });
        }
      }
    }
    if (c === '}') {
      if (nested) return { items, end: end + 1 };
      i = end + 1;
      continue;
    }
    i = end + 1;
  }
  return { items, end: i };
}

export function parseCss(text) {
  return parseBlock(String(text), 0, false).items;
}

// Every declaration with the selectors and media it sits under.
export function* declarations(items, ctx = { selectors: [], media: [] }) {
  for (const it of items) {
    if (it.type === 'decl') yield { ...it, selector: ctx.selectors.join(' '), media: ctx.media.join(' and ') };
    else if (it.type === 'rule') yield* declarations(it.items, { ...ctx, selectors: [...ctx.selectors, it.prelude] });
    else if (it.type === 'at' && it.items && it.name !== 'font-face' && it.name !== 'keyframes' && !it.name.endsWith('keyframes')) {
      const media = ['media', 'supports', 'container'].includes(it.name) ? [...ctx.media, it.prelude] : ctx.media;
      yield* declarations(it.items, { ...ctx, media });
    } else if (it.type === 'at' && it.items && /keyframes$/.test(it.name)) {
      // Keyframe declarations count towards colours, not towards anything selector-based.
      for (const k of it.items) if (k.type === 'rule') yield* declarations(k.items, { ...ctx, selectors: [`@keyframes ${it.prelude}`] });
    }
  }
}

export function* atRules(items, name) {
  for (const it of items) {
    if (it.type === 'at' && it.name === name) yield it;
    if (it.items) yield* atRules(it.items, name);
  }
}

// ---------------------------------------------------------------------------------------------
// Values

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

function rgbOut(r, g, b, a) {
  if (a <= 0) return null;
  if (a >= 0.999) return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.round(a * 1000) / 1000})`;
}

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const num = (s, scale = 1) => (String(s).endsWith('%') ? (parseFloat(s) / 100) * scale : parseFloat(s));

// As in the digest: lower-case #rrggbb, or rgba(r, g, b, a) when not opaque; null when transparent.
// Functions the digest resolves through the browser (oklch, lab, color()) are kept as written.
export function normaliseColor(v) {
  const s = String(v).trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return rgbOut(r, g, b, a);
  }
  m = s.match(/^(rgba?|hsla?)\(([^()]*)\)$/);
  if (m) {
    const parts = m[2].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.some((p) => p.startsWith('var'))) return null;
    const a = parts[3] !== undefined ? num(parts[3]) : 1;
    if (m[1].startsWith('rgb')) return rgbOut(num(parts[0], 255), num(parts[1], 255), num(parts[2], 255), a);
    const [r, g, b] = hslToRgb(parseFloat(parts[0]), num(parts[1]), num(parts[2]));
    return rgbOut(r, g, b, a);
  }
  if (/^(oklch|oklab|lab|lch|hwb|color)\(/.test(s)) return s.replace(/\s+/g, ' ');
  return null;
}

const COLOR_RE = /(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\([^()]*\)|#[0-9a-fA-F]{3,8}\b/g;
const TIME_RE = /^-?(?:\d+\.?\d*|\.\d+)m?s$/i;
const EASING_WORDS = new Set(['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end']);
const isEasing = (w) => EASING_WORDS.has(w.toLowerCase()) || /^(cubic-bezier|steps|linear)\(/i.test(w);

function msText(t) {
  const n = t.toLowerCase().endsWith('ms') ? parseFloat(t) : parseFloat(t) * 1000;
  return `${Math.round(n * 1000) / 1000}ms`;
}

// Splits on top-level commas: "transform 150ms cubic-bezier(.2,0,0,1), opacity 1s".
function splitTop(value, sep = ',') {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const c of value) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

// Durations and easings from transition and animation declarations, and from custom properties
// whose whole value is one time or one easing. In a shorthand the first time is the duration and
// the second the delay.
function motionValues(d, durations, easings) {
  const norm = (e) => e.replace(/\s+/g, '');
  if (d.prop.startsWith('--')) {
    const v = d.value.trim();
    if (TIME_RE.test(v)) tally(durations, msText(v));
    else if (isEasing(v) && splitTop(v, ' ').length === 1) tally(easings, norm(v));
    return;
  }
  const m = d.prop.match(/^(?:transition|animation)(-duration|-timing-function)?$/);
  if (!m) return;
  for (const item of splitTop(d.value)) {
    const words = splitTop(item, ' ');
    if (m[1] !== '-timing-function') {
      const t = words.find((w) => TIME_RE.test(w));
      if (t) tally(durations, msText(t));
    }
    if (m[1] !== '-duration') for (const w of words) if (isEasing(w)) tally(easings, norm(w));
  }
}

function firstFamily(value) {
  const first = splitTop(value)[0] || '';
  if (!first || /^var\(/i.test(first) || /^(inherit|initial|unset|revert)$/i.test(first)) return null;
  return first.replace(/^["']|["']$/g, '').trim() || null;
}

function tally(map, key) {
  if (key === null || key === undefined || key === '') return;
  map.set(key, (map.get(key) || 0) + 1);
}

const sortedCounts = (map, field) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
  .map(([k, count]) => ({ [field]: k, count }));

// Group custom property names by the longest dash-separated prefix that at least three of them
// share: longest prefixes claim their names first, so --acme-color-* is one group and a lone
// --acme-space-1 joins no group. A framework's own prefix is evidence of the framework instead.
export function varPrefixes(names) {
  const uniq = [...new Set(names)];
  const prefixesOf = (n) => {
    const parts = n.slice(2).split('-');
    const out = [];
    for (let i = 1; i < parts.length; i++) out.push(`--${parts.slice(0, i).join('-')}-`);
    return out;
  };
  const all = [...new Set(uniq.flatMap(prefixesOf))].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const taken = new Set();
  const frameworks = new Set();
  const prefixes = [];
  for (const prefix of all) {
    const list = uniq.filter((n) => !taken.has(n) && n.startsWith(prefix));
    if (list.length < 3) continue;
    for (const n of list) taken.add(n);
    const fw = Object.entries(FRAMEWORK_PREFIXES).find(([fp]) => prefix.startsWith(fp));
    if (fw) frameworks.add(fw[1]);
    else prefixes.push({ prefix, count: list.length, examples: list.slice(0, 3) });
  }
  for (const n of uniq) for (const [fp, fw] of Object.entries(FRAMEWORK_PREFIXES)) if (n.startsWith(fp)) frameworks.add(fw);
  prefixes.sort((a, b) => b.count - a.count || a.prefix.localeCompare(b.prefix));
  return { prefixes, frameworks: [...frameworks] };
}

const DARK_SELECTOR = /\.dark\b|\[data-(?:theme|mode|color-scheme)\s*=\s*["']?dark|\bdark-theme\b|\btheme-dark\b/i;
const DARK_MEDIA = /prefers-color-scheme\s*:\s*dark/i;

// A custom property with one value in a light context and another in a dark one.
function pairs(decls) {
  const byName = new Map();
  for (const d of decls) {
    if (!d.prop.startsWith('--')) continue;
    const dark = DARK_SELECTOR.test(d.selector) || DARK_MEDIA.test(d.media);
    const where = d.media ? `@media ${d.media} ${d.selector}`.trim() : d.selector;
    if (!byName.has(d.prop)) byName.set(d.prop, { light: null, dark: null });
    const e = byName.get(d.prop);
    if (dark && !e.dark) e.dark = { value: d.value, where };
    if (!dark && !e.light) e.light = { value: d.value, where };
  }
  const out = [];
  for (const [name, e] of byName) {
    if (e.light && e.dark && e.light.value !== e.dark.value) {
      out.push({ name, values: [e.light.value, e.dark.value], where: [e.light.where, e.dark.where] });
    }
  }
  return out;
}

function resolveUrl(u, base) {
  if (!base) return u;
  try {
    return new URL(u, base).href;
  } catch {
    return u;
  }
}

// sheets: [{url, text}]. digest: the measure digest or null.
export function summariseCss(sheets, { digest = null } = {}) {
  const families = new Map();
  const colors = new Map();
  const durations = new Map();
  const easings = new Map();
  const varNames = [];
  const allDecls = [];
  const fontFaces = [];
  const frameworks = new Set();
  const rendered = digest ? new Set((digest?.fonts?.faces || []).map((f) => String(f.family).toLowerCase())) : null;

  for (const sheet of sheets) {
    if (/\/\*!?\s*tailwindcss\b/i.test(sheet.text)) frameworks.add('tailwind');
    if (/\/\*!?\s*Bootstrap\b/.test(sheet.text)) frameworks.add('bootstrap');
    const items = parseCss(sheet.text);
    for (const ff of atRules(items, 'font-face')) {
      const get = (p) => (ff.items || []).find((d) => d.type === 'decl' && d.prop === p)?.value ?? null;
      const family = (get('font-family') || '').replace(/^["']|["']$/g, '').trim();
      if (!family) continue;
      const src = [...String(get('src') || '').matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map((m) => resolveUrl(m[2], sheet.url));
      fontFaces.push({
        family, weight: get('font-weight') || '400', style: get('font-style') || 'normal', src,
        rendered: rendered ? rendered.has(family.toLowerCase()) : null,
      });
    }
    for (const d of declarations(items)) {
      allDecls.push(d);
      if (d.prop.startsWith('--')) varNames.push(d.prop);
      if (d.prop === 'font-family') tally(families, firstFamily(d.value));
      for (const c of d.value.match(COLOR_RE) || []) tally(colors, normaliseColor(c));
      motionValues(d, durations, easings);
    }
  }
  const names = new Set(varNames);
  const grouped = varPrefixes(varNames);
  for (const f of grouped.frameworks) frameworks.add(f);
  if (['--background', '--foreground', '--radius', '--ring'].every((n) => names.has(n))) frameworks.add('shadcn');
  if (sheets.some((s) => /\.Mui[A-Z]\w*-root\b/.test(s.text))) frameworks.add('mui');
  if (sheets.some((s) => /\.chakra-[a-z]/.test(s.text))) frameworks.add('chakra');
  return {
    sheets: sheets.map((s) => ({ url: s.url, bytes: Buffer.byteLength(s.text) })),
    font_faces: fontFaces,
    families: sortedCounts(families, 'family'),
    colors: sortedCounts(colors, 'value'),
    vars: { count: varNames.length, prefixes: grouped.prefixes, paired: pairs(allDecls) },
    durations: sortedCounts(durations, 'value'),
    easings: sortedCounts(easings, 'value'),
    frameworks: [...frameworks].sort(),
  };
}

// styles.css as Y measure writes it: a /* source: <url> */ line before each sheet.
export function splitStyles(text) {
  const re = /^\/\* source: (.*?) \*\/\n/gm;
  const marks = [...String(text).matchAll(re)];
  if (!marks.length) return [{ url: null, text: String(text) }];
  return marks.map((m, i) => ({
    url: m[1].replace(/ \(inline\)$/, ''),
    text: String(text).slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined),
  }));
}

// ---------------------------------------------------------------------------------------------
// Fetching a page's stylesheets

async function fetchText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get('content-length'));
  if (len > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES / 1024 / 1024} MB`);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES / 1024 / 1024} MB`);
    chunks.push(chunk);
  }
  return { text: Buffer.concat(chunks).toString('utf8'), url: res.url || url };
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
}

const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

export async function sheetsFromUrl(pageUrl) {
  const warnings = [];
  let page;
  try {
    page = await fetchText(pageUrl);
  } catch (err) {
    throw new YoinkError(`could not read ${stripUrl(pageUrl)}: ${err.message}`, 1);
  }
  const html = page.text;
  const found = [];
  const re = /<link\b[^>]*>|<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  for (const m of html.matchAll(re)) {
    if (m[0].toLowerCase().startsWith('<link')) {
      const relAttr = (attr(m[0], 'rel') || '').toLowerCase().split(/\s+/);
      const href = attr(m[0], 'href');
      if (relAttr.includes('stylesheet') && href) found.push({ href: resolveUrl(decodeEntities(href), page.url) });
    } else {
      found.push({ url: page.url, text: m[1] });
    }
  }
  const sheets = [];
  const load = async (url) => {
    try {
      const r = await fetchText(url);
      return { url: r.url, text: r.text };
    } catch (err) {
      warnings.push(`could not read ${stripUrl(url)}: ${err.message}`);
      return null;
    }
  };
  for (const f of found) {
    const sheet = f.href ? await load(f.href) : { url: f.url, text: f.text };
    if (!sheet) continue;
    // @import, one level deep: the imported sheet goes before the one that imports it.
    for (const imp of atRules(parseCss(sheet.text), 'import')) {
      const m = imp.prelude.match(/^url\(\s*(["']?)(.*?)\1\s*\)|^(["'])(.*?)\3/);
      const href = m ? (m[2] ?? m[4]) : null;
      if (!href) continue;
      const child = await load(resolveUrl(href, sheet.url));
      if (child) sheets.push(child);
    }
    sheets.push(sheet);
  }
  return { sheets: sheets.map((s) => ({ ...s, url: stripUrl(s.url) })), warnings };
}

// ---------------------------------------------------------------------------------------------

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, { flags: { from: 'list', out: 'string', run: 'string', json: 'boolean' } });
  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  const P = runDir ? paths(runDir, loadTarget(runDir)) : null;
  const inputs = flags.from.length ? flags.from : P ? [path.join(P.measure, 'styles.css')] : [];
  if (!inputs.length) throw new YoinkError('no input: pass --from <styles.css | url>, or run inside a run folder', 2);

  const sheets = [];
  const warnings = [];
  let firstFile = null;
  for (const input of inputs) {
    if (/^https?:\/\//i.test(input)) {
      const r = await sheetsFromUrl(input);
      sheets.push(...r.sheets);
      warnings.push(...r.warnings);
    } else {
      const file = path.resolve(runDir && !flags.from.length ? runDir : ctx.cwd, input);
      if (!fs.existsSync(file)) {
        throw new YoinkError(`no ${runDir ? rel(runDir, file) : input}${flags.from.length ? '' : ': run Y measure first, or pass --from'}`, 2);
      }
      firstFile ??= file;
      sheets.push(...splitStyles(fs.readFileSync(file, 'utf8')));
    }
  }
  let out;
  if (flags.out) out = path.resolve(runDir || ctx.cwd, flags.out);
  else if (firstFile) out = path.join(path.dirname(firstFile), 'css.json');
  else if (P) out = path.join(P.measure, 'css.json');
  else throw new YoinkError('no run to write into: pass --out <file>', 2);

  const digestFile = path.join(path.dirname(out), 'digest.json');
  const digest = readJson(digestFile, null) ?? (P ? readJson(path.join(P.measure, 'digest.json'), null) : null);
  const summary = summariseCss(sheets, { digest });
  writeJson(out, summary);
  for (const w of warnings) note(`yoink: warning: ${w}`);
  const show = runDir ? rel(runDir, out) : out;
  const unrendered = summary.font_faces.filter((f) => f.rendered === false);
  emit(ctx, [
    `css: ${summary.sheets.length} sheets -> ${show}`,
    `  ${summary.font_faces.length} @font-face${unrendered.length ? ` (${unrendered.length} not rendered: ${[...new Set(unrendered.map((f) => f.family))].join(', ')})` : ''}; ${summary.families.length} families, ${summary.colors.length} colours, ${summary.durations.length} durations, ${summary.easings.length} easings`,
    `  ${summary.vars.count} custom properties; prefixes: ${summary.vars.prefixes.map((p) => `${p.prefix}* ${p.count}`).join(', ') || 'none'}; ${summary.vars.paired.length} light/dark pairs`,
    `  frameworks: ${summary.frameworks.join(', ') || 'none recognised'}`,
  ], { out: show, ...summary, warnings });
  return 0;
}
