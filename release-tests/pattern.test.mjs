import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sandbox } from './run.mjs';
import { rectify } from '../skills/yoink-object/scripts/plane.mjs';

const page = [
  [0, 0],
  [160, 0],
  [160, 100],
  [0, 100]
];
const cut = [
  [12, 8],
  [105, 8],
  [105, 81],
  [12, 81]
];
const shot = ([x, y]) => [
  (60 + 4 * x + 0.52 * y) / (1 + 0.004 * x - 0.001 * y),
  (30 + 0.1 * x + 3 * y) / (1 + 0.004 * x - 0.001 * y)
];
const scene = {
  mm: [160, 100],
  corners: page.map(shot),
  outline: cut.map(shot),
  folds: [
    [
      [32, 8],
      [32, 81]
    ].map(shot)
  ],
  checks: [
    {
      points: [
        [20, 92],
        [140, 92]
      ].map(shot),
      mm: 120,
      tolerance: 0.4
    }
  ]
};
test('an oblique photo becomes a scale drawing with a predicted independent dimension', (t) => {
  const { put, run, file } = sandbox(t);
  put('photo.json', JSON.stringify(scene));
  const result = run('object', 'pattern', 'photo.json', 'cut.svg');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.scale, 'checked');
  assert.deepEqual(report.outline, cut);
  assert.equal(report.areaMm2, 6789);
  assert.deepEqual(report.edgesMm, [93, 73, 93, 73]);
  assert.equal(report.checks[0].errorMm, 0);
  assert.ok(report.maxEdgeChangeMmForOnePixel > 0);
  const svg = readFileSync(file('cut.svg'), 'utf8');
  assert.match(svg, /width="\d+(\.\d+)?mm"/);
  assert.match(svg, /points="12,8 105,8 105,81 12,81"/);
  assert.match(svg, /32,8 32,81/);
  assert.match(svg, /50 mm/);
  assert.equal(run('object', 'pattern', 'photo.json', 'cut.svg').status, 2);
});
test('bad scale refuses a cut file, absent scale check marks the proof, invalid geometry fails', (t) => {
  const { put, run, file } = sandbox(t);
  function plan(update) {
    put('plan.json', JSON.stringify({ ...scene, ...update }));
    return run('object', 'pattern', 'plan.json', 'cut.svg');
  }
  const miss = plan({ checks: [{ ...scene.checks[0], mm: 110 }] });
  assert.equal(miss.status, 1, miss.stderr);
  assert.equal(JSON.parse(miss.stdout).checks[0].errorMm, 10);
  assert.equal(existsSync(file('cut.svg')), false);
  for (const bad of [
    { corners: [page[0], page[1], page[3], page[2]] },
    {
      corners: [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 10]
      ]
    },
    { outline: [cut[0], cut[1], cut[3], cut[2]].map(shot) },
    { outline: [cut[0], cut[0], cut[2]].map(shot) },
    { outline: [...scene.outline, shot([200, 300])] },
    { mm: [160, 0] },
    { folds: ['oops'] },
    { checks: [{ points: scene.corners.slice(0, 2), mm: 160, tolerance: 0.3 }] }
  ]) {
    assert.equal(plan(bad).status, 2, JSON.stringify(bad));
    assert.equal(existsSync(file('cut.svg')), false);
  }
  assert.equal(plan({ checks: [] }).status, 0);
  assert.match(readFileSync(file('cut.svg'), 'utf8'), /UNCHECKED/);
});
test('analytic projection and inverse agree over 100 distinct camera positions', () => {
  let seed = 772211;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 100; i++) {
    const f = 1 + rand() * 7,
      angle = rand() * Math.PI * 2,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const a = (rand() - 0.4) * 0.003,
      b = (rand() - 0.5) * 0.005;
    const project = ([x, y]) => [
      200 + (f * (c * x - s * y)) / (1 + a * x + b * y),
      340 + (f * (s * x + c * y)) / (1 + a * x + b * y)
    ];
    const back = rectify(page.map(project), [160, 100]);
    for (let j = 0; j < 100; j++) {
      /** @type {[number,number]} */
      const actual = [160 * rand(), 100 * rand()];
      const [x, y] = back(project(actual));
      assert.ok(Math.hypot(actual[0] - x, actual[1] - y) < 1e-8);
    }
  }
});
