import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { tmpDir, yoink, makeRun } from './_helpers.mjs';
import { lintLayers } from '../scripts/commands/lint-layers.mjs';
import { neutralName } from '../scripts/commands/scaffold.mjs';
import { tokensToCss } from '../scripts/commands/tokens.mjs';

const TARGET = `name: Zentrix Notes
slug: zentrix
kind: web
urls:
  - https://zentrix.example
intent:
  - id: brand
    change: our own name and voice
    layers: [copy, assets]
  - id: backend
    change: our own sync service
    layers: [behavior]
`;

// A small synthetic run: tokens, copy, assets, flows, a digest and two intent entries.
export function syntheticRun() {
  const run = makeRun(TARGET);
  const w = (rel, value) => {
    const p = path.join(run, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
  };
  w('taste/tokens.json', {
    color: {
      ground: { value: '#fcfcfc', role: 'page background', how: 'measured', evidence: 'x' },
      ink: { value: '#171717', role: 'primary text', how: 'measured', evidence: 'x' },
      accent: { value: '#0a72ef', role: 'focus', how: 'measured', evidence: 'x' },
    },
    font: { sans: { value: 'Inter, system-ui, sans-serif', role: 'interface', how: 'measured', evidence: 'x', swap: null } },
    type: { body: { value: { size: '14px', line: '20px', weight: 400, tracking: '0' }, role: 'body', how: 'measured', evidence: 'x' } },
    radius: { control: { value: '6px', role: 'buttons', how: 'measured', evidence: 'x' } },
    space: { 2: { value: '8px', role: 'x', how: 'measured', evidence: 'x' }, 4: { value: '16px', role: 'x', how: 'measured', evidence: 'x' } },
    border: {}, shadow: {},
    motion: { hover: { value: { duration: '150ms', easing: 'ease' }, role: 'hover', how: 'measured', evidence: 'x' } },
    sound: {},
  });
  w('screens/copy.json', {
    strings: [
      { key: 'home.render-a-toast', text: 'Render a toast', role: 'button', seen_in: [] },
      { key: 'home.zentrix-notes-is-fast', text: 'Zentrix Notes is fast', role: 'heading', seen_in: [] },
    ],
  });
  w('taste/measure/assets.json', {
    assets: [
      { kind: 'font', url: 'https://cdn.zentrix.example/inter-var.woff2?v=3', bytes: 21000, used_by: 'body text' },
      { kind: 'image', url: 'https://cdn.zentrix.example/hero.png', bytes: 90000, used_by: 'hero' },
      { kind: 'svg', url: 'https://cdn.zentrix.example/logo.svg', bytes: 900, used_by: 'zentrix logo' },
      { kind: 'audio', url: 'https://cdn.zentrix.example/pop.mp3', bytes: 4000, used_by: '' },
    ],
  });
  w('taste/measure/digest.json', { meta: { title: 'Toasts' }, counts: { min_text_px: 13, text_sizes: 4, colors: 6 } });
  w('screens/flows.md', '# Flows\n\n## Render a toast\nClick the button; a toast enters from below.\n');
  return run;
}

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const readJ = (dir, rel) => JSON.parse(read(dir, rel));

test('scaffold --stack web from no run: neutral defaults, every layer, lint clean', async () => {
  const out = path.join(tmpDir(), 'clone');
  const r = yoink(['scaffold', out, '--json'], { cwd: tmpDir() });
  assert.equal(r.code, 0, r.stderr);
  const res = JSON.parse(r.stdout);
  assert.equal(res.run, null);
  assert.deepEqual(res.hints, { 'clone.stack': 'web', 'clone.url': 'http://127.0.0.1:4173', 'clone.start': 'node serve.mjs' });
  for (const rel of ['yoink.clone.json', 'seams.md', 'README.md', '.gitignore', 'tokens/tokens.json', 'tokens/tokens.css',
    'copy/catalog.json', 'assets/slots.json', 'behavior/adapters/backend.js', 'behavior/adapters/backend.local.js',
    'behavior/adapters/index.js', 'behavior/flows.md', 'index.html', 'src/main.js', 'src/lib/t.js', 'src/lib/asset.js',
    'components/button/button.js', 'components/button/button.css', 'screens/home.js', 'serve.mjs']) {
    assert.ok(fs.existsSync(path.join(out, rel)), `missing ${rel}`);
  }
  assert.ok(fs.statSync(path.join(out, 'assets', 'reference')).isDirectory());
  assert.match(read(out, '.gitignore'), /^assets\/reference\/$/m);
  assert.match(read(out, '.gitignore'), /^node_modules\/$/m);
  assert.ok(read(out, 'README.md').split('\n').length <= 16);
  const cfg = readJ(out, 'yoink.clone.json');
  assert.equal(cfg.stack, 'web');
  assert.deepEqual(cfg.names_forbidden, []);
  assert.match(read(out, 'tokens/tokens.css'), /--type-body-size: 15px;/);
  assert.doesNotMatch(read(out, 'behavior/adapters/index.js'), /YOINK-SEAM/);
  assert.match(read(out, 'components/button/button.js'), /^\/\/ evidence: /m);
  const lint = await lintLayers(out);
  assert.deepEqual(lint.errors, []);
  assert.equal(yoink(['lint-layers', out]).code, 0);
});

test('scaffold seeds tokens, catalogue, slots, flows and seams from a run', async () => {
  const run = syntheticRun();
  const out = path.join(run, 'clone');
  const r = yoink(['scaffold', out, '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const res = JSON.parse(r.stdout);
  assert.deepEqual(res.seeded.sort(), ['screens/copy.json', 'screens/flows.md', 'taste/measure/assets.json', 'taste/tokens.json', 'target.yaml intent'].sort());

  assert.equal(read(out, 'tokens/tokens.json'), read(run, 'taste/tokens.json'));
  const css = read(out, 'tokens/tokens.css');
  assert.equal(css, tokensToCss(readJ(run, 'taste/tokens.json')));
  assert.equal(yoink(['tokens', 'build', out]).code, 0);
  assert.equal(read(out, 'tokens/tokens.css'), css);
  for (const v of ['--color-ground: #fcfcfc;', '--type-body-size: 14px;', '--motion-hover-duration: 150ms;', '--motion-hover-easing: ease;']) {
    assert.ok(css.includes(v), v);
  }

  const catalog = readJ(out, 'copy/catalog.json');
  assert.equal(catalog['home.render-a-toast'], 'Render a toast');
  assert.equal(catalog['home.product-is-fast'], 'Zentrix Notes is fast');
  assert.ok(!('home.zentrix-notes-is-fast' in catalog));
  assert.deepEqual(res.renamed, [{ from: 'home.zentrix-notes-is-fast', to: 'home.product-is-fast' }]);

  const { slots } = readJ(out, 'assets/slots.json');
  assert.deepEqual(slots.map((s) => s.id), ['font-body-text', 'image-hero', 'icon-logo', 'sound-pop']);
  for (const s of slots) {
    assert.equal(s.license, 'unknown');
    assert.equal(s.reference, null);
    assert.equal(s.ours, null);
    assert.match(s.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.deepEqual(Object.keys(s), ['id', 'kind', 'role', 'source_url', 'reference', 'license', 'match', 'upgrade', 'ours', 'made_by']);
  }
  assert.deepEqual(readJ(out, 'assets/prompts.json'), {});
  assert.equal(slots[0].source_url, 'https://cdn.zentrix.example/inter-var.woff2');

  assert.match(read(out, 'behavior/flows.md'), /Render a toast/);
  const seams = read(out, 'seams.md');
  assert.match(seams, /^\| brand \| our own name and voice \| copy, assets \|  \| planned \|$/m);
  assert.match(seams, /^- Smallest text 13 px; no new size below it\.$/m);
  assert.match(seams, /## Accepted breaches/);
  assert.match(read(out, 'behavior/adapters/index.js'), /YOINK-SEAM:backend/);

  const cfg = readJ(out, 'yoink.clone.json');
  assert.equal(cfg.run, '../');
  assert.equal(cfg.slug, 'zentrix');
  assert.ok(cfg.names_forbidden.includes('zentrix'));

  assert.deepEqual((await lintLayers(out)).errors, []);
  // The proprietary, unfilled slots fail a public lint.
  const pub = await lintLayers(out, { publicUse: true });
  assert.ok(pub.errors.some((e) => e.rule === 'L3' && /slot "font-body-text"/.test(e.message)));
  assert.ok(pub.errors.some((e) => e.rule === 'L5' && /home\.product-is-fast/.test(e.message)));
  assert.equal(yoink(['lint-layers', out, '--public']).code, 1);
});

test('scaffold uses the run seams.md when there is one, and finds the run from the clone parent', async () => {
  const run = syntheticRun();
  fs.writeFileSync(path.join(run, 'seams.md'), '## Seams\n| id | intent | layer | where | status |\n|---|---|---|---|---|\n| ai | swap the model | behavior | behavior/adapters/ai.js | planned |\n\n## Restraint: what the divergence must keep\n- 1 accent colour.\n\n## Accepted breaches\n- (none)\n');
  const out = path.join(run, 'clone');
  const r = yoink(['scaffold', out], { cwd: tmpDir() });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(read(out, 'seams.md'), read(run, 'seams.md'));
  assert.doesNotMatch(read(out, 'behavior/adapters/index.js'), /YOINK-SEAM/);
});

test('scaffold --stack react: package, vite config, jsx, nothing installed, lint clean', async () => {
  for (const withRun of [false, true]) {
    const run = withRun ? syntheticRun() : null;
    const out = path.join(withRun ? run : tmpDir(), 'clone');
    const args = ['scaffold', out, '--stack', 'react', '--json', ...(withRun ? ['--run', run] : [])];
    const r = yoink(args, { cwd: tmpDir() });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).hints['clone.start'], 'npm run dev');
    const pkg = readJ(out, 'package.json');
    for (const dep of ['react', 'react-dom']) assert.ok(pkg.dependencies[dep]);
    for (const dep of ['vite', '@vitejs/plugin-react']) assert.ok(pkg.devDependencies[dep]);
    assert.match(pkg.scripts.dev, /--port 4173/);
    assert.match(pkg.scripts.preview, /--port 4173/);
    assert.ok(pkg.scripts.build);
    for (const rel of ['vite.config.js', 'index.html', 'src/main.jsx', 'src/lib/t.js', 'src/lib/asset.js',
      'components/button/button.jsx', 'components/button/button.css', 'screens/home.jsx', 'screens/home.css']) {
      assert.ok(fs.existsSync(path.join(out, rel)), `missing ${rel}`);
    }
    assert.ok(!fs.existsSync(path.join(out, 'node_modules')));
    assert.ok(!fs.existsSync(path.join(out, 'serve.mjs')));
    assert.deepEqual((await lintLayers(out)).errors, [], `react lint (run: ${withRun})`);
  }
});

test('scaffold refuses a non-empty folder; --force adds only missing files', () => {
  const out = path.join(tmpDir(), 'clone');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'README.md'), 'mine\n');
  let r = yoink(['scaffold', out], { cwd: tmpDir() });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /not empty.*--force/);
  assert.equal(fs.readdirSync(out).length, 1);
  r = yoink(['scaffold', out, '--force', '--json'], { cwd: tmpDir() });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).kept, ['README.md']);
  assert.equal(read(out, 'README.md'), 'mine\n');
  assert.ok(fs.existsSync(path.join(out, 'serve.mjs')));
  assert.equal(yoink(['scaffold', out, '--stack', 'vue'], { cwd: tmpDir() }).code, 2);
});

test('tokens cannot close their CSS rule or the canvas style element', () => {
  for (const value of ['#000;} body{color:red', '</style>']) {
    assert.throws(() => tokensToCss({ color: { bad: { value } } }), /invalid CSS token/);
  }
});

test('catalogue names replace source names and leave neutral names alone', () => {
  assert.equal(neutralName('hero.zentrix-sync', ['zentrix']), 'hero.product-sync');
  assert.equal(neutralName('hero.title', ['zentrix']), 'hero.title');
});

function get(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathname }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

test('the web scaffold serve.mjs serves the page, its CSS and JS on a free loopback port', async () => {
  const out = path.join(tmpDir(), 'clone');
  assert.equal(yoink(['scaffold', out], { cwd: tmpDir() }).code, 0);
  const child = spawn(process.execPath, ['serve.mjs'], { cwd: out, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const port = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error(`serve.mjs did not start: ${buf}`)), 10000);
      child.stdout.on('data', (d) => {
        buf += d;
        const m = buf.match(/serving http:\/\/127\.0\.0\.1:(\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      child.on('exit', (code) => reject(new Error(`serve.mjs exited ${code}`)));
    });
    const index = await get(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.type, /^text\/html/);
    const refs = [...index.body.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(refs.some((r) => r.endsWith('.css')) && refs.some((r) => r.endsWith('.js')));
    for (const ref of refs) {
      const res = await get(port, ref);
      assert.equal(res.status, 200, ref);
      assert.match(res.type, ref.endsWith('.css') ? /^text\/css/ : /^text\/javascript/, ref);
    }
    // Modules main.js imports, and the JSON the helpers load.
    for (const [ref, type] of [['/screens/home.js', /^text\/javascript/], ['/components/button/button.js', /^text\/javascript/],
      ['/src/lib/t.js', /^text\/javascript/], ['/copy/catalog.json', /^application\/json/], ['/assets/slots.json', /^application\/json/]]) {
      const res = await get(port, ref);
      assert.equal(res.status, 200, ref);
      assert.match(res.type, type, ref);
    }
    assert.equal((await get(port, '/nope.js')).status, 404);
    assert.equal((await get(port, '/../../etc/passwd')).status, 404);
    assert.equal((await get(port, '/%2e%2e/%2e%2e/etc/passwd')).status, 404);
  } finally {
    child.kill();
    await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.on('exit', resolve)));
  }
});
