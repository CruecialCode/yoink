import assert from 'node:assert/strict';
import test from 'node:test';
import { contrasts } from '../skills/yoink-workflow/scripts/contrast.mjs';
import { sandbox } from './run.mjs';

test('every nonconstant decision on three yes/no facts recovers exactly the factors that ever flip a call', () => {
  const cues = ['art', 'paper', 'approval'];
  for (let rule = 1; rule < 255; rule++) {
    const cases = Array.from({ length: 8 }, (_, i) => ({
      id: String(i),
      facts: cues.map((_, k) => ((i >> k) & 1 ? 'yes' : 'no')),
      action: (rule >> i) & 1 ? 'hold' : 'go'
    }));
    const essential = cues.filter((_, k) =>
      cases.some((row, i) => row.action !== cases[i ^ (1 << k)].action)
    );
    const { sets, conflicts } = contrasts({ cues, cases });
    assert.deepEqual(conflicts, []);
    assert.deepEqual(
      sets.map((set) => set.map((step) => step.cue)),
      [essential]
    );
    for (const {
      cue,
      witness: [a, b]
    } of sets[0]) {
      assert.notEqual(cases[a].action, cases[b].action);
      for (const other of essential)
        if (other !== cue) {
          const i = cues.indexOf(other);
          assert.equal(cases[a].facts[i], cases[b].facts[i]);
        }
    }
  }
});

test('keep a longer competing explanation and withhold judgment on missing evidence', (t) => {
  const { put, run } = sandbox(t);
  const cues = ['slug', 'stock', 'ink'];
  const cases = [
    { id: 'A', facts: ['m', 'cream', 'black'], action: 'ready' },
    { id: 'B', facts: ['n', 'white', 'black'], action: 'proof' },
    { id: 'C', facts: ['n', 'cream', 'blue'], action: 'proof' }
  ];
  put('jobs.json', JSON.stringify({ cues, cases }));
  const r = run('workflow', 'contrast', 'jobs.json');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(
    JSON.parse(r.stdout).sets.map((s) => s.map((row) => row.cue)),
    [['slug'], ['stock', 'ink']]
  );
  const replay = contrasts({
    cues,
    cases: cases.concat({ id: 'Z', facts: ['n', 'cream', 'black'], action: 'ready' })
  });
  assert.deepEqual(
    replay.sets.map((s) => s.map((row) => row.cue)),
    [['stock', 'ink']]
  );
  cases.push({ id: 'D', facts: [null, 'cream', 'black'], action: 'proof' });
  assert.deepEqual(contrasts({ cues, cases }).conflicts, [{ pair: ['A', 'D'], missing: ['slug'] }]);
  cases[3].facts[0] = 'm';
  assert.deepEqual(contrasts({ cues, cases }).sets, []);
  assert.deepEqual(contrasts({ cues, cases }).conflicts, [{ pair: ['A', 'D'], missing: [] }]);
  for (const bad of [
    [cases[0]],
    cases.concat(cases),
    cases.concat({ id: 'Z', facts: ['a'], action: 'go' })
  ]) {
    assert.throws(() => contrasts({ cues, cases: bad }));
  }
});
