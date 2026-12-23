import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { yoink, makeRun, tmpDir } from './_helpers.mjs';
import { readJsonl } from '../scripts/lib/fsx.mjs';

const TARGET = [
  'name: T', 'slug: t', 'kind: web', 'urls: [https://t.test]',
  'accounts:', '  - id: main', '    kind: real', '  - id: scratch1', '    kind: scratch',
  'safety:', '  mutations: scratch-only', '',
].join('\n');

const touch = (marker) => [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`];

test('an allowed action runs its command, after it is logged', () => {
  const run = makeRun(TARGET);
  const marker = path.join(tmpDir(), 'ran.txt');
  const r = yoink(['act', '--run', run, '--stage', '4', '--class', 'read', '--account', 'main',
    '--label', 'open the help menu', '--', ...touch(marker)]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'ran');
  const log = readJsonl(path.join(run, 'actions.jsonl'));
  assert.equal(log.length, 1);
  assert.equal(log[0].decision, 'allowed');
  assert.equal(log[0].stage, 4);
  assert.equal(log[0].instrument, 'manual');
  assert.match(log[0].command, /writeFileSync/);
});

test('a blocked action runs nothing and exits 1', () => {
  const run = makeRun(TARGET);
  const marker = path.join(tmpDir(), 'ran.txt');
  for (const args of [
    ['--class', 'delete', '--account', 'main', '--label', 'remove a doc'],
    ['--class', 'read', '--account', 'main', '--label', 'press save'],
    ['--class', 'read', '--account', 'main', '--label', 'open palette', '--keys', 'Meta+K'],
    ['--class', 'write', '--label', 'rename'],
  ]) {
    const r = yoink(['act', '--run', run, '--stage', '4', ...args, '--', ...touch(marker)]);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.stderr, /^yoink: blocked: /);
    assert.equal(fs.existsSync(marker), false, `ran despite ${args.join(' ')}`);
  }
  const log = readJsonl(path.join(run, 'actions.jsonl'));
  assert.deepEqual(log.map((e) => e.decision), ['blocked', 'blocked', 'blocked', 'blocked']);
  assert.match(log[3].reason, /name the account/);
});

test('a scratch-account mutation and an acked tripwire are allowed', () => {
  const run = makeRun(TARGET);
  const marker = path.join(tmpDir(), 'ran.txt');
  let r = yoink(['act', '--run', run, '--stage', '4', '--class', 'delete', '--account', 'scratch1',
    '--label', 'delete a test doc', '--instrument', 'cua-driver', '--', ...touch(marker)]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(fs.existsSync(marker));
  r = yoink(['act', '--run', run, '--stage', '4', '--class', 'read', '--account', 'main',
    '--label', 'open the share menu', '--ack', 'opening the menu sends nothing', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const entry = JSON.parse(r.stdout);
  assert.equal(entry.decision, 'allowed');
  assert.equal(entry.ack, 'opening the menu sends nothing');
  assert.equal(readJsonl(path.join(run, 'actions.jsonl')).length, 2);
});

test('the command exit code passes through', () => {
  const run = makeRun(TARGET);
  const r = yoink(['act', '--run', run, '--stage', '0', '--class', 'read', '--account', 'main', '--label', 'probe',
    '--', process.execPath, '-e', 'process.exit(3)']);
  assert.equal(r.code, 3);
});

test('--dry-run classifies without logging or running', () => {
  const run = makeRun(TARGET);
  const marker = path.join(tmpDir(), 'ran.txt');
  let r = yoink(['act', '--run', run, '--stage', '4', '--class', 'read', '--account', 'main', '--label', 'look',
    '--dry-run', '--', ...touch(marker)]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /allowed \(dry run/);
  r = yoink(['act', '--run', run, '--stage', '4', '--class', 'post', '--account', 'main', '--label', 'x', '--dry-run']);
  assert.equal(r.code, 1);
  assert.equal(fs.existsSync(marker), false);
  assert.equal(fs.existsSync(path.join(run, 'actions.jsonl')), false);
});

test('missing or bad flags are usage errors', () => {
  const run = makeRun(TARGET);
  const base = ['act', '--run', run];
  assert.equal(yoink([...base, '--class', 'read', '--label', 'x']).code, 2);
  assert.equal(yoink([...base, '--stage', '1', '--label', 'x']).code, 2);
  assert.equal(yoink([...base, '--stage', '1', '--class', 'read']).code, 2);
  assert.equal(yoink([...base, '--stage', '99', '--class', 'read', '--label', 'x']).code, 2);
  assert.equal(yoink([...base, '--stage', '1', '--class', 'nuke', '--label', 'x']).code, 2);
  assert.equal(fs.existsSync(path.join(run, 'actions.jsonl')), false);
});
