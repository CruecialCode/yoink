import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpDir, yoink, ROOT } from './_helpers.mjs';
import { analyseTrace, analyseFrameSamples, analyseMotion } from '../scripts/commands/motion.mjs';
import { compareTiming } from '../scripts/commands/compare.mjs';
import { measureCue, sampleCue } from '../skills/yoink-motion/scripts/cue.mjs';

const hasFfmpeg = ['ffmpeg', 'ffprobe'].every((tool) => !spawnSync(tool, ['-version']).error);
const media = { skip: hasFfmpeg ? false : 'requires ffmpeg and ffprobe' };
const motion = (a) => analyseFrameSamples(a.map((v, i) => ({ t_ms: 10 * i, sample: [v, v, v] })));

test('closing on the first image cannot pass as a still recording', async () => {
  const moving = motion([8, 8, 52, 96, 52, 8, 8]);
  const still = motion([8, 8, 8]);
  assert.equal(moving.signal, 'distance-from-start');
  assert.equal(moving.duration_ms, 40);
  assert.equal(moving.start_ms, 10);
  assert.deepEqual(moving.curve.map((p) => p.p), [0, 0.5, 1, 0.5, 0]);
  assert.equal(moving.fit, null);
  assert.deepEqual(still.curve, []);
  assert.equal(compareTiming(moving, still, { timing_pct: 5, timing_ms: 17, curve_dev: 0.05 }).pass, false);
  const file = path.join(tmpDir(), 'report.json');
  fs.writeFileSync(file, JSON.stringify(moving));
  assert.deepEqual(await analyseMotion(file), moving);
});

test('a pulse in a colour, position or opacity trace retains the hold and return', () => {
  for (const [prop, a, b] of [['opacity', 0, 1], ['left', '-3px', '4px'], ['color', '#eeeeee', '#ff55aa']]) {
    const samples = [a, a, b, b, a, a].map((s, i) => ({ t: i * 17, values: { width: '35px', [prop]: s } }));
    const m = analyseTrace({ samples });
    assert.equal(m.property, prop);
    assert.equal(m.start_ms, 17);
    assert.equal(m.duration_ms, 51);
    assert.equal(m.fit, null);
    assert.deepEqual(m.curve.map((p) => p.p), [0, 1, 1, 0]);
  }
});

test('channel minima and margins include their boundary in RGB order', () => {
  const colors = Buffer.from([100, 68, 86, 68, 100, 86, 68, 86, 100, 69, 100, 86, 68, 99, 85]);
  for (const channel of [0, 1, 2]) {
    assert.deepEqual(sampleCue(colors, null, channel, [100, 32, 14]), { count: 1, value: 0.2 });
  }
});

test('the motion reader imports from a piped module without treating stdin as a file', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '-'], {
    cwd: ROOT, encoding: 'utf8', input: "import './scripts/commands/motion.mjs';",
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, '');
});

function reel() {
  const file = path.join(tmpDir(), 'pulse on odd pixels.mov');
  // Frames at 0, 40, 120, 160, 200 and 320 ms. The middle green frames
  // are identical. The one-pixel dot only fits in the unrounded crop.
  const frames = [];
  for (const on of [false, true, true, false, true, false]) {
    const raw = Buffer.alloc(8 * 8 * 3);
    if (on) raw[(5 * 8 + 5) * 3 + 1] = 255;
    frames.push(raw);
  }
  const cmd = spawnSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pixel_format', 'rgb24',
    '-s', '8x8', '-r', '25', '-i', 'pipe:0', '-vf', 'setpts=N+gte(N\\,2)+2*gte(N\\,5)',
    '-fps_mode', 'passthrough', '-c:v', 'png', file], { input: Buffer.concat(frames), encoding: 'utf8' });
  assert.equal(cmd.status, 0, cmd.stderr);
  return file;
}

test('an actual variable-rate movie keeps repeats, exact crop, both peaks and crossing intervals', media, async () => {
  const file = reel();
  const result = await measureCue(file, { crop: '3,3,3,3' });
  assert.equal(result.sha256, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  assert.deepEqual(result.samples.map((s) => s.t_ms), [0, 40, 120, 160, 200, 320]);
  assert.equal(result.summary.peak.value, 1 / 27);
  assert.deepEqual(result.episodes.map((s) => [s.start_ms, s.end_ms]), [[[0, 40], [120, 160]], [[160, 200], [200, 320]]]);
  const crop = await measureCue(file, { cue: 'green', crop: '3,3,3,3', from: 40, to: 320 });
  assert.deepEqual(crop.samples.map((s) => [s.frame, s.count]), [[1, 1], [2, 1], [3, 0], [4, 1]]);
  assert.deepEqual(crop.episodes[0].start_ms, [null, 40]);
  assert.deepEqual(crop.episodes[1].end_ms, [200, null]);
  assert.equal(crop.summary.median_count, 1);
  const out = file + '.json';
  const cli = yoink(['motion', file, '--cue', 'green', '--crop', '3,3,3,3', '--from-ms', '40', '--to-ms', '320', '--out', out, '--json']);
  assert.equal(cli.code, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), crop);
  assert.deepEqual(JSON.parse(fs.readFileSync(out)), crop);
  await assert.rejects(analyseMotion(out), /observations/);
  const script = path.join(ROOT, 'skills/yoink-motion/scripts/cue.mjs');
  const portable = spawnSync(process.execPath, [script, file, 'green', '3,3,3,3', '40', '320'], { encoding: 'utf8' });
  assert.equal(portable.status, 0, portable.stderr);
  assert.deepEqual(JSON.parse(portable.stdout), crop);
  await assert.rejects(measureCue(file, { crop: '7,7,2,2' }), /crop/);
  await assert.rejects(measureCue(file, { from: 320 }), /two video/);
});

test('a cue refuses confusing clocks, mixed modes, invalid margins and destructive output', async () => {
  const file = path.join(tmpDir(), 'raw.mp4');
  fs.writeFileSync(file, 'original');
  for (const args of [['--cue', 'green', '--write'], ['--cue', 'change', '--fps', '60'],
    ['--cue', 'green', '--out', file], ['--from-ms', '0'], ['--gate', '0,0,5'], ['--cue', 'red', '--gate', '0,1,256']]) {
    assert.equal(yoink(['motion', file, ...args]).code, 2);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  await assert.rejects(measureCue(file, { cue: 'purple' }), /Choose/);
  await assert.rejects(measureCue(file, { from: 2, to: 1 }), /increasing/);
  await assert.rejects(measureCue(file, { gate: '2,3,4' }), /colour/);
  await assert.rejects(measureCue(file, { cue: 'red', gate: '-1,0,0' }), /nonnegative/);
});

test('a translating cue can keep the same area and cross the crop edge', () => {
  const crop = [7, 13, 5, 4], green = (points) => {
    const bytes = Buffer.alloc(5 * 4 * 3);
    for (const [x, y] of points) bytes[(y * 5 + x) * 3 + 1] = 210;
    return sampleCue(bytes, null, 1, [110, 45, 45], crop);
  };
  const a = green([[1, 1], [2, 1]]), b = green([[3, 2], [4, 2]]);
  assert.equal(a.value, b.value);
  assert.deepEqual(a.region, { centroid_px: [9, 14.5], box_px: [8, 14, 2, 1], touches_crop: false });
  assert.deepEqual(b.region, { centroid_px: [11, 15.5], box_px: [10, 15, 2, 1], touches_crop: true });
  assert.equal(green([]).region, null);
});

test('change is weighted by absolute channel difference from the first frame', () => {
  const original = Buffer.from([0, 0, 0, 10, 12, 16, 0, 0, 10]);
  const now = Buffer.from([10, 10, 10, 10, 12, 16, 0, 0, 0]);
  const v = sampleCue(now, original, -1, null, [2, 4, 3, 1]);
  assert.deepEqual(v.region, { centroid_px: [3, 4.5], box_px: [2, 4, 3, 1], touches_crop: true });
  assert.equal(v.value, sampleCue(now, original, -1, null).value);
  assert.equal(sampleCue(original, original, -1, null, [2, 4, 3, 1]).region, null);
});

test('location is optional, uses source centres and repeats through either entry point', media, async () => {
  const file = reel(), crop = '3,3,3,3';
  const plain = await measureCue(file, { cue: 'green', crop });
  const result = await measureCue(file, { cue: 'green', crop, locate: true });
  assert.equal(result.locate, true);
  assert.equal(Object.hasOwn(plain, 'locate'), false);
  assert.equal(Object.hasOwn(plain.samples[1], 'region'), false);
  assert.equal(result.samples[0].region, null);
  assert.deepEqual(result.samples[1].region, { centroid_px: [5.5, 5.5], box_px: [5, 5, 1, 1], touches_crop: true });
  const cli = yoink(['motion', file, '--cue', 'green', '--locate', '--crop', crop, '--json']);
  assert.equal(cli.code, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), result);
  const script = path.join(ROOT, 'skills/yoink-motion/scripts/cue.mjs');
  const portable = spawnSync(process.execPath, [script, file, 'green', crop, '--locate'], { encoding: 'utf8' });
  assert.equal(portable.status, 0, portable.stderr);
  assert.deepEqual(JSON.parse(portable.stdout), result);
  assert.equal(yoink(['motion', file, '--locate']).code, 2);
  await assert.rejects(measureCue(file, { locate: 'yes' }), /boolean/);
});
