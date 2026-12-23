import test from 'node:test';
import assert from 'node:assert/strict';
import { tracker, movement } from '../skills/yoink-motion/scripts/track.mjs';

function frame(x, y, radius = 13, tint = 0) {
  const width = 320,
    height = 170;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const lit = Math.hypot(x - i, y - j) < radius;
      const mid = Math.hypot(i - 195, j - 33) < 9;
      const value = lit ? 218 : mid ? 154 : 34;
      const k = 4 * (j * width + i);
      data[k] = value + Math.floor(i % 8) + tint;
      data[k + 1] = value;
      data[k + 2] = lit ? 240 : 138;
      data[k + 3] = 255;
    }
  return { data, width, height };
}

test('tracks one visible detail through acceleration, reversal, holds and mild compression changes', () => {
  const points = [42, 42, 42, 50, 86, 138, 181, 215, 244, 262, 257, 250, 246, 245, 245, 245, 245, 245];
  const track = tracker(frame(42, 108), { x: 42, y: 108 });
  const records = points.map((x, i) => ({ ms: i * 20, ...track(frame(x, 108, 13, i % 5)) }));
  assert.deepEqual(
    records.map((s) => s.x),
    points
  );
  const result = movement(records);
  assert.equal(result.target, 245);
  assert.equal(result.samples[0].ms, 40);
  assert.equal(result.samples.at(-1).ms, 340);
  assert.equal(result.axis, 'x');
  assert.equal(movement(records.map(({ x, y, ms }) => ({ x: y, y: -x, ms }))).axis, 'y');
});

test('reports a lost subject, featureless selection and lack of motion', () => {
  assert.throws(() => tracker(frame(30, 90), { x: 112, y: 90 }));
  assert.throws(() => tracker(frame(30, 90), { x: -1, y: 90 }));
  assert.throws(() => tracker(frame(35, 90), { x: 35, y: 90 })(frame(85, 85, 0)));
  assert.throws(() => movement(Array.from({ length: 24 }, (_, ms) => ({ x: 9, y: 0, ms }))));
});

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sandbox } from './run.mjs';
import { fitSpring } from '../skills/yoink-motion/scripts/spring.mjs';

test(
  'track a compressed clip with a hold and recover the native spring',
  {
    skip: !['ffmpeg', 'ffprobe'].every((bin) => spawnSync(bin, ['-version']).status === 0)
  },
  (t) => {
    const { run } = sandbox(t);
    const path = fileURLToPath(new URL('../assets/movement/bead.mp4', import.meta.url));
    const result = run('motion', 'clip', path, '84', '112');
    assert.equal(result.status, 0, result.stderr);
    const trace = JSON.parse(result.stdout);
    assert.equal(trace.samples.length, 84);
    assert.equal(trace.samples[0].x, 84);
    const fitted = fitSpring(trace);
    assert.ok(fitted.maxError < 1.2);
    assert.ok(Math.abs(fitted.spring.dampingRatio - 0.64) < 0.004);
    assert.ok(Math.abs(fitted.spring.response - 0.62) < 0.004);
    assert.equal(run('motion', 'clip', path, '-5', '0').status, 2);
  }
);
