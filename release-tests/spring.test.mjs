import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitSpring, at, compare } from '../skills/yoink-motion/scripts/spring.mjs';

const traceFile = (name) =>
  JSON.parse(readFileSync(new URL('../proof/motion/' + name + '.json', import.meta.url), 'utf8'));
const data = { practice: traceFile('practice'), transfer: traceFile('transfer') };

test('one quantized SwiftUI trace predicts unseen distances, rates and momentum', () => {
  const { spring } = fitSpring(data.practice);
  for (const trace of data.transfer) {
    const result = compare(spring, trace);
    assert.ok(result.maxError < 1, JSON.stringify(result));
  }
  const reversal = data.transfer.at(-1);
  const wrong = compare(spring, { ...reversal, velocity: 0 });
  assert.ok(wrong.maxError > 40);
});

test('spring response is continuous across critical damping and conserves state on interruption', () => {
  for (const dampingRatio of [0.3, 0.9999999, 1, 1.0000001, 2.8]) {
    const spring = { response: 0.43, dampingRatio };
    const move = { x: -53, velocity: 302, target: 132 };
    const v = at(spring, move, 0.28);
    const after = at(spring, { ...v, target: 132 }, 0.16);
    const expected = at(spring, move, 0.44);
    assert.ok(Math.abs(expected.x - after.x) < 1e-5);
    assert.ok(Math.abs(expected.velocity - after.velocity) < 1e-4);
    if (Math.abs(dampingRatio - 1) < 0.00001) {
      const critical = at({ ...spring, dampingRatio: 1 }, move, 0.28);
      assert.ok(Math.abs(v.x - critical.x) < 0.0001);
    }
  }
});

test('unknown launch velocity and nonuniform time steps, rejects incomplete and stationary runs', () => {
  const trace = structuredClone(data.transfer[0]);
  delete trace.velocity;
  const fit = fitSpring(trace);
  assert.ok(Math.abs(fit.velocity - data.transfer[0].velocity) < 7);
  assert.throws(() => fitSpring({}));
  assert.throws(() => fitSpring({ ...trace, samples: trace.samples.map((s) => ({ ...s, x: 4 })) }));
  assert.throws(() => fitSpring({ ...trace, samples: trace.samples.reverse() }));
});
