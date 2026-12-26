import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check } from '../skills/yoink/scripts/kept.mjs';

const HEAD = 'id\tcan\twas_seen\twas_steps\tnow\tnow_seen\tnow_steps\tproof\tcut';
const list = (...rows) => [HEAD, ...rows.map((r) => r.join('\t'))].join('\n') + '\n';
const verdict = (...row) => { const r = check(list(row)); return [r.rows[0].verdict, r.ok]; };

describe('nothing a person could do goes missing', () => {
  test('the case that started it: a filter you could see is now a word you have to know', () => {
    assert.deepEqual(verdict('a', 'Show only what costs 3', 'view', '1', 'Type "cost 3"', 'know', '1', 'x.png', ''), ['lost', false]);
  });
  test('the same ability in a picture you can press', () => {
    assert.deepEqual(verdict('a', 'Show only what costs 3', 'view', '1', 'Press the 3 bar', 'view', '1', 'x.png', ''), ['kept', true]);
    assert.deepEqual(verdict('a', 'Sort by price', 'press', '2', 'Press the price', 'view', '1', 'x.png', ''), ['easier', true]);
  });
  test('gone, longer, or without a place', () => {
    assert.deepEqual(verdict('a', 'Print', 'press', '2', '', 'gone', '', '', ''), ['lost', false]);
    assert.deepEqual(verdict('a', 'Print', 'press', '2', 'Menu, Share, Print', 'press', '3', 'x.png', ''), ['lost', false]);
  });
  test('only the owner can let one go', () => {
    assert.deepEqual(verdict('a', 'Hide the toolbar', 'view', '1', '', 'gone', '', '', 'Drop it'), ['cut', true]);
  });
  test('a claim without a picture stays open, and so does an unproven new one', () => {
    assert.deepEqual(verdict('a', 'Print', 'press', '2', 'Share', 'press', '2', '', ''), ['open', false]);
    assert.deepEqual(verdict('a', 'Preview a swap', '', '', 'Point at a card', 'point', '0', '', ''), ['open', false]);
    assert.deepEqual(verdict('a', 'Preview a swap', '', '', 'Point at a card', 'point', '0', 'x.mp4', ''), ['new', true]);
  });
  test('the command: 0, 1 and 2, with a path that has spaces', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept test '));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const run = (text) => { const f = path.join(dir, 'a list.tsv'); fs.writeFileSync(f, text); return spawnSync(process.execPath, [fileURLToPath(new URL('../skills/yoink/scripts/kept.mjs', import.meta.url)), f], { encoding: 'utf8' }); };
    const good = run(list(['a', 'Print', 'press', '2', 'Share', 'press', '2', 'x.png', '']));
    assert.equal(good.status, 0, good.stderr);
    const bad = run(list(['a', 'Print', 'press', '2', '', 'gone', '', '', '']));
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /Lost, and nobody who owns the work said so \(1\):\n {2}a {2}Print/);
    assert.equal(run('can\tnow\nPrint\tShare\n').status, 2);
    assert.equal(run(list()).status, 2);
    assert.equal(run(list(['a', 'Print', 'hidden', '2', 'Share', 'press', '2', 'x', ''])).status, 2);
    assert.equal(run(list(['a', 'Print', 'constructor', '2', 'Share', 'press', '2', 'x', ''])).status, 2);
  });
  test('an installed skill linked into a path with spaces still rejects a lost control', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linked skill '));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const skill = path.join(dir, 'yoink');
    fs.symlinkSync(fileURLToPath(new URL('../skills/yoink', import.meta.url)), skill, 'junction');
    const file = path.join(dir, 'inventory.tsv');
    fs.writeFileSync(file, list(['a', 'Sort', 'view', '1', 'Type sort', 'know', '1', 'trace', '']));
    const run = spawnSync(process.execPath, [path.join(skill, 'scripts', 'kept.mjs'), file, '--json'], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    assert.equal(JSON.parse(run.stdout).lost, 1);
  });
});
