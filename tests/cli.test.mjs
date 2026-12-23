import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { yoink, tmpDir, makeRun, YOINK } from './_helpers.mjs';
import { loadTarget, paths } from '../scripts/lib/run.mjs';
import { parseYaml } from '../scripts/lib/yaml.mjs';

const MINE = ['act', 'check-secrets', 'detect', 'hooks', 'init', 'scrub'];

test('help lists every command module with its first usage line', () => {
  const r = yoink(['help']);
  assert.equal(r.code, 0);
  for (const c of MINE) assert.match(r.stdout, new RegExp(`^  ${c}\\s+Y ${c}`, 'm'));
});

test('<command> --help prints the whole usage', () => {
  const r = yoink(['act', '--help']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Y act --stage N/);
  assert.match(r.stdout, /--dry-run classifies without logging/);
  assert.equal(yoink(['help', 'scrub']).stdout.split('\n')[0].startsWith('Y scrub'), true);
});

test('unknown command: exit 2 with the list; no args: the list and exit 2', () => {
  const r = yoink(['nope']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /unknown command "nope"/);
  assert.match(r.stderr, /check-secrets/);
  assert.equal(yoink(['../lib/run']).code, 2);
  assert.equal(yoink([]).code, 2);
});

test('a user error prints "yoink: <message>" without a stack', () => {
  const r = yoink(['init', 'x', '--bogus']);
  assert.equal(r.code, 2);
  assert.equal(r.stderr, 'yoink: unknown flag --bogus\n');
});

test('init creates a valid run, then changes nothing the second time', () => {
  const dir = tmpDir();
  const r = yoink(['init', 'demo', '--kind', 'web', '--url', 'https://example.com', '--dir', dir]);
  assert.equal(r.code, 0, r.stderr);
  const run = path.join(dir, 'demo');
  assert.match(r.stdout, new RegExp(run.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(r.stdout, /next: fill target.yaml, then run stage 0/);

  const t = loadTarget(run);
  assert.equal(t.name, 'Demo');
  assert.equal(t.slug, 'demo');
  assert.deepEqual(t.urls, ['https://example.com']);
  assert.equal(fs.readFileSync(path.join(run, '.gitignore'), 'utf8'), '*\n');
  assert.equal(fs.readFileSync(path.join(run, 'actions.jsonl'), 'utf8'), '');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(run, f), 'utf8'));
  assert.deepEqual(read('claims.json'), { claims: [] });
  assert.deepEqual(read('parity-ledger.json'), { version: 1, target: 'demo', rows: [] });
  assert.deepEqual(read('screens/inventory.json'), { rows: [] });
  const inst = read('instruments.json');
  assert.deepEqual(inst.instruments.map((i) => i.name),
    ['rea', 'cua-driver', 'chrome', 'ffmpeg', 'ffprobe', 'node', 'python3', 'gh', 'playwright']);
  assert.ok(inst.instruments.find((i) => i.name === 'node').available);
  assert.deepEqual(inst.target, { app: { exists: false, runtime: 'unknown', asar: null } });
  for (const d of ['reports', 'taste', 'api', 'raw', 'screens', 'parity']) {
    assert.ok(fs.statSync(path.join(run, d)).isDirectory(), d);
  }

  const before = fs.readdirSync(run).map((f) => [f, fs.statSync(path.join(run, f)).mtimeMs]);
  const again = yoink(['init', 'demo', '--kind', 'electron', '--dir', dir]);
  assert.equal(again.code, 0);
  assert.match(again.stdout, /already exists.*changed nothing/);
  assert.match(again.stdout, /target\.yaml/);
  assert.deepEqual(fs.readdirSync(run).map((f) => [f, fs.statSync(path.join(run, f)).mtimeMs]), before);
  assert.equal(loadTarget(run).kind, 'web');
});

test('init fills name, kind, app and repos from flags, quoting where needed', () => {
  const dir = tmpDir();
  const app = path.join(dir, 'My App.app');
  fs.mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Contents', 'Resources', 'app.asar'), 'x');
  const r = yoink(['init', 'my-app', '--name', 'My App: Pro #1', '--kind', 'electron', '--app', app,
    '--repo', 'https://github.com/a/b', '--repo', 'https://github.com/a/c', '--dir', dir, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.created, true);
  assert.deepEqual(out.problems, []);
  const run = path.join(dir, 'my-app');
  const t = loadTarget(run);
  assert.equal(t.name, 'My App: Pro #1');
  assert.equal(t.kind, 'electron');
  assert.equal(t.app.path, app);
  assert.deepEqual(t.repos, ['https://github.com/a/b', 'https://github.com/a/c']);
  assert.deepEqual(t.urls, []);
  const inst = JSON.parse(fs.readFileSync(path.join(run, 'instruments.json'), 'utf8'));
  assert.deepEqual(inst.target.app, { exists: true, runtime: 'electron', asar: path.join(app, 'Contents', 'Resources', 'app.asar') });
});

test('init without a url says what target.yaml still needs', () => {
  const dir = tmpDir();
  const r = yoink(['init', 'bare', '--dir', dir]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /still needs: a web target needs at least one url/);
  const raw = parseYaml(fs.readFileSync(path.join(dir, 'bare', 'target.yaml'), 'utf8'));
  assert.equal(raw.name, 'Bare');
  assert.deepEqual(raw.urls, []);
});

test('init rejects a slug that is not kebab-case', () => {
  const dir = tmpDir();
  for (const slug of ['Demo', 'my_app', 'a--b', 'x-', 'with space', '9.0']) {
    const r = yoink(['init', slug, '--dir', dir]);
    assert.equal(r.code, 2, slug);
    assert.match(r.stderr, /kebab-case/);
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('detect without a run prints the instruments and writes nothing', () => {
  const dir = tmpDir();
  const r = yoink(['detect', '--json'], { cwd: dir });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.instruments.length, 9);
  for (const i of out.instruments) assert.deepEqual(Object.keys(i), ['name', 'available', 'path', 'version', 'note']);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('detect with a run writes instruments.json and inspects a native app', () => {
  const dir = tmpDir();
  const app = path.join(dir, 'Native.app');
  fs.mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
  const run = makeRun(`name: N\nslug: n\nkind: native-mac\napp:\n  path: ${JSON.stringify(app)}\n`);
  const r = yoink(['detect', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  const inst = JSON.parse(fs.readFileSync(paths(run).instruments, 'utf8'));
  assert.deepEqual(inst.target.app, { exists: true, runtime: 'native', asar: null });
  assert.equal(inst.host.platform, process.platform);
  assert.equal(yoink(['detect', '--run', path.join(dir, 'nowhere')]).code, 2);
});

test('detect lists which key variables are set, by name only: a planted value appears nowhere', () => {
  const dir = tmpDir();
  const run = makeRun('name: N\nslug: n\nkind: web\n');
  const planted = ['plant', 'ed', '-', crypto.randomBytes(12).toString('hex')].join('');
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/_(API_KEY|TOKEN)$|^FAL_KEY$/.test(k)) delete env[k];
  delete env.YOINK_RUN;
  Object.assign(env, { OPENAI_API_KEY: planted, GITHUB_TOKEN: planted, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
  const runIt = (args) => spawnSync(process.execPath, [YOINK, ...args], { cwd: dir, env, encoding: 'utf8', timeout: 30000 });
  const human = runIt(['detect', '--run', run]);
  const json = runIt(['detect', '--json']);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /keys set: OPENAI_API_KEY, GITHUB_TOKEN/);
  const out = JSON.parse(json.stdout);
  assert.equal(out.keys.length, 11);
  for (const k of out.keys) assert.deepEqual(Object.keys(k), ['name', 'set']);
  assert.deepEqual(out.keys.filter((k) => k.set).map((k) => k.name), ['OPENAI_API_KEY', 'GITHUB_TOKEN']);
  const file = fs.readFileSync(paths(run).instruments, 'utf8');
  assert.deepEqual(JSON.parse(file).keys, out.keys);
  const digest = crypto.createHash('sha256').update(planted).digest('hex');
  const written = fs.readdirSync(run, { recursive: true }).map((f) => path.join(run, f))
    .filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8'));
  for (const text of [human.stdout, human.stderr, json.stdout, json.stderr, ...written]) {
    assert.ok(!text.includes(planted), 'the value is never written or printed');
    assert.ok(!text.includes(planted.slice(-12)), 'not even part of it');
    assert.ok(!text.includes(digest), 'nor its hash');
  }
});

test('act accepts every stage in the table, by number or id', () => {
  const dir = tmpDir();
  yoink(['init', 'demo', '--kind', 'web', '--url', 'https://example.com', '--dir', dir]);
  const run = path.join(dir, 'demo');
  for (const stage of ['0', '9', 'capture']) {
    const r = yoink(['act', '--stage', stage, '--class', 'read', '--label', 'open the page', '--dry-run', '--run', run]);
    assert.equal(r.code, 0, `stage ${stage}: ${r.stderr}`);
  }
  assert.equal(yoink(['act', '--stage', '10', '--class', 'read', '--label', 'x', '--dry-run', '--run', run]).code, 2);
  assert.equal(yoink(['act', '--stage', 'nope', '--class', 'read', '--label', 'x', '--dry-run', '--run', run]).code, 2);
});

test('init reads the bundle id from an app, and names_forbidden in target.yaml wins', async () => {
  const dir = tmpDir();
  const app = path.join(dir, 'Thing.app');
  fs.mkdirSync(path.join(app, 'Contents'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'),
    '<?xml version="1.0"?><plist><dict><key>CFBundleIdentifier</key><string>com.acme.thing</string></dict></plist>');
  const r = yoink(['init', 'thing-notes', '--kind', 'native-mac', '--app', app, '--dir', dir]);
  assert.equal(r.code, 0, r.stderr);
  const run = path.join(dir, 'thing-notes');
  const { loadTarget, forbiddenNames } = await import('../scripts/lib/run.mjs');
  assert.equal(loadTarget(run).app.bundle_id, 'com.acme.thing');
  assert.ok(forbiddenNames(loadTarget(run)).includes('notes'));
  const file = path.join(run, 'target.yaml');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + 'names_forbidden: [Thing]\n');
  assert.deepEqual(forbiddenNames(loadTarget(run)), ['thing']);
});
