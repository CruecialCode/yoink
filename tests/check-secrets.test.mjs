import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FAKE, git, gitRepo, tmpDir, yoink, ROOT } from './_helpers.mjs';
import { checkPaths, globToRegExp, parseAllowFile } from '../scripts/commands/check-secrets.mjs';

function write(dir, rel, text) {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
}

test('a clean tree passes; a generated secret fails with file:line kind preview', () => {
  const repo = gitRepo();
  write(repo, 'README.md', '# hello\nmail us at hello@example.com\n');
  write(repo, 'src/a.js', 'export const token = computeToken();\n');
  git(repo, 'add', '.');
  let r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 0, r.stdout);
  assert.match(r.stdout, /clean \(tracked files\)/);

  const secret = FAKE.github();
  write(repo, 'src/config.js', `// setup\nconst t = "${secret}";\n`);
  git(repo, 'add', '.');
  r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^src\/config\.js:2 github-token ghp_…$/m);
  assert.ok(!r.stdout.includes(secret));

  r = yoink(['check-secrets', 'src'], { cwd: repo });
  assert.equal(r.code, 1);
  r = yoink(['check-secrets', 'README.md', '--json'], { cwd: repo });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), { ok: true, findings: [] });
});

test('forbidden file kinds fail even when their content is clean', () => {
  const dir = tmpDir();
  write(dir, 'captures/net.har', '{}');
  write(dir, '.env.local', 'DEBUG=1\n');
  write(dir, '.env.example', 'API_KEY=\n');
  const r = yoink(['check-secrets', '.'], { cwd: dir });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /captures\/net\.har:0 forbidden-file \.har file/);
  assert.match(r.stdout, /\.env\.local:0 forbidden-file env file/);
  assert.doesNotMatch(r.stdout, /\.env\.example/);
});

test('--staged reads the staged content, not the working tree', () => {
  const repo = gitRepo();
  write(repo, 'a.txt', 'fine\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  assert.equal(yoink(['check-secrets', '--staged'], { cwd: repo }).code, 0);

  write(repo, 'a.txt', `key ${FAKE.aws()}\n`);
  git(repo, 'add', 'a.txt');
  write(repo, 'a.txt', 'fixed in the working tree only\n');
  let r = yoink(['check-secrets', '--staged'], { cwd: repo });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^a\.txt:1 aws-access-key AKIA…$/m);

  git(repo, 'add', 'a.txt');
  r = yoink(['check-secrets', '--staged'], { cwd: repo });
  assert.equal(r.code, 0, r.stdout);
});

test('.yoink-secrets-allow exempts a path and kind, and requires a reason', () => {
  const repo = gitRepo();
  write(repo, 'docs/contact.md', `write to ${FAKE.email()}\n`);
  write(repo, 'fixtures/sample.har', '{}');
  git(repo, 'add', '.');
  assert.equal(yoink(['check-secrets'], { cwd: repo }).code, 1);

  write(repo, '.yoink-secrets-allow', '# exemptions\ndocs/*.md email # the public support address\n');
  let r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.stdout, /contact\.md/);
  assert.match(r.stdout, /sample\.har:0 forbidden-file/);

  fs.appendFileSync(path.join(repo, '.yoink-secrets-allow'), 'fixtures/** forbidden-file # empty fixture HAR\n');
  r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 0, r.stdout);

  write(repo, 'docs/other.md', `key ${FAKE.openai()}\n`);
  git(repo, 'add', '.');
  r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 1, 'an email exemption does not cover another kind');
  assert.match(r.stdout, /docs\/other\.md:1 openai-key/);

  write(repo, '.yoink-secrets-allow', 'docs/*.md email\n');
  r = yoink(['check-secrets'], { cwd: repo });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /line 1: .*reason is required/);
});

test('globToRegExp and parseAllowFile', () => {
  assert.ok(globToRegExp('docs/*.md').test('docs/a.md'));
  assert.ok(!globToRegExp('docs/*.md').test('docs/x/a.md'));
  assert.ok(globToRegExp('**/*.md').test('a.md'));
  assert.ok(globToRegExp('**/*.md').test('x/y/a.md'));
  assert.ok(globToRegExp('fixtures/**').test('fixtures/a/b.har'));
  assert.ok(globToRegExp('a?.txt').test('ab.txt'));
  assert.deepEqual(parseAllowFile('a/* * # why\n').map((e) => [e.glob, e.kind, e.reason]), [['a/*', '*', 'why']]);
});

test('checkPaths returns findings', () => {
  const dir = tmpDir();
  write(dir, 'x.txt', `t ${FAKE.slack()}\n`);
  const found = checkPaths([path.join(dir, 'x.txt')], { cwd: dir });
  assert.deepEqual(found.map((f) => [f.file, f.line, f.kind]), [['x.txt', 1, 'slack-token']]);
});

// Tracked files only: runs/ is gitignored and is exactly where raw captures are allowed to live.
test('this repository is clean', () => {
  const r = yoink(['check-secrets'], { cwd: ROOT });
  assert.equal(r.code, 0, r.stdout);
});
