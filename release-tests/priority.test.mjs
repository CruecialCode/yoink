import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { infer, challenge, predict } from '../skills/yoink-distill/scripts/priority.mjs';

const combinations = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => n.toString(2).padStart(3, '0'));

test('all strict orders are found with 5 or 6 choices and face a different last question', () => {
  const seen = new Set();
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (const wanted of combinations)
    for (const order of ['012', '021', '102', '120', '201', '210']) {
      // Independent answer key. Four beats two plus one.
      const value = (bits) => [...order].reduce((score, i) => 2 * score + Number(bits[i] === wanted[i]), 0);
      const examples = [];
      for (;;) {
        const { candidates, next } = infer(examples);
        if (examples.length === 0) assert.equal(candidates.length, 48);
        if (!next) {
          assert.equal(candidates.length, 1);
          const [rule] = candidates;
          seen.add(JSON.stringify(rule));
          for (const left of combinations)
            for (const right of combinations) {
              if (left !== right)
                assert.equal(predict(rule, [left, right]), value(left) > value(right) ? left : right);
            }
          const last = challenge(rule);
          assert.deepEqual(last.map(value), [4, 3]);
          assert.ok(!examples.some(([a, b]) => last.includes(a) && last.includes(b)));
          count[examples.length]++;
          break;
        }
        const [a, b] = next;
        const different = [...a].filter((letter, i) => letter !== b[i]).length;
        assert.equal(different, examples.length < 3 ? 1 : 2);
        assert.ok(examples.length < 6);
        examples.push(value(a) > value(b) ? next : [b, a]);
      }
    }
  assert.equal(seen.size, 48);
  assert.deepEqual(count.slice(5), [16, 32]);
});

test('does not guess through contradiction, a tie, malformed choices or incomplete information', () => {
  const observations = [
    ['000', '001'],
    ['001', '000']
  ];
  assert.deepEqual(infer(observations), { candidates: [], next: null });
  for (const bad of [
    null,
    {},
    [[]],
    [['000', '000']],
    [['000', '010', '001']],
    ['000'],
    [['008', '000']],
    [[111, 101]]
  ]) {
    assert.throws(() => infer(bad));
  }
  assert.equal(infer([['000', '100']]).candidates.length, 24);
  assert.throws(() => predict(infer([]).candidates[0], ['001', '001']));
});

test('CLI offers choices in the caller’s words and never silently resolves a conflict', () => {
  const cmd = (input) =>
    spawnSync(process.execPath, ['skills/yoink-distill/scripts/prefer.mjs'], {
      input: JSON.stringify(input),
      encoding: 'utf8'
    });
  const cues = [
    ['short', 'long'],
    ['plain', 'floral'],
    ['soft', 'bright']
  ];
  const first = cmd({ cues, examples: [] });
  assert.equal(first.status, 0, first.stderr);
  const { ask } = JSON.parse(first.stdout);
  assert.equal(ask.length, 2);
  for (const { bits, design } of ask) {
    assert.deepEqual(
      design,
      [...bits].map((b, i) => cues[i][b])
    );
  }
  assert.notDeepEqual(ask[0].design, ask[1].design);
  assert.equal(
    cmd({
      cues,
      examples: [
        ['001', '000'],
        ['000', '001']
      ]
    }).status,
    1
  );
  assert.equal(cmd({ cues, examples: [], compare: ['000', '000'] }).status, 2);
  assert.equal(cmd({ cues: [...cues, cues[0]], examples: [] }).status, 2);
});

test('the correction changes just the contested choice, and the next subject can overturn it', async () => {
  const { trade } = await import('../skills/yoink-distill/scripts/priority.mjs');
  for (const rule of infer([]).candidates) {
    const [single, both] = challenge(rule);
    assert.equal(trade(rule, []).prediction, single);
    assert.equal(trade(rule, [null]).evidence, 0);
    assert.equal(trade(rule, [both]).prediction, both);
    assert.equal(trade(rule, [both, single]).prediction, null);
    assert.equal(trade(rule, [both, null]).evidence, 1);
    assert.equal(trade(rule, [both, both]).evidence, 2);
    assert.throws(() => trade(rule, ['1111']));
    const revised = trade(rule, [both]);
    const score = (bits) =>
      [...rule.order].reduce((v, i, j) => v + [4, 3, 2][j] * Number(bits[i] === rule.prefer[i]), 0);
    for (const a of combinations)
      for (const b of combinations)
        if (a < b) {
          assert.equal(predict(rule, [a, b], revised), score(a) > score(b) ? a : b);
        }
  }
});
