import { lintLuau } from '../lib/zgx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';

export const usage = `Y lint-layers <clone dir> [--public] [--json]
Checks a layered clone against rules L1 to L7 (references/layers.md): tokens only, copy from the
catalogue, assets through slots, seams tagged, no source names, no network outside adapters, no
missing catalogue keys. --public also fails unfilled proprietary slots and catalogue strings that
name the source. A line opts out with "yoink-allow: <reason>" on it or the line above.
Prints file:line rule message, a count per rule and the allow list; exit 1 on any error.`;

export const RULES = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'allow'];
export const MADE_BY = ['open', 'licensed', 'drawn', 'generated'];
export const DEFAULT_LAYERS = {
  tokens: 'tokens', components: 'components', copy: 'copy', assets: 'assets', behavior: 'behavior', screens: 'screens',
};
const CODE_EXT = new Set(['.css', '.js', '.jsx', '.ts', '.tsx', '.html']);
const L3_EXT = new Set([...CODE_EXT, '.mjs', '.cjs', '.lua', '.luau', '.rs', '.php']);
const TEXT_EXT = new Set([...L3_EXT, '.md', '.json', '.txt', '.yaml', '.yml', '.svg']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.history']);

// ---------- names (L5), shared with scaffold ----------

export function nameWords(name) {
  return String(name ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

function seqIndex(words, needle) {
  if (!needle.length) return -1;
  outer: for (let i = 0; i + needle.length <= words.length; i++) {
    for (let j = 0; j < needle.length; j++) if (words[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

// The forbidden entry (as given) that `name` contains as whole words, or null.
export function forbiddenIn(name, forbidden) {
  const words = nameWords(name);
  for (const f of forbidden || []) {
    if (seqIndex(words, nameWords(f)) !== -1) return f;
  }
  return null;
}

// ---------- seams (L4), shared with scaffold ----------

function cells(line) {
  const t = line.trim();
  if (!t.startsWith('|')) return null;
  return t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

// Rows of the first table under "## Seams": [{id, status, line, cells}].
export function parseSeams(text) {
  const lines = String(text).split('\n');
  const start = lines.findIndex((l) => /^##\s+Seams\b/i.test(l.trim()));
  if (start === -1) return [];
  let header = null;
  const rows = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s/.test(line.trim())) break;
    const c = cells(line);
    if (!c) {
      if (header && line.trim() !== '') break;
      continue;
    }
    if (!header) {
      header = c.map((h) => h.toLowerCase());
      continue;
    }
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    const at = (name, fallback) => {
      const k = header.indexOf(name);
      return k === -1 ? c[fallback] : c[k];
    };
    const id = (at('id', 0) || '').replace(/`/g, '').trim();
    if (!id) continue;
    rows.push({ id, status: (at('status', c.length - 1) || '').toLowerCase(), line: i + 1, cells: c });
  }
  return rows;
}

const SEAM_TAG = /YOINK-SEAM:([a-z0-9][a-z0-9_-]*)/g;

// ---------- text utilities ----------

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

const blank = (s) => s.replace(/[^\n]/g, ' ');

function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, blank);
}

function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, blank);
}

// A small JS lexer: blanks comments (keeping offsets) and lists string and template literals.
// Regex literals are not recognised; a quote inside one can confuse it, which is acceptable for
// a best-effort lint.
function lexJs(text) {
  let out = '';
  const strings = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === '/' && d === '/') {
      let j = text.indexOf('\n', i);
      if (j === -1) j = n;
      out += blank(text.slice(i, j));
      i = j;
    } else if (c === '/' && d === '*') {
      let j = text.indexOf('*/', i + 2);
      j = j === -1 ? n : j + 2;
      out += blank(text.slice(i, j));
      i = j;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      const end = Math.min(j + 1, n);
      strings.push({ quote: c, start: i, end, value: text.slice(i + 1, j) });
      out += text.slice(i, end);
      i = end;
    } else if (c === '`') {
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        if (depth === 0 && text[j] === '`') break;
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '$' && text[j + 1] === '{') { depth++; j += 2; continue; }
        if (depth > 0 && text[j] === '{') depth++;
        if (depth > 0 && text[j] === '}') depth--;
        j++;
      }
      const end = Math.min(j + 1, n);
      strings.push({ quote: '`', start: i, end, value: text.slice(i + 1, j) });
      out += text.slice(i, end);
      i = end;
    } else {
      out += c;
      i++;
    }
  }
  return { code: out, strings };
}

// Blank the inside of every t( … ) call so its key never counts as a user-facing string.
function maskT(code) {
  const re = /(^|[^A-Za-z0-9_$])t\(/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(code))) {
    const open = m.index + m[0].length;
    let depth = 1;
    let j = open;
    while (j < code.length && depth > 0) {
      if (code[j] === '(') depth++;
      else if (code[j] === ')') depth--;
      j++;
    }
    out += code.slice(last, open) + blank(code.slice(open, j - 1));
    last = j - 1;
    re.lastIndex = Math.max(j - 1, open);
  }
  return out + code.slice(last);
}

const hasLetters = (s) => /\p{L}/u.test(s);
function userFacing(s) {
  const t = String(s).replace(/&[a-z#0-9]+;/gi, ' ').trim();
  return t.length > 1 && hasLetters(t) && !t.includes('${');
}

// ---------- L1: CSS values ----------

const GLOBAL_KEYWORDS = new Set(['0', 'auto', 'inherit', 'initial', 'unset', 'revert', 'revert-layer',
  'currentcolor', 'transparent', 'none', 'normal']);
const BORDER_STYLES = new Set(['solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset', 'hidden']);
const COLOR_FUNCS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'device-cmyk']);
const EASING_FUNCS = new Set(['cubic-bezier', 'steps', 'linear']);
const MATH_FUNCS = new Set(['calc', 'min', 'max', 'clamp']);
const GRADIENTS = /^(repeating-)?(linear|radial|conic)-gradient$/;
const NAMED_COLORS = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
  'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue ' +
  'darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid ' +
  'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink ' +
  'deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold ' +
  'goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush ' +
  'lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey ' +
  'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime ' +
  'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
  'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin ' +
  'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise ' +
  'palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
  'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow ' +
  'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));

// Which properties L1 checks, and how to read their values.
export function cssCategory(prop) {
  const p = prop.toLowerCase();
  if (p.startsWith('--')) return null;
  if (p === 'background') return 'background';
  if (p === 'background-image') return 'background';
  if (/color$/.test(p) || p === 'fill' || p === 'stroke') return 'color';
  if (p === 'font-family') return 'family';
  if (p === 'font') return 'font';
  if (['font-size', 'line-height', 'letter-spacing', 'font-weight', 'word-spacing'].includes(p)) return 'type';
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/.test(p) || p === 'outline' || p === 'column-rule') return 'border';
  if (/^border(-[a-z]+)*-width$/.test(p) || p === 'outline-width' || p === 'column-rule-width') return 'length';
  if (/^border(-[a-z]+)*-radius$/.test(p)) return 'length';
  if (p === 'box-shadow' || p === 'text-shadow') return 'shadow';
  if (['transition', 'transition-duration', 'transition-timing-function', 'transition-delay',
    'animation', 'animation-duration', 'animation-timing-function', 'animation-delay'].includes(p)) return 'motion';
  if (['gap', 'row-gap', 'column-gap', 'grid-gap', 'grid-row-gap', 'grid-column-gap'].includes(p)) return 'length';
  if (/^(padding|margin)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/.test(p)) return 'length';
  return null;
}

// Split a value into top-level parts: functions (with raw args), strings and words.
function valueParts(value) {
  const parts = [];
  let i = 0;
  const s = value;
  while (i < s.length) {
    const c = s[i];
    if (/[\s,/]/.test(c)) { i++; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === '\\' ? 2 : 1;
      parts.push({ type: 'string', raw: s.slice(i, j + 1) });
      i = j + 1;
      continue;
    }
    if ('+*'.includes(c) || (c === '-' && /\s/.test(s[i + 1] || ' '))) { parts.push({ type: 'op', raw: c }); i++; continue; }
    let j = i;
    while (j < s.length && !/[\s,/()]/.test(s[j])) j++;
    if (s[j] === '(') {
      let depth = 1;
      let k = j + 1;
      while (k < s.length && depth > 0) {
        if (s[k] === '(') depth++;
        else if (s[k] === ')') depth--;
        k++;
      }
      parts.push({ type: 'func', name: s.slice(i, j).toLowerCase(), args: s.slice(j + 1, k - 1), raw: s.slice(i, k) });
      i = k;
      continue;
    }
    if (j === i) { i++; continue; }
    parts.push({ type: 'word', raw: s.slice(i, j) });
    i = j;
  }
  return parts;
}

function splitTopComma(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    else if (s[i] === ',' && depth === 0) return [s.slice(0, i), s.slice(i + 1)];
  }
  return [s, null];
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?([a-z%]*)$/i;

// The literals in a value that a token should hold. mode: the property category, or 'calc'
// inside calc(), 'colorish' inside gradients and color-mix().
function literalsIn(value, mode) {
  const bad = [];
  for (const part of valueParts(value.replace(/!important\s*$/i, ''))) {
    if (part.type === 'op') continue;
    if (part.type === 'string') {
      if (mode === 'family' || mode === 'font') bad.push({ raw: part.raw, what: 'a font name' });
      continue;
    }
    if (part.type === 'func') {
      const name = part.name;
      if (name === 'var') {
        const [, fallback] = splitTopComma(part.args);
        if (fallback !== null && fallback.trim() !== '') bad.push(...literalsIn(fallback, mode));
      } else if (MATH_FUNCS.has(name)) {
        bad.push(...literalsIn(part.args, 'calc'));
      } else if (COLOR_FUNCS.has(name)) {
        bad.push({ raw: part.raw, what: 'a literal colour' });
      } else if (EASING_FUNCS.has(name)) {
        bad.push({ raw: part.raw, what: 'a literal easing' });
      } else if (name === 'color-mix') {
        const [, rest] = splitTopComma(part.args);
        if (rest) bad.push(...literalsIn(rest, 'colorish'));
      } else if (GRADIENTS.test(name)) {
        bad.push(...literalsIn(part.args, 'colorish'));
      }
      continue;
    }
    const raw = part.raw;
    const low = raw.toLowerCase();
    if (raw.startsWith('#')) { bad.push({ raw, what: 'a literal colour' }); continue; }
    const num = raw.match(NUMBER);
    if (num) {
      const unit = num[3].toLowerCase();
      if (Number(num[1]) === 0 || unit === '%') continue;
      if (mode === 'colorish') continue;
      if (unit === '') {
        if (mode === 'calc' || mode === 'motion') continue;
        bad.push({ raw, what: 'a literal number' });
      } else if (unit === 'ms' || unit === 's') bad.push({ raw, what: 'a raw time' });
      else bad.push({ raw, what: 'a raw length' });
      continue;
    }
    if (GLOBAL_KEYWORDS.has(low)) continue;
    switch (mode) {
      case 'motion': case 'calc': break;
      case 'family': case 'font': bad.push({ raw, what: mode === 'family' ? 'a font name' : 'a literal font value' }); break;
      case 'border':
        if (BORDER_STYLES.has(low)) break;
        bad.push({ raw, what: ['thin', 'medium', 'thick'].includes(low) ? 'a raw length' : 'a literal colour' });
        break;
      case 'shadow': if (low !== 'inset') bad.push({ raw, what: 'a literal colour' }); break;
      case 'background': case 'colorish': if (NAMED_COLORS.has(low)) bad.push({ raw, what: 'a literal colour' }); break;
      case 'color': bad.push({ raw, what: 'a literal colour' }); break;
      default: bad.push({ raw, what: 'a literal value' });
    }
  }
  return bad;
}

export function checkDeclaration(prop, value) {
  const mode = cssCategory(prop);
  if (!mode) return [];
  return literalsIn(String(value), mode);
}

// In a stylesheet a value runs to ";" or "}" (or the line end); embedded in a JS string or an
// HTML attribute it also stops at a quote or a backtick.
const DECL_CSS = /(^|[;{\s])(-{0,2}[a-zA-Z][a-zA-Z-]*)\s*:\s*([^;{}]+?)\s*(?=;|}|$)/gm;
const DECL_EMBED = /(^|[;{\s"'])(-{0,2}[a-zA-Z][a-zA-Z-]*)\s*:\s*([^;{}<>"`]+?)\s*(?=;|}|"|`|$)/gm;

// Declarations in a CSS-ish text: [{prop, value, index}]. `offset` shifts indices.
function declarations(text, offset = 0, embedded = false) {
  const out = [];
  let m;
  const DECL = embedded ? DECL_EMBED : DECL_CSS;
  DECL.lastIndex = 0;
  while ((m = DECL.exec(text))) {
    const prop = m[2];
    if (!cssCategory(prop)) continue;
    // A selector such as "a:hover {" is not a declaration: the value is followed by "{".
    const after = text.slice(m.index + m[0].length).match(/^\s*(.)/);
    if (after && after[1] === '{') continue;
    out.push({ prop, value: m[3], index: offset + m.index + m[1].length });
  }
  return out;
}

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^ms-/, '-ms-');

// ---------- per-file checks ----------

function l1Css(text, offset, push) {
  for (const d of declarations(text, 0)) {
    for (const b of checkDeclaration(d.prop, d.value)) {
      push('L1', offset + d.index, `${d.prop}: ${b.raw} is ${b.what}; use a token variable`);
    }
  }
}

function l1Js(code, strings, push) {
  for (const s of strings) {
    if (!/:/.test(s.value)) continue;
    const value = s.value.replace(/\$\{[^}]*\}/g, (x) => 'var(--x)' + ' '.repeat(Math.max(0, x.length - 8)));
    for (const d of declarations(value, 0, true)) {
      for (const b of checkDeclaration(d.prop, d.value)) {
        push('L1', s.start + 1 + d.index, `${d.prop}: ${b.raw} is ${b.what}; use a token variable`);
      }
    }
  }
  const check = (prop, value, index) => {
    for (const b of checkDeclaration(kebab(prop), value)) {
      push('L1', index, `${kebab(prop)}: ${b.raw} is ${b.what}; use a token variable`);
    }
  };
  // Style objects: style={{ … }}, style: { … }, Object.assign(x.style, { … }).
  const objRe = /(?:style\s*=\s*\{\s*\{|style\s*:\s*\{|\.style\s*,\s*\{)([^{}]*)\}/g;
  let m;
  while ((m = objRe.exec(code))) {
    const body = m[1];
    const base = m.index + m[0].length - 1 - body.length;
    const prop = /(['"]?)([a-zA-Z-]+)\1\s*:\s*(?:(['"`])([^'"`]*)\3|(-?\d*\.?\d+))/g;
    let p;
    while ((p = prop.exec(body))) {
      const value = p[4] !== undefined ? p[4] : p[5];
      check(p[2], value, base + p.index);
    }
  }
  const assign = /\.style\.([a-zA-Z]+)\s*=(?!=)\s*(?:(['"`])([^'"`]*)\2|(-?\d*\.?\d+))/g;
  while ((m = assign.exec(code))) check(m[1], m[3] !== undefined ? m[3] : m[4], m.index);
  const setProp = /\.style\.setProperty\(\s*(['"])([a-z-]+)\1\s*,\s*(['"`])([^'"`]*)\3/g;
  while ((m = setProp.exec(code))) check(m[2], m[4], m.index);
}

const L2_ATTRS = 'aria-label|placeholder|title|alt|label';

function l2Attrs(code, push) {
  const re = new RegExp(`\\s(${L2_ATTRS})\\s*=\\s*(?:\\{\\s*)?(["'\`])([^"'\`]*)\\2`, 'g');
  let m;
  while ((m = re.exec(code))) {
    if (userFacing(m[3])) push('L2', m.index + 1, `${m[1]}="${m[3].trim().slice(0, 40)}" is a literal string; use t('key')`);
  }
}

function l2Js(code, strings, jsx, push) {
  const masked = maskT(code);
  let m;
  const assign = /\.(textContent|innerText|ariaLabel|placeholder|title|alt|label)\s*=(?!=)\s*(['"`])([^'"`]*)\2/g;
  while ((m = assign.exec(masked))) {
    if (userFacing(m[3])) push('L2', m.index, `${m[1]} is set to the literal "${m[3].trim().slice(0, 40)}"; use t('key')`);
  }
  const setAttr = new RegExp(`setAttribute\\(\\s*(['"])(${L2_ATTRS})\\1\\s*,\\s*(['"\`])([^'"\`]*)\\3`, 'g');
  while ((m = setAttr.exec(masked))) {
    if (userFacing(m[4])) push('L2', m.index, `${m[2]} is set to the literal "${m[4].trim().slice(0, 40)}"; use t('key')`);
  }
  const objKey = new RegExp(`(?:^|[{,\\s])(['"]?)(${L2_ATTRS}|ariaLabel)\\1\\s*:\\s*(['"\`])([^'"\`]*)\\3`, 'gm');
  while ((m = objKey.exec(masked))) {
    if (userFacing(m[4])) push('L2', m.index, `${m[2]}: "${m[4].trim().slice(0, 40)}" is a literal string; use t('key')`);
  }
  l2Attrs(masked, push);
  if (jsx) {
    const text = />([^<>{}]+)<\/?[A-Za-z]/g;
    while ((m = text.exec(masked))) {
      if (userFacing(m[1]) && !/[=;()]/.test(m[1])) push('L2', m.index + 1, `JSX text "${m[1].trim().slice(0, 40)}" is a literal string; use {t('key')}`);
    }
  }
  for (const s of strings) {
    if (s.quote !== '`' || !/<[a-zA-Z]/.test(s.value)) continue;
    const re = />([^<>]+)</g;
    const value = maskT(s.value).replace(/\$\{[^}]*\}/g, blank);
    while ((m = re.exec(value))) {
      if (userFacing(m[1])) push('L2', s.start + 1 + m.index + 1, `text "${m[1].trim().slice(0, 40)}" in markup is a literal string; use t('key')`);
    }
  }
}

function l2Html(html, push) {
  l2Attrs(html, push);
  const re = />([^<>]+)</g;
  let m;
  while ((m = re.exec(html))) {
    if (userFacing(m[1])) push('L2', m.index + 1, `text "${m[1].trim().slice(0, 40)}" is a literal string; use t('key')`);
  }
}

function l6(code, push) {
  const re = /(^|[^.\w$]|(?:window|globalThis|self)\.)(fetch\s*\(|new\s+XMLHttpRequest\b|new\s+WebSocket\b|new\s+EventSource\b|navigator\.sendBeacon\b)/g;
  let m;
  while ((m = re.exec(code))) {
    const what = m[2].replace(/\s+/g, ' ').replace(/ ?\($/, '');
    push('L6', m.index + m[1].length, `${what} called outside behavior/adapters; put it behind an adapter`);
  }
}

function l7(code, catalog, push) {
  const re = /(^|[^A-Za-z0-9_$])t\(\s*(['"`])([^'"`$]+)\2\s*[,)]/g;
  let m;
  while ((m = re.exec(code))) {
    if (!catalog || !Object.prototype.hasOwnProperty.call(catalog, m[3])) {
      push('L7', m.index + m[1].length, `t('${m[3]}'): the key is not in copy/catalog.json`);
    }
  }
}

// ---------- the walk ----------

function walkFiles(dir, base, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (SKIP_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(abs, base, out);
    else if (e.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

function allowsIn(text) {
  const map = new Map();
  text.split('\n').forEach((line, i) => {
    const m = line.match(/yoink-allow:(.*)$/);
    if (!m) return;
    const reason = m[1].replace(/\*\/\s*\}?\s*$|-->\s*$|\}\s*$/, '').trim();
    map.set(i + 1, reason);
  });
  return map;
}

function under(rel, dir) {
  const d = dir.replace(/\/+$/, '');
  return rel === d || rel.startsWith(`${d}/`);
}

export async function lintLayers(cloneDir, { publicUse = false } = {}) {
  const root = path.resolve(cloneDir);
  const configPath = path.join(root, 'yoink.clone.json');
  if (!fs.existsSync(configPath)) throw new YoinkError(`not a layered clone: no yoink.clone.json in ${cloneDir}`, 2);
  const config = readJson(configPath);
  const layers = { ...DEFAULT_LAYERS, ...(config.layers || {}) };
  const forbidden = (config.names_forbidden || []).map(String);

  const errors = [];
  const allows = [];
  const files = walkFiles(root, root);
  const texts = new Map();
  const read = (rel) => {
    if (!texts.has(rel)) texts.set(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
    return texts.get(rel);
  };
  const allowCache = new Map();
  const allowFor = (rel) => {
    if (!allowCache.has(rel)) allowCache.set(rel, allowsIn(read(rel)));
    return allowCache.get(rel);
  };
  const nativeUI = (rel) => config.stack === 'zgx' && /\.luau?$/.test(rel);
  const allowable = (rel) => files.includes(rel) && (nativeUI(rel) || CODE_EXT.has(path.extname(rel)) || /\.(md|mjs|cjs)$/.test(rel));
  const add = (rule, file, line, message) => {
    if (allowable(file)) {
      const a = allowFor(file);
      const reason = a.get(line) || a.get(line - 1);
      if (reason) return;
    }
    errors.push({ rule, file, line, message });
  };

  const catalogPath = path.join(root, layers.copy, 'catalog.json');
  const catalog = readJson(catalogPath, null);
  const catalogRel = `${layers.copy}/catalog.json`;
  if (catalog === null) add('L7', catalogRel, 0, 'copy/catalog.json is missing');

  const scanned = files.filter((rel) => {
    if (nativeUI(rel)) return under(rel, layers.components) || under(rel, layers.screens);
    if (!CODE_EXT.has(path.extname(rel))) return false;
    if (under(rel, layers.components) || under(rel, layers.screens)) return true;
    return under(rel, 'src') && !under(rel, 'src/lib');
  });

  if (config.stack === 'zgx' && !scanned.some((rel) => nativeUI(rel) && under(rel, layers.screens) && read(rel).trim())) {
    add('L1', layers.screens, 0, 'no native screen module to inspect');
  }
  for (const rel of scanned) {
    const raw = read(rel);
    const at = lineIndex(raw);
    const push = (rule, index, message) => add(rule, rel, at(index), message);
    const ext = path.extname(rel);
    if (nativeUI(rel)) {
      l7(lintLuau(raw, push), catalog, push);
    } else if (ext === '.css') {
      l1Css(stripCssComments(raw), 0, push);
    } else if (ext === '.html') {
      let html = stripHtmlComments(raw);
      html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (all, open, body, close, idx) => {
        l1Css(stripCssComments(body), idx + open.length, push);
        return open + blank(body) + close;
      });
      html = html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close, idx) => {
        const { code, strings } = lexJs(body);
        const shift = idx + open.length;
        const sub = (rule, i, msg) => push(rule, shift + i, msg);
        l1Js(code, strings.map((s) => ({ ...s })), sub);
        l6(code, sub);
        l7(code, catalog, sub);
        return open + blank(body) + close;
      });
      const styleAttr = /\sstyle\s*=\s*(["'])([^"']*)\1/g;
      let m;
      while ((m = styleAttr.exec(html))) {
        const start = m.index + m[0].indexOf(m[2]);
        for (const part of m[2].split(';')) {
          const c = part.indexOf(':');
          if (c === -1) continue;
          const prop = part.slice(0, c).trim();
          for (const b of checkDeclaration(prop, part.slice(c + 1).trim())) {
            push('L1', start, `${prop}: ${b.raw} is ${b.what}; use a token variable`);
          }
        }
      }
      l2Html(html, push);
    } else {
      const { code, strings } = lexJs(raw);
      l1Js(code, strings, push);
      l2Js(code, strings, ext === '.jsx' || ext === '.tsx', push);
      l6(code, push);
      l7(code, catalog, push);
    }
  }

  // L3: direct paths into the asset layer from anywhere but the asset layer and its helper.
  const assetsDir = layers.assets.replace(/\/+$/, '');
  for (const rel of files) {
    if (!L3_EXT.has(path.extname(rel))) continue;
    if (under(rel, assetsDir) || /^src\/lib\/asset\.[a-z]+$/.test(rel)) continue;
    const raw = read(rel);
    const at = lineIndex(raw);
    const re = new RegExp(`${assetsDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(reference|ours)/`, 'g');
    let m;
    while ((m = re.exec(raw))) {
      add('L3', rel, at(m.index), `direct path into ${assetsDir}/${m[1]}/; ask for the slot with asset('<id>')`);
    }
  }

  // L4: seams.
  const seamsPath = path.join(root, 'seams.md');
  const seamsText = fs.existsSync(seamsPath) ? fs.readFileSync(seamsPath, 'utf8') : null;
  const rows = seamsText === null ? [] : parseSeams(seamsText);
  if (seamsText === null) add('L4', 'seams.md', 0, 'seams.md is missing');
  const tagged = new Set();
  for (const rel of files) {
    if (rel === 'seams.md' || under(rel, `${assetsDir}/reference`)) continue;
    if (!TEXT_EXT.has(path.extname(rel))) continue;
    const raw = read(rel);
    if (!raw.includes('YOINK-SEAM:')) continue;
    const at = lineIndex(raw);
    let m;
    SEAM_TAG.lastIndex = 0;
    while ((m = SEAM_TAG.exec(raw))) {
      tagged.add(m[1]);
      if (seamsText !== null && !rows.some((r) => r.id === m[1])) {
        add('L4', rel, at(m.index), `YOINK-SEAM:${m[1]} has no row in seams.md`);
      }
    }
  }
  for (const r of rows) {
    if (r.status === 'applied' && !tagged.has(r.id)) {
      add('L4', 'seams.md', r.line, `seam "${r.id}" is applied but no code carries YOINK-SEAM:${r.id}`);
    }
  }

  // L5: names.
  const nameCheck = (name, what, file, line) => {
    const hit = forbiddenIn(name, forbidden);
    if (hit) add('L5', file, line, `${what} "${name}" contains the source's name "${hit}"`);
  };
  const lineOfKey = (rel, key) => {
    if (!files.includes(rel)) return 0;
    const i = read(rel).split('\n').findIndex((l) => l.includes(JSON.stringify(key) + ':') || l.includes(JSON.stringify(key) + ' :'));
    return i + 1;
  };
  const tokensRel = `${layers.tokens}/tokens.json`;
  const tokens = readJson(path.join(root, tokensRel), null);
  if (tokens && typeof tokens === 'object') {
    for (const [group, entries] of Object.entries(tokens)) {
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
      for (const name of Object.keys(entries)) nameCheck(name, `token ${group}.${name}`, tokensRel, lineOfKey(tokensRel, name));
    }
  }
  const compDir = layers.components.replace(/\/+$/, '');
  const seenComp = new Set();
  for (const rel of files) {
    if (!under(rel, compDir)) continue;
    const parts = rel.slice(compDir.length + 1).split('/');
    for (let i = 0; i < parts.length; i++) {
      const isFile = i === parts.length - 1;
      const name = isFile ? parts[i].replace(/\.[^.]+$/, '') : parts[i];
      const key = parts.slice(0, i + 1).join('/');
      if (seenComp.has(key)) continue;
      seenComp.add(key);
      nameCheck(name, isFile ? 'component file' : 'component', `${compDir}/${key}`, 0);
    }
  }
  if (catalog && typeof catalog === 'object') {
    for (const key of Object.keys(catalog)) nameCheck(key, 'catalogue key', catalogRel, lineOfKey(catalogRel, key));
  }
  const slotsRel = `${assetsDir}/slots.json`;
  const slots = readJson(path.join(root, slotsRel), null);
  const slotList = Array.isArray(slots?.slots) ? slots.slots : [];
  for (const s of slotList) {
    if (s && s.id) nameCheck(String(s.id), 'slot', slotsRel, lineOfSlot(read(slotsRel), s.id));
  }

  // L3, provenance: a filled slot says where its file came from, and a generated one has its
  // prompt on record.
  const promptsRel = `${assetsDir}/prompts.json`;
  let prompts;
  for (const s of slotList) {
    if (!s || s.ours === null || s.ours === undefined || s.ours === '') continue;
    const line = lineOfSlot(read(slotsRel), s.id);
    const kind = s.made_by && typeof s.made_by === 'object' ? s.made_by.kind : null;
    if (!kind) {
      add('L3', slotsRel, line, `slot "${s.id}" has a file of ours and no made_by: say whether it is open, licensed, drawn or generated`);
      continue;
    }
    if (!MADE_BY.includes(kind)) {
      add('L3', slotsRel, line, `slot "${s.id}": made_by.kind "${kind}" is not one of ${MADE_BY.join(', ')}`);
      continue;
    }
    if (kind !== 'generated') continue;
    if (prompts === undefined) prompts = readJson(path.join(root, promptsRel), null);
    const ref = s.made_by.ref ?? s.id;
    const entry = prompts && typeof prompts === 'object' ? prompts[ref] : null;
    const missing = ['model', 'prompt', 'date'].filter((k) => !entry || typeof entry[k] !== 'string' || !entry[k].trim());
    if (missing.length) {
      add('L3', slotsRel, line, `slot "${s.id}" is generated and ${promptsRel} ${entry ? `entry "${ref}" lacks ${missing.join(', ')}` : `has no entry "${ref}"`}`);
    }
  }

  if (publicUse) {
    for (const s of slotList) {
      if (!s) continue;
      const lic = String(s.license ?? 'unknown');
      // A system face is referenced by name and never shipped; every other licence but an open one
      // (commercial, unknown) needs a file of ours.
      if (!lic.startsWith('open:') && lic !== 'system' && (s.ours === null || s.ours === undefined || s.ours === '')) {
        add('L3', slotsRel, lineOfSlot(read(slotsRel), s.id), `public use: slot "${s.id}" is ${lic} and has no file of ours`);
      }
    }
    if (catalog && typeof catalog === 'object') {
      for (const [key, text] of Object.entries(catalog)) {
        const hit = forbiddenIn(text, forbidden);
        if (hit) add('L5', catalogRel, lineOfKey(catalogRel, key), `public use: the string for "${key}" names the source ("${hit}")`);
      }
    }
  }

  // Every allow comment is listed; one without a reason is an error of its own.
  for (const rel of files) {
    if (!allowable(rel)) continue;
    for (const [line, reason] of allowFor(rel)) {
      if (!/\p{L}/u.test(reason)) errors.push({ rule: 'allow', file: rel, line, message: 'yoink-allow needs a reason after the colon' });
      else allows.push({ file: rel, line, reason });
    }
  }

  errors.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  return { errors, allows };
}

function lineOfSlot(text, id) {
  const i = String(text).split('\n').findIndex((l) => l.includes(`"id": ${JSON.stringify(id)}`) || l.includes(`"id":${JSON.stringify(id)}`));
  return i + 1;
}

export function countByRule(errors) {
  const counts = {};
  for (const e of errors) counts[e.rule] = (counts[e.rule] || 0) + 1;
  return counts;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { public: 'boolean', json: 'boolean' } });
  if (positionals.length !== 1) throw new YoinkError('usage: Y lint-layers <clone dir> [--public]', 2);
  const dir = path.resolve(ctx.cwd, positionals[0]);
  const result = await lintLayers(dir, { publicUse: flags.public });
  const counts = countByRule(result.errors);
  const lines = result.errors.map((e) => `${e.file}:${e.line} ${e.rule} ${e.message}`);
  if (result.errors.length) {
    lines.push(`by rule: ${RULES.filter((r) => counts[r]).map((r) => `${r} ${counts[r]}`).join(', ')}`);
  }
  if (result.allows.length) {
    lines.push(`allowed (${result.allows.length}):`);
    for (const a of result.allows) lines.push(`  ${a.file}:${a.line} ${a.reason}`);
  }
  lines.push(result.errors.length
    ? `lint-layers: ${result.errors.length} error${result.errors.length === 1 ? '' : 's'} in ${positionals[0]}`
    : `lint-layers: clean (${positionals[0]})`);
  emit(ctx, lines, { ok: result.errors.length === 0, errors: result.errors, allows: result.allows, counts, public: flags.public });
  return result.errors.length ? 1 : 0;
}
