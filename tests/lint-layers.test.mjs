import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir, yoink } from './_helpers.mjs';
import { checkDeclaration, forbiddenIn, lintLayers, parseSeams } from '../scripts/commands/lint-layers.mjs';
import { scaffold } from '../scripts/commands/scaffold.mjs';

let base;
async function clone() {
  if (!base) {
    base = path.join(tmpDir(), 'base');
    await scaffold(base, { stack: 'web' });
    const cfgPath = path.join(base, 'yoink.clone.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    cfg.names_forbidden = ['zentrix'];
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  }
  const dir = path.join(tmpDir(), 'clone');
  fs.cpSync(base, dir, { recursive: true });
  return dir;
}

function write(dir, rel, text) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}

function editJson(dir, rel, fn) {
  const p = path.join(dir, rel);
  const v = JSON.parse(fs.readFileSync(p, 'utf8'));
  fs.writeFileSync(p, JSON.stringify(fn(v) ?? v, null, 2) + '\n');
}

const rules = (r) => r.errors.map((e) => e.rule);
const only = (r, rule) => r.errors.filter((e) => e.rule === rule);

// Lint a file, expect the given rule (n times), then fix it and expect a clean lint.
async function failsThenPasses(rule, rel, bad, good, n = 1) {
  const dir = await clone();
  write(dir, rel, bad);
  const r = await lintLayers(dir);
  assert.equal(only(r, rule).length, n, `${rule} on ${rel}: ${JSON.stringify(r.errors, null, 1)}`);
  assert.ok(only(r, rule).every((e) => e.file === rel && e.line >= 1), JSON.stringify(r.errors));
  write(dir, rel, good);
  const fixed = await lintLayers(dir);
  assert.deepEqual(fixed.errors, [], `after the fix: ${JSON.stringify(fixed.errors, null, 1)}`);
  return r;
}

test('L1 value parsing: literals, keywords, var fallbacks, calc and shorthands', () => {
  const bad = (prop, value) => checkDeclaration(prop, value).map((b) => b.raw);
  assert.deepEqual(bad('color', '#fff'), ['#fff']);
  assert.deepEqual(bad('color', 'rgb(0 0 0)'), ['rgb(0 0 0)']);
  assert.deepEqual(bad('background-color', 'hsl(0 0% 0%)'), ['hsl(0 0% 0%)']);
  assert.deepEqual(bad('color', 'red'), ['red']);
  assert.deepEqual(bad('color', 'currentColor'), []);
  assert.deepEqual(bad('background', 'transparent'), []);
  assert.deepEqual(bad('background', 'var(--color-ground) url(x.png) no-repeat center'), []);
  assert.deepEqual(bad('background', 'linear-gradient(90deg, var(--color-a), #fff)'), ['#fff']);
  assert.deepEqual(bad('border', '1px solid var(--color-line)'), ['1px']);
  assert.deepEqual(bad('border', 'var(--border-hairline)'), []);
  assert.deepEqual(bad('border', '0'), []);
  assert.deepEqual(bad('border-top', 'thin dashed black'), ['thin', 'black']);
  assert.deepEqual(bad('padding', '8px var(--space-4)'), ['8px']);
  assert.deepEqual(bad('margin', '0 auto'), []);
  assert.deepEqual(bad('padding', '50%'), []);
  assert.deepEqual(bad('gap', 'calc(var(--space-2) * 2)'), []);
  assert.deepEqual(bad('gap', 'calc(8px + var(--space-2))'), ['8px']);
  assert.deepEqual(bad('color', 'var(--color-ink, #000)'), ['#000']);
  assert.deepEqual(bad('color', 'var(--color-ink, var(--color-ground))'), []);
  assert.deepEqual(bad('font-family', 'Inter, sans-serif'), ['Inter', 'sans-serif']);
  assert.deepEqual(bad('font-family', '"Inter"'), ['"Inter"']);
  assert.deepEqual(bad('font-family', 'inherit'), []);
  assert.deepEqual(bad('font-weight', '600'), ['600']);
  assert.deepEqual(bad('line-height', '1.5'), ['1.5']);
  assert.deepEqual(bad('letter-spacing', 'normal'), []);
  assert.deepEqual(bad('font', '600 14px/20px Inter'), ['600', '14px', '20px', 'Inter']);
  assert.deepEqual(bad('border-radius', '9999px'), ['9999px']);
  assert.deepEqual(bad('box-shadow', '0 4px 12px rgba(0,0,0,.1)'), ['4px', '12px', 'rgba(0,0,0,.1)']);
  assert.deepEqual(bad('box-shadow', 'var(--shadow-raised)'), []);
  assert.deepEqual(bad('transition', 'opacity 200ms cubic-bezier(.2,0,0,1)'), ['200ms', 'cubic-bezier(.2,0,0,1)']);
  assert.deepEqual(bad('transition', 'opacity var(--motion-hover-duration) var(--motion-hover-easing)'), []);
  assert.deepEqual(bad('animation', 'spin var(--motion-spin-duration) linear infinite'), []);
  assert.deepEqual(bad('animation-duration', '1s'), ['1s']);
  assert.deepEqual(bad('color', 'var(--c) !important'), []);
  for (const layout of ['width', 'height', 'inset', 'top', 'position', 'grid-template-columns', 'flex', 'transform', 'opacity']) {
    assert.deepEqual(bad(layout, '320px'), [], layout);
  }
});

test('L1 in CSS files: a literal colour fails, a token passes; shorthands part by part', async () => {
  await failsThenPasses('L1', 'components/card/card.css',
    '.card {\n  color: #fff;\n  border: 1px solid var(--color-line);\n  transition: opacity 200ms ease;\n  width: 320px;\n}\na:hover { color: var(--color-ink); }\n',
    '.card {\n  color: var(--color-ink);\n  border: var(--border-hairline);\n  transition: opacity var(--motion-hover-duration) ease;\n  width: 320px;\n}\na:hover { color: var(--color-ink); }\n',
    3);
  const dir = await clone();
  write(dir, 'components/card/card.css', '\n\n.card { padding: 8px; }\n');
  const [e] = (await lintLayers(dir)).errors;
  assert.deepEqual([e.file, e.line, e.rule], ['components/card/card.css', 3, 'L1']);
  assert.match(e.message, /padding: 8px is a raw length/);
});

test('L1 in HTML style blocks and attributes, JSX style objects and element.style', async () => {
  await failsThenPasses('L1', 'screens/about.html',
    '<style>\n.a { margin: 4px; }\n</style>\n<div style="gap: 4px; width: 10px"></div>\n',
    '<style>\n.a { margin: var(--space-1); }\n</style>\n<div style="gap: var(--space-1); width: 10px"></div>\n', 2);
  await failsThenPasses('L1', 'components/badge/badge.jsx',
    "export const Badge = () => <span style={{ color: '#fff', padding: 8, width: 10 }}>{null}</span>;\n",
    "export const Badge = () => <span style={{ color: 'var(--color-ink)', padding: 0, width: 10 }}>{null}</span>;\n", 2);
  await failsThenPasses('L1', 'components/chip/chip.js',
    "export function chip(el) {\n  el.style.margin = '4px';\n  el.style.setProperty('color', 'red');\n  el.innerHTML = `<i style=\"font-size: 12px\"></i>`;\n}\n",
    "export function chip(el) {\n  el.style.margin = 'var(--space-1)';\n  el.style.setProperty('color', 'var(--color-ink)');\n  el.innerHTML = `<i style=\"font-size: var(--type-small-size)\"></i>`;\n}\n", 3);
});

test('L2: literal user-facing strings fail; t() keys, symbols and single characters pass', async () => {
  await failsThenPasses('L2', 'components/dialog/dialog.jsx',
    "import { t } from '../../src/lib/t.js';\nexport const Dialog = () => (\n  <div aria-label=\"Close dialog\">\n    <p>Hello world</p>\n    <input placeholder='Search' />\n  </div>\n);\n",
    "import { t } from '../../src/lib/t.js';\nexport const Dialog = () => (\n  <div aria-label={t('example.action')}>\n    <p>{t('example.title')}</p>\n    <input placeholder={t('example.body')} />\n    <span>×</span> <span>—</span>\n  </div>\n);\n", 3);
  await failsThenPasses('L2', 'components/menu/menu.js',
    "export function menu(el) {\n  el.textContent = 'Save changes';\n  el.setAttribute('aria-label', 'Close menu');\n  el.title = 'More';\n  return { label: 'Open' };\n}\n",
    "import { t } from '../../src/lib/t.js';\nexport function menu(el) {\n  el.textContent = t('example.action');\n  el.setAttribute('aria-label', t('example.title'));\n  el.title = '…';\n  el.dataset.x = 'Fine, not user-facing';\n  return { label: t('example.body') };\n}\n", 4);
  await failsThenPasses('L2', 'screens/plain.html',
    '<main>\n  <h1>Welcome back</h1>\n  <img src="x.png" alt="A photo">\n  <!-- a comment with Words -->\n</main>\n',
    '<main>\n  <h1></h1>\n  <img src="x.png" alt="">\n  <!-- a comment with Words -->\n</main>\n', 2);
});

test('L3: direct paths into assets/reference or assets/ours fail outside the asset layer', async () => {
  await failsThenPasses('L3', 'components/logo/logo.js',
    "export const logo = () => '/assets/reference/logo.svg';\nexport const font = '/assets/ours/sans.woff2';\n",
    "import { asset } from '../../src/lib/asset.js';\nexport const logo = () => asset('icon-logo');\n", 2);
  const dir = await clone();
  fs.appendFileSync(path.join(dir, 'src/lib/asset.js'), "\n// e.g. '/assets/reference/x.svg'\n");
  write(dir, 'assets/notes.md', 'files live in assets/reference/\n');
  assert.deepEqual((await lintLayers(dir)).errors, []);
});

test('L4: a tag without a row fails, an applied row without a tag fails, a planned row may wait', async () => {
  const dir = await clone();
  const seams = (rows) => `## Seams\n| id | intent | layer | where | status |\n|---|---|---|---|---|\n${rows}\n## Restraint: what the divergence must keep\n\n## Accepted breaches\n- (none)\n`;
  write(dir, 'behavior/adapters/ai.js', '// YOINK-SEAM:ai\nexport const ai = {};\n');
  let r = await lintLayers(dir);
  assert.deepEqual(rules(r), ['L4']);
  assert.deepEqual([r.errors[0].file, r.errors[0].line], ['behavior/adapters/ai.js', 1]);
  write(dir, 'seams.md', seams('| ai | swap the model | behavior | behavior/adapters/ai.js | applied |\n| brand | our name | copy | copy/catalog.json | planned |'));
  assert.deepEqual((await lintLayers(dir)).errors, []);
  write(dir, 'seams.md', seams('| ai | swap the model | behavior | behavior/adapters/ai.js | applied |\n| brand | our name | copy | copy/catalog.json | applied |'));
  r = await lintLayers(dir);
  assert.deepEqual(rules(r), ['L4']);
  assert.deepEqual([r.errors[0].file, r.errors[0].line], ['seams.md', 5]);
  assert.deepEqual(parseSeams(seams('| `x` | y | z | w | Planned |')).map((s) => [s.id, s.status]), [['x', 'planned']]);
});

test('L5: tokens, components, files, catalogue keys and slots named after the source fail', async () => {
  assert.equal(forbiddenIn('ZentrixCard', ['zentrix']), 'zentrix');
  assert.equal(forbiddenIn('font.zentrix-blue', ['zentrix']), 'zentrix');
  assert.equal(forbiddenIn('zentrixy', ['zentrix']), null);
  assert.equal(forbiddenIn('acme-notes-title', ['acme-notes']), 'acme-notes');
  assert.equal(forbiddenIn('notes-acme', ['acme-notes']), null);

  const dir = await clone();
  write(dir, 'components/zentrix-card/card.css', '.c { margin: 0; }\n');
  write(dir, 'components/panel/ZentrixPanel.jsx', 'export const P = () => null;\n');
  editJson(dir, 'tokens/tokens.json', (t) => { t.color['zentrix-blue'] = { value: '#00f' }; });
  editJson(dir, 'copy/catalog.json', (c) => { c['zentrix.title'] = 'Hi'; });
  editJson(dir, 'assets/slots.json', (s) => { s.slots.push({ id: 'font-zentrix', kind: 'font', license: 'unknown', reference: null, ours: null }); });
  const r = await lintLayers(dir);
  assert.deepEqual(rules(r), ['L5', 'L5', 'L5', 'L5', 'L5'], JSON.stringify(r.errors, null, 1));
  const files = r.errors.map((e) => e.file).sort();
  assert.deepEqual(files, ['assets/slots.json', 'components/panel/ZentrixPanel.jsx', 'components/zentrix-card', 'copy/catalog.json', 'tokens/tokens.json']);
  assert.ok(r.errors.find((e) => e.file === 'tokens/tokens.json').line > 1);

  fs.rmSync(path.join(dir, 'components/zentrix-card'), { recursive: true });
  fs.rmSync(path.join(dir, 'components/panel'), { recursive: true });
  editJson(dir, 'tokens/tokens.json', (t) => { delete t.color['zentrix-blue']; });
  editJson(dir, 'copy/catalog.json', (c) => { delete c['zentrix.title']; });
  editJson(dir, 'assets/slots.json', (s) => { s.slots = []; });
  assert.deepEqual((await lintLayers(dir)).errors, []);
});

test('L6: network calls in components and screens fail; adapters may make them', async () => {
  await failsThenPasses('L6', 'screens/feed.js',
    "export async function load() {\n  const r = await fetch('/api/feed');\n  const ws = new WebSocket('wss://x');\n  const es = new EventSource('/s');\n  const x = new XMLHttpRequest();\n  navigator.sendBeacon('/b');\n  return window.fetch('/y');\n}\n",
    "import { backend } from '../behavior/adapters/index.js';\nexport async function load() {\n  return backend.list('feed');\n}\n", 6);
  const dir = await clone();
  write(dir, 'behavior/adapters/backend.remote.js', "export const get = () => fetch('/api');\n");
  write(dir, 'src/lib/http.js', "export const get = () => fetch('/api');\n");
  assert.deepEqual((await lintLayers(dir)).errors, []);
});

test('L7: a t() key the catalogue lacks fails until the key is added', async () => {
  const dir = await clone();
  write(dir, 'components/note/note.js', "import { t } from '../../src/lib/t.js';\nexport const note = () => t('note.empty');\nexport const n2 = () => t(`note.full`, { n: 1 });\n");
  const r = await lintLayers(dir);
  assert.deepEqual(rules(r), ['L7', 'L7']);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 3]);
  editJson(dir, 'copy/catalog.json', (c) => { c['note.empty'] = 'Nothing here'; c['note.full'] = 'Full'; });
  assert.deepEqual((await lintLayers(dir)).errors, []);
});

test('yoink-allow exempts its line or the next, is listed, and needs a reason', async () => {
  const dir = await clone();
  write(dir, 'components/card/card.css', '.a { color: #c00; } /* yoink-allow: the warning red is fixed by regulation */\n/* yoink-allow: third-party embed sizes */\n.b { padding: 7px; }\n.c { margin: 3px; } /* yoink-allow: */\n');
  const r = await lintLayers(dir);
  assert.deepEqual(r.errors.map((e) => [e.rule, e.line]), [['L1', 4], ['allow', 4]]);
  assert.deepEqual(r.allows, [
    { file: 'components/card/card.css', line: 1, reason: 'the warning red is fixed by regulation' },
    { file: 'components/card/card.css', line: 2, reason: 'third-party embed sizes' },
  ]);
});

test('--public fails unfilled proprietary slots and passes them once filled or open', async () => {
  const dir = await clone();
  editJson(dir, 'assets/slots.json', (s) => {
    s.slots = [
      { id: 'font-sans', kind: 'font', role: '', source_url: null, reference: 'reference/sans.woff2', license: 'proprietary', ours: null },
      { id: 'icon-close', kind: 'icon', role: '', source_url: null, reference: null, license: 'open:MIT', ours: null },
    ];
  });
  assert.deepEqual((await lintLayers(dir)).errors, []);
  const r = await lintLayers(dir, { publicUse: true });
  assert.deepEqual(r.errors.map((e) => e.rule), ['L3']);
  assert.match(r.errors[0].message, /font-sans/);
  editJson(dir, 'assets/slots.json', (s) => { s.slots[0].ours = 'ours/sans.woff2'; s.slots[0].made_by = { kind: 'licensed', ref: null }; });
  assert.deepEqual((await lintLayers(dir, { publicUse: true })).errors, []);
});

test('L3 provenance: a filled slot needs made_by, a generated one its prompt; --public spares a system face', async () => {
  const dir = await clone();
  const slot = (id, extra) => ({ id, kind: 'image', role: '', source_url: null, reference: null, license: 'commercial', match: null, upgrade: null, ours: null, made_by: null, ...extra });
  editJson(dir, 'assets/slots.json', (s) => {
    s.slots = [
      slot('image-hero', { ours: 'ours/hero.png', made_by: { kind: 'generated', ref: 'image-hero' } }),
      slot('image-card', { ours: 'ours/card.png' }),
      slot('image-team', { ours: 'ours/team.png', made_by: { kind: 'borrowed', ref: null } }),
      slot('font-ui', { kind: 'font', license: 'system' }),
      slot('font-display', { kind: 'font', license: 'commercial',
        match: { name: 'Instrument Serif', license: 'open:OFL-1.1', note: 'match: closest open face' }, upgrade: 'License the original' }),
    ];
  });
  write(dir, 'assets/prompts.json', JSON.stringify({ 'image-hero': { model: 'some-model', prompt: '' } }));
  let r = await lintLayers(dir);
  assert.deepEqual(only(r, 'L3').map((e) => e.message), [
    'slot "image-hero" is generated and assets/prompts.json entry "image-hero" lacks prompt, date',
    'slot "image-card" has a file of ours and no made_by: say whether it is open, licensed, drawn or generated',
    'slot "image-team": made_by.kind "borrowed" is not one of open, licensed, drawn, generated',
  ]);
  assert.ok(only(r, 'L3').every((e) => e.file === 'assets/slots.json' && e.line > 0));
  write(dir, 'assets/prompts.json', JSON.stringify({ 'image-hero': { model: 'some-model', prompt: 'a calm field', date: '2026-12-10' } }));
  editJson(dir, 'assets/slots.json', (s) => {
    s.slots[1].made_by = { kind: 'drawn', ref: null };
    s.slots[2].made_by = { kind: 'open', ref: null };
  });
  assert.deepEqual((await lintLayers(dir)).errors, []);
  r = await lintLayers(dir, { publicUse: true });
  assert.deepEqual(only(r, 'L3').map((e) => e.message), ['public use: slot "font-display" is commercial and has no file of ours']);
});

test('the lint-layers command prints file:line rule message, counts and allows; exit 1; --json', async () => {
  const dir = await clone();
  write(dir, 'components/card/card.css', '.a { color: #fff; }\n.b { gap: 2px; } /* yoink-allow: optical alignment */\n');
  write(dir, 'screens/x.js', "export const x = () => fetch('/x');\n");
  let r = yoink(['lint-layers', dir]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^components\/card\/card\.css:1 L1 color: #fff is a literal colour; use a token variable$/m);
  assert.match(r.stdout, /^screens\/x\.js:1 L6 /m);
  assert.match(r.stdout, /^by rule: L1 1, L6 1$/m);
  assert.match(r.stdout, /^ {2}components\/card\/card\.css:2 optical alignment$/m);
  r = yoink(['lint-layers', dir, '--json']);
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, false);
  assert.deepEqual(j.counts, { L1: 1, L6: 1 });
  assert.equal(j.allows.length, 1);
  assert.equal(yoink(['lint-layers', tmpDir()]).code, 2);
});
