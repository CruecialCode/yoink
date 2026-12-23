import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpDir, yoink } from './_helpers.mjs';
import { makeFrames, makeTrace, writeJsonFile } from './_pixels.mjs';
import { analyseTrace } from '../scripts/commands/motion.mjs';

const FRAME_MS = 1000 / 60;
const hasFfmpeg = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error;

test('motion on a trace gives the declared duration, an exact curve and the declared easing', () => {
  const dir = tmpDir();
  const file = writeJsonFile(path.join(dir, 'toast-enter.desktop.trace.json'), makeTrace());
  const r = yoink(['motion', file, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.how, 'trace');
  assert.equal(m.duration_ms, 400);
  assert.equal(m.start_ms, 0);
  assert.equal(m.end_ms, 400);
  assert.equal(m.approx, false);
  assert.equal(m.property, 'transform.ty');
  assert.equal(m.easing, 'ease');
  assert.equal(m.fit.named, 'ease');
  assert.ok(m.declared_fit_error <= 0.02, String(m.declared_fit_error));
  assert.deepEqual(m.curve[0], { t: 0, p: 0 });
  assert.deepEqual(m.curve[m.curve.length - 1], { t: 1, p: 1 });
});

test('motion --write adds curve, fit and approx to the trace; --out writes the result; the summary says what it is', () => {
  const dir = tmpDir();
  const trace = makeTrace({ bezier: [0.2, 0, 0, 1], easing: 'cubic-bezier(0.2, 0, 0, 1)', duration: 250 });
  const file = writeJsonFile(path.join(dir, 't.trace.json'), trace);
  const out = path.join(dir, 'result.json');
  const r = yoink(['motion', file, '--write', '--out', out]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /duration 250 ms/);
  assert.match(r.stdout, /approximate: no/);
  assert.match(r.stdout, /fit: cubic-bezier\(/);
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(written.approx, false);
  assert.ok(Array.isArray(written.curve) && written.curve.length > 10);
  assert.equal(written.samples.length, trace.samples.length, 'the rest of the trace is kept');
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).duration_ms, 250);
});

test('without a declared animation the duration comes from the samples that changed', () => {
  const trace = makeTrace({ declared: false, duration: 300 });
  delete trace.start_ms;
  delete trace.duration_ms;
  const m = analyseTrace(trace);
  assert.ok(Math.abs(m.duration_ms - 300) <= FRAME_MS + 1, String(m.duration_ms));
  assert.equal(m.easing, undefined);
});

test('a release animation starts at the release position, even when the drag changed the same property', () => {
  const samples = [0, 25, 50, 75, 100].map((x, i) => ({ t: i * 50, values: { left: x + 'px' } }));
  const result = analyseTrace({ start_ms: 100, duration_ms: 100, samples });
  assert.deepEqual(result.curve, [{ t: 0, p: 0 }, { t: 0.5, p: 0.5 }, { t: 1, p: 1 }]);
});

test('the primary property is the one with the largest normalised change; colours project onto their change', () => {
  const samples = [0, 100, 200].map((t, i) => ({
    t,
    values: { opacity: String(0.9 + i * 0.05), 'background-color': ['rgb(0, 0, 0)', 'rgb(100, 50, 0)', 'rgb(200, 100, 0)'][i] },
  }));
  const m = analyseTrace({ how: 'trace', declared: [], samples });
  assert.equal(m.property, 'background-color');
  assert.equal(m.curve.find((c) => c.t === 0.5).p, 0.5);
});

test('motion on a frames folder: a square moving for 20 of 40 frames at 60 fps lasts 333 ms within a frame', () => {
  const dir = makeFrames(path.join(tmpDir(), 'slide.desktop.frames'));
  const r = yoink(['motion', dir, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.how, 'frames');
  assert.equal(m.approx, true);
  assert.equal(m.fps, 60);
  assert.ok(Math.abs(m.duration_ms - 333.3) <= FRAME_MS, `duration ${m.duration_ms}`);
  assert.ok(m.fit && Array.isArray(m.fit.bezier));
  const cropped = JSON.parse(yoink(['motion', dir, '--crop', '0,0,60,40', '--json']).stdout);
  assert.ok(cropped.duration_ms > 0 && cropped.duration_ms < m.duration_ms, 'a crop sees only part of the travel');
});

test('motion refuses bad flags and a folder without frames.json', () => {
  const dir = tmpDir();
  assert.equal(yoink(['motion', dir]).code, 1);
  assert.match(yoink(['motion', dir]).stderr, /frames\.json/);
  assert.equal(yoink(['motion', dir, '--crop', '1,2,3']).code, 2);
});

test('motion on a video made with ffmpeg lavfi', { skip: hasFfmpeg ? false : 'ffmpeg or ffprobe is not installed' }, () => {
  const dir = tmpDir();
  const video = path.join(dir, 'slide.mkv');
  // A 16px black box still until 0.25 s, then sliding 60px in 0.25 s, on white, lossless.
  const make = spawnSync('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=white:s=96x48:r=60:d=1',
    '-f', 'lavfi', '-i', 'color=c=black:s=16x16:r=60:d=1',
    '-filter_complex', "[0][1]overlay=x='min(max((t-0.25)*240,0),60)':y=16:eval=frame",
    '-c:v', 'ffv1', '-pix_fmt', 'bgr0', video], { encoding: 'utf8' });
  assert.equal(make.status, 0, make.stderr);
  const r = yoink(['motion', video, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const m = JSON.parse(r.stdout);
  assert.equal(m.how, 'frames');
  assert.equal(m.approx, true);
  assert.equal(m.fps, 60);
  assert.ok(Math.abs(m.duration_ms - 250) <= FRAME_MS + 0.1, `duration ${m.duration_ms}`);
  const crop = JSON.parse(yoink(['motion', video, '--crop', '0,0,48,48', '--json']).stdout);
  assert.ok(crop.duration_ms > 0 && crop.duration_ms < m.duration_ms);
});

test('video input without ffmpeg on PATH fails with a message that says so', () => {
  const dir = tmpDir();
  const fake = path.join(dir, 'clip.mov');
  fs.writeFileSync(fake, 'not really a video');
  const r = yoink(['motion', fake], { env: { PATH: '/nonexistent' } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /ffmpeg/);
});
