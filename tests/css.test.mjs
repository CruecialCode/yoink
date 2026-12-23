import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun, tmpDir } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { readJson } from '../scripts/lib/fsx.mjs';
import { normaliseColor, parseCss, splitStyles, varPrefixes } from '../scripts/commands/css.mjs';
import { SHEETS, start } from './fixtures/site/serve.mjs';

const TARGET = 'name: Acme\nslug: acme\nkind: web\nurls: [https://acme.example]\n';

// styles.css as Y measure writes it, from the fixture's hand-written sheets.
function measuredRun() {
  const run = makeRun(TARGET);
  const dir = path.join(run, 'taste', 'measure');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'styles.css'), [
    '/* source: https://acme.example/css/fonts.css */', SHEETS.fonts,
    '/* source: https://acme.example/css/brand.css */', SHEETS.brand,
    '/* source: https://acme.example/ (inline) */', '.x { color: #6f6f6f; }', '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'digest.json'), JSON.stringify({ fonts: { families: [], faces: [
    { family: 'Acme Sans', weight: '400', style: 'normal', url: 'https://acme.example/fonts/acme-sans.woff2', loaded: true },
  ] } }));
  return run;
}

test('the parser keeps braces in strings, comments and url() out of the structure, and nests at-rules', () => {
  const items = parseCss('/* { */ a { content: "}"; background: url(x;y.png); color: red } @media (min-width: 1px) { @supports (x: y) { b { c: d } } } @import "z.css";');
  assert.deepEqual(items.map((i) => i.type), ['rule', 'at', 'at']);
  assert.deepEqual(items[0].items.map((d) => [d.prop, d.value]), [['content', '"}"'], ['background', 'url(x;y.png)'], ['color', 'red']]);
  assert.equal(items[1].items[0].items[0].items[0].value, 'd');
  assert.deepEqual([items[2].name, items[2].prelude, items[2].items], ['import', '"z.css"', null]);
  assert.deepEqual(splitStyles('/* source: https://a.example/x.css */\na{}\n/* source: https://a.example/ (inline) */\nb{}\n').map((s) => s.url),
    ['https://a.example/x.css', 'https://a.example/']);
  assert.equal(normaliseColor('#FFF'), '#ffffff');
  assert.equal(normaliseColor('rgb(59 130 246 / 0.5)'), 'rgba(59, 130, 246, 0.5)');
  assert.equal(normaliseColor('hsl(0, 100%, 50%)'), '#ff0000');
  assert.equal(normaliseColor('#0000'), null);
  assert.deepEqual(varPrefixes(['--a-b-c', '--a-b-d', '--a-b-e', '--a-f', '--bs-x', '--bs-y', '--bs-z']),
    { prefixes: [{ prefix: '--a-b-', count: 3, examples: ['--a-b-c', '--a-b-d', '--a-b-e'] }], frameworks: ['bootstrap'] });
});

test('css on a measured styles.css: font faces, counts, brand prefixes, framework evidence, light and dark pairs', async () => {
  const run = measuredRun();
  const r = await yoinkAsync(['css', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /1 not rendered: Acme Display/);
  const c = readJson(path.join(run, 'taste', 'measure', 'css.json'));
  assert.deepEqual(Object.keys(c), ['sheets', 'font_faces', 'families', 'colors', 'vars', 'durations', 'easings', 'frameworks']);
  assert.deepEqual(c.sheets.map((s) => s.url), ['https://acme.example/css/fonts.css', 'https://acme.example/css/brand.css', 'https://acme.example/']);
  assert.deepEqual(c.font_faces, [
    { family: 'Acme Sans', weight: '400', style: 'normal', src: ['https://acme.example/fonts/acme-sans.woff2', 'https://acme.example/fonts/acme-sans.woff'], rendered: true },
    { family: 'Acme Display', weight: '700', style: 'italic', src: ['https://acme.example/fonts/acme-display.woff2'], rendered: false },
  ]);
  assert.deepEqual(c.families, [{ family: 'Acme Display', count: 1 }, { family: 'Acme Sans', count: 1 }]);
  const colors = Object.fromEntries(c.colors.map((x) => [x.value, x.count]));
  assert.deepEqual(colors, { '#171717': 3, '#ffffff': 2, '#ededed': 1, 'rgba(59, 130, 246, 0.5)': 1, '#0b0b0c': 1, '#fafafa': 1,
    '#222222': 1, 'rgba(0, 0, 0, 0.5)': 1, '#6f6f6f': 1 });
  assert.equal(c.vars.count, 12);
  assert.deepEqual(c.vars.prefixes, [{ prefix: '--acme-color-', count: 3, examples: ['--acme-color-ink', '--acme-color-ground', '--acme-color-line'] }]);
  assert.deepEqual(c.vars.paired, [
    { name: '--acme-color-ink', values: ['#171717', '#fafafa'], where: [':root', '[data-theme=dark]'] },
    { name: '--acme-color-ground', values: ['#FFF', '#0b0b0c'], where: [':root', '[data-theme=dark]'] },
    { name: '--acme-color-line', values: ['rgb(237 237 237)', '#222'], where: [':root', '@media (prefers-color-scheme: dark) :root'] },
  ]);
  assert.deepEqual(c.durations, [{ value: '150ms', count: 2 }, { value: '1000ms', count: 1 }, { value: '200ms', count: 1 }]);
  assert.deepEqual(c.easings, [{ value: 'cubic-bezier(.2,0,0,1)', count: 2 }, { value: 'ease', count: 1 }, { value: 'linear', count: 1 }]);
  assert.deepEqual(c.frameworks, ['tailwind']);
});

test('css --from a URL fetches the page, its linked and inline sheets, and @imports one level deep', async () => {
  const site = await start();
  try {
    const out = path.join(tmpDir(), 'css.json');
    const r = await yoinkAsync(['css', '--from', `${site.url}/brand`, '--out', out, '--json']);
    assert.equal(r.code, 0, r.stderr);
    const c = readJson(out);
    assert.deepEqual(c.sheets.map((s) => s.url.replace(site.url, '')), ['/style.css', '/brand', '/css/fonts.css', '/css/brand.css?v=']);
    assert.deepEqual(c.font_faces.map((f) => [f.family, f.src[0].replace(site.url, ''), f.rendered]),
      [['Acme Sans', '/fonts/acme-sans.woff2', null], ['Acme Display', '/fonts/acme-display.woff2', null]]);
    assert.ok(c.vars.prefixes.some((p) => p.prefix === '--acme-color-'));
    assert.ok(!fs.readFileSync(out, 'utf8').includes('v=3'), 'no query value written');
    const missing = await yoinkAsync(['css', '--from', `${site.url}/nope.css-page`, '--out', out]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /^yoink: could not read .*: HTTP 404\n$/);
  } finally {
    await site.close();
  }
});

test('css without an input or a run is a usage error', async () => {
  const r = await yoinkAsync(['css'], { cwd: tmpDir() });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /no input/);
  const run = makeRun(TARGET);
  const m = await yoinkAsync(['css', '--run', run]);
  assert.equal(m.code, 2);
  assert.match(m.stderr, /taste\/measure\/styles\.css: run Y measure first/);
});
