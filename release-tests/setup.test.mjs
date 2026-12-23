import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  statSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  rmSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('../skills/yoink-setup/scripts/setup.mjs', import.meta.url));
test('setup scopes tool checks to the craft, keeps input private and refuses unrelated destinations', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'yoink first run '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const canary = 'do-not-print-12345';
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: 'utf8',
      env: { HOME: cwd, PATH: '', FAKE_KEY: canary }
    });
    assert.ok(!result.stdout.includes(canary) && !result.stderr.includes(canary));
    return result;
  };
  writeFileSync(join(cwd, 'brief.txt'), canary);
  const report = run('writing', '--input', 'brief.txt', '--json');
  assert.equal(report.status, 0, report.stderr);
  assert.deepEqual(JSON.parse(report.stdout).tools, []);
  assert.deepEqual(readdirSync(cwd), ['brief.txt']);
  assert.equal(run('motion', '--input', 'missing', '--workspace', 'unused').status, 2);
  assert.equal(run('oops', '--workspace', 'unused').status, 2);
  assert.equal(run('ui', '--input', 'https://example.com/test').status, 2);
  assert.deepEqual(readdirSync(cwd), ['brief.txt']);
  for (let i = 0; i < 2; i++) {
    assert.equal(run('sound', '--workspace', 'first case').status, 0);
    assert.equal(readFileSync(join(cwd, 'first case/.gitignore'), 'utf8'), '*\n');
  }
  if (process.platform !== 'win32') assert.equal(statSync(join(cwd, 'first case')).mode & 0o077, 0);
  mkdirSync(join(cwd, 'occupied'));
  writeFileSync(join(cwd, 'occupied/.gitignore'), 'private');
  assert.equal(run('ui', '--workspace', 'occupied').status, 2);
  assert.equal(readFileSync(join(cwd, 'occupied/.gitignore'), 'utf8'), 'private');
  if (process.platform !== 'win32') {
    symlinkSync(join(cwd, 'first case'), join(cwd, 'alias'));
    assert.equal(run('design', '--workspace', 'alias').status, 2);
  }
});

test('a fresh setup produces one real example with no tools on PATH', () => {
  const result = spawnSync(process.execPath, [script, '--json'], { encoding: 'utf8', env: { PATH: '' } });
  assert.equal(result.status, 0, result.stderr);
  const { measured, baselineMisses, misses, total } = JSON.parse(result.stdout);
  assert.deepEqual([measured, baselineMisses, misses, total], [7, 1252, 0, 7569]);
});
