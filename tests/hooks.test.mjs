import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FAKE, git, gitRepo, tmpDir, yoink, YOINK } from './_helpers.mjs';
import { MARKER } from '../scripts/commands/hooks.mjs';

const hookFile = (repo) => path.join(repo, '.git', 'hooks', 'pre-commit');

test('hooks install writes an executable pre-commit hook that blocks a secret', () => {
  const repo = gitRepo();
  assert.match(yoink(['hooks', 'status'], { cwd: repo }).stdout, /not installed/);

  let r = yoink(['hooks', 'install'], { cwd: repo });
  assert.equal(r.code, 0, r.stderr);
  const script = fs.readFileSync(hookFile(repo), 'utf8');
  assert.ok(script.startsWith('#!/bin/sh\n'));
  assert.ok(script.includes(MARKER));
  assert.ok(script.includes(`node "${YOINK}" check-secrets --staged`));
  assert.ok(fs.statSync(hookFile(repo)).mode & 0o100, 'executable');

  r = yoink(['hooks', 'install'], { cwd: repo });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /already installed/);
  r = yoink(['hooks', 'status', '--json'], { cwd: repo });
  assert.equal(JSON.parse(r.stdout).installed, true);

  fs.writeFileSync(path.join(repo, 'ok.txt'), 'fine\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'clean commit');

  fs.writeFileSync(path.join(repo, 'leak.txt'), `token ${FAKE.github()}\n`);
  git(repo, 'add', '.');
  const commit = git(repo, 'commit', '-q', '-m', 'leak', '--allow-fail');
  assert.notEqual(commit.status, 0, 'the hook refused the commit');
  assert.match(commit.stdout + commit.stderr, /leak\.txt:1 github-token/);
});

test('an existing pre-commit hook that is not ours is left alone', () => {
  const repo = gitRepo();
  fs.mkdirSync(path.dirname(hookFile(repo)), { recursive: true });
  fs.writeFileSync(hookFile(repo), '#!/bin/sh\necho mine\n');
  const r = yoink(['hooks', 'install'], { cwd: repo });
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Add this line/);
  assert.match(r.stdout, /check-secrets --staged \|\| exit 1/);
  assert.equal(fs.readFileSync(hookFile(repo), 'utf8'), '#!/bin/sh\necho mine\n');
  assert.match(yoink(['hooks', 'status'], { cwd: repo }).stdout, /another pre-commit hook/);
});

test('hooks needs a subcommand and a repository', () => {
  assert.equal(yoink(['hooks']).code, 2);
  // TMPDIR can itself be in a checkout. Never install a test hook in that parent.
  const cwd = tmpDir('yoink-nogit-');
  const env = { GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_CEILING_DIRECTORIES: path.dirname(cwd) };
  assert.equal(yoink(['hooks', 'install'], { cwd, env }).code, 2);
});
