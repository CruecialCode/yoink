import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { tmpDir, yoink, ROOT } from './_helpers.mjs';
import { anchorPair } from '../skills/yoink-motion/scripts/anchors.mjs';
import { measureCue } from '../skills/yoink-motion/scripts/cue.mjs';

const crop = [3, 5, 95, 54], points = [28, 31, 75, 31];
const [x0, y0, w, h] = crop;
// Smooth features sample the same continuous image at fractional offsets.
function sample(ax = 0, ay = 0, bx = 0, by = 0, dim = 1) {
  const rgb = Buffer.alloc(3 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const first = x < 48;
    const dx = x + x0 - (first ? points[0] + ax : points[2] + bx);
    const dy = y + y0 - points[1] - (first ? ay : by);
    const p = (a, b) => Math.exp(-((dx - a) ** 2 + (dy - b) ** 2) / 5);
    const v = 22 + dim * (206 * p(-2, -2) + 132 * p(3, -3) + 163 * p(1, 3));
    const i = 3 * (y * w + x);
    rgb.fill(Math.round(v), i, i + 3);
  }
  return rgb;
}

test('paired patches remove common translation, retain a fractional reversal and reject an exit', () => {
  const follow = anchorPair(sample(), crop, points);
  assert.deepEqual(follow(sample()).relative_px, [0, 0]);
  assert.deepEqual(follow(sample(3, -4, 3, -4, 0.7)).relative_px, [0, 0]);
  for (const dy of [1.35, -1.35, -0.5, 0.375]) {
    const { relative_px: offset, matches } = follow(sample(-1.75, 3 + dy, -1.75, 3 - dy));
    assert.ok(Math.abs(offset[0]) < 0.1);
    assert.ok(Math.abs(offset[1] - 2 * dy) < 0.12, JSON.stringify(matches));
  }
  const missed = follow(sample(12, 2));
  assert.equal(missed.relative_px, null);
  assert.equal(missed.matches[0].reason, 'boundary');
  assert.equal(missed.matches[0].offset_px, null);
  assert.deepEqual(missed.matches[1].offset_px, [0, 0]);
  const flat = follow(sample(0, 0, 0, 0, 0));
  assert.equal(flat.relative_px, null);
  assert.deepEqual(follow(sample(4, -3)).relative_px, [4, -3]);
});

test('flat patches, duplicate landmarks and clipped search windows cannot imply precise motion', () => {
  assert.throws(() => anchorPair(Buffer.alloc(w * h * 3), crop, points), /contrast/);
  assert.throws(() => anchorPair(sample(), crop, [17, 31, 75, 31]), /margin/);
  assert.throws(() => anchorPair(sample(), crop, [28, 31, 28, 31]), /distinct/);
  const repeated = Buffer.from(sample().map((_, i) => (Math.floor(i / 3) % w) % 5 < 3 ? 0 : 255));
  assert.throws(() => anchorPair(repeated, crop, points), /ambiguous/);
  const original = sample();
  const late = Buffer.from(original);
  for (let y = 0; y < h; y++) for (let x = 0; x < 48; x++) {
    const bg = x + x0 - points[0], r = (bg + 56) % 16;
    const from = (y * w + (points[0] - x0 + (r < 8 ? r : r - 16))) * 3;
    original.copy(late, (y * w + x) * 3, from, from + 3);
  }
  const ambiguous = anchorPair(sample(), crop, points)(late);
  assert.equal(ambiguous.relative_px, null);
  assert.equal(ambiguous.matches[0].reason, 'ambiguous');
});

test('real frames use absolute coordinates, source timestamps and a fixed reference after an absence', async (t) => {
  if (['ffmpeg', 'ffprobe'].some((tool) => spawnSync(tool, ['-version']).status !== 0)) return t.skip('requires FFmpeg');
  const file = path.join(tmpDir(), 'two marks.mov');
  const frames = [sample(), sample(1, 4, 1, 4), sample(0, 0, 0, 0, 0), sample(3, 6, 3, 4), sample()];
  const raw = frames.map((frame) => {
    const full = Buffer.alloc(102 * 62 * 3);
    for (let y = 0; y < h; y++) frame.copy(full, ((y + y0) * 102 + x0) * 3, y * w * 3, (y + 1) * w * 3);
    return full;
  });
  const movie = spawnSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pixel_format', 'rgb24', '-s', '102x62',
    '-r', '25', '-i', 'pipe:0', '-vf', 'setpts=N+gte(N\\,2)', '-fps_mode', 'passthrough', '-c:v', 'png', file],
    { input: Buffer.concat(raw), encoding: 'utf8' });
  assert.equal(movie.status, 0, movie.stderr);
  const args = { crop: crop.join(','), anchors: points.join(','), locate: true, from: 0, to: 220 };
  const doc = await measureCue(file, args);
  assert.deepEqual(doc.anchors, points);
  assert.deepEqual(doc.samples.map((s) => s.t_ms), [0, 40, 120, 160, 200]);
  assert.deepEqual(doc.samples.map((s) => s.shift.relative_px), [[0, 0], [0, 0], null, [0, 2], [0, 0]]);
  const plain = await measureCue(file, { crop: args.crop });
  assert.equal(Object.hasOwn(plain.samples[1], 'shift'), false);
  assert.deepEqual(doc.samples.map((s) => s.value), plain.samples.map((s) => s.value));
  const out = file + '.json';
  const cli = yoink(['motion', file, '--cue', 'change', '--crop', args.crop, '--anchors', args.anchors,
    '--locate', '--from-ms', '0', '--to-ms', '220', '--out', out, '--json']);
  assert.equal(cli.code, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), doc);
  assert.deepEqual(JSON.parse(fs.readFileSync(out)), doc);
  const portable = spawnSync(process.execPath, [path.join(ROOT, 'skills/yoink-motion/scripts/cue.mjs'),
    file, 'change', args.crop, '0', '220', '--locate', '--anchors', args.anchors], { encoding: 'utf8' });
  assert.equal(portable.status, 0, portable.stderr);
  assert.deepEqual(JSON.parse(portable.stdout), doc);
  assert.equal(yoink(['motion', file, '--anchors', args.anchors]).code, 2);
  await assert.rejects(measureCue(file, { anchors: '1,1,2' }), /integers/);
  await assert.rejects(measureCue(file, { anchors: '1,1,2,2' }), /margin/);
});
