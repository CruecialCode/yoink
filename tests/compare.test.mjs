import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun, tmpDir, yoink } from './_helpers.mjs';
import { fillRect, makeFrames, makeTrace, pixel, solid, writeJsonFile, writePng } from './_pixels.mjs';
import { decodePng } from '../scripts/lib/png.mjs';

const WHITE = [255, 255, 255, 255];
const INK = [23, 23, 23, 255];

function pair(dir, change) {
  const a = fillRect(solid(100, 100, WHITE), 10, 10, 30, 20, INK);
  const b = fillRect(solid(100, 100, WHITE), 10, 10, 30, 20, INK);
  if (change) change(b);
  return [writePng(path.join(dir, 'a.png'), a), writePng(path.join(dir, 'b.png'), b)];
}

test('identical images differ by 0 percent and pass', () => {
  const dir = tmpDir();
  const [a, b] = pair(dir);
  const r = yoink(['compare', a, b, '--out', path.join(dir, 'out'), '--json']);
  assert.equal(r.code, 0, r.stderr);
  const res = JSON.parse(r.stdout);
  assert.equal(res.diff_pct, 0);
  assert.equal(res.pass, true);
  assert.deepEqual(res.regions, []);
});

test('a 10 by 10 change in a 100 by 100 image is 1.00 percent, one region with its exact box', () => {
  const dir = tmpDir();
  const [a, b] = pair(dir, (img) => fillRect(img, 60, 70, 10, 10, [200, 0, 0, 255]));
  const out = path.join(dir, 'out');
  const r = yoink(['compare', a, b, '--out', out, '--json']);
  const res = JSON.parse(r.stdout);
  assert.equal(res.diff_pct, 1);
  assert.equal(res.pass, true, '1.00 percent is within the default 1.0');
  assert.equal(r.code, 0);
  assert.deepEqual(res.regions, [{ x: 60, y: 70, w: 10, h: 10, pixels: 100 }]);

  const diff = decodePng(fs.readFileSync(path.join(out, 'a.diff.png')));
  assert.deepEqual([diff.width, diff.height], [100, 100]);
  assert.deepEqual(pixel(diff, 65, 75), [255, 0, 255, 255]);
  const g = pixel(diff, 0, 0);
  assert.ok(g[0] === g[1] && g[1] === g[2] && g[0] > 150 && g[0] < 200, `half-contrast grey, got ${g}`);

  const strict = JSON.parse(yoink(['compare', a, b, '--out', out, '--max-diff-pct', '0.5', '--json']).stdout);
  assert.equal(strict.pass, false);
});

test('changes within the channel threshold do not count; regions in separate cells stay separate, largest first', () => {
  const dir = tmpDir();
  const [a, b] = pair(dir, (img) => {
    fillRect(img, 80, 80, 5, 5, [245, 245, 245, 255]);
    fillRect(img, 0, 90, 4, 4, [0, 0, 0, 255]);
    fillRect(img, 50, 0, 6, 6, [0, 0, 0, 255]);
  });
  const res = JSON.parse(yoink(['compare', a, b, '--out', path.join(dir, 'o'), '--json']).stdout);
  assert.deepEqual(res.regions, [{ x: 50, y: 0, w: 6, h: 6, pixels: 36 }, { x: 0, y: 90, w: 4, h: 4, pixels: 16 }]);
  assert.equal(res.diff_pct, 0.52);
});

test('a dimension mismatch fails, compares on the union canvas, and the side-by-side has the expected size', () => {
  const dir = tmpDir();
  const a = writePng(path.join(dir, 'a.png'), solid(100, 100, WHITE));
  const b = writePng(path.join(dir, 'b.png'), solid(100, 90, WHITE));
  const out = path.join(dir, 'out');
  const r = yoink(['compare', a, b, '--out', out, '--json']);
  assert.equal(r.code, 1);
  const res = JSON.parse(r.stdout);
  assert.equal(res.pass, false);
  assert.equal(res.dimensions_equal, false);
  assert.equal(res.diff_pct, 10);
  const side = decodePng(fs.readFileSync(path.join(out, 'a.side.png')));
  // source 100 + clone 100 + diff 100, with 16 px gutters around and between: 4 x 16.
  assert.deepEqual([side.width, side.height], [16 * 4 + 300, 100 + 32]);
  assert.deepEqual(pixel(side, 0, 0), [128, 128, 128, 255]);
  assert.deepEqual(pixel(side, 16, 16), WHITE);
  assert.deepEqual(pixel(side, 132 + 50, 16 + 95), [128, 128, 128, 255], 'below the shorter clone is gutter grey');
  assert.deepEqual(pixel(side, 248 + 50, 16 + 95), [255, 0, 255, 255], 'the area only the source covers is marked');
});

const TARGET = (extra = '') => [
  'name: Sample', 'slug: sample', 'kind: web', 'urls: [https://sample.test]',
  'clone:', '  path: clone', extra, '',
].join('\n');

function rel(run, file) {
  return path.relative(run, file).split(path.sep).join('/');
}

// A source side and a clone side as Y drive and Y manifest describe them in formats.md.
function makeSyntheticRun({ withClone = true, target = TARGET() } = {}) {
  const run = makeRun(target);
  const S = (...p) => path.join(run, 'screens', ...p);
  const C = (...p) => path.join(run, 'clone-screens', ...p);
  const base = () => fillRect(solid(120, 80, WHITE), 10, 10, 40, 12, INK);

  const shots = { source: [], clone: [] };
  const addShot = (side, id, img) => {
    const dir = side === 'source' ? S : C;
    const file = writePng(dir('shots', `${id}.png`), img);
    const [screen, state, viewport] = id.split('.');
    const text = writeJsonFile(dir('text', `${id}.json`), side === 'source'
      ? [{ text: 'Render a toast', tag: 'button', role: 'button' }]
      : [{ text: 'Render a toast', tag: 'button', role: 'button' }, { text: 'Toasts for everyone', tag: 'h1', role: 'heading' }]);
    shots[side].push({ kind: 'shot', id, screen, state, viewport, file: rel(run, file), text: rel(run, text), width: img.width, height: img.height, dpr: 1 });
  };
  addShot('source', 'home.default.desktop', base());
  addShot('clone', 'home.default.desktop', base());
  addShot('source', 'home.menu.desktop', base());
  addShot('clone', 'home.menu.desktop', fillRect(base(), 60, 40, 30, 30, [200, 30, 30, 255]));
  addShot('source', 'home.error.desktop', base());

  const motion = { source: [], clone: [] };
  const addMotion = (side, id, file, how) => motion[side].push({ kind: 'motion', id, name: id.split('.')[0], viewport: 'desktop', file: rel(run, file), how });
  addMotion('source', 'toast-enter.desktop', writeJsonFile(S('motion', 'toast-enter.desktop.trace.json'), makeTrace()), 'trace');
  addMotion('clone', 'toast-enter.desktop', writeJsonFile(C('motion', 'toast-enter.desktop.trace.json'), makeTrace({ duration: 410 })), 'trace');
  addMotion('source', 'menu-open.desktop', writeJsonFile(S('motion', 'menu-open.desktop.trace.json'), makeTrace({ name: 'menu-open', duration: 200 })), 'trace');
  addMotion('clone', 'menu-open.desktop', writeJsonFile(C('motion', 'menu-open.desktop.trace.json'),
    makeTrace({ name: 'menu-open', duration: 200, bezier: [0.42, 0, 0.58, 1], easing: 'ease-in-out' })), 'trace');
  addMotion('source', 'slide.desktop', makeFrames(S('motion', 'slide.desktop.frames')), 'frames');
  addMotion('clone', 'slide.desktop', makeFrames(C('motion', 'slide.desktop.frames'), { moving: 30, total: 50 }), 'frames');

  const probes = { source: [], clone: [] };
  const addProbe = (side, id, value) => {
    const file = writeJsonFile((side === 'source' ? S : C)('probes', `${id}.json`), { name: id.split('.')[0], value });
    probes[side].push({ kind: 'probe', id, name: id.split('.')[0], viewport: 'desktop', file: rel(run, file) });
  };
  addProbe('source', 'toast-stack.desktop', { count: 3, order: ['a', 'b', 'c'] });
  addProbe('clone', 'toast-stack.desktop', { count: 2, order: ['a', 'b'] });
  addProbe('source', 'storage-keys.desktop', ['theme']);
  addProbe('clone', 'storage-keys.desktop', ['theme']);
  addProbe('clone', 'extra.desktop', 1);

  const manifest = (side) => ({
    side, built_at: '2026-12-10T00:00:00Z', viewports: ['desktop'],
    shots: shots[side], motion: motion[side], probes: probes[side],
    coverage: { captured: 0, na: 0, blocked: 0, planned: [] },
  });
  writeJsonFile(S('manifest.json'), manifest('source'));
  writeJsonFile(C('manifest.json'), manifest('clone'));
  writeJsonFile(S('copy.json'), { strings: [
    { key: 'home.render-a-toast', text: 'Render a toast', role: 'button', seen_in: ['home.default.desktop'] },
    { key: 'home.title', text: 'Toasts, quietly', role: 'heading', seen_in: ['home.default.desktop'] },
    { key: 'home.hidden', text: 'Only in the catalogue', role: 'text', seen_in: ['home.default.desktop'] },
  ] });
  writeJsonFile(path.join(run, 'taste', 'tokens.json'), {
    color: {
      ground: { value: '#fcfcfc', role: 'page background', how: 'measured', evidence: 'taste/measure/digest.json#color.ground_shares[0]' },
      ink: { value: '#171717', role: 'text', how: 'measured', evidence: '…' },
    },
    type: { body: { value: { size: '14px', line: '20px', weight: 400, tracking: '0' }, role: 'body', how: 'measured', evidence: '…' } },
    motion: { enter: { value: { duration: '400ms', easing: 'ease' }, role: 'enter', how: 'measured', evidence: '…' } },
    radius: {}, space: {}, border: {}, shadow: {}, sound: {}, font: {},
  });

  if (withClone) {
    const clone = path.join(run, 'clone');
    writeJsonFile(path.join(clone, 'yoink.clone.json'), { stack: 'web', run: '../', slug: 'sample',
      layers: { tokens: 'tokens', components: 'components', copy: 'copy', assets: 'assets', behavior: 'behavior', screens: 'screens' } });
    writeJsonFile(path.join(clone, 'copy', 'catalog.json'), { 'home.render-a-toast': 'Render a toast', 'home.title': 'Toasts for everyone',
      'home.hidden': 'Only in the catalogue' });
    writeJsonFile(path.join(clone, 'tokens', 'tokens.json'), {
      color: { ground: { value: '#fcfcfc' }, ink: { value: '#171717' } },
      type: { body: { value: { size: '14px', line: '20px', weight: 400, tracking: '0' } } },
      motion: { enter: { value: { duration: '300ms', easing: 'ease' } } },
    });
    fs.mkdirSync(path.join(clone, 'components', 'button'), { recursive: true });
    fs.writeFileSync(path.join(clone, 'components', 'button', 'button.css'),
      '.button { background: var(--color-ground); font-size: var(--type-body-size); }\n.x { color: var(--color-ink-soft); }\n');
  }
  return run;
}

test('compare on a synthetic run writes report.json in the documented shape and exits 1 on failures', () => {
  const run = makeSyntheticRun();
  const r = yoink(['compare', '--run', run]);
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stdout, /round 1: /);
  const dir = path.join(run, 'parity', 'round-1');
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'));
  assert.equal(report.round, 1);
  assert.ok(!Number.isNaN(Date.parse(report.at)));
  assert.deepEqual(report.thresholds, { channel: 16, max_diff_pct: 1, timing_ms: 17, timing_pct: 5, curve_dev: 0.05, loosened: false });
  const byId = Object.fromEntries(report.results.map((x) => [x.id, x]));

  const ok = byId['home.default.desktop'];
  assert.equal(ok.type, 'pixel');
  assert.equal(ok.pass, true);
  assert.equal(ok.diff_pct, 0);
  assert.equal(ok.dimensions_equal, true);
  assert.equal(ok.source, 'screens/shots/home.default.desktop.png');
  assert.equal(ok.clone, 'clone-screens/shots/home.default.desktop.png');
  assert.equal(ok.side, 'parity/round-1/home.default.desktop.side.png');
  assert.equal(ok.diff, 'parity/round-1/home.default.desktop.diff.png');
  const side = decodePng(fs.readFileSync(path.join(run, ok.side)));
  assert.deepEqual([side.width, side.height], [16 * 4 + 360, 80 + 32]);

  const menu = byId['home.menu.desktop'];
  assert.equal(menu.pass, false);
  assert.equal(menu.diff_pct, 9.38);
  assert.deepEqual(menu.regions, [{ x: 60, y: 40, w: 30, h: 30, pixels: 900 }]);

  const toast = byId['toast-enter.desktop'];
  assert.equal(toast.type, 'timing');
  assert.equal(toast.pass, true, JSON.stringify(toast));
  assert.equal(toast.duration_delta_ms, 10);
  assert.ok(toast.curve_max_dev <= 0.05);
  assert.equal(toast.easing_equal, true);

  const menuOpen = byId['menu-open.desktop'];
  assert.equal(menuOpen.easing_equal, false);
  assert.equal(menuOpen.pass, false, 'declared easings differ on two traces');

  const slide = byId['slide.desktop'];
  assert.equal(slide.type, 'timing');
  assert.equal(slide.pass, false);
  assert.ok(Math.abs(slide.duration_delta_ms - 166.7) < 1, String(slide.duration_delta_ms));
  assert.equal(slide.easing_equal, null);

  assert.deepEqual(byId['toast-stack.desktop'], { id: 'toast-stack.desktop', type: 'probe', pass: false,
    diffs: [{ path: 'count', source: 3, clone: 2 }, { path: 'order[2]', source: 'c', clone: null }] });
  assert.equal(byId['storage-keys.desktop'].pass, true);

  assert.equal(byId['home.render-a-toast'].type, 'string');
  assert.equal(byId['home.render-a-toast'].pass, true);
  assert.equal(byId['home.title'].pass, false);
  assert.equal(byId['home.hidden'].pass, false, 'in the catalogue but never rendered');

  assert.equal(byId['color.ground'].type, 'value');
  assert.equal(byId['color.ground'].pass, true);
  assert.equal(byId['type.body'].pass, true, 'an object token is used through one of its keys');
  assert.equal(byId['color.ink'].pass, false, '--color-ink-soft is not a use of --color-ink');
  assert.equal(byId['motion.enter'].pass, false);

  assert.deepEqual(report.missing, { clone: ['home.error.desktop'], source: ['extra.desktop'] });
  const pass = report.results.filter((x) => x.pass).length;
  assert.deepEqual(report.summary, { pass, fail: report.results.length - pass, missing: 1 });
  assert.equal(pass, 6);

  const md = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
  assert.ok(md.indexOf('## Failures') < md.indexOf('## Passes'));
  assert.match(md, /\| home\.menu\.desktop \| pixel \| 9\.38% \| parity\/round-1\/home\.menu\.desktop\.side\.png \|/);
  assert.match(md, /home\.error\.desktop/);
});

test('rounds number themselves; --only narrows; --round reuses a folder', () => {
  const run = makeSyntheticRun();
  yoink(['compare', '--run', run]);
  const r = yoink(['compare', '--run', run, '--only', 'home.default.desktop', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const rep = JSON.parse(r.stdout);
  assert.equal(rep.round, 2);
  assert.deepEqual(rep.results.map((x) => x.id), ['home.default.desktop']);
  assert.ok(fs.existsSync(path.join(run, 'parity', 'round-2', 'report.json')));
  const again = JSON.parse(yoink(['compare', '--run', run, '--round', '2', '--only', 'home.default.desktop', '--json']).stdout);
  assert.equal(again.round, 2);
  assert.ok(!fs.existsSync(path.join(run, 'parity', 'round-3')));
});

test('thresholds come from target.yaml, flags override, and anything looser is flagged', () => {
  const run = makeSyntheticRun({ target: TARGET('parity:\n  channel_threshold: 8\n  max_diff_pct: 10') });
  const rep = JSON.parse(yoink(['compare', '--run', run, '--only', 'home.menu.desktop', '--json']).stdout);
  assert.equal(rep.thresholds.channel, 8);
  assert.equal(rep.thresholds.max_diff_pct, 10);
  assert.equal(rep.thresholds.loosened, true);
  assert.equal(rep.results[0].pass, true);
  const flagged = JSON.parse(yoink(['compare', '--run', run, '--only', 'home.menu.desktop', '--max-diff-pct', '1', '--json']).stdout);
  assert.equal(flagged.thresholds.max_diff_pct, 1);
  assert.equal(flagged.thresholds.loosened, false);
  assert.equal(flagged.results[0].pass, false);
  assert.match(fs.readFileSync(path.join(run, 'parity', 'round-1', 'report.md'), 'utf8'), /Loosened/);
});

test('without a clone folder, string and value checks are skipped with a note', () => {
  const run = makeSyntheticRun({ withClone: false });
  const r = yoink(['compare', '--run', run, '--json']);
  assert.equal(r.code, 1);
  const rep = JSON.parse(r.stdout);
  assert.ok(!rep.results.some((x) => x.type === 'string' || x.type === 'value'));
  assert.ok(rep.notes.some((n) => /string and value checks skipped/.test(n)));
});

test('compare without a source manifest, or with bad usage, says what is wrong', () => {
  const run = makeRun(TARGET());
  const r = yoink(['compare', '--run', run]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /screens\/manifest\.json/);
  assert.equal(yoink(['compare', 'only-one.png', '--run', run]).code, 2);
  assert.equal(yoink(['compare', 'a.png', 'b.png']).code, 2);
});

test('an interrupted source trace needs the clone to jump the same way, within 0.05', () => {
  const run = makeRun(TARGET());
  const motion = { source: [], clone: [] };
  const add = (side, name, interrupt) => {
    const dir = side === 'source' ? 'screens' : 'clone-screens';
    const file = writeJsonFile(path.join(run, dir, 'motion', `${name}.desktop.trace.json`),
      { ...makeTrace({ name }), ...(interrupt ? { interrupt } : {}) });
    motion[side].push({ kind: 'motion', id: `${name}.desktop`, name, viewport: 'desktop', file: rel(run, file), how: 'trace' });
  };
  add('source', 'retarget', { at_ms: 120, jump: 0.04 });
  add('clone', 'retarget', { at_ms: 120, jump: 0.07 });
  add('source', 'restart', { at_ms: 120, jump: 0.04 });
  add('clone', 'restart', { at_ms: 120, jump: 0.6 });
  add('source', 'untested', { at_ms: 120, jump: 0.04 });
  add('clone', 'untested', null);
  add('source', 'plain', null);
  add('clone', 'plain', { at_ms: 120, jump: 0.6 });
  for (const side of ['source', 'clone']) {
    writeJsonFile(path.join(run, side === 'source' ? 'screens' : 'clone-screens', 'manifest.json'), {
      side, built_at: '2026-12-10T00:00:00Z', viewports: ['desktop'], shots: [], motion: motion[side], probes: [],
      coverage: { captured: 0, na: 0, blocked: 0, planned: [] },
    });
  }
  const rep = JSON.parse(yoink(['compare', '--run', run, '--json']).stdout);
  const byId = Object.fromEntries(rep.results.map((x) => [x.id, x]));
  assert.equal(byId['retarget.desktop'].pass, true, JSON.stringify(byId['retarget.desktop']));
  assert.equal(byId['retarget.desktop'].interrupt_jump_delta, 0.03);
  assert.equal(byId['restart.desktop'].pass, false);
  assert.equal(byId['restart.desktop'].interrupt_jump_delta, 0.56);
  assert.equal(byId['untested.desktop'].pass, false);
  assert.equal(byId['untested.desktop'].interrupt_jump_delta, null);
  assert.equal(byId['plain.desktop'].pass, true, 'only the source decides whether the jump is checked');
  assert.equal('interrupt_jump_delta' in byId['plain.desktop'], false);
});
