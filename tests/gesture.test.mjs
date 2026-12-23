import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync, linkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../skills/yoink-ui/scripts/lib/png.mjs';

const script = fileURLToPath(new URL('../skills/yoink-ui/scripts/gesture.mjs', import.meta.url));

function run(t, change = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gesture pair '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function trace(state, n) {
    return ['before', 'held', 'after'].map((phase, i) => {
      const file = n + phase + '.png';
      writeFileSync(join(dir, file), encodePng({ width: 1, height: 1, data: Buffer.from([n, i, 90, 255]) }));
      return { phase, file, ms: [i * 100, i * 100 + 20], value: i === 2 ? state : 2 };
    });
  }
  const data = { field: 'ready resources', commit: trace(1, 0), cancel: trace(2, 1) };
  change(data, dir);
  writeFileSync(join(dir, 'pair.json'), JSON.stringify(data));
  return spawnSync(process.execPath, [script, join(dir, 'pair.json')], { encoding: 'utf8' });
}

test('brackets the observed change, without inventing a release timestamp', t => {
  const r = run(t);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).changeWindowMs, [100, 220]);
});

for (const [label, edit, why] of [
  ['endpoints only', d => d.commit.splice(1, 1), /held/],
  ['premature spend', d => d.commit[1].value = 1, /held/],
  ['charge on cancel', d => d.cancel[2].value = 1, /cancel/],
  ['different baseline', d => d.cancel[0].value = 3, /baseline/],
  ['no commit', d => d.commit[2].value = 2, /commit/],
  ['commit reuses the original pixels', d => d.commit[2].file = d.commit[0].file, /duplicate/],
  ['ambiguous order', d => d.commit[1].ms[0] = 10, /overlap/],
  ['duplicate held frame', (d, dir) => copyFileSync(join(dir, d.commit[0].file), join(dir, d.commit[1].file)), /duplicate/],
  ['shared endpoint masquerading as held', d => d.commit[1].file = d.cancel[0].file, /duplicate/],
  ['type coercion masquerading as change', d => d.commit[2].value = '2', /value type/],
  ['outside file', (d, dir) => { symlinkSync(script, join(dir, 'alias')); d.cancel[1].file = 'alias'; }, /outside/],
  ['missing image', d => d.cancel[2].file = 'missing.png', /missing/]
]) test(label, t => {
  const r = run(t, edit);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, why);
});

function reserve(data, dir) {
  for (const [i, branch] of ['commit', 'cancel'].entries()) {
    const file = branch + '-reserved.png';
    writeFileSync(join(dir, file), encodePng({ width: 1, height: 1, data: Buffer.from([3, 4, i, 255]) }));
    data[branch].splice(2, 0, { phase: 'reserved', value: 1, file, ms: [140, 180] });
  }
}

test('a visible reservation can still be reversed', t => {
  const result = run(t, reserve);
  assert.equal(result.status, 0, result.stderr);
  const r = JSON.parse(result.stdout);
  assert.equal(r.reserved, 1);
  assert.deepEqual(r.changeWindowMs, [100, 180]);
  assert.deepEqual(r.restoreWindowMs, [140, 220]);
});

test('a verified return can be visually identical to the initial state', t => {
  const r = run(t, (d, dir) => copyFileSync(join(dir, d.cancel[0].file), join(dir, d.cancel[2].file)));
  assert.equal(r.status, 0, r.stderr);
});

test('one capture can connect the end of cancellation to the next attempt', t => {
  const r = run(t, d => d.commit[0].file = d.cancel[2].file);
  assert.equal(r.status, 0, r.stderr);
});

test('a shorthand reference to the initial image cannot establish a later return', t => {
  const r = run(t, (d, dir) => {
    linkSync(join(dir, d.cancel[0].file), join(dir, 'same.png'));
    d.cancel[2].file = 'same.png';
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicates/);
});

for (const [label, edit, why] of [
  ['one-sided reservation', d => d.cancel.splice(2, 1), /reserved/],
  ['reservation only inferred', d => d.cancel[2].value = 2, /reservation/],
  ['commit has a different cost', d => d.commit[3].value = 0, /reservation/],
  ['no restoration', d => d.cancel[3].value = 1, /cancel/],
  ['reused preview', d => d.cancel[2].file = d.commit[2].file, /duplicate/]
]) test(label, t => {
  const r = run(t, (d, dir) => { reserve(d, dir); edit(d); });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, why);
});
