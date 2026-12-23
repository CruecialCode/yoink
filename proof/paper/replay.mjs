import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pattern } from '../../skills/yoink-object/scripts/plane.mjs';

const load = (name) => readFileSync(new URL(name, import.meta.url));
const read = (name) => JSON.parse(load(name + '.json').toString());
const hash = (name) => createHash('sha256').update(load(name)).digest('hex');
assert.equal(hash('study.jpg'), '33e2c5be9c3fc1c799ac3f4a6624c80670d89e6ff62c236b3554f8f0e0e48005');
assert.equal(hash('key.json'), '37f984b09d55ef5c567111fd5acfe08a458a10b672ee54653fc8cae8b8d187f7');
const key = read('key');
const distance = ([a, b], [x, y]) => Math.hypot(a - x, b - y);
const max = (a, b) => Math.max(...a.map((p, i) => distance(p, b[i])));

function outlineMiss(measured) {
  assert.equal(measured.length, key.outline.length);
  // Starting vertex and direction need not agree. Do not shift or rescale the drawing.
  return Math.min(
    ...measured.flatMap((_, i) => {
      const path = measured.slice(i).concat(measured.slice(0, i));
      return [max(path, key.outline), max(path.toReversed(), key.outline)];
    })
  );
}
function foldMiss(measured, expected) {
  if (!expected.length) return 0;
  return Math.min(
    ...measured.map((line, i) =>
      Math.max(
        Math.min(max(line, expected[0]), max(line.toReversed(), expected[0])),
        foldMiss(measured.toSpliced(i, 1), expected.slice(1))
      )
    )
  );
}
const mm = (v) => Number(v.toFixed(3));
for (const name of ['with-skill', 'without-skill']) {
  const answer = read(name),
    picks = read(name + '-picks');
  const replay = pattern(
    picks.board
      ? {
          ...picks,
          mm: key.mm,
          corners: picks.board,
          checks: [{ points: picks.markers, mm: key.span, tolerance: key.checkTolerance }]
        }
      : picks
  );
  assert.equal(replay.scale, 'checked');
  assert.ok(max(answer.outline, replay.outline) < 0.001);
  assert.ok(Math.abs(answer.span - replay.checks[0].measuredMm) < 0.001);
  assert.equal(answer.folds.length, key.folds.length);
  assert.ok(foldMiss(answer.folds, replay.folds) < 0.001);
  const cut = outlineMiss(answer.outline);
  const fold = foldMiss(answer.folds, key.folds);
  console.log(name, {
    markerMm: mm(answer.span),
    worstCutMm: mm(cut),
    worstFoldMm: mm(fold),
    onePixelMm: replay.maxEdgeChangeMmForOnePixel
  });
  assert.ok(Math.max(cut, fold) < key.vertexTolerance);
}
const damaged = read('with-skill-picks');
damaged.checks[0].points[1][0] += 70;
assert.equal(pattern(damaged).scale, 'failed');
console.log('The shifted marker failed the scale check.');
