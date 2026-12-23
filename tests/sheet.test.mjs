import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeRun } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { pixel, solid, writePng } from './_pixels.mjs';
import { decodePng } from '../scripts/lib/png.mjs';

const GROUND = [0xf4, 0xf1, 0xea, 255];
const DESK = [20, 40, 200, 255];
const PIECE = [200, 30, 30, 255];
const REST = [10, 10, 10, 255];
const HOVER = [90, 90, 90, 255];

// A small synthetic run: a desktop slice and no phone screen, a canvas with three of its four
// pieces shot, and seven hover controls of which the sheet takes six.
function syntheticRun() {
  const run = makeRun('name: T\nslug: t\nkind: web\nurls: [https://t.example]\n');
  const m = path.join(run, 'taste', 'measure');
  writePng(path.join(m, 'shots', 'desktop-01.png'), solid(1440, 900, DESK));
  fs.writeFileSync(path.join(m, 'digest.json'), JSON.stringify({ color: { ground_shares: [{ value: '#f4f1ea', share: 0.9 }] } }));
  const controls = [];
  for (let i = 1; i <= 7; i++) {
    writePng(path.join(m, 'hover', `${i}-cta.rest.png`), solid(120, 40, REST));
    writePng(path.join(m, 'hover', `${i}-cta.hover.png`), solid(120, 40, HOVER));
    controls.push({ n: i, files: { rest: `${i}-cta.rest.png`, hover: `${i}-cta.hover.png` } });
  }
  fs.writeFileSync(path.join(m, 'hover', 'index.json'), JSON.stringify({ controls }));
  const canvas = path.join(run, 'taste', 'canvas');
  fs.mkdirSync(path.join(canvas, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(canvas, 'index.html'), ['palette', 'fonts', 'type-scale']
    .map((k) => `<section class="piece" id="${k}" data-kind="${k}"></section>`).join('\n'));
  for (const k of ['palette', 'fonts', 'type-scale']) writePng(path.join(canvas, 'shots', `${k}.png`), solid(960, 600, PIECE));
  return run;
}

test('sheet composes a 2,400 px PNG on the ground colour, lists what it left out, and is deterministic', async () => {
  const run = syntheticRun();
  const r = await yoinkAsync(['sheet', '--run', run, '--json'], { env: { YOINK_NO_BROWSER: '1' } });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.out, 'taste/contact-sheet.png');
  assert.equal(out.ground, '#f4f1ea');
  assert.deepEqual(out.missing, ['the first phone screen (taste/measure/shots/phone-01.png)', 'the signature piece (none on the canvas)']);
  assert.match(r.stderr, /left out: the first phone screen/);
  assert.equal(out.used.filter((u) => u.includes('/hover/')).length, 12, 'six pairs, rest and hover');

  const file = path.join(run, 'taste', 'contact-sheet.png');
  const img = decodePng(fs.readFileSync(file));
  assert.equal(img.width, 2400);
  assert.equal(out.height, img.height);
  assert.deepEqual(pixel(img, 0, 0), GROUND);
  assert.deepEqual(pixel(img, 47, 47), GROUND, 'a 48 px margin');
  assert.deepEqual(pixel(img, 48, 48), DESK);
  assert.deepEqual(pixel(img, 48 + 1399, 48), DESK, 'the slice is 1,400 wide');
  assert.deepEqual(pixel(img, 48 + 1400, 48), GROUND);
  // 1440x900 at 1400 wide is 875 tall; the pieces start one gutter below.
  const piecesY = 48 + 875 + 24;
  assert.deepEqual(pixel(img, 48, piecesY - 1), GROUND);
  assert.deepEqual(pixel(img, 48, piecesY), PIECE);
  // Three 960x600 pieces fill 2,304 px with two gutters: 752 px each, 470 tall.
  assert.deepEqual(pixel(img, 48 + 752 + 12, piecesY + 10), GROUND, 'a gutter between pieces');
  const tilesY = piecesY + 470 + 24;
  assert.deepEqual(pixel(img, 48, tilesY), REST);
  assert.deepEqual(pixel(img, 48 + 480 + 24, tilesY), HOVER, 'rest then hover, one gutter apart');
  // Each pair is 480 + 24 + 480 wide at 160 tall: two to a row, three rows.
  assert.deepEqual(pixel(img, 48 + 984 + 24, tilesY), REST, 'the second pair beside the first');
  assert.deepEqual(pixel(img, 48 + 984 + 24 + 984 + 10, tilesY), GROUND);
  assert.deepEqual(pixel(img, 48, tilesY + 160 + 24), REST, 'the third pair on the next row');
  assert.equal(img.height, tilesY + 3 * 160 + 2 * 24 + 48);

  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const first = sha(file);
  const again = await yoinkAsync(['sheet', '--run', run, '--out', 'taste/again.png'], { env: { YOINK_NO_BROWSER: '1' } });
  assert.equal(again.code, 0, again.stderr);
  assert.equal(sha(path.join(run, 'taste', 'again.png')), first);
});

test('sheet with nothing to show says what is missing and exits 1', async () => {
  const run = makeRun('name: T\nslug: t\nkind: web\nurls: [https://t.example]\n');
  const r = await yoinkAsync(['sheet', '--run', run]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /nothing to put on the sheet: the first desktop slice .*the canvas \(taste\/canvas\/index\.html\)/);
});
