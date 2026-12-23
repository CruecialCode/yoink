import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './_helpers.mjs';
import { handPng, pixel, solid, fillRect } from './_pixels.mjs';
import { crop, decodePng, encodePng, pngSize } from '../scripts/lib/png.mjs';
import { YoinkError } from '../scripts/lib/errors.mjs';

const W = 7;
const H = 5;
const cycle = (y) => y % 5;

function gradient(width, height) {
  const img = solid(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) img.data.set([(x * 37) & 255, (y * 53) & 255, (x * y * 11) & 255, 255 - ((x + y) * 13 & 255)], (y * width + x) * 4);
  }
  return img;
}

test('encodePng then decodePng returns the same RGBA bytes', () => {
  for (const [w, h] of [[1, 1], [W, H], [64, 33]]) {
    const img = gradient(w, h);
    const back = decodePng(encodePng(img));
    assert.equal(back.width, w);
    assert.equal(back.height, h);
    assert.deepEqual(Buffer.from(back.data), Buffer.from(img.data));
  }
});

test('the encoder picks filters per row and still round-trips flat and noisy rows', () => {
  const img = solid(40, 20, [250, 250, 250, 255]);
  fillRect(img, 5, 5, 10, 3, [10, 200, 30, 255]);
  for (let x = 0; x < 40; x++) img.data.set([x * 6, 255 - x * 6, (x * 97) & 255, 255], (19 * 40 + x) * 4);
  const png = encodePng(img);
  const inflated = zlib.inflateSync(png.subarray(41, png.length - 16));
  const filters = new Set(Array.from({ length: 20 }, (_, y) => inflated[y * (40 * 4 + 1)]));
  assert.ok(filters.size > 1, `expected more than one filter type, got ${[...filters]}`);
  assert.deepEqual(Buffer.from(decodePng(png).data), Buffer.from(img.data));
});

test('decodes 8-bit greyscale written by hand with every filter type', () => {
  const rows = Array.from({ length: H }, (_, y) => Uint8Array.from({ length: W }, (_, x) => (x * 30 + y * 7) & 255));
  const img = decodePng(handPng({ width: W, height: H, colorType: 0, depth: 8, rows, filters: cycle }));
  assert.deepEqual(pixel(img, 3, 2), [104, 104, 104, 255]);
  assert.deepEqual(pixel(img, 6, 4), [208, 208, 208, 255]);
});

test('decodes 16-bit greyscale, reducing each sample to its high byte', () => {
  const rows = Array.from({ length: H }, (_, y) => {
    const r = new Uint8Array(W * 2);
    for (let x = 0; x < W; x++) {
      r[x * 2] = x * 20 + y;
      r[x * 2 + 1] = 0xff;
    }
    return r;
  });
  const img = decodePng(handPng({ width: W, height: H, colorType: 0, depth: 16, rows, filters: cycle }));
  assert.deepEqual(pixel(img, 2, 3), [43, 43, 43, 255]);
});

test('decodes 1-bit greyscale and scales it to 0 and 255', () => {
  const rows = [Uint8Array.from([0b10100000]), Uint8Array.from([0b01000000])];
  const img = decodePng(handPng({ width: 3, height: 2, colorType: 0, depth: 1, rows }));
  assert.deepEqual([pixel(img, 0, 0)[0], pixel(img, 1, 0)[0], pixel(img, 2, 0)[0], pixel(img, 1, 1)[0]], [255, 0, 255, 255]);
});

test('decodes greyscale with alpha, 8 and 16 bit', () => {
  const rows8 = Array.from({ length: H }, (_, y) => Uint8Array.from({ length: W * 2 }, (_, i) => (i % 2 ? 128 + y : i * 9)));
  const a = decodePng(handPng({ width: W, height: H, colorType: 4, depth: 8, rows: rows8, filters: cycle }));
  assert.deepEqual(pixel(a, 2, 1), [36, 36, 36, 129]);
  const rows16 = Array.from({ length: H }, () => Uint8Array.from({ length: W * 4 }, (_, i) => [200, 1, 50, 2][i % 4]));
  const b = decodePng(handPng({ width: W, height: H, colorType: 4, depth: 16, rows: rows16, filters: cycle }));
  assert.deepEqual(pixel(b, 4, 4), [200, 200, 200, 50]);
});

test('decodes RGB 8 and 16 bit, and RGB with a tRNS colour key', () => {
  const rows = Array.from({ length: H }, (_, y) => Uint8Array.from({ length: W * 3 }, (_, i) => (i * 11 + y * 3) & 255));
  const a = decodePng(handPng({ width: W, height: H, colorType: 2, depth: 8, rows, filters: cycle }));
  assert.deepEqual(pixel(a, 1, 2), [39, 50, 61, 255]);
  const rows16 = Array.from({ length: H }, () => Uint8Array.from({ length: W * 6 }, (_, i) => [10, 0, 20, 0, 30, 0][i % 6]));
  const b = decodePng(handPng({ width: W, height: H, colorType: 2, depth: 16, rows: rows16, filters: cycle }));
  assert.deepEqual(pixel(b, 6, 0), [10, 20, 30, 255]);
  const keyed = [Uint8Array.from([1, 2, 3, 9, 9, 9])];
  const c = decodePng(handPng({ width: 2, height: 1, colorType: 2, depth: 8, rows: keyed, trns: [0, 9, 0, 9, 0, 9] }));
  assert.deepEqual(pixel(c, 0, 0), [1, 2, 3, 255]);
  assert.deepEqual(pixel(c, 1, 0), [9, 9, 9, 0]);
});

test('decodes RGBA 16 bit', () => {
  const rows = Array.from({ length: H }, () => Uint8Array.from({ length: W * 8 }, (_, i) => [1, 0, 2, 0, 3, 0, 4, 0][i % 8]));
  const img = decodePng(handPng({ width: W, height: H, colorType: 6, depth: 16, rows, filters: cycle }));
  assert.deepEqual(pixel(img, 3, 3), [1, 2, 3, 4]);
});

test('decodes palette images with tRNS, 8 bit and 4 bit', () => {
  const plte = [255, 0, 0, 0, 255, 0, 0, 0, 255];
  const trns = [255, 128];
  const rows = Array.from({ length: H }, (_, y) => Uint8Array.from({ length: W }, (_, x) => (x + y) % 3));
  const a = decodePng(handPng({ width: W, height: H, colorType: 3, depth: 8, rows, plte, trns, filters: cycle }));
  assert.deepEqual(pixel(a, 0, 0), [255, 0, 0, 255]);
  assert.deepEqual(pixel(a, 1, 0), [0, 255, 0, 128]);
  assert.deepEqual(pixel(a, 2, 0), [0, 0, 255, 255]);
  const rows4 = [Uint8Array.from([0x12, 0x00])];
  const b = decodePng(handPng({ width: 3, height: 1, colorType: 3, depth: 4, rows: rows4, plte }));
  assert.deepEqual([pixel(b, 0, 0), pixel(b, 1, 0), pixel(b, 2, 0)], [[0, 255, 0, 255], [0, 0, 255, 255], [255, 0, 0, 255]]);
});

test('decodes a PNG Chrome wrote (checked-in fixture under 2 KB)', () => {
  const file = path.join(ROOT, 'tests', 'fixtures', 'pixels', 'chrome-48x32.png');
  const buf = fs.readFileSync(file);
  assert.ok(buf.length < 2048);
  assert.deepEqual(pngSize(buf), { width: 48, height: 32 });
  const img = decodePng(buf);
  assert.deepEqual(pixel(img, 2, 2), [0x63, 0x66, 0xf1, 255]);
  assert.deepEqual(pixel(img, 30, 2), [0xfc, 0xfc, 0xfc, 255]);
  assert.deepEqual(pixel(img, 30, 20), [0xff, 0x88, 0x00, 255]);
});

test('rejects a bad signature, a bad CRC and interlaced input with clear errors', () => {
  assert.throws(() => decodePng(Buffer.from('not a png at all')), (e) => e instanceof YoinkError && /signature/.test(e.message));
  const good = encodePng(solid(4, 4));
  const bad = Buffer.from(good);
  bad[40] ^= 0xff;
  assert.throws(() => decodePng(bad), /CRC/);
  const inter = handPng({ width: 1, height: 1, colorType: 0, depth: 8, rows: [Uint8Array.from([5])], interlace: 1 });
  assert.throws(() => decodePng(inter), (e) => e instanceof YoinkError && /interlaced/.test(e.message));
});

test('pngSize reads IHDR only; crop copies a box and refuses one outside the image', () => {
  const img = gradient(20, 10);
  const png = encodePng(img);
  assert.deepEqual(pngSize(png.subarray(0, 33)), { width: 20, height: 10 });
  const c = crop(img, { x: 3, y: 2, w: 5, h: 4 });
  assert.equal(c.width, 5);
  assert.equal(c.height, 4);
  assert.deepEqual(pixel(c, 0, 0), pixel(img, 3, 2));
  assert.deepEqual(pixel(c, 4, 3), pixel(img, 7, 5));
  assert.throws(() => crop(img, { x: 18, y: 0, w: 5, h: 2 }), /outside/);
});
