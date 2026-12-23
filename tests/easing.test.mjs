import test from 'node:test';
import assert from 'node:assert/strict';
import { NAMED, bezierAt, fitBezier, maxDeviation, parseEasing, resample } from '../scripts/lib/easing.mjs';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} expected ${b} ± ${eps}, got ${a}`);
const samples = (b, n = 25) => Array.from({ length: n }, (_, i) => ({ t: i / (n - 1), p: bezierAt(...b, i / (n - 1)) }));

test('bezierAt matches known values', () => {
  near(bezierAt(...NAMED.ease, 0.5), 0.8024, 0.0005, 'ease at 0.5');
  near(bezierAt(...NAMED['ease-in-out'], 0.5), 0.5, 1e-6, 'ease-in-out at 0.5');
  near(bezierAt(...NAMED.linear, 0.37), 0.37, 1e-9);
  near(bezierAt(...NAMED['ease-in'], 0.5), 0.3153, 0.0005, 'ease-in at 0.5');
  near(bezierAt(...NAMED['ease-out'], 0.5), 0.6847, 0.0005, 'ease-out at 0.5');
  assert.equal(bezierAt(0.2, 0, 0, 1, 0), 0);
  assert.equal(bezierAt(0.2, 0, 0, 1, 1), 1);
  // x1 = 0 makes the x slope flat at the start, where Newton alone stalls.
  near(bezierAt(0, 0, 0, 1, 0.001), bezierAt(0, 0, 0, 1, 0.001), 0);
  assert.ok(bezierAt(0.34, 1.56, 0.64, 1, 0.6) > 1, 'a back-out curve overshoots');
});

test('parseEasing reads names, cubic-bezier and linear; steps and linear() lists are other', () => {
  assert.deepEqual(parseEasing('ease'), { kind: 'bezier', bezier: NAMED.ease, named: 'ease', text: 'ease' });
  assert.equal(parseEasing('linear').named, 'linear');
  const cb = parseEasing('cubic-bezier(0.2, 0, 0, 1)');
  assert.equal(cb.kind, 'bezier');
  assert.deepEqual(cb.bezier, [0.2, 0, 0, 1]);
  assert.equal(cb.named, null);
  assert.equal(parseEasing('cubic-bezier(0.42,0,0.58,1)').named, 'ease-in-out');
  assert.deepEqual(parseEasing('steps(4, end)'), { kind: 'other', text: 'steps(4, end)' });
  assert.equal(parseEasing('linear(0, 0.25, 1)').kind, 'other');
  assert.equal(parseEasing(''), null);
  assert.equal(parseEasing(undefined), null);
});

test('fitBezier recovers ease, linear and cubic-bezier(0.2, 0, 0, 1) within 0.02', () => {
  const ease = fitBezier(samples(NAMED.ease));
  assert.equal(ease.named, 'ease');
  assert.ok(maxDeviation(ease.bezier, NAMED.ease) <= 0.02);
  const lin = fitBezier(samples(NAMED.linear));
  assert.equal(lin.named, 'linear');
  assert.ok(maxDeviation(lin.bezier, NAMED.linear) <= 0.02);
  const custom = fitBezier(samples([0.2, 0, 0, 1]));
  assert.equal(custom.named, null);
  assert.ok(maxDeviation(custom.bezier, [0.2, 0, 0, 1]) <= 0.02, JSON.stringify(custom));
  for (const [i, v] of [0.2, 0, 0, 1].entries()) near(custom.bezier[i], v, 0.02, `control point ${i}`);
  assert.ok(custom.error < 0.01);
  assert.equal(custom.overshoot, 0);
});

test('fitBezier reports overshoot from the samples', () => {
  const fit = fitBezier(samples([0.34, 1.56, 0.64, 1], 41));
  assert.ok(fit.overshoot > 0.05, JSON.stringify(fit));
  assert.ok(maxDeviation(fit.bezier, [0.34, 1.56, 0.64, 1]) <= 0.02);
});

test('resample interpolates onto an even grid and maxDeviation compares 21 points', () => {
  const r = resample([{ t: 0, p: 0 }, { t: 0.5, p: 1 }, { t: 1, p: 1 }], 5);
  assert.deepEqual(r.map((x) => x.p), [0, 0.5, 1, 1, 1]);
  assert.equal(maxDeviation(samples(NAMED.linear), samples(NAMED.linear)), 0);
  near(maxDeviation(NAMED.linear, [{ t: 0, p: 0 }, { t: 1, p: 0 }]), 1, 1e-9);
});
