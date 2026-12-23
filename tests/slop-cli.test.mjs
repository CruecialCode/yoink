// Y slop through the CLI: lint, scan (with and without a run), refresh and the queue. No network:
// refresh reads a local fixture, and every temp catalog lists no sources.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findChrome } from '../scripts/lib/cdp.mjs';
import { ROOT, makeRun, tmpDir } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { parseYaml } from '../scripts/lib/yaml.mjs';

const FIX = path.join(ROOT, 'tests', 'fixtures', 'slop-page');
const CATALOG = path.join(ROOT, 'catalog', 'slop');

const TARGET = ['name: Fixture', 'slug: fixture', 'kind: web', 'urls:', '  - http://127.0.0.1:9/generated.html', 'clone:', '  url: http://127.0.0.1:9/crafted.html', ''].join('\n');

function placeMeasure(run, page, dir = 'taste/measure') {
  const m = path.join(run, dir);
  fs.mkdirSync(m, { recursive: true });
  fs.copyFileSync(path.join(FIX, `${page}.digest.json`), path.join(m, 'digest.json'));
  fs.copyFileSync(path.join(FIX, `${page}.css`), path.join(m, 'styles.css'));
  fs.copyFileSync(path.join(FIX, `${page}.copy.json`), path.join(m, 'copy.json'));
  fs.copyFileSync(path.join(FIX, `${page}.dom.html`), path.join(m, 'dom.html'));
}

function catalogCopy() {
  const dir = tmpDir('yoink-catalog-');
  for (const f of fs.readdirSync(CATALOG)) fs.copyFileSync(path.join(CATALOG, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'sources.yaml'), 'sources: []\n');
  return dir;
}

const snapshot = (dir) => Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

describe('slop lint', { concurrency: true }, () => {
  test('passes on the real catalog with counts per area', async () => {
    const r = await yoinkAsync(['slop', 'lint']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /entries: visual \d+, layout \d+, copy \d+, motion \d+, interaction \d+, imagery \d+, code \d+\. ok/);
  });

  test('fails on a broken copy, one line per problem', async () => {
    const dir = catalogCopy();
    const visual = fs.readFileSync(path.join(dir, 'visual.yaml'), 'utf8');
    fs.writeFileSync(path.join(dir, 'visual.yaml'), visual.replace('severity: 3', 'severity: 7').replace(/\n    sources:\n      - https:\/\/www\.claude\.com\/blog\/improving-frontend-design-through-skills\n      - https:\/\/dev\.to[^\n]*\n      - https:\/\/raw[^\n]*\n/, '\n'));
    const r = await yoinkAsync(['slop', 'lint', '--catalog', dir, '--json']);
    assert.equal(r.code, 1);
    const out = JSON.parse(r.stdout);
    assert.ok(out.problems.some((p) => p.id === 'visual-indigo-gradient' && /severity "7"/.test(p.problem)), JSON.stringify(out.problems));
    assert.ok(out.problems.some((p) => p.id === 'visual-indigo-gradient' && /missing sources/.test(p.problem)), JSON.stringify(out.problems));
  });

  test('fails when the catalog has fewer than 60 entries', async () => {
    const dir = catalogCopy();
    fs.writeFileSync(path.join(dir, 'copy.yaml'), 'entries: []\n');
    fs.writeFileSync(path.join(dir, 'visual.yaml'), 'entries: []\n');
    const r = await yoinkAsync(['slop', 'lint', '--catalog', dir]);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /needs at least 60/);
  });
});

describe('slop scan', { concurrency: true }, () => {
  test('in a run, without a browser: writes intent/slop-candidates.json per slop.md', async () => {
    const run = makeRun(TARGET);
    placeMeasure(run, 'generated');
    const r = await yoinkAsync(['slop', 'scan', '--no-browser', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(run, 'intent', 'slop-candidates.json'), 'utf8'));
    assert.equal(out.side, 'source');
    assert.match(out.scanned_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    assert.ok(out.catalog.entries >= 60);
    assert.deepEqual(out.inputs, {
      digest: 'taste/measure/digest.json', copy: 'taste/measure/copy.json', stylesheet: 'taste/measure/styles.css',
      html: 'taste/measure/dom.html', page: null,
    });
    assert.ok(out.candidates.length >= 20);
    const c = out.candidates.find((x) => x.id === 'visual-indigo-gradient');
    assert.equal(c.area, 'visual');
    assert.equal(c.severity, 3);
    assert.ok(c.intentional_when);
    assert.ok(c.questions.length >= 1);
    assert.deepEqual(c.hits.map((h) => h.kind), ['test', 'css']);
    assert.equal(c.hits[0].evidence, 'taste/measure/digest.json#gradient');
    assert.ok(out.skipped.length > 0 && out.skipped.every((s) => s.why === 'no browser (--no-browser)'));
    assert.deepEqual(out.judge_only.map((j) => j.id).sort(), ['code-component-drift', 'imagery-crude-svg-illustration', 'layout-hero-misses-screen']);
    assert.equal(out.score.hits, out.candidates.length);
    assert.equal(out.score.weighted, out.candidates.reduce((a, x) => a + x.severity, 0));
    assert.equal(Object.values(out.score.by_area).reduce((a, b) => a + b, 0), out.candidates.length);
    assert.match(r.stdout, /^3  visual-indigo-gradient  \(gradient-hue, css classes\)$/m);
    assert.match(r.stdout, /skipped \(no browser \(--no-browser\)\)/);
    assert.equal(fs.existsSync(path.join(run, 'actions.jsonl')), false, 'no page, nothing to log');
  });

  test('screens/copy.json is preferred over the measure copy', async () => {
    const run = makeRun(TARGET);
    placeMeasure(run, 'crafted');
    fs.mkdirSync(path.join(run, 'screens'), { recursive: true });
    fs.writeFileSync(path.join(run, 'screens', 'copy.json'), JSON.stringify({ strings: [{ key: 'home.x', text: 'Unlock seamless, effortless, next-level synergy', role: 'text' }] }));
    const r = await yoinkAsync(['slop', 'scan', '--no-browser', '--run', run, '--json']);
    const out = JSON.parse(r.stdout);
    assert.equal(out.inputs.copy, 'screens/copy.json');
    assert.ok(out.candidates.some((c) => c.id === 'copy-launch-buzzwords'));
  });

  test('--side clone reads parity/measure and writes parity/slop-candidates.json', async () => {
    const run = makeRun(TARGET);
    placeMeasure(run, 'crafted', 'parity/measure');
    const r = await yoinkAsync(['slop', 'scan', '--side', 'clone', '--no-browser', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(run, 'parity', 'slop-candidates.json'), 'utf8'));
    assert.equal(out.side, 'clone');
    assert.equal(out.inputs.digest, 'parity/measure/digest.json');
    assert.ok(out.candidates.length <= 2);
    assert.equal(fs.existsSync(path.join(run, 'intent', 'slop-candidates.json')), false);
  });

  test('without a run it needs --digest, and says so', async () => {
    const dir = tmpDir();
    const missing = await yoinkAsync(['slop', 'scan', '--url', 'https://example.test/', '--out', path.join(dir, 'o.json')], { cwd: dir });
    assert.equal(missing.code, 2);
    assert.match(missing.stderr, /measures nothing itself: pass --digest/);
    fs.copyFileSync(path.join(FIX, 'crafted.digest.json'), path.join(dir, 'digest.json'));
    fs.copyFileSync(path.join(FIX, 'crafted.copy.json'), path.join(dir, 'copy.json'));
    const ok = await yoinkAsync(['slop', 'scan', '--digest', path.join(dir, 'digest.json'), '--out', path.join(dir, 'o.json'), '--no-browser'], { cwd: dir });
    assert.equal(ok.code, 0, ok.stderr);
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'o.json'), 'utf8'));
    assert.equal(out.inputs.stylesheet, null);
    assert.ok(out.skipped.some((s) => /no styles\.css/.test(s.why)) || out.skipped.length > 0);
  });

  test('nothing measured: a clear error', async () => {
    const run = makeRun(TARGET);
    const r = await yoinkAsync(['slop', 'scan', '--no-browser', '--run', run]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /nothing to scan.*Y measure/);
  });

  test('a missing Chrome binary leaves a logged read and a diagnostic', async () => {
    const run = makeRun(TARGET);
    placeMeasure(run, 'generated');
    const r = await yoinkAsync(['slop', 'scan', '--run', run, '--chrome', path.join(run, 'missing-browser'), '--json']);
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.inputs.page, null);
    assert.ok(out.candidates.length >= 20);
    assert.ok(out.skipped.some((s) => s.id === 'layout-icon-card-row' && s.why === 'no browser: Chrome was not found'), JSON.stringify(out.skipped.slice(0, 3)));
    const log = fs.readFileSync(path.join(run, 'actions.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(log.length, 1);
    assert.equal(log[0].class, 'read');
    assert.equal(log[0].decision, 'allowed');
  });

  test('live: the fixture pages in Chrome separate as they do from the digests', { skip: !findChrome() && 'Chrome not installed' }, async () => {
    const { start } = await import('./fixtures/slop-page/server.mjs');
    const server = await start({ port: 0 });
    try {
      const counts = {};
      for (const page of ['generated', 'crafted']) {
        const run = makeRun(TARGET.replace('http://127.0.0.1:9/generated.html', `${server.url}${page}.html`));
        placeMeasure(run, page);
        const r = await yoinkAsync(['slop', 'scan', '--run', run, '--json']);
        assert.equal(r.code, 0, r.stderr);
        const out = JSON.parse(r.stdout);
        assert.ok(out.inputs.page, JSON.stringify(out.skipped.slice(0, 3)));
        counts[page] = out.candidates.length;
      }
      assert.ok(counts.generated >= 20 && counts.crafted <= 2, JSON.stringify(counts));
    } finally {
      await server.close();
    }
  });
});

describe('slop refresh and queue', { concurrency: true }, () => {
  test('refresh queues sentences that name a tell, never touches an area file, and is idempotent', async () => {
    const dir = catalogCopy();
    const before = snapshot(dir);
    const src = path.join(FIX, 'tells.html');
    const r = await yoinkAsync(['slop', 'refresh', '--catalog', dir, '--from', src, '--json']);
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.added.length, 3, JSON.stringify(out.added.map((a) => a.excerpt)));
    assert.ok(out.added.every((a) => /^q-[0-9a-f]{8}$/.test(a.id) && a.status === 'pending' && a.source === src && /^\d{4}-\d\d-\d\d$/.test(a.found_at)));
    const excerpts = out.added.map((a) => a.excerpt).join('\n');
    assert.match(excerpts, /biggest giveaway/);
    assert.match(excerpts, /Success! after every click/);
    assert.doesNotMatch(excerpts, /Lucide glyph/, 'already quoted in a looks_like');
    assert.doesNotMatch(excerpts, /weather|in a script|in CSS/);
    const after = snapshot(dir);
    for (const f of Object.keys(before)) if (f !== 'queue.yaml') assert.equal(after[f], before[f], `${f} changed`);
    const queue = parseYaml(after['queue.yaml']).queue;
    assert.equal(queue.length, 3);
    assert.deepEqual(queue.map((q) => q.excerpt), out.added.map((a) => a.excerpt));

    const again = await yoinkAsync(['slop', 'refresh', '--catalog', dir, '--from', src, '--json']);
    assert.equal(JSON.parse(again.stdout).added.length, 0);
    assert.equal(fs.readFileSync(path.join(dir, 'queue.yaml'), 'utf8'), after['queue.yaml']);
  });

  test('refresh --dry-run writes nothing; a source that cannot be read is reported and skipped', async () => {
    const dir = catalogCopy();
    const r = await yoinkAsync(['slop', 'refresh', '--catalog', dir, '--from', path.join(FIX, 'tells.html'), '--from', path.join(FIX, 'missing.txt'), '--dry-run']);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /skipped .*missing\.txt/);
    assert.match(r.stdout, /3 new candidates \(dry run: nothing written\)/);
    assert.equal(fs.readFileSync(path.join(dir, 'queue.yaml'), 'utf8'), 'queue: []\n');
  });

  test('accept writes a TODO skeleton that fails lint; reject needs a reason', async () => {
    const dir = catalogCopy();
    await yoinkAsync(['slop', 'refresh', '--catalog', dir, '--from', path.join(FIX, 'tells.html')]);
    const list = await yoinkAsync(['slop', 'queue', 'list', '--catalog', dir, '--json']);
    const [a, b] = JSON.parse(list.stdout).pending;
    const acc = await yoinkAsync(['slop', 'queue', 'accept', a.id, '--area', 'imagery', '--catalog', dir]);
    assert.equal(acc.code, 0, acc.stderr);
    const hash = a.id.slice(2);
    const imagery = fs.readFileSync(path.join(dir, 'imagery.yaml'), 'utf8');
    assert.match(imagery, new RegExp(`  - id: imagery-todo-${hash}\\n    name: TODO\\n`));
    const parsed = parseYaml(imagery).entries.find((e) => e.id === `imagery-todo-${hash}`);
    assert.equal(parsed.looks_like, a.excerpt);
    assert.deepEqual(parsed.sources, [a.source]);
    const lint = await yoinkAsync(['slop', 'lint', '--catalog', dir, '--json']);
    assert.equal(lint.code, 1);
    const problems = JSON.parse(lint.stdout).problems.filter((p) => p.id === `imagery-todo-${hash}`).map((p) => p.problem);
    assert.ok(problems.includes('name still says TODO') && problems.some((p) => /severity "TODO"/.test(p)), JSON.stringify(problems));

    const noReason = await yoinkAsync(['slop', 'queue', 'reject', b.id, '--catalog', dir]);
    assert.equal(noReason.code, 2);
    const rej = await yoinkAsync(['slop', 'queue', 'reject', b.id, '--reason', 'Already covered by the glow entry', '--catalog', dir]);
    assert.equal(rej.code, 0, rej.stderr);
    const queue = parseYaml(fs.readFileSync(path.join(dir, 'queue.yaml'), 'utf8')).queue;
    assert.deepEqual(queue.find((q) => q.id === a.id), { ...a, status: 'accepted', area: 'imagery', entry: `imagery-todo-${hash}` });
    assert.equal(queue.find((q) => q.id === b.id).status, 'rejected');
    assert.equal(queue.find((q) => q.id === b.id).reason, 'Already covered by the glow entry');
    const twice = await yoinkAsync(['slop', 'queue', 'accept', a.id, '--area', 'imagery', '--catalog', dir]);
    assert.equal(twice.code, 1);
    assert.match(twice.stderr, /already accepted/);
  });
});
