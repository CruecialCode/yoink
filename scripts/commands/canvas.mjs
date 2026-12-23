import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, readJson, writeBytes, writeText } from '../lib/fsx.mjs';
import { findRun, paths as runPaths, readTarget, rel, skillDir } from '../lib/run.mjs';
import { emit, note } from '../lib/out.mjs';
import { findChrome, launchChrome, openPage } from '../lib/cdp.mjs';
import { cssVarName, tokensToCss, tokenValue } from './tokens.mjs';

export const usage = `Y canvas init | build | check [--run D] [--json]
init   copy the canvas into taste/canvas/ and generate the Palette, Fonts and Type scale pieces
       (refuses to overwrite an existing canvas)
build  re-inject the token variables and the header from taste/tokens.json and taste/rules.md,
       and regenerate those three pieces; authored pieces are never touched
check  the canvas checks Y check runs: required pieces, ids, placeholders, tokens, reduced
       motion, focus rules, remote files; with Chrome, a headless load and one shot per piece`;

export const KINDS = ['palette', 'fonts', 'type-scale', 'signature', 'element', 'motion', 'application'];
export const GENERATED = ['header', 'palette', 'fonts', 'type-scale'];
const GENERIC_FAMILY = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong|-apple-system|blinkmacsystemfont)$/i;
const SAMPLE = 'Sphinx of black quartz, judge my vow';

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- inputs ----------

export function parseRules(text) {
  const out = { feels: null, rules: [], swaps: null, avoid: null };
  if (!text) return out;
  let inRules = false;
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
    const m = line.match(/^(Feels|Rules|Swaps|Avoid)\s*:\s*(.*)$/i);
    if (m) {
      const key = m[1].toLowerCase();
      inRules = key === 'rules';
      if (key !== 'rules') out[key] = m[2].trim() || null;
      else if (m[2].trim()) out.rules.push(m[2].trim());
      continue;
    }
    if (inRules && /^[-*]\s+/.test(line)) out.rules.push(line.replace(/^[-*]\s+/, ''));
    else if (inRules && line !== '') inRules = false;
  }
  return out;
}

function px(v) {
  const m = String(v ?? '').trim().match(/^(-?\d*\.?\d+)(px|rem|em)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'rem' || m[2] === 'em' ? n * 16 : n;
}

const num = (v) => {
  const s = String(v ?? '').trim();
  return /^-?\d*\.?\d+px$/.test(s) ? s.slice(0, -2) : s;
};

function entries(tokens, group) {
  return isMap(tokens?.[group]) ? Object.entries(tokens[group]).filter(([, e]) => tokenValue(e) !== null && tokenValue(e) !== undefined) : [];
}

// The colour token that is the page ground: color.ground, else the first whose role says
// background, else the first colour.
export function groundToken(tokens) {
  const colors = entries(tokens, 'color');
  if (!colors.length) return null;
  const named = colors.find(([n]) => n === 'ground');
  if (named) return named[0];
  const byRole = colors.find(([, e]) => /background|ground/i.test(isMap(e) ? e.role || '' : ''));
  return (byRole || colors[0])[0];
}

const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, '');

// Each colour's share of the strip: the token's share, else the digest's ground shares and
// counts, else equal.
export function colorShares(colors, digest) {
  const explicit = colors.map((c) => (typeof c.share === 'number' && c.share > 0 ? c.share : null));
  if (explicit.every((s) => s !== null)) return normalise(explicit);
  const ground = new Map((digest?.color?.ground_shares || []).map((g) => [norm(g.value), Number(g.share) || 0]));
  const counts = new Map();
  for (const list of ['text', 'fill', 'border']) {
    for (const e of digest?.color?.[list] || []) counts.set(norm(e.value), (counts.get(norm(e.value)) || 0) + (Number(e.count) || 0));
  }
  if (!ground.size && !counts.size && explicit.every((s) => s === null)) return colors.map(() => 1 / colors.length);
  const w = colors.map((c, i) => explicit[i] ?? (ground.get(norm(c.value)) || null));
  const assigned = w.reduce((a, b) => a + (b || 0), 0);
  const rest = assigned > 0 ? Math.max(0, 1 - assigned) : 1;
  const open = colors.map((c, i) => (w[i] === null ? counts.get(norm(c.value)) || 0 : 0));
  const openTotal = open.reduce((a, b) => a + b, 0);
  const unassigned = w.filter((x) => x === null).length;
  const floor = 0.01;
  return normalise(w.map((x, i) => {
    if (x !== null) return x;
    if (openTotal > 0) return Math.max(floor, rest * (open[i] / openTotal));
    return Math.max(floor, rest / Math.max(1, unassigned));
  }));
}

function normalise(list) {
  const total = list.reduce((a, b) => a + b, 0) || 1;
  return list.map((x) => x / total);
}

// ---------- generated pieces ----------

const PIECE_BASE = `:host { display: block; background: var(--yoink-ground, var(--board-ground)); color: var(--board-ink); font: 12px/1.5 var(--board-ui); }
    p, ol, ul { margin: 0; padding: 0; }
    .mono { font-family: var(--board-mono); font-size: 11px; letter-spacing: 0.01em; }
    .soft { color: var(--board-soft); }`;

function piece({ id, kind, name, w, css, body }) {
  return `<section class="piece" id="${esc(id)}" data-kind="${esc(kind)}" data-name="${esc(name)}" data-w="${w}">
  <template shadowrootmode="open">
  <style>
    ${PIECE_BASE}
    ${css.trim()}
  </style>
${body}
  </template>
</section>`;
}

export function headerHtml({ name, rules }) {
  const out = ['<div class="board-title">', `<p class="board-name">${esc(name)}</p>`];
  if (rules.feels) out.push(`<p class="board-feels">${esc(rules.feels)}</p>`);
  else out.push('<p class="board-feels board-empty">taste/rules.md has no Feels line yet.</p>');
  if (rules.rules.length) {
    out.push('<ol class="board-rules">');
    for (const r of rules.rules) out.push(`<li>${esc(r)}</li>`);
    out.push('</ol>');
  }
  if (rules.swaps && !/^none$/i.test(rules.swaps)) out.push(`<p class="board-line"><b>Swaps</b><span>${esc(rules.swaps)}</span></p>`);
  if (rules.avoid) out.push(`<p class="board-line"><b>Avoid</b><span>${esc(rules.avoid)}</span></p>`);
  out.push('</div>');
  return out.join('\n');
}

export function paletteHtml(tokens, digest) {
  const colors = entries(tokens, 'color').map(([name, e]) => ({
    name, value: String(tokenValue(e)), role: isMap(e) ? e.role || '' : '', share: isMap(e) ? e.share : undefined,
  }));
  const shares = colorShares(colors, digest);
  const bands = colors.map((c, i) => `    <div class="band" style="flex-grow: ${(shares[i] * 1000).toFixed(1)}; background: var(${cssVarName('color', c.name)})" title="color.${esc(c.name)}"></div>`);
  const items = colors.map((c, i) => `    <li><span class="chip" style="background: var(${cssVarName('color', c.name)})"></span><span class="name">${esc(c.name)}</span><span class="mono soft hex">${esc(c.value)}</span><span class="mono soft share">${Math.round(shares[i] * 100)}%</span><span class="soft role">${esc(c.role)}</span></li>`);
  const css = `
    :host { padding: 32px; }
    .strip { display: flex; height: 184px; box-shadow: 0 0 0 1px var(--board-line); }
    .band { flex-basis: 0; min-width: 2px; }
    .legend { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 16px 28px; margin-top: 24px; }
    li { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; column-gap: 10px; align-items: baseline; }
    .chip { grid-column: 1; grid-row: 1; width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--board-line); align-self: center; }
    .name { grid-column: 2; grid-row: 1; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .share { grid-column: 3; grid-row: 1; text-align: right; font-variant-numeric: tabular-nums; }
    .hex, .role { grid-column: 2 / 4; }
    .empty { color: var(--board-soft); }`;
  const body = colors.length
    ? `  <div class="strip">\n${bands.join('\n')}\n  </div>\n  <ul class="legend">\n${items.join('\n')}\n  </ul>`
    : '  <p class="empty">taste/tokens.json has no colours yet.</p>';
  return piece({ id: 'palette', kind: 'palette', name: 'Palette', w: 960, css, body });
}

function familyName(stack) {
  for (const part of String(stack).split(',')) {
    const name = part.trim().replace(/^["']|["']$/g, '');
    if (name && !GENERIC_FAMILY.test(name)) return name;
  }
  return null;
}

// A face stands in for another (a token's swap or match, or the clone's font-<name> slot with a
// match): the licensing tree says to label it "match" wherever it is shown.
export function fontsHtml(tokens, digest, slots = []) {
  const matchedSlots = new Set((Array.isArray(slots) ? slots : []).filter((sl) => isMap(sl) && (sl.match || sl.swap)).map((sl) => String(sl.id)));
  const fonts = entries(tokens, 'font');
  const types = entries(tokens, 'type').map(([, e]) => tokenValue(e)).filter(isMap);
  const blocks = fonts.map(([name, e]) => {
    const stack = String(tokenValue(e));
    const face = familyName(stack);
    const linked = types.filter((v) => v.font === name || v.family === name || (face && String(v.family || v.font || '').includes(face)));
    const pool = linked.length ? linked : fonts.length === 1 ? types : [];
    const weights = new Set(pool.map((v) => String(v.weight ?? '')).filter((x) => /^\d+$/.test(x)));
    for (const f of digest?.fonts?.faces || []) {
      if (face && String(f.family).toLowerCase() === face.toLowerCase() && /^\d+$/.test(String(f.weight))) weights.add(String(f.weight));
    }
    if (!weights.size) weights.add('400');
    const family = `var(${cssVarName('font', name)})`;
    const role = isMap(e) && e.role ? ` <span class="soft">${esc(e.role)}</span>` : '';
    const swap = isMap(e) && e.swap ? `<p class="mono soft">swap: ${esc(e.swap)}</p>` : '';
    const matched = (isMap(e) && (e.swap || e.match)) || matchedSlots.has(`font-${name}`);
    const lines = [...weights].sort((a, b) => a - b).map((wt) => `      <li style="font-family: ${family}; font-weight: ${wt}"><span class="mono soft">${wt}</span>${SAMPLE}</li>`);
    return `  <div class="family"${face ? ` data-family="${esc(face)}"` : ''}>
    <p class="aa" style="font-family: ${family}">Aa</p>
    <div class="meta">
      <p class="name">font.${esc(name)}${role}</p>
      <p class="mono soft">${esc(stack)}${matched ? ' <span class="match">match</span>' : ''}</p>
      ${swap}
      <p class="status soft">${face ? '' : 'a system family'}</p>
    </div>
    <p class="glyphs" style="font-family: ${family}">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 &amp; ! ? ( ) / . , : ;</p>
    <ol class="weights">
${lines.join('\n')}
    </ol>
  </div>`;
  });
  const css = `
    :host { padding: 8px 32px; }
    .family { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 20px 40px; padding: 28px 0 32px; color: var(--board-ink); }
    .family + .family { border-top: 1px solid var(--board-line); }
    .aa { font-size: 112px; line-height: 1; letter-spacing: -0.02em; grid-row: span 2; color: var(--color-ink, var(--board-ink)); }
    .meta { display: grid; gap: 2px; align-content: start; }
    .name { font-weight: 500; }
    .match { font-family: var(--board-ui); font-size: 11px; color: var(--board-ink); border: 1px solid var(--board-line); border-radius: 3px; padding: 0 4px; margin-left: 6px; }
    [data-missing] .status { color: var(--board-ink); }
    [data-missing] .status::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 7px; border-radius: 50%; background: var(--board-faint); vertical-align: 1px; }
    .glyphs { grid-column: 2; font-size: 20px; line-height: 1.45; color: var(--color-ink, var(--board-ink)); overflow-wrap: anywhere; }
    .weights { grid-column: 1 / -1; list-style: none; display: grid; gap: 6px; font-size: 18px; color: var(--color-ink, var(--board-ink)); }
    .weights li { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .weights .mono { display: inline-block; width: 52px; font-weight: 400; }
    .empty { color: var(--board-soft); padding: 24px 0; }`;
  const body = blocks.length ? blocks.join('\n') : '  <p class="empty">taste/tokens.json has no fonts yet.</p>';
  return piece({ id: 'fonts', kind: 'fonts', name: 'Fonts', w: 960, css, body });
}

function sampleFor(v, digest) {
  if (typeof v.sample === 'string' && v.sample.trim()) return v.sample.trim();
  const size = px(v.size);
  const hit = (digest?.type || []).find((d) => d && d.size_px === size && String(d.weight) === String(v.weight) && typeof d.sample === 'string' && d.sample.trim());
  return hit ? hit.sample.trim().slice(0, 90) : SAMPLE;
}

export function typeScaleHtml(tokens, digest) {
  const fonts = entries(tokens, 'font');
  const defaultFont = (fonts.find(([n]) => n === 'sans') || fonts[0] || [null])[0];
  const rows = entries(tokens, 'type')
    .map(([name, e]) => ({ name, e, v: tokenValue(e) }))
    .filter((r) => isMap(r.v) || typeof r.v === 'string')
    .map((r) => ({ ...r, v: isMap(r.v) ? r.v : { size: r.v } }))
    .sort((a, b) => (px(b.v.size) ?? 0) - (px(a.v.size) ?? 0));
  const lines = rows.map(({ name, e, v }) => {
    const decl = [];
    const fontKey = [v.font, v.family].find((k) => typeof k === 'string' && isMap(tokens.font) && k in tokens.font) || defaultFont;
    if (fontKey) decl.push(`font-family: var(${cssVarName('font', fontKey)})`);
    const map = { size: 'font-size', line: 'line-height', weight: 'font-weight', tracking: 'letter-spacing' };
    for (const [k, prop] of Object.entries(map)) {
      if (k in v) decl.push(`${prop}: var(${cssVarName('type', name, isMap(tokenValue(e)) ? k : null)})`);
    }
    if (v.transform) decl.push(`text-transform: ${esc(v.transform)}`);
    const role = isMap(e) && e.role ? e.role : name;
    const label = [role, v.weight ?? '', `${num(v.size)}/${num(v.line ?? '')}`.replace(/\/$/, ''), v.tracking ?? ''].filter((x) => String(x) !== '').join(', ');
    return `  <div class="row">
    <p class="label"><span class="name">type.${esc(name)}</span><span class="mono soft">${esc(label)}</span></p>
    <p class="sample" style="${decl.join('; ')}">${esc(sampleFor(v, digest))}</p>
  </div>`;
  });
  const css = `
    :host { padding: 8px 32px 16px; }
    .row { display: grid; grid-template-columns: 248px minmax(0, 1fr); gap: 32px; align-items: baseline; padding: 20px 0; }
    .row + .row { border-top: 1px solid var(--board-line); }
    .label { display: grid; gap: 2px; }
    .name { font-weight: 500; }
    .sample { color: var(--color-ink, var(--board-ink)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .empty { color: var(--board-soft); padding: 24px 0; }`;
  const body = lines.length ? lines.join('\n') : '  <p class="empty">taste/tokens.json has no type styles yet.</p>';
  return piece({ id: 'type-scale', kind: 'type-scale', name: 'Type scale', w: 960, css, body });
}

// ---------- splicing ----------

const markerRe = (name) => new RegExp(`(<!-- yoink:generated ${name} -->)([\\s\\S]*?)(<!-- /yoink:generated ${name} -->)`);

export function replaceBetween(html, name, content) {
  const re = markerRe(name);
  if (!re.test(html)) return { html, found: false };
  return { html: html.replace(re, (all, open, inner, close) => `${open}\n${content}\n${close}`), found: true };
}

export function replaceTokenStyle(html, css) {
  const re = /(<style id="yoink-tokens"[^>]*>)([\s\S]*?)(<\/style>)/;
  if (!re.test(html)) return { html, found: false };
  const safe = String(css).replace(/<\/style/gi, '<\\/style');
  return { html: html.replace(re, (all, open, inner, close) => `${open}\n${safe.trimEnd()}\n${close}`), found: true };
}

function generatedParts(runDir) {
  const p = runPaths(runDir);
  let target = null;
  try {
    target = readTarget(runDir);
  } catch {
    target = null;
  }
  const tokens = readJson(p.tokens, null);
  if (!tokens) throw new YoinkError(`no ${rel(runDir, p.tokens)}: write the tokens first (Y tokens draft)`, 1);
  const rulesText = fs.existsSync(p.rules) ? fs.readFileSync(p.rules, 'utf8') : null;
  const digest = readJson(path.join(p.measure, 'digest.json'), null);
  const ground = groundToken(tokens);
  const tokenCss = `${tokensToCss(tokens).trimEnd()}\n:root { --yoink-ground: ${ground ? `var(${cssVarName('color', ground)})` : 'initial'}; }\n`;
  return {
    tokenCss,
    parts: {
      header: headerHtml({ name: target?.name || 'Untitled', rules: parseRules(rulesText) }),
      palette: paletteHtml(tokens, digest),
      fonts: fontsHtml(tokens, digest, readJson(path.join(runPaths(runDir, target || undefined).clone, 'assets', 'slots.json'), null)?.slots),
      'type-scale': typeScaleHtml(tokens, digest),
    },
    hasRules: rulesText !== null,
  };
}

export function buildCanvas(runDir, { init = false } = {}) {
  const dir = runPaths(runDir).canvas;
  const file = path.join(dir, 'index.html');
  const skill = skillDir();
  const warnings = [];
  if (init && fs.existsSync(file)) {
    throw new YoinkError(`${rel(runDir, file)} exists; Y canvas build refreshes it without touching authored pieces`, 1);
  }
  if (!init && !fs.existsSync(file)) throw new YoinkError(`no ${rel(runDir, file)}: run Y canvas init first`, 1);
  const { tokenCss, parts, hasRules } = generatedParts(runDir);
  if (!hasRules) warnings.push('taste/rules.md is missing: the header shows only the name');
  let html = init ? fs.readFileSync(path.join(skill, 'templates', 'canvas', 'index.html'), 'utf8') : fs.readFileSync(file, 'utf8');
  const style = replaceTokenStyle(html, tokenCss);
  if (!style.found) warnings.push('no <style id="yoink-tokens"> block: token variables not injected');
  html = style.html;
  for (const name of GENERATED) {
    const r = replaceBetween(html, name, parts[name]);
    if (!r.found) warnings.push(`no yoink:generated ${name} markers: ${name} not regenerated`);
    html = r.html;
  }
  ensureDir(dir);
  const written = writeText(file, html);
  const js = path.join(dir, 'canvas.js');
  if (!fs.existsSync(js)) writeText(js, fs.readFileSync(path.join(skill, 'templates', 'canvas', 'canvas.js'), 'utf8'));
  return { file, changed: written.changed, tokens_css: 'tokens.mjs', warnings };
}

// ---------- the check ----------

const blank = (s) => s.replace(/[^\n]/g, ' ');

function attrsOf(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  const inner = tag.replace(/^<[a-zA-Z0-9-]+/, '').replace(/\/?>$/, '');
  while ((m = re.exec(inner))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return attrs;
}

// Every <section class="piece">, with its body and whether it sits inside generated markers.
export function parsePieces(html) {
  const text = html.replace(/<!--[\s\S]*?-->/g, (c) => (/^<!-- \/?yoink:generated /.test(c) ? c : blank(c)));
  const regions = [];
  const reg = /<!-- yoink:generated ([a-z-]+) -->([\s\S]*?)<!-- \/yoink:generated \1 -->/g;
  let m;
  while ((m = reg.exec(text))) regions.push([m.index, m.index + m[0].length]);
  const pieces = [];
  const open = /<section\b[^>]*>/gi;
  while ((m = open.exec(text))) {
    const attrs = attrsOf(m[0]);
    if (!String(attrs.class || '').split(/\s+/).includes('piece')) continue;
    let depth = 1;
    const tagRe = /<\/?section\b[^>]*>/gi;
    tagRe.lastIndex = m.index + m[0].length;
    let t;
    let end = text.length;
    while ((t = tagRe.exec(text))) {
      depth += t[0][1] === '/' ? -1 : 1;
      if (depth === 0) {
        end = t.index + t[0].length;
        break;
      }
    }
    const body = text.slice(m.index + m[0].length, end);
    pieces.push({
      id: attrs.id ?? null,
      kind: attrs['data-kind'] ?? null,
      name: attrs['data-name'] ?? null,
      w: attrs['data-w'] ?? null,
      start: m.index,
      end,
      body,
      generated: regions.some(([a, b]) => m.index >= a && m.index < b),
      shadow: /<template\b[^>]*\bshadowroot(mode)?\s*=/i.test(body),
    });
    open.lastIndex = end;
  }
  return pieces;
}

// What a reader sees: text and attribute values, without markup, comments, styles or scripts.
function visibleText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, (tag) => ` ${Object.values(attrsOf(tag)).join(' ')} `);
}

const PLACEHOLDERS = [
  [/\bTODO\b/, 'TODO'], [/\bTBD\b/, 'TBD'], [/lorem\s+ipsum/i, 'lorem ipsum'], [/\bplaceholder\b/i, 'placeholder'],
];
const TOKEN_VAR = /var\(\s*--(?!board-|yoink-)[a-z0-9]/i;
const MOTION = /(^|[;{\s"'])(animation(?!-play-state)(-[a-z-]+)?|transition(-[a-z-]+)?)\s*:\s*(?!none\b)|\.animate\(/i;
const INTERACTIVE = /<(button|select|textarea|summary)\b|<a\b[^>]*\bhref\s*=|<input\b(?![^>]*type\s*=\s*["']?hidden)|\btabindex\s*=\s*["']?(?!-)\d|\bcontenteditable\b/i;
const FONT_FILE = /\.(woff2?|ttf|otf|eot)(\?|#|$)/i;
const FONT_HOST = /^(https?:)?\/\/fonts\.(googleapis|gstatic)\.com\//i;

export function staticChecks(html) {
  const errors = [];
  const warnings = [];
  const pieces = parsePieces(html);
  const count = (kind) => pieces.filter((p) => p.kind === kind).length;
  const noMotion = html.match(/<html\b[^>]*\bdata-no-motion\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const noMotionReason = noMotion ? (noMotion[1] ?? noMotion[2] ?? '').trim() : '';

  for (const kind of ['palette', 'fonts', 'type-scale']) if (!count(kind)) errors.push(`no ${kind} piece`);
  if (count('signature') !== 1) errors.push(`${count('signature')} signature pieces; exactly one is required`);
  if (count('element') < 2) errors.push(`${count('element')} element piece${count('element') === 1 ? '' : 's'}; at least two are required`);
  if (count('application') !== 1) errors.push(`${count('application')} application pieces; exactly one is required`);
  if (!count('motion') && !noMotionReason) {
    errors.push(noMotion ? 'data-no-motion on <html> needs a reason' : 'no motion piece (set data-no-motion="<reason>" on <html> when the product does not move)');
  }

  const seen = new Map();
  for (const p of pieces) {
    const label = p.id ? `piece "${p.id}"` : `the ${p.kind || 'untyped'} piece "${p.name || '?'}"`;
    if (!p.id) errors.push(`${label} has no id`);
    else if (seen.has(p.id)) errors.push(`duplicate piece id "${p.id}"`);
    if (p.id) seen.set(p.id, true);
    if (!p.kind) warnings.push(`${label} has no data-kind`);
    else if (!KINDS.includes(p.kind)) warnings.push(`${label} has an unknown kind "${p.kind}" (kinds: ${KINDS.join(', ')})`);
    if (!p.shadow) warnings.push(`${label} has no <template shadowrootmode="open">: its styles can leak`);
    if (!p.generated && !TOKEN_VAR.test(p.body)) errors.push(`${label} uses no token variable`);
    if (MOTION.test(p.body) && !/prefers-reduced-motion/i.test(p.body)) {
      errors.push(`${label} animates but has no prefers-reduced-motion rule`);
    }
    if (INTERACTIVE.test(p.body) && !/:focus-visible/.test(p.body)) {
      errors.push(`${label} has an interactive element but no :focus-visible rule`);
    }
  }

  const visible = visibleText(html);
  for (const [re, word] of PLACEHOLDERS) if (re.test(visible)) errors.push(`placeholder text: "${word}"`);
  if (html.includes('{{')) errors.push('placeholder text: "{{"');

  const remote = (url) => /^(https?:)?\/\//i.test(url);
  let m;
  const linkRe = /<link\b[^>]*>/gi;
  while ((m = linkRe.exec(html))) {
    const a = attrsOf(m[0]);
    if (/\bstylesheet\b/i.test(a.rel || '') && remote(a.href || '') && !FONT_HOST.test(a.href)) warnings.push(`remote stylesheet: ${a.href}`);
  }
  const srcRe = /<(script|img)\b[^>]*>/gi;
  while ((m = srcRe.exec(html))) {
    const a = attrsOf(m[0]);
    if (remote(a.src || '')) warnings.push(`remote ${m[1].toLowerCase() === 'img' ? 'image' : 'script'}: ${a.src}`);
  }
  const urlRe = /(@import\s+)?url\(\s*["']?([^"')\s]+)["']?\s*\)/gi;
  while ((m = urlRe.exec(html))) {
    const url = m[2];
    if (!remote(url) || FONT_FILE.test(url) || FONT_HOST.test(url)) continue;
    warnings.push(`remote ${m[1] ? 'stylesheet' : 'file'} in CSS: ${url}`);
  }
  const importRe = /@import\s+["']([^"']+)["']/gi;
  while ((m = importRe.exec(html))) if (remote(m[1]) && !FONT_HOST.test(m[1])) warnings.push(`remote stylesheet in CSS: ${m[1]}`);

  return { errors, warnings, pieces };
}

async function headless(runDir, file, pieces, errors, warnings, shots) {
  const chrome = findChrome();
  if (!chrome) {
    warnings.push('headless load not checked: no Chrome or Chromium found');
    return;
  }
  let browser;
  try {
    browser = await launchChrome({ chrome, headed: false });
  } catch (err) {
    warnings.push(`headless load not checked: Chrome did not start (${err.message.split('\n')[0]})`);
    return;
  }
  const problems = [];
  const url = pathToFileURL(file).href;
  let timer;
  try {
    const run = async () => {
      const page = await openPage(browser, { width: 1440, height: 1200, dpr: 1, url: 'about:blank' });
      // Events arrive as their params; accept a whole {method, params} message too.
      const params = (e) => (e && e.method && e.params ? e.params : e) || {};
      let onLoad = null;
      page.on('Page.loadEventFired', () => {
        if (onLoad) {
          const f = onLoad;
          onLoad = null;
          f();
        }
      });
      page.on('Runtime.exceptionThrown', (e) => {
        const d = params(e).exceptionDetails || {};
        problems.push(`uncaught exception: ${(d.exception && d.exception.description) || d.text || 'unknown'}`.split('\n')[0]);
      });
      page.on('Runtime.consoleAPICalled', (e) => {
        const p = params(e);
        if (p.type !== 'error' && p.type !== 'assert') return;
        problems.push(`console error: ${(p.args || []).map((a) => a.value ?? a.description ?? '').join(' ')}`.split('\n')[0]);
      });
      page.on('Log.entryAdded', (e) => {
        const entry = params(e).entry || {};
        if (entry.level === 'error') problems.push(`console error: ${entry.text}${entry.url ? ` (${entry.url})` : ''}`.split('\n')[0]);
      });
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Log.enable');
      const go = (target) => new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`timed out loading ${target}`)), 15000);
        onLoad = () => {
          clearTimeout(t);
          resolve();
        };
        page.send('Page.navigate', { url: target }).catch((err) => {
          clearTimeout(t);
          reject(err);
        });
      });
      const settle = () => page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))))', { awaitPromise: true });
      await go(url);
      await settle();
      // Pieces sit on the board at 1:1, exactly as ?piece=<id> shows them, so one load and a
      // clip per piece gives the same pixels as a load per piece, many times faster.
      const shotDir = path.join(path.dirname(file), 'shots');
      const ids = pieces.map((p) => p.id).filter(Boolean);
      const boxes = await page.evaluate(`(() => ${JSON.stringify(ids)}.map((id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; }))()`);
      for (const [i, id] of ids.entries()) {
        const p = { id };
        const box = boxes && boxes[i];
        if (!box || box.width < 1 || box.height < 1) {
          warnings.push(`piece "${p.id}" has no size on the board; no shot taken`);
          continue;
        }
        const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 1 } });
        const out = path.join(shotDir, `${p.id.replace(/[^A-Za-z0-9_-]+/g, '-')}.png`);
        writeBytes(out, Buffer.from(shot.data, 'base64'));
        shots.push(out);
      }
    };
    await Promise.race([
      run(),
      new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('the headless check took longer than 90 s')), 90000); }),
    ]);
  } catch (err) {
    warnings.push(`headless load incomplete: ${err.message.split('\n')[0]}`);
  } finally {
    clearTimeout(timer);
    try {
      await browser.close();
    } catch {
      /* already gone */
    }
  }
  for (const pr of [...new Set(problems)]) errors.push(pr);
}

export async function checkCanvas(runDir, { browser = true } = {}) {
  const file = path.join(runPaths(runDir).canvas, 'index.html');
  const shots = [];
  if (!fs.existsSync(file)) return { errors: [`${rel(runDir, file)} is missing`], warnings: [], shots };
  const html = fs.readFileSync(file, 'utf8');
  const { errors, warnings, pieces } = staticChecks(html);
  if (!fs.existsSync(path.join(path.dirname(file), 'canvas.js'))) errors.push(`${rel(runDir, path.join(path.dirname(file), 'canvas.js'))} is missing`);
  if (browser && process.env.YOINK_NO_BROWSER !== '1') await headless(runDir, file, pieces, errors, warnings, shots);
  else warnings.push('headless load not checked: browser disabled');
  return { errors, warnings, shots };
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean', 'no-browser': 'boolean' } });
  const sub = positionals[0];
  if (!['init', 'build', 'check'].includes(sub) || positionals.length !== 1) {
    throw new YoinkError('usage: Y canvas init | build | check [--run D]', 2);
  }
  const runDir = findRun(flags.run, ctx.cwd);
  if (sub === 'check') {
    const r = await checkCanvas(runDir, { browser: !flags['no-browser'] });
    const lines = [
      ...r.errors.map((e) => `error: ${e}`),
      ...r.warnings.map((w) => `warning: ${w}`),
      ...(r.shots.length ? [`shots: ${r.shots.map((s) => rel(runDir, s)).join(', ')}`] : []),
      r.errors.length ? `canvas: ${r.errors.length} error${r.errors.length === 1 ? '' : 's'}` : 'canvas: ok',
    ];
    emit(ctx, lines, { ok: r.errors.length === 0, ...r, shots: r.shots.map((s) => rel(runDir, s)) });
    return r.errors.length ? 1 : 0;
  }
  const r = buildCanvas(runDir, { init: sub === 'init' });
  if (!ctx.json) for (const w of r.warnings) note(`warning: ${w}`);
  const where = rel(runDir, r.file);
  const lines = [
    sub === 'init' ? `created ${where} with the palette, fonts and type-scale pieces` : `${r.changed ? 'rebuilt' : 'unchanged'} ${where}`,
    ...(sub === 'init' ? ['next: add the signature, element, motion and application pieces after <!-- yoink:pieces -->'] : []),
  ];
  emit(ctx, lines, { ...r, file: where });
  return 0;
}
