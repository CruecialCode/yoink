import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { yoink, makeRun } from './_helpers.mjs';
import { readJson, readJsonl } from '../scripts/lib/fsx.mjs';
import { buildManifest, registerCapture, pngSize, kebabWords } from '../scripts/commands/manifest.mjs';

const TARGET = 'name: T\nslug: t\nkind: web\nurls: [http://127.0.0.1:9]\n';

// A PNG header is all the manifest reads: signature, IHDR length and type, width, height.
function fakePng(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

function shot(run, id, w, h, texts) {
  const [screen, state, viewport] = id.split('.');
  const file = `screens/shots/${id}.png`;
  fs.mkdirSync(path.join(run, 'screens', 'shots'), { recursive: true });
  fs.mkdirSync(path.join(run, 'screens', 'text'), { recursive: true });
  fs.writeFileSync(path.join(run, file), fakePng(w, h));
  const text = `screens/text/${id}.json`;
  fs.writeFileSync(path.join(run, text), JSON.stringify(texts.map(([t, role]) => ({ text: t, tag: 'p', role }))));
  return registerCapture(run, 'source', { kind: 'shot', id, screen, state, viewport, file, text, width: 1, height: 1, instrument: 'yoink-drive' });
}

test('PNG size comes from the IHDR chunk; kebab keys from the first five words', () => {
  const run = makeRun(TARGET);
  const f = path.join(run, 'x.png');
  fs.writeFileSync(f, fakePng(1440, 900));
  assert.deepEqual(pngSize(f), { width: 1440, height: 900 });
  fs.writeFileSync(f, 'not a png at all, not at all');
  assert.equal(pngSize(f), null);
  assert.equal(kebabWords('Render a toast, now — please, thanks'), 'render-a-toast-now-please');
  assert.equal(kebabWords('Café crème'), 'cafe-creme');
  assert.equal(kebabWords('→ ✓'), 'text');
});

test('rebuild: latest capture per id wins, missing files drop with a warning, coverage against the inventory', () => {
  const run = makeRun(TARGET);
  fs.mkdirSync(path.join(run, 'screens'), { recursive: true });
  fs.writeFileSync(path.join(run, 'screens', 'inventory.json'), JSON.stringify({ rows: [
    { id: 'home.default', status: 'captured' },
    { id: 'home.hover', status: 'planned' },
    { id: 'home.error', status: 'n/a', reason: 'static' },
    { id: 'home.delete', status: 'blocked', reason: 'real account' },
    { id: 'toast-enter', status: 'planned' },
  ] }));
  shot(run, 'home.default.desktop', 100, 50, [['Hello there', 'heading']]);
  shot(run, 'home.default.desktop', 120, 60, [['Hello there', 'heading'], ['Render a toast', 'button']]);
  registerCapture(run, 'source', { kind: 'shot', id: 'home.gone.desktop', screen: 'home', state: 'gone', viewport: 'desktop', file: 'screens/shots/nope.png' });
  fs.mkdirSync(path.join(run, 'screens', 'motion'), { recursive: true });
  fs.writeFileSync(path.join(run, 'screens', 'motion', 'toast-enter.desktop.trace.json'), '{}');
  registerCapture(run, 'source', { kind: 'motion', id: 'toast-enter.desktop', name: 'toast-enter', viewport: 'desktop', file: 'screens/motion/toast-enter.desktop.trace.json', how: 'trace', duration_ms: 400, easing: 'ease' });

  const r = yoink(['manifest', '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /warning: dropped home\.gone\.desktop: screens\/shots\/nope\.png is missing/);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.coverage, { captured: 2, na: 1, blocked: 1, planned: ['home.hover'] });
  const m = readJson(path.join(run, 'screens', 'manifest.json'));
  assert.equal(m.shots.length, 1);
  assert.deepEqual([m.shots[0].width, m.shots[0].height], [120, 60], 'size read from the newest file');
  assert.match(m.shots[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(m.motion[0].duration_ms, 400);
  assert.deepEqual(m.viewports, ['desktop']);
  assert.equal(readJsonl(path.join(run, 'screens', 'captures.jsonl')).length, 4, 'captures.jsonl is never rewritten');

  const before = fs.readFileSync(path.join(run, 'screens', 'manifest.json'), 'utf8');
  assert.equal(yoink(['manifest', '--run', run]).code, 0);
  assert.equal(fs.readFileSync(path.join(run, 'screens', 'manifest.json'), 'utf8'), before, 'a rebuild with nothing new changes nothing');
  assert.equal(fs.existsSync(path.join(run, 'screens', '.history')), false);
});

test('copy keys are stable: first screen, first five words, numeric suffix, kept across rebuilds', () => {
  const run = makeRun(TARGET);
  shot(run, 'home.default.desktop', 10, 10, [['Render a toast', 'button'], ['Hello', 'heading']]);
  shot(run, 'about.default.desktop', 10, 10, [['Hello', 'heading'], ['Render a toast now please or later', 'paragraph']]);
  let copy = buildManifest(run, 'source').copy;
  const keys = Object.fromEntries(copy.strings.map((s) => [s.text, s.key]));
  assert.deepEqual(keys, {
    'Render a toast': 'home.render-a-toast',
    Hello: 'home.hello',
    'Render a toast now please or later': 'about.render-a-toast-now-please',
  });
  assert.deepEqual(copy.strings.find((s) => s.text === 'Hello').seen_in, ['home.default.desktop', 'about.default.desktop']);

  // A new capture order and a colliding string: old keys stay, the new one gets a suffix.
  fs.writeFileSync(path.join(run, 'screens', 'captures.jsonl'), '');
  shot(run, 'other.default.desktop', 10, 10, [['Hello', 'heading'], ['Hello!', 'heading']]);
  shot(run, 'home.default.desktop', 10, 10, [['Render a toast', 'button'], ['Hello', 'heading'], ['Hello?', 'paragraph']]);
  copy = buildManifest(run, 'source').copy;
  const k2 = Object.fromEntries(copy.strings.map((s) => [s.text, s.key]));
  assert.equal(k2.Hello, 'home.hello');
  assert.equal(k2['Render a toast'], 'home.render-a-toast');
  assert.equal(k2['Hello!'], 'other.hello');
  assert.equal(k2['Hello?'], 'home.hello-2');
});

test('manifest add registers another instrument\'s capture', () => {
  const run = makeRun(TARGET);
  fs.mkdirSync(path.join(run, 'screens', 'shots'), { recursive: true });
  fs.writeFileSync(path.join(run, 'screens', 'shots', 'menu.png'), fakePng(800, 600));
  let r = yoink(['manifest', 'add', '--kind', 'shot', '--file', 'screens/shots/menu.png', '--screen', 'menu', '--state', 'open',
    '--viewport', 'window', '--instrument', 'cua-driver', '--run', run], { cwd: run });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /registered shot menu\.open\.window/);
  const m = readJson(path.join(run, 'screens', 'manifest.json'));
  assert.deepEqual([m.shots[0].id, m.shots[0].width, m.shots[0].instrument], ['menu.open.window', 800, 'cua-driver']);

  fs.mkdirSync(path.join(run, 'screens', 'motion'), { recursive: true });
  fs.writeFileSync(path.join(run, 'screens', 'motion', 'open.json'), JSON.stringify({ how: 'frames', duration_ms: 250, fit: { named: 'ease-out' } }));
  r = yoink(['manifest', 'add', '--kind', 'motion', '--file', path.join(run, 'screens', 'motion', 'open.json'), '--name', 'menu-open', '--viewport', 'window', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  const mo = readJson(path.join(run, 'screens', 'manifest.json')).motion[0];
  assert.deepEqual([mo.id, mo.how, mo.duration_ms, mo.easing], ['menu-open.window', 'frames', 250, 'ease-out']);

  const outside = path.join(path.dirname(run), 'outside.png');
  fs.writeFileSync(outside, fakePng(1, 1));
  r = yoink(['manifest', 'add', '--kind', 'shot', '--file', outside, '--screen', 'a', '--state', 'b', '--viewport', 'v', '--run', run]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /outside the run/);
  assert.equal(yoink(['manifest', 'add', '--kind', 'shot', '--file', 'screens/shots/menu.png', '--viewport', 'v', '--run', run], { cwd: run }).code, 2);
  fs.rmSync(outside);
});

test('a copy key never carries the product\'s name; existing keys are migrated and the change is printed', () => {
  const run = makeRun('name: Acme Notes\nslug: acme\nkind: web\nurls: [https://acme.example]\nnames_forbidden: [acme]\n');
  fs.mkdirSync(path.join(run, 'screens'), { recursive: true });
  fs.writeFileSync(path.join(run, 'screens', 'copy.json'), JSON.stringify({ strings: [
    { key: 'home.acme-is-fast', text: 'Acme is fast', role: 'heading', seen_in: ['home.default.desktop'] },
    { key: 'home.notes', text: 'Notes', role: 'heading', seen_in: ['home.default.desktop'] },
  ] }));
  shot(run, 'home.default.desktop', 10, 10, [['Acme is fast', 'heading'], ['Notes', 'heading'], ['Try Acme today', 'button'],
    ['Try product today', 'paragraph']]);
  const r = yoink(['manifest', '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /copy key home\.acme-is-fast renamed to home\.product-is-fast/);
  const keys = Object.fromEntries(readJson(path.join(run, 'screens', 'copy.json')).strings.map((s) => [s.text, s.key]));
  assert.deepEqual(keys, {
    'Acme is fast': 'home.product-is-fast',
    Notes: 'home.notes',
    'Try Acme today': 'home.try-product-today',
    'Try product today': 'home.try-product-today-2',
  });
  const again = yoink(['manifest', '--run', run]);
  assert.doesNotMatch(again.stderr, /renamed/, 'a migrated key stays put');
});
