import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, applies, study } from '../skills/yoink/scripts/flick.mjs';

test('inference distinguishes position, momentum, ambiguity and contradictions', () => {
  const slow = { width: 100, x: 49, velocity: 0, open: false };
  assert.ok(fit([slow]).length > 1);
  assert.equal(fit([slow, { ...slow, open: true }]).length, 0);
  assert.throws(() => fit([]));
  for (const bad of [{ width: 0 }, { velocity: NaN }, { open: 'yes' }, { x: -1 }]) {
    assert.throws(() => fit([{ ...slow, ...bad }]));
  }
  const result = study();
  assert.deepEqual(result.rule, { percent: 50, ms: 120 });
  assert.equal(result.misses, 0);
  assert.ok(result.baselineMisses > 0 && result.total > 1000);
  assert.equal(applies(result.rule, { width: 212, x: 106, velocity: 0 }), true);
  assert.equal(applies(result.rule, { width: 212, x: 106, velocity: -200 }), false);
  assert.equal(applies(result.rule, { width: 212, x: 41, velocity: 600 }), true);
});
