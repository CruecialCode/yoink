import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT, git, tmpDir, yoink } from './_helpers.mjs';
import { stripCredentials } from '../scripts/lib/version.mjs';
import { groupChanged, gitProblem, REREAD } from '../scripts/commands/update.mjs';

const TMP = fs.realpathSync(os.tmpdir());
const GIT_ISOLATION = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const INSTALL = path.join(ROOT, 'scripts', 'install.sh');

// Every path these tests hand to update or install.sh must be a temp folder: they create and
// replace links, clone and pull, and must never reach a real home, skills folder or remote.
function underTmp(...dirs) {
  for (const d of dirs) {
    const real = fs.existsSync(d) ? fs.realpathSync(d) : path.resolve(d);
    if (!real.startsWith(TMP + path.sep)) throw new Error(`refusing to use a non-temp path: ${d}`);
  }
}

function baseEnv(extra) {
  const env = { ...process.env, ...GIT_ISOLATION, NO_PROXY: '*', no_proxy: '*', ...extra };
  for (const k of ['YOINK_RUN', 'YOINK_NO_UPDATE', 'YOINK_UPDATE_TIMEOUT_MS', 'YOINK_SKILL_DIRS',
    'http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy', 'GIT_DIR', 'GIT_WORK_TREE']) {
    if (!(extra && k in extra)) delete env[k];
  }
  return env;
}

function copySkill(dest) {
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(dest, 'package.json'));
  for (const dir of ['scripts', 'skills']) fs.cpSync(path.join(ROOT, dir), path.join(dest, dir), { recursive: true });
  fs.writeFileSync(path.join(dest, 'SKILL.md'), '# Yoink\nversion one\n');
  fs.mkdirSync(path.join(dest, 'references'), { recursive: true });
  fs.writeFileSync(path.join(dest, 'references', 'cli.md'), 'cli one\n');
  fs.writeFileSync(path.join(dest, 'notes.txt'), 'notes one\n');
}

// A skill repository as the installer leaves it: src -> bare remote -> clone at
// $YOINK_HOME/repo, plus a dev checkout of the remote to push new commits from.
function fixture() {
  const base = tmpDir('yoink-update-');
  const src = path.join(base, 'src');
  copySkill(src);
  git(src, 'init', '-q', '.');
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'Initial skill');
  const remote = path.join(base, 'remote.git');
  git(base, 'clone', '-q', '--bare', src, remote);
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  const yoinkHome = path.join(home, '.yoink');
  const clone = path.join(yoinkHome, 'repo');
  git(base, 'clone', '-q', remote, clone);
  const dev = path.join(base, 'dev');
  git(base, 'clone', '-q', remote, dev);
  underTmp(base, home, yoinkHome, clone, remote, dev);
  const env = { HOME: home, YOINK_HOME: yoinkHome, YOINK_REPO: remote };
  return { base, src, remote, home, yoinkHome, clone, dev, env };
}

function push(f, files, message) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(f.dev, name)), { recursive: true });
    fs.writeFileSync(path.join(f.dev, name), text);
  }
  git(f.dev, 'add', '-A');
  git(f.dev, 'commit', '-q', '-m', message);
  git(f.dev, 'push', '-q', 'origin', 'HEAD');
  return git(f.dev, 'rev-parse', 'HEAD').stdout.trim();
}

function update(f, args = [], extra = {}) {
  const env = baseEnv({ ...f.env, ...extra });
  underTmp(env.HOME, env.YOINK_HOME, f.clone);
  const r = spawnSync(process.execPath, [path.join(f.clone, 'scripts', 'yoink.mjs'), 'update', ...args],
    { cwd: f.base, env, encoding: 'utf8', timeout: 30000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const head = (dir) => git(dir, 'rev-parse', 'HEAD').stdout.trim();
const lastLine = (s) => s.trim().split('\n').pop();

// ---- update ----

test('update: a new commit fast-forwards and reports its subject; an unrelated file asks for no re-read', () => {
  const f = fixture();
  const before = head(f.clone);
  const sha = push(f, { 'notes.txt': 'notes two\n', 'scripts/extra.mjs': '// x\n' }, 'Tidy the notes');
  const r = update(f, ['--force']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(head(f.clone), sha);
  assert.match(r.stdout, new RegExp(`: updated ${before.slice(0, 7)} -> ${sha.slice(0, 7)}, 1 commit\n`));
  assert.match(r.stdout, new RegExp(`^  ${sha.slice(0, 7)} Tidy the notes$`, 'm'));
  assert.match(r.stdout, /^  scripts\/ \(1\): extra\.mjs$/m);
  assert.match(r.stdout, /^  other \(1\): notes\.txt$/m);
  assert.ok(!r.stdout.includes('RE-READ'));
});

test('update: a SKILL.md change ends with the re-read line; so does a reference change', () => {
  const f = fixture();
  push(f, { 'SKILL.md': '# Yoink\nversion two\n' }, 'Sharpen step 3');
  push(f, { 'notes.txt': 'n\n' }, 'Second');
  let r = update(f, ['--force']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /, 2 commits\n/);
  assert.match(r.stdout, /^  SKILL\.md$/m);
  assert.equal(lastLine(r.stdout), REREAD);

  push(f, { 'references/cli.md': 'cli two\n' }, 'Reference change');
  r = update(f, ['--force', '--json']);
  const j = JSON.parse(r.stdout);
  assert.equal(j.updated, true);
  assert.equal(j.reread, true);
  assert.deepEqual(j.changed, { 'references/': ['references/cli.md'] });
  assert.deepEqual(j.commits.map((c) => c.subject), ['Reference change']);
  assert.deepEqual(Object.keys(j).slice(0, 7), ['before', 'after', 'updated', 'reason', 'commits', 'changed', 'reread']);

  push(f, { 'skills/yoink/method.md': '# Yoink\nRevised portable method\n' }, 'Portable change');
  assert.equal(lastLine(update(f, ['--force']).stdout), REREAD);
  push(f, { 'skills/yoink-ui/SKILL.md': '# UI\nRevised example\n' }, 'Companion change');
  assert.equal(lastLine(update(f, ['--force']).stdout), REREAD);
});

test('update: a modified tracked file means no pull; an untracked file does not block', () => {
  const f = fixture();
  const before = head(f.clone);
  push(f, { 'notes.txt': 'upstream\n' }, 'Upstream change');
  fs.writeFileSync(path.join(f.clone, 'SKILL.md'), 'my local edit\n');
  let r = update(f, ['--force']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /\+dirty: local changes: not updating\n  SKILL\.md\n$/);
  assert.equal(head(f.clone), before);
  assert.equal(fs.readFileSync(path.join(f.clone, 'SKILL.md'), 'utf8'), 'my local edit\n');

  git(f.clone, 'checkout', '--', 'SKILL.md');
  fs.writeFileSync(path.join(f.clone, 'scratch.txt'), 'untracked\n');
  r = update(f, ['--force']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /updated .* 1 commit/);
  assert.notEqual(head(f.clone), before);
  assert.ok(fs.existsSync(path.join(f.clone, 'scratch.txt')));
});

test('update: diverged history stays put and exits 0; --strict exits 1', () => {
  const f = fixture();
  push(f, { 'notes.txt': 'theirs\n' }, 'Theirs');
  fs.writeFileSync(path.join(f.clone, 'mine.txt'), 'mine\n');
  git(f.clone, 'add', '-A');
  git(f.clone, 'commit', '-q', '-m', 'Mine');
  const mine = head(f.clone);
  let r = update(f, ['--force']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^yoink: could not update \(fatal: .*fast-forward.*\): staying on 0\.1\.0 [0-9a-f]{7} /);
  assert.equal(head(f.clone), mine);
  r = update(f, ['--force', '--strict']);
  assert.equal(r.code, 1);
  assert.equal(head(f.clone), mine);
});

test('update: a remote that does not exist stays put and exits 0; --strict exits 1', () => {
  const f = fixture();
  const before = head(f.clone);
  git(f.clone, 'remote', 'set-url', 'origin', path.join(f.base, 'nowhere.git'));
  let r = update(f, ['--force']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^yoink: could not update \(fatal: .*nowhere\.git.*\): staying on /);
  assert.equal(head(f.clone), before);
  r = update(f, ['--force', '--strict', '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).reason, 'failed');
});

test('update: a remote that never answers is cut off by the limit and leaves no git process', async () => {
  const f = fixture();
  const sockets = new Set();
  const server = net.createServer((s) => {
    sockets.add(s);
    s.on('error', () => {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/yoink.git`;
  git(f.clone, 'remote', 'set-url', 'origin', url);
  try {
    const env = baseEnv({ ...f.env, YOINK_UPDATE_TIMEOUT_MS: '500' });
    const started = Date.now();
    const r = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(f.clone, 'scripts', 'yoink.mjs'), 'update', '--force'],
        { cwd: f.base, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      child.stdout.on('data', (d) => (stdout += d));
      child.on('close', (code) => resolve({ code, stdout }));
    });
    const elapsed = Date.now() - started;
    assert.equal(r.code, 0);
    assert.match(r.stdout, /^yoink: offline or slow: staying on 0\.1\.0 [0-9a-f]{7} \d{4}-\d{2}-\d{2}\n$/);
    assert.ok(sockets.size >= 1, 'git did reach the silent server');
    assert.ok(elapsed < 8000, `took ${elapsed} ms`);
    for (const pattern of [f.clone, `127.0.0.1:${port}`]) {
      const p = spawnSync('pgrep', ['-fl', pattern], { encoding: 'utf8' });
      assert.equal(p.stdout.trim(), '', `left running: ${p.stdout}`);
    }
  } finally {
    for (const s of sockets) s.destroy();
    server.close();
  }
});

test('update: YOINK_NO_UPDATE=1 turns it off; --quiet prints only an update', () => {
  const f = fixture();
  const before = head(f.clone);
  push(f, { 'notes.txt': 'x\n' }, 'X');
  let r = update(f, ['--force'], { YOINK_NO_UPDATE: '1' });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^yoink 0\.1\.0 [0-9a-f]{7} \S+: auto-update off \(YOINK_NO_UPDATE\)\n$/);
  assert.equal(head(f.clone), before);
  assert.ok(!fs.existsSync(path.join(f.clone, '.git', 'yoink-last-update')));

  r = update(f, ['--quiet'], { YOINK_NO_UPDATE: '1' });
  assert.equal(r.stdout, '');
  r = update(f, ['--quiet']);
  assert.match(r.stdout, /updated/);
  r = update(f, ['--quiet', '--force']);
  assert.equal(r.stdout, '');
});

test('update: not a git checkout, including a copy that sits inside some other repository', () => {
  const base = tmpDir('yoink-nogit-');
  const plain = path.join(base, 'skill');
  copySkill(plain);
  const env = baseEnv({ HOME: base, YOINK_HOME: path.join(base, '.yoink'), YOINK_REPO: path.join(base, 'none') });
  const run = (dir, cmd) => spawnSync(process.execPath, [path.join(dir, 'scripts', 'yoink.mjs'), ...cmd],
    { cwd: base, env, encoding: 'utf8' });
  let r = run(plain, ['update', '--force']);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'yoink 0.1.0 no-git: not a git checkout: no auto-update (installed copy)\n');

  const dotfiles = path.join(base, 'dotfiles');
  copySkill(path.join(dotfiles, 'skills', 'yoink'));
  git(dotfiles, 'init', '-q', '.');
  git(dotfiles, 'add', '-A');
  git(dotfiles, 'commit', '-q', '-m', 'dotfiles');
  const before = head(dotfiles);
  r = run(path.join(dotfiles, 'skills', 'yoink'), ['update', '--force']);
  assert.match(r.stdout, /no-git: not a git checkout/);
  assert.equal(head(dotfiles), before);

  r = run(plain, ['version']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^yoink 0\.1\.0 \(no-git\)\n/);
  assert.match(r.stdout, /\nauto-update: off \(not a git checkout\)\n$/);
  r = run(plain, ['version', '--json']);
  const j = JSON.parse(r.stdout);
  assert.equal(j.git, false);
  assert.equal(j.sha, null);
  assert.equal(j.stamp, '0.1.0 no-git');
});

test('credentials never appear in a printed origin or a git error', () => {
  assert.equal(stripCredentials('https://someone:pw-not-real@example.com/a/b.git'), 'https://example.com/a/b.git');
  assert.equal(stripCredentials('https://tokenonly@example.com/x'), 'https://example.com/x');
  assert.equal(stripCredentials('ssh://git@example.com/x'), 'ssh://git@example.com/x');
  assert.equal(stripCredentials('git@example.com:x/y.git'), 'git@example.com:x/y.git');
  assert.equal(gitProblem("fatal: unable to access 'https://u:pw-not-real@h/x/': refused\n"),
    "fatal: unable to access 'https://h/x/': refused");

  const f = fixture();
  // Port 1 refuses at once, so the pull fails quickly with git's own message, which names the URL.
  git(f.clone, 'remote', 'set-url', 'origin', 'http://someone:pw-not-real@127.0.0.1:1/x.git');
  const v = spawnSync(process.execPath, [path.join(f.clone, 'scripts', 'yoink.mjs'), 'version'],
    { cwd: f.base, env: baseEnv(f.env), encoding: 'utf8' });
  assert.match(v.stdout, /^origin: http:\/\/127\.0\.0\.1:1\/x\.git$/m);
  const r = update(f, ['--force']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /could not update/);
  for (const out of [v.stdout, v.stderr, r.stdout, r.stderr]) {
    assert.ok(!out.includes('pw-not-real'), out);
    assert.ok(!out.includes('someone'), out);
  }
});

test('groupChanged sorts files into the fixed groups', () => {
  assert.deepEqual(groupChanged(['x/SKILL.md', 'SKILL.md', 'templates/a', 'rubric/r.yaml', 'catalog/c', 'README.md']), {
    'SKILL.md': ['SKILL.md'], 'catalog/': ['catalog/c'], 'rubric/': ['rubric/r.yaml'], 'templates/': ['templates/a'],
    other: ['x/SKILL.md', 'README.md'],
  });
});

// ---- version ----

test('version: human and JSON forms in a checkout', () => {
  const f = fixture();
  const run = (args, extra = {}) => spawnSync(process.execPath, [path.join(f.clone, 'scripts', 'yoink.mjs'), 'version', ...args],
    { cwd: f.base, env: baseEnv({ ...f.env, ...extra }), encoding: 'utf8' });
  const sha = head(f.clone);
  let r = run([]);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.match(lines[0], new RegExp(`^yoink 0\\.1\\.0 \\(${sha.slice(0, 7)}, \\d{4}-\\d{2}-\\d{2}\\)$`));
  assert.deepEqual(lines.slice(1).map((l) => l.split(':')[0]), ['path', 'origin', 'branch', 'dirty', 'auto-update']);
  assert.ok(lines.includes(`path: ${f.clone}`));
  assert.ok(lines.includes(`origin: ${f.remote}`));
  assert.ok(lines.includes('branch: main'));
  assert.ok(lines.includes('dirty: no'));
  assert.ok(lines.includes('auto-update: on'));

  r = run(['--json']);
  const j = JSON.parse(r.stdout);
  for (const k of ['version', 'sha', 'short', 'date', 'dirty', 'branch', 'origin', 'path', 'git']) assert.ok(k in j, k);
  assert.equal(j.sha, sha);
  assert.equal(j.git, true);
  assert.equal(j.dirty, false);
  assert.equal(j.stamp, `0.1.0 ${sha.slice(0, 7)} ${j.date}`);
  assert.deepEqual(j.auto_update, { on: true, reason: null });

  assert.match(run([], { YOINK_NO_UPDATE: '1' }).stdout, /auto-update: off \(YOINK_NO_UPDATE\)/);
  fs.appendFileSync(path.join(f.clone, 'notes.txt'), 'edit\n');
  r = run(['--json']);
  assert.equal(JSON.parse(r.stdout).stamp.endsWith(' +dirty'), true);
  assert.match(run([]).stdout, /dirty: yes\nauto-update: off \(local changes\)/);
});

// ---- detect ----

// ---- install.sh ----

function installFixture(homes = ['.claude', '.codex-cliproxy']) {
  const base = tmpDir('yoink-install-');
  const src = path.join(base, 'src');
  copySkill(src);
  git(src, 'init', '-q', '.');
  git(src, 'add', '-A');
  git(src, 'commit', '-q', '-m', 'Initial skill');
  const remote = path.join(base, 'remote.git');
  git(base, 'clone', '-q', '--bare', src, remote);
  const home = path.join(base, 'home with space');
  for (const h of homes) fs.mkdirSync(path.join(home, h), { recursive: true });
  const yoinkHome = path.join(home, '.yoink');
  underTmp(base, home, yoinkHome, remote);
  return { base, remote, home, yoinkHome, clone: path.join(yoinkHome, 'repo'), env: { HOME: home, YOINK_HOME: yoinkHome, YOINK_REPO: remote } };
}

function install(f, args = [], extra = {}) {
  const env = baseEnv({ ...f.env, ...extra });
  underTmp(env.HOME, env.YOINK_HOME, env.YOINK_REPO);
  const r = spawnSync('/bin/sh', [INSTALL, ...args], { cwd: f.base, env, encoding: 'utf8', timeout: 60000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

// Every entry under the home folder with its type and link target, minus the clone's .git.
function snapshot(root) {
  const out = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      const relp = path.relative(root, p);
      if (relp === path.join('.yoink', 'repo', '.git')) continue;
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink()) out.push(`${relp} -> ${fs.readlinkSync(p)}`);
      else if (st.isDirectory()) {
        out.push(`${relp}/`);
        walk(p);
      } else out.push(`${relp} ${fs.readFileSync(p, 'utf8').length}`);
    }
  };
  walk(root);
  return out;
}

const rowFor = (stdout, folder) => stdout.split('\n').find((l) => l.startsWith(folder + '  '))?.slice(folder.length).trim();

test('install.sh: passes sh -n, and shellcheck when it is installed', (t) => {
  assert.equal(spawnSync('sh', ['-n', INSTALL]).status, 0);
  assert.equal(spawnSync('sh', ['-n', path.join(ROOT, 'scripts', 'yoink-update')]).status, 0);
  assert.ok(fs.statSync(path.join(ROOT, 'scripts', 'yoink-update')).mode & 0o100, 'yoink-update is executable');
  const sc = spawnSync('shellcheck', ['--version']);
  if (sc.error) {
    t.diagnostic('shellcheck not installed: skipped the shellcheck half');
    return;
  }
  const r = spawnSync('shellcheck', ['-s', 'sh', INSTALL, path.join(ROOT, 'scripts', 'yoink-update')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
});

test('install.sh: a fresh install clones and links only under existing homes; a second run changes nothing', () => {
  const f = installFixture();
  let r = install(f);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.ok(fs.existsSync(path.join(f.clone, '.git')));
  for (const h of ['.claude', '.codex-cliproxy']) {
    const link = path.join(f.home, h, 'skills', 'yoink');
    assert.equal(fs.readlinkSync(link), f.clone);
    assert.equal(rowFor(r.stdout, `~/${h}/skills`), 'linked');
  }
  for (const h of ['.agents', '.codex', '.claude-cliproxy']) assert.ok(!fs.existsSync(path.join(f.home, h)), h);
  const sha = head(f.clone).slice(0, 7);
  assert.match(r.stdout, new RegExp(`\nInstalled: yoink 0\\.1\\.0 ${sha} \\d{4}-\\d{2}-\\d{2} at ~/\\.yoink/repo\n`));
  assert.equal(lastLine(r.stdout), 'Auto-update: each use runs scripts/yoink-update (git pull --ff-only, 10 s limit).');
  assert.ok(!r.stdout.includes(f.remote + '@'));

  const before = snapshot(f.home);
  r = install(f);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /up to date \(origin /);
  assert.equal(rowFor(r.stdout, '~/.claude/skills'), 'ok');
  assert.equal(rowFor(r.stdout, '~/.codex-cliproxy/skills'), 'ok');
  assert.deepEqual(snapshot(f.home), before);
});

test('install.sh: a stale symlink is replaced; a real folder named yoink is never touched', () => {
  const f = installFixture(['.claude', '.codex', '.agents']);
  fs.mkdirSync(path.join(f.home, '.claude', 'skills'), { recursive: true });
  const elsewhere = path.join(f.base, 'old-yoink');
  fs.mkdirSync(elsewhere);
  fs.symlinkSync(elsewhere, path.join(f.home, '.claude', 'skills', 'yoink'));
  const real = path.join(f.home, '.codex', 'skills', 'yoink');
  fs.mkdirSync(real, { recursive: true });
  fs.writeFileSync(path.join(real, 'SKILL.md'), 'my own copy\n');
  const file = path.join(f.home, '.agents', 'skills', 'yoink');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'a file\n');

  const r = install(f);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.equal(fs.readlinkSync(path.join(f.home, '.claude', 'skills', 'yoink')), f.clone);
  assert.equal(rowFor(r.stdout, '~/.claude/skills'), `replaced (was ${elsewhere})`);
  assert.ok(fs.existsSync(elsewhere), 'the old target itself is left alone');
  assert.ok(fs.lstatSync(real).isDirectory());
  assert.equal(fs.readFileSync(path.join(real, 'SKILL.md'), 'utf8'), 'my own copy\n');
  assert.equal(fs.readFileSync(file, 'utf8'), 'a file\n');
  assert.equal(rowFor(r.stdout, '~/.codex/skills'), 'skipped: not a symlink');
  assert.equal(rowFor(r.stdout, '~/.agents/skills'), 'skipped: not a symlink');
  assert.equal(lastLine(r.stdout), 'Skipped, not a symlink, left untouched: ~/.agents/skills/yoink ~/.codex/skills/yoink');
});

test('install.sh: --dry-run changes nothing, fresh or installed', () => {
  const f = installFixture();
  const empty = snapshot(f.home);
  let r = install(f, ['--dry-run']);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /^Dry run: nothing will be changed\.\nWould clone .* into ~\/\.yoink\/repo\.\n/);
  assert.equal(rowFor(r.stdout, '~/.claude/skills'), 'would link');
  assert.deepEqual(snapshot(f.home), empty);

  assert.equal(install(f).code, 0);
  fs.rmSync(path.join(f.home, '.claude', 'skills', 'yoink'));
  fs.symlinkSync(f.base, path.join(f.home, '.claude', 'skills', 'yoink'));
  const installed = snapshot(f.home);
  const sha = head(f.clone);
  const checkFile = path.join(f.clone, '.git', 'yoink-last-update');
  const checked = fs.existsSync(checkFile);
  r = install(f, ['--dry-run']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Would update ~\/\.yoink\/repo with scripts\/yoink-update --force\./);
  assert.equal(rowFor(r.stdout, '~/.claude/skills'), `would replace (points to ${f.base})`);
  assert.equal(rowFor(r.stdout, '~/.codex-cliproxy/skills'), 'ok');
  assert.deepEqual(snapshot(f.home), installed);
  assert.equal(head(f.clone), sha);
  assert.equal(fs.existsSync(checkFile), checked, 'no update was attempted');
});

test('install.sh: --uninstall removes only our links and leaves the clone', () => {
  const f = installFixture(['.claude', '.codex', '.agents']);
  fs.mkdirSync(path.join(f.home, '.codex', 'skills', 'yoink'), { recursive: true });
  fs.writeFileSync(path.join(f.home, '.codex', 'skills', 'yoink', 'keep'), 'keep\n');
  assert.equal(install(f).code, 0);
  const other = path.join(f.home, '.agents', 'skills', 'yoink');
  fs.rmSync(other);
  fs.symlinkSync(f.base, other);

  const r = install(f, ['--uninstall']);
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.ok(!fs.existsSync(path.join(f.home, '.claude', 'skills', 'yoink')));
  assert.equal(rowFor(r.stdout, '~/.claude/skills'), 'removed');
  assert.equal(fs.readlinkSync(other), f.base);
  assert.equal(rowFor(r.stdout, '~/.agents/skills'), `left: a symlink to ${f.base}`);
  assert.equal(fs.readFileSync(path.join(f.home, '.codex', 'skills', 'yoink', 'keep'), 'utf8'), 'keep\n');
  assert.equal(rowFor(r.stdout, '~/.codex/skills'), 'skipped: not a symlink');
  assert.ok(fs.existsSync(path.join(f.clone, '.git')), 'the clone stays');
  assert.match(r.stdout, /The clone is left at ~\/\.yoink\/repo\./);
});

test('install.sh: --dir with a space in its path, and YOINK_SKILL_DIRS', () => {
  const f = installFixture([]);
  const dir = path.join(f.base, 'my skills', 'folder');
  const more = path.join(f.base, 'more skills');
  const r = install(f, ['--dir', dir], { YOINK_SKILL_DIRS: `${more}:${dir}` });
  assert.equal(r.code, 0, r.stderr + r.stdout);
  assert.equal(fs.readlinkSync(path.join(dir, 'yoink')), f.clone);
  assert.equal(fs.readlinkSync(path.join(more, 'yoink')), f.clone);
  assert.equal(rowFor(r.stdout, dir), 'linked');
  assert.equal(r.stdout.split('\n').filter((l) => l.startsWith(dir + '  ')).length, 1, 'no repeats');
  assert.ok(!fs.existsSync(path.join(f.home, '.claude')));
});

test('install.sh: a clone folder that is not a git checkout stops it, untouched', () => {
  const f = installFixture();
  fs.mkdirSync(f.clone, { recursive: true });
  fs.writeFileSync(path.join(f.clone, 'precious.txt'), 'precious\n');
  const r = install(f);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /~\/\.yoink\/repo exists and is not a git checkout\. Left it alone/);
  assert.deepEqual(fs.readdirSync(f.clone), ['precious.txt']);
  assert.ok(!fs.existsSync(path.join(f.home, '.claude', 'skills')));
});

test('install.sh: says what is missing when node is not on PATH', () => {
  const f = installFixture();
  const bin = path.join(f.base, 'bin');
  fs.mkdirSync(bin);
  for (const tool of ['git', 'sed', 'awk', 'tr', 'readlink', 'mkdir', 'ln', 'rm', 'cat']) {
    const p = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();
    if (p) fs.symlinkSync(p, path.join(bin, tool));
  }
  const r = install(f, [], { PATH: bin });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /install\.sh: missing: node\(18 or later\)/);
  assert.ok(!fs.existsSync(f.yoinkHome));
});
