import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blank, encodePng, decodePng } from '../skills/yoink-ui/scripts/lib/png.mjs';
import { sandbox } from './run.mjs';

test('two real PNGs, exact alpha change, size mismatch, no overwrite, corrupt source', (t) => {
  const { run, put, file } = sandbox(t);
  const original = blank(9, 8, [52, 70, 12, 230]);
  const diff = (b, out) => run('ui', 'diff', 'a.png', b, out);
  put('a.png', encodePng(original));
  assert.equal(diff('a.png', 'same.png').status, 0);
  original.data[3]--;
  put('b.png', encodePng(original));
  const result = diff('b.png', 'compare.png');
  assert.equal(result.status, 1, result.stderr);
  const info = JSON.parse(result.stdout);
  assert.equal(info.differing, 1);
  assert.deepEqual(info.regions, [{ x: 0, y: 0, w: 1, h: 1, pixels: 1 }]);
  const sheet = decodePng(readFileSync(file('compare.png')));
  assert.equal(sheet.width, 91);
  assert.deepEqual([...sheet.data.slice((91 * 16 + 66) * 4, (91 * 16 + 67) * 4)], [255, 0, 255, 255]);
  assert.equal(diff('b.png', 'compare.png').status, 2);
  put('c.png', encodePng(blank(8, 8, [52, 70, 12, 230])));
  assert.equal(JSON.parse(diff('c.png', 'size.png').stdout).differing, 8);
  put('bad.png', 'bad');
  assert.equal(diff('bad.png', 'broken.png').status, 2);
});

test('a measured descent and an interrupted one give different out-of-fit errors', (t) => {
  const { run, put } = sandbox(t);
  function fit(series) {
    put('trace.json', JSON.stringify(series));
    return run('motion', 'fit', 'trace.json');
  }
  const points = Array.from({ length: 17 }, (_, i) => ({ ms: 500 + 10 * i, x: 30 - i * 2 }));
  const straight = fit(points);
  assert.equal(straight.status, 0, straight.stderr);
  const curve = JSON.parse(straight.stdout);
  assert.equal(curve.css, 'linear');
  assert.equal(curve.durationMs, 160);
  assert.equal(curve.heldOut, 8);
  assert.equal(curve.maxHeldOutError, 0);
  points[7].x -= 9;
  const interrupted = JSON.parse(fit(points).stdout);
  assert.equal(interrupted.maxHeldOutError, 9);
  assert.equal(interrupted.worstAtMs, 570);
  assert.equal(fit(points.slice(0, 3)).status, 2);
  assert.equal(fit([...points, points[0]]).status, 2);
  assert.equal(fit(points.map((s) => ({ ...s, x: 3 }))).status, 2);
});
