import { nativeTables } from '../lib/zgx.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, readJson, writeText } from '../lib/fsx.mjs';
import { findRun, forbiddenNames, paths as runPaths, readTarget, skillDir } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { DEFAULT_LAYERS, forbiddenIn, nameWords, parseSeams } from './lint-layers.mjs';
import { cssVarName, tokensToCss, tokenValue } from './tokens.mjs';

export const usage = `Y scaffold <dir> [--stack web|react|zgx] [--force] [--run D] [--json]
Writes a layered clone (tokens, components, copy, assets, behavior, screens, seams.md) into <dir>,
seeded from the run when its files exist (taste/tokens.json, screens/copy.json,
taste/measure/assets.json, screens/flows.md, seams.md or target.yaml intent) and from small
neutral defaults when they do not. Refuses a non-empty <dir>; --force writes only missing files.
The run: --run, else $YOINK_RUN, else the current folder, else the parent of <dir>.
Prints the clone.stack, clone.url and clone.start values to put in target.yaml.`;

export const STACKS = ['web', 'react', 'zgx'];

const t = (value, role) => ({ value, role, how: 'default', evidence: null });

export const DEFAULT_TOKENS = {
  color: {
    ground: t('#fafafa', 'page background'),
    surface: t('#ffffff', 'raised surface'),
    ink: t('#1c1c1c', 'primary text'),
    'ink-soft': t('#6b6b6b', 'secondary text'),
    line: t('#e4e4e4', 'hairlines and input borders'),
    accent: t('#2b59c3', 'the one action colour'),
  },
  font: {
    sans: { ...t('system-ui, -apple-system, "Segoe UI", sans-serif', 'interface'), swap: null },
    mono: { ...t('ui-monospace, Menlo, monospace', 'code and figures'), swap: null },
  },
  type: {
    display: t({ size: '32px', line: '40px', weight: 600, tracking: '-0.02em' }, 'page title'),
    title: t({ size: '20px', line: '28px', weight: 600, tracking: '-0.01em' }, 'section title'),
    body: t({ size: '15px', line: '22px', weight: 400, tracking: '0' }, 'body text'),
    small: t({ size: '13px', line: '18px', weight: 400, tracking: '0' }, 'captions and labels'),
  },
  radius: { control: t('6px', 'buttons and inputs'), card: t('10px', 'cards and panels') },
  space: {
    1: t('4px', 'hairline gaps'), 2: t('8px', 'inside controls'), 3: t('12px', 'between related items'),
    4: t('16px', 'control padding'), 6: t('24px', 'between groups'), 8: t('32px', 'section padding'),
    12: t('48px', 'page padding'),
  },
  border: { hairline: t('1px solid #e4e4e4', 'inputs and dividers') },
  shadow: { raised: t('0 1px 2px rgba(0, 0, 0, 0.06)', 'raised surfaces') },
  motion: {
    hover: t({ duration: '120ms', easing: 'ease' }, 'hover feedback'),
    press: t({ duration: '80ms', easing: 'ease-out' }, 'press feedback'),
    enter: t({ duration: '200ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }, 'things arriving'),
  },
  sound: {},
};

const EXAMPLE_COPY = {
  'example.title': 'A layered clone',
  'example.body': 'Tokens, components, copy, assets, behaviour and screens, each in its own layer.',
  'example.action': 'Continue',
  'example.disabled': 'Not yet',
};

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------- picking tokens for the example ----------

function px(v) {
  const m = String(v ?? '').trim().match(/^(-?\d*\.?\d+)(px|rem|em)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === 'rem' || m[2] === 'em' ? n * 16 : n;
}

function pick(tokens, group, prefer) {
  const g = isMap(tokens?.[group]) ? tokens[group] : {};
  for (const name of prefer) if (name in g && tokenValue(g[name]) !== null) return name;
  return Object.keys(g)[0] ?? null;
}

function scalarVar(tokens, group, name) {
  if (!name) return null;
  const v = tokenValue(tokens[group][name]);
  return isMap(v) ? null : `var(${cssVarName(group, name)})`;
}

function nearestSpace(tokens, target) {
  const g = isMap(tokens?.space) ? tokens.space : {};
  let best = null;
  for (const [name, entry] of Object.entries(g)) {
    const n = px(tokenValue(entry));
    if (n === null) continue;
    if (!best || Math.abs(n - target) < Math.abs(best.n - target)) best = { name, n };
  }
  return best ? `var(${cssVarName('space', best.name)})` : null;
}

function typeDecls(tokens, name) {
  if (!name) return [];
  const v = tokenValue(tokens.type[name]);
  if (!isMap(v)) return [`font-size: var(${cssVarName('type', name)});`];
  const map = { size: 'font-size', line: 'line-height', weight: 'font-weight', tracking: 'letter-spacing' };
  return Object.entries(map).filter(([k]) => k in v).map(([k, prop]) => `${prop}: var(${cssVarName('type', name, k)});`);
}

function motionParts(tokens, name) {
  if (!name) return null;
  const v = tokenValue(tokens.motion[name]);
  if (isMap(v)) {
    const parts = [];
    if ('duration' in v) parts.push(`var(${cssVarName('motion', name, 'duration')})`);
    if ('easing' in v) parts.push(`var(${cssVarName('motion', name, 'easing')})`);
    return parts.length ? parts.join(' ') : null;
  }
  return `var(${cssVarName('motion', name)})`;
}

// CSS for the example component, screen and page base, built only from the tokens that exist.
export function exampleCss(tokens) {
  const color = (prefer) => {
    const name = pick(tokens, 'color', prefer);
    return name ? scalarVar(tokens, 'color', name) : null;
  };
  const ground = color(['ground', 'background', 'bg', 'surface']);
  const ink = color(['ink', 'text', 'fg', 'foreground']);
  const accentName = pick(tokens, 'color', ['accent', 'action', 'primary', 'ink']);
  const action = accentName ? scalarVar(tokens, 'color', accentName) : ink;
  const fontName = pick(tokens, 'font', ['sans', 'interface', 'ui', 'body', 'text']);
  const font = fontName ? scalarVar(tokens, 'font', fontName) : null;
  const bodyType = pick(tokens, 'type', ['body', 'text', 'base', 'default']);
  const displayType = pick(tokens, 'type', ['display', 'title', 'heading', 'h1', 'hero']);
  const radius = scalarVar(tokens, 'radius', pick(tokens, 'radius', ['control', 'button', 'input', 'sm', 'small']));
  const border = scalarVar(tokens, 'border', pick(tokens, 'border', ['focus', 'hairline', 'line', 'default']));
  const hover = motionParts(tokens, pick(tokens, 'motion', ['hover', 'press', 'enter']));
  const press = motionParts(tokens, pick(tokens, 'motion', ['press', 'hover', 'enter']));
  const s1 = nearestSpace(tokens, 4);
  const s2 = nearestSpace(tokens, 8);
  const s3 = nearestSpace(tokens, 16);
  const s4 = nearestSpace(tokens, 24);
  const s5 = nearestSpace(tokens, 48);
  const decl = (prop, value) => (value ? `  ${prop}: ${value};` : null);
  const block = (selector, lines) => `${selector} {\n${lines.filter(Boolean).join('\n')}\n}`;

  const base = [
    '/* Page defaults, from token variables only. */',
    block('*, *::before, *::after', ['  box-sizing: border-box;']),
    block('body', [
      '  margin: 0;', decl('background', ground), decl('color', ink), decl('font-family', font),
      ...typeDecls(tokens, bodyType).map((d) => `  ${d}`), '  -webkit-font-smoothing: antialiased;',
    ]),
    block('h1', ['  margin: 0;', ...typeDecls(tokens, displayType).map((d) => `  ${d}`)]),
    block('p', ['  margin: 0;']),
  ].join('\n\n') + '\n';

  const transitions = [hover && `opacity ${hover}`, press && `transform ${press}`].filter(Boolean).join(', ');
  const button = [
    '/* button: every state from token variables only. */',
    block('.button', [
      '  appearance: none;', '  cursor: pointer;', '  border: 0;', decl('margin', '0'),
      decl('padding', s2 && s3 ? `${s2} ${s3}` : s2 || s3),
      decl('border-radius', radius), decl('background', action), decl('color', ground),
      decl('font-family', font), ...typeDecls(tokens, bodyType).map((d) => `  ${d}`),
      transitions ? `  transition: ${transitions};` : null,
    ]),
    block('.button:hover', ['  opacity: 0.88;']),
    block('.button:active', ['  transform: translateY(1px);']),
    block('.button:focus-visible', [
      border ? `  outline: ${border};` : '  outline-style: auto;',
      decl('outline-color', action), decl('outline-offset', s1 || s2),
    ]),
    block('.button:disabled', ['  cursor: not-allowed;', '  opacity: 0.4;', '  transform: none;']),
    block('.button[aria-busy="true"]', ['  cursor: progress;', '  opacity: 0.7;']),
    '@media (prefers-reduced-motion: reduce) {\n  .button {\n    transition: none;\n  }\n}',
  ].join('\n\n') + '\n';

  const home = [
    '/* home: layout only. */',
    block('.home', [
      '  min-height: 100vh;', '  max-width: 40rem;', '  display: grid;', '  align-content: center;',
      '  justify-items: start;', decl('gap', s3), decl('padding', s5 || s4),
    ]),
    block('.home-actions', ['  display: flex;', '  flex-wrap: wrap;', decl('gap', s2), decl('margin-top', s3)]),
  ].join('\n\n') + '\n';

  return { base, button, home };
}

// ---------- seeding from the run ----------

function readText(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

// Replace each forbidden name in a key with "product", word for word, keeping its dots.
export function neutralName(name, forbidden) {
  if (!forbiddenIn(name, forbidden)) return name;
  return String(name).split('.').map((segment) => {
    let words = nameWords(segment);
    for (const f of [...forbidden].sort((a, b) => nameWords(b).length - nameWords(a).length)) {
      const fw = nameWords(f);
      if (!fw.length) continue;
      const out = [];
      for (let i = 0; i < words.length;) {
        if (fw.every((w, j) => words[i + j] === w)) {
          if (out[out.length - 1] !== 'product') out.push('product');
          i += fw.length;
        } else out.push(words[i++]);
      }
      words = out;
    }
    return words.filter((w, i) => !(w === 'product' && words[i - 1] === 'product')).join('-');
  }).join('.');
}

function slugKey(text) {
  return nameWords(text).slice(0, 6).join('-') || 'string';
}

export function buildCatalog(copy, forbidden, extra = {}) {
  const catalog = {};
  const renamed = [];
  for (const s of Array.isArray(copy?.strings) ? copy.strings : []) {
    if (!s || typeof s.text !== 'string') continue;
    const original = typeof s.key === 'string' && s.key ? s.key : `string.${slugKey(s.text)}`;
    let key = neutralName(original, forbidden);
    if (key in catalog && catalog[key] === s.text) continue;
    for (let n = 2; key in catalog; n++) key = `${neutralName(original, forbidden)}-${n}`;
    if (key !== original) renamed.push({ from: original, to: key });
    catalog[key] = s.text;
  }
  for (const [k, v] of Object.entries(extra)) if (!(k in catalog)) catalog[k] = v;
  return { catalog, renamed };
}

const SLOT_KIND = { font: 'font', image: 'image', svg: 'icon', icon: 'icon', audio: 'sound', sound: 'sound', video: 'video' };
const STOP_WORDS = new Set(['the', 'a', 'an', 'of', 'and', 'for', 'in', 'on', 'to', 'by', 'with', 'used', 'woff', 'woff2', 'ttf', 'otf', 'png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg', 'mp3', 'mp4', 'webm', 'wav', 'ogg']);

function hintWords(text, forbidden) {
  return nameWords(text).filter((w) => !STOP_WORDS.has(w)
    && !forbiddenIn(w, forbidden)
    && !(w.length > 12)
    && !(/\d/.test(w) && /[a-z]/.test(w) && w.length >= 6)
    && !/^\d+$/.test(w));
}

function stripQuery(url) {
  try {
    const u = new URL(url);
    return u.origin === 'null' ? String(url).split(/[?#]/)[0] : u.origin + u.pathname;
  } catch {
    return String(url ?? '').split(/[?#]/)[0] || null;
  }
}

export function buildSlots(assets, forbidden) {
  const slots = [];
  const seenUrl = new Set();
  const used = new Set();
  const counters = {};
  for (const a of Array.isArray(assets?.assets) ? assets.assets : []) {
    const kind = SLOT_KIND[String(a?.kind ?? '').toLowerCase()];
    if (!kind) continue;
    const source = a.url ? stripQuery(a.url) : null;
    if (source && seenUrl.has(source)) continue;
    if (source) seenUrl.add(source);
    counters[kind] = (counters[kind] || 0) + 1;
    let words = hintWords(a.used_by, forbidden).slice(0, 3);
    if (!words.length && source) words = hintWords(path.posix.basename(source).replace(/\.[^.]+$/, ''), forbidden).slice(0, 3);
    let id = words.length ? `${kind}-${words.join('-')}` : `${kind}-${counters[kind]}`;
    const base = id;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    slots.push({
      id, kind, role: a.used_by ? String(a.used_by) : '', source_url: source,
      reference: null, license: 'unknown', match: null, upgrade: null, ours: null, made_by: null,
    });
  }
  return slots;
}

function seamRow(entry) {
  const cell = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\n/g, ' ').trim();
  const layers = Array.isArray(entry.layers) ? entry.layers.join(', ') : entry.layers ?? entry.layer ?? '';
  return `| ${cell(entry.id)} | ${cell(entry.change ?? entry.intent)} | ${cell(layers)} | ${cell(entry.where)} | planned |`;
}

export function renderSeams(template, intent, counts) {
  const rows = (intent || []).filter((e) => isMap(e) && e.id).map(seamRow);
  const restraint = [];
  if (isMap(counts)) {
    if (Number.isFinite(counts.min_text_px)) restraint.push(`- Smallest text ${counts.min_text_px} px; no new size below it.`);
    if (Number.isFinite(counts.text_sizes)) restraint.push(`- ${counts.text_sizes} text sizes in total; add none.`);
    if (Number.isFinite(counts.colors)) restraint.push(`- ${counts.colors} colours in use; add none.`);
    if (Number.isFinite(counts.pills)) restraint.push(`- ${counts.pills} pill shapes; add none.`);
    if (Number.isFinite(counts.bordered)) restraint.push(`- ${counts.bordered} bordered elements at most.`);
    if (Number.isFinite(counts.shadows)) restraint.push(`- ${counts.shadows} shadows at most.`);
    if (Number.isFinite(counts.animations)) restraint.push(`- ${counts.animations} animations at most.`);
  }
  const replaceLine = (text, marker, lines) => text.replace(new RegExp(`^${marker}\\n`, 'm'), lines.length ? `${lines.join('\n')}\n` : '');
  return replaceLine(replaceLine(template, '<!-- yoink:seam-rows -->', rows), '<!-- yoink:restraint -->', restraint);
}

function locateRun(flag, cwd, dir) {
  if (flag) return findRun(flag, cwd);
  try {
    return findRun(undefined, cwd);
  } catch {
    const parent = path.dirname(dir);
    return fs.existsSync(path.join(parent, 'target.yaml')) ? parent : null;
  }
}

function readmeText(stack, hasRun) {
  if (stack === 'zgx') return [
    '# Native module kit',
    '',
    'Load the screen module from an existing zgx host. Run the host build, type checks, native input tests and captures there.',
    'Change roles and strings through the JSON catalogues. Regenerate the two Luau tables in a fresh directory, then compare before replacing.',
    'The recorded units belong to the source. Map them to the host theme and point scale before use.',
    'Keep network access in behavior/adapters. Replace the example with real components and keep the reviewed files in sync with their source revision.',
    '',
  ].join('\n');
  const run = stack === 'web'
    ? 'Run: `node serve.mjs` (PORT, default 4173, on 127.0.0.1), then open http://127.0.0.1:4173.'
    : 'Run: `npm install`, then `npm run dev` (http://127.0.0.1:4173). `npm run build` writes dist/.';
  return `# Layered clone

Re-skin it by editing one file per layer:

- \`tokens/tokens.json\`: colour, type, radius, space, border, shadow, motion, sound, named by role. \`tokens.css\` is generated from it.
- \`components/\`: built only from token variables, one folder per component, every state, a header comment naming its evidence.
- \`copy/catalog.json\`: every user-facing string by key; code reads them with \`t('key')\`.
- \`assets/slots.json\`: every font, image, icon, sound and video; code asks for \`asset('id')\`. \`assets/reference/\` holds the source's files and is gitignored (empty until you add them); \`assets/ours/\` holds ours.
- \`behavior/\`: flows and data; every backend sits behind \`behavior/adapters/\`.
- \`screens/\`: compositions of components, layout only. \`seams.md\`: where we will diverge and the restraint we keep.
- \`Y lint-layers .\` keeps the layers honest. The \`example.*\` strings and the button are the pattern to copy, then delete.
${hasRun ? '- Seeded from the run named in `yoink.clone.json`.' : '- Seeded from neutral defaults: no run was found.'}

${run}
`;
}

// ---------- the command ----------

export function scaffold(dir, { stack = 'web', force = false, runDir = null } = {}) {
  if (!STACKS.includes(stack)) throw new YoinkError(`--stack must be one of ${STACKS.join(', ')}`, 2);
  if (fs.existsSync(dir)) {
    if (!fs.statSync(dir).isDirectory()) throw new YoinkError(`${dir} exists and is not a folder`, 2);
    if (fs.readdirSync(dir).length > 0 && !force) {
      throw new YoinkError(`${dir} is not empty; pass --force to add only the files that are missing`, 1);
    }
  }
  const skill = skillDir();
  const tpl = (...p) => fs.readFileSync(path.join(skill, 'templates', ...p), 'utf8');

  let target = null;
  let p = null;
  if (runDir) {
    try {
      target = readTarget(runDir);
    } catch {
      target = null;
    }
    p = runPaths(runDir, target || undefined);
  }
  const forbidden = target ? forbiddenNames(target) : [];
  const seeded = [];

  const tokensRaw = p ? readText(p.tokens) : null;
  let tokens = DEFAULT_TOKENS;
  if (tokensRaw !== null) {
    try {
      tokens = JSON.parse(tokensRaw);
      seeded.push('taste/tokens.json');
    } catch (err) {
      throw new YoinkError(`bad JSON in ${p.tokens}: ${err.message}`);
    }
  }
  const tokensText = tokensRaw ?? JSON.stringify(DEFAULT_TOKENS, null, 2) + '\n';

  const copy = p ? readJson(path.join(p.screens, 'copy.json'), null) : null;
  if (copy) seeded.push('screens/copy.json');
  const digest = p ? readJson(path.join(p.measure, 'digest.json'), null) : null;
  const title = digest?.meta?.title || target?.name || 'Clone';
  const { catalog, renamed } = buildCatalog(copy, forbidden, stack === 'zgx' ? { 'app.title': title } : { 'app.title': title, ...EXAMPLE_COPY });

  const assets = p ? readJson(path.join(p.measure, 'assets.json'), null) : null;
  if (assets) seeded.push('taste/measure/assets.json');
  const slots = buildSlots(assets, forbidden);

  const flows = p ? readText(path.join(p.screens, 'flows.md')) : null;
  if (flows !== null) seeded.push('screens/flows.md');
  let seams = p ? readText(p.seams) : null;
  if (seams !== null) seeded.push('seams.md');
  else {
    seams = renderSeams(tpl('seams.md'), target?.intent, digest?.counts);
    if (target?.intent?.length) seeded.push('target.yaml intent');
  }
  const backendSeam = parseSeams(seams).some((r) => r.id === 'backend');

  const evidence = tokensRaw !== null
    ? 'taste/tokens.json (every value); replace with the shot and ledger row this control was built from'
    : 'none yet: neutral default tokens; replace with the shot and ledger row this control was built from';
  const native = stack === 'zgx';
  const relRun = runDir ? (path.relative(dir, runDir).split(path.sep).join('/') || '.') + '/' : null;

  const files = new Map();
  const put = (rel, text) => files.set(rel, text);
  put('yoink.clone.json', JSON.stringify({
    stack, run: relRun, slug: target?.slug ?? null, layers: { ...DEFAULT_LAYERS }, names_forbidden: forbidden,
  }, null, 2) + '\n');
  put('README.md', readmeText(stack, Boolean(runDir)));
  put('.gitignore', tpl('scaffold', 'common', 'gitignore'));
  put('seams.md', seams);
  put('tokens/tokens.json', tokensText);
  if (!native) put('tokens/tokens.css', tokensToCss(tokens));
  put('copy/catalog.json', JSON.stringify(catalog, null, 2) + '\n');
  put('assets/slots.json', JSON.stringify({ slots }, null, 2) + '\n');
  put('assets/ours/.gitkeep', '');
  put('assets/prompts.json', '{}\n');
  put('behavior/flows.md', flows ?? '# Flows\n\nOne section per flow: the trigger, each step, the screens it passes through and where it ends.\nSeeded from the run\'s screens/flows.md when there is one.\n');
  if (native) {
    for (const [rel, text] of Object.entries(nativeTables(tokens, catalog))) put(rel, text);
    put('behavior/adapters/.gitkeep', '');
    put('components/.gitkeep', '');
    put('screens/home.luau', [
      '-- Supply the host kit and a typed adapter from the Rust application.',
      'local t = require("../copy/strings")',
      'return function(kit, adapter)',
      '  return kit.heading({ text = t("app.title"), on_open = adapter.open })',
      'end', '',
    ].join('\n'));
  } else {
    const css = exampleCss(tokens);
    put('behavior/adapters/backend.js', tpl('scaffold', 'common', 'behavior', 'adapters', 'backend.js'));
    put('behavior/adapters/backend.local.js', tpl('scaffold', 'common', 'behavior', 'adapters', 'backend.local.js'));
    put('behavior/adapters/index.js', [
      '// The one place that picks each adapter\'s implementation.',
      "import { assertBackend } from './backend.js';",
      "import { createLocalBackend } from './backend.local.js';",
      '',
      ...(backendSeam ? ['// YOINK-SEAM:backend: swap the local backend for ours here.'] : []),
      'export const backend = assertBackend(createLocalBackend());',
      '',
    ].join('\n'));
    put('src/base.css', css.base);
    put('components/button/button.css', css.button);
    put('screens/home.css', css.home);
    const stackDir = path.join(skill, 'templates', 'scaffold', stack);
    for (const rel of listTemplates(stackDir)) {
      put(rel, fs.readFileSync(path.join(stackDir, rel), 'utf8').replace(/@@EVIDENCE@@/g, evidence));
    }
  }

  ensureDir(dir);
  const written = [];
  const kept = [];
  for (const [rel, text] of files) {
    const abs = path.join(dir, ...rel.split('/'));
    if (fs.existsSync(abs)) {
      kept.push(rel);
      continue;
    }
    writeText(abs, text);
    written.push(rel);
  }
  ensureDir(path.join(dir, 'assets', 'reference'));

  const hints = {
    'clone.stack': stack,
    'clone.url': native ? null : 'http://127.0.0.1:4173',
    'clone.start': native ? 'cargo run --release --locked -- --live-ui' : stack === 'web' ? 'node serve.mjs' : 'npm run dev',
  };
  return { dir, stack, run: runDir, seeded, written, kept, renamed, slots: slots.length, tokens_css: native ? null : 'tokens.mjs', hints };
}

function listTemplates(base, sub = '', out = []) {
  for (const e of fs.readdirSync(path.join(base, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    if (e.isDirectory()) listTemplates(base, rel, out);
    else out.push(rel);
  }
  return out.sort();
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { stack: 'string', force: 'boolean', run: 'string', json: 'boolean' },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y scaffold <dir> [--stack web|react|zgx] [--force]', 2);
  const dir = path.resolve(ctx.cwd, positionals[0]);
  const runDir = locateRun(flags.run, ctx.cwd, dir);
  const result = scaffold(dir, { stack: flags.stack ?? 'web', force: flags.force, runDir });
  const lines = [
    `scaffolded a ${result.stack} clone in ${dir}: ${result.written.length} files written${result.kept.length ? `, ${result.kept.length} kept` : ''}`,
    result.run ? `seeded from ${result.run}: ${result.seeded.length ? result.seeded.join(', ') : 'nothing found, neutral defaults'}` : 'no run found: neutral defaults',
  ];
  for (const r of result.renamed) lines.push(`catalogue key ${r.from} renamed ${r.to} (it named the source)`);
  lines.push('put these in target.yaml under clone:');
  for (const [k, v] of Object.entries(result.hints)) lines.push(`  ${k.replace('clone.', '')}: ${v}`);
  lines.push(`check it: Y lint-layers ${positionals[0]}`);
  emit(ctx, lines, result);
  return 0;
}
