import test from 'node:test';
import assert from 'node:assert/strict';
import { sandbox } from './run.mjs';

test('the next observation separates rival explanations and leaves unknown predictions alive', (t) => {
  const { put, run } = sandbox(t);
  const all = {
    rules: ['Any revision', 'Visible change', 'Paper only', 'Anything goes'],
    cases: [
      { ask: 'Typo', predicts: ['proof', 'proof', 'ready', 'ready'], cost: 3 },
      { ask: 'New paper', predicts: ['proof', 'proof', 'proof', 'ready'] },
      { ask: 'Trim mark', predicts: ['proof', 'ready', 'ready', 'ready'] },
      { ask: 'Flap changed', predicts: ['proof', 'proof', 'ready', 'ready'] },
      { ask: 'Unclear', predicts: [null, 'proof', 'ready', null] }
    ]
  };
  function analyze(plan) {
    put('cases.json', JSON.stringify(plan));
    return run('', 'probe', 'cases.json');
  }
  const result = analyze(all);
  assert.equal(result.status, 0, result.stderr);
  const first = JSON.parse(result.stdout);
  assert.equal(first.next, 'Flap changed');
  assert.equal(first.worstRemaining, 2);
  all.cases[3].saw = 'proof';
  const second = JSON.parse(analyze(all).stdout);
  assert.deepEqual(second.surviving, all.rules.slice(0, 2));
  assert.equal(second.next, 'Trim mark');
  all.cases[2].saw = 'ready';
  assert.deepEqual(JSON.parse(analyze(all).stdout).surviving, ['Visible change']);
  all.cases[0].saw = 'ready';
  assert.equal(analyze(all).status, 1);
  assert.equal(analyze({ rules: ['a', 'b'], cases: [{ ask: 'same', predicts: ['x', 'x'] }] }).status, 1);
  assert.deepEqual(
    JSON.parse(analyze({ rules: ['a', 'b'], cases: [{ ask: 'a', predicts: [null, 'y'], saw: 'x' }] }).stdout)
      .surviving,
    ['a']
  );
  assert.equal(analyze({ rules: ['a', 'b'], cases: [{ ask: 'same', predicts: ['x'] }] }).status, 2);
});
