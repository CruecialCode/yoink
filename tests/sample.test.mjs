import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeRun, tmpDir } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { fillRect, solid, writePng } from './_pixels.mjs';
import { oklabToRgb, rgbToOklab, scaleBox } from '../scripts/commands/sample.mjs';

const NAVY = [0x1a, 0x1a, 0x2e, 255];
const RED = [0xe9, 0x45, 0x60, 255];
const PAPER = [0xf5, 0xf2, 0xea, 255];
const BLUE = [0x0f, 0x34, 0x60, 255];

// 600 x 300: navy half, red quarter, paper 15 percent, blue 10 percent. Odd edges on purpose, so
// the downsample blends a few pixels at each border.
function painting(dir) {
  const img = solid(600, 300, NAVY);
  fillRect(img, 300, 0, 150, 300, RED);
  fillRect(img, 450, 0, 150, 180, PAPER);
  fillRect(img, 450, 180, 150, 120, BLUE);
  return writePng(path.join(dir, 'painting.png'), img);
}

const close = (hex, rgba, tol = 6) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return v.every((c, i) => Math.abs(c - rgba[i]) <= tol);
};

test('OKLab round-trips sRGB; the box filter averages areas', () => {
  for (const c of [[0, 0, 0], [255, 255, 255], [233, 69, 96], [15, 52, 96]]) assert.deepEqual(oklabToRgb(...rgbToOklab(...c)), c);
  const img = fillRect(solid(4, 2, [0, 0, 0, 255]), 0, 0, 1, 2, [255, 255, 255, 255]);
  const half = scaleBox(img, 2, 1);
  assert.deepEqual([...half.data.slice(0, 4)], [128, 128, 128, 255]);
  assert.deepEqual([...half.data.slice(4, 8)], [0, 0, 0, 255]);
});

test('sample on an image of known colours returns them, their shares and role hints', async () => {
  const dir = tmpDir();
  const file = painting(dir);
  const r = await yoinkAsync(['sample', file, '-n', '6', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  const want = [[NAVY, 0.5, 'ground'], [RED, 0.25, 'accent'], [PAPER, 0.15, 'tone'], [BLUE, 0.1, 'tone']];
  assert.ok(out.colors.length >= 4 && out.colors.length <= 6);
  want.forEach(([rgba, share, role], i) => {
    const c = out.colors[i];
    assert.ok(close(c.value, rgba), `${c.value} for ${rgba}`);
    assert.ok(Math.abs(c.share - share) <= 0.02, `${c.value} share ${c.share}, want ${share}`);
    assert.equal(c.role_hint, role);
  });
  assert.ok(out.colors.slice(4).every((c) => c.share < 0.02), 'anything else is a sliver of blended border');
  for (const t of Object.values(out.tokens.color)) {
    assert.equal(t.how, 'inferred');
    assert.equal(t.evidence, file);
  }
  assert.deepEqual(Object.keys(out.tokens.color).slice(0, 4), ['image-ground', 'image-accent', 'image-tone-1', 'image-tone-2']);

  const human = await yoinkAsync(['sample', file, '-n', '4']);
  assert.match(human.stdout, /#1a1a2e\s+50\.0%\s+ground/);
  assert.match(human.stdout, /"how": "inferred"/);
});

test('--crop samples one region; the evidence names it; a run makes the path relative', async () => {
  const run = makeRun('name: T\nslug: t\nkind: web\nurls: [https://t.example]\n');
  const file = painting(run);
  const r = await yoinkAsync(['sample', file, '--crop', '450,0,150,300', '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.colors.length, 2);
  assert.ok(close(out.colors[0].value, PAPER) && Math.abs(out.colors[0].share - 0.6) <= 0.02, JSON.stringify(out.colors));
  assert.ok(close(out.colors[1].value, BLUE) && Math.abs(out.colors[1].share - 0.4) <= 0.02);
  assert.equal(out.image, 'painting.png#crop=450,0,150,300');
  assert.equal((await yoinkAsync(['sample', file, '--crop', '590,0,50,10'])).code, 1, 'a crop off the image');
  assert.equal((await yoinkAsync(['sample', file, '--crop', '1,2'])).code, 2);
  assert.equal((await yoinkAsync(['sample', file, '-n', '0'])).code, 2);
});

const SIPS = spawnSync('sips', ['--help']).error ? null : 'sips';
test('other formats go through ffmpeg or sips; with neither, the error names both', { skip: SIPS ? false : 'sips is not installed' }, async () => {
  const dir = tmpDir();
  const png = painting(dir);
  const tiff = path.join(dir, 'painting.tiff');
  assert.equal(spawnSync('sips', ['-s', 'format', 'tiff', png, '--out', tiff]).status, 0);
  const r = await yoinkAsync(['sample', tiff, '-n', '4', '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(close(JSON.parse(r.stdout).colors[0].value, NAVY));
  const none = await yoinkAsync(['sample', tiff], { env: { PATH: tmpDir() } });
  assert.equal(none.code, 1);
  assert.match(none.stderr, /neither ffmpeg nor sips is installed/);
  assert.equal(fs.readdirSync(dir).length, 2);
});
