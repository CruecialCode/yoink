import assert from 'node:assert/strict';
import { infer, challenge, predict, trade as correct } from '../../skills/yoink-distill/scripts/priority.mjs';

// Independently score all eight designs. In one family 1st trumps 2nd + 3rd.
// In the other, 2nd + 3rd together beat 1st, despite identical pairwise ranks.
function trial(order, ideal, weights) {
  const value = (design) =>
    [...order].reduce((sum, i, rank) => sum + (design[i] === ideal[i] ? weights[rank] : 0), 0);
  const prefer = (pair) => {
    const [a, b] = pair;
    return value(a) > value(b) ? [a, b] : [b, a];
  };
  const examples = [];
  for (;;) {
    const { candidates, next } = infer(examples);
    if (!next) {
      assert.equal(candidates.length, 1);
      const [rule] = candidates;
      const test = challenge(rule);
      const expected = predict(rule, test);
      const [observed] = prefer(test);
      return { examples, expected, observed, rule };
    }
    assert.ok(examples.length < 6);
    examples.push(prefer(next));
  }
}
let matched = 0,
  failed = 0;
const turns = {};
for (const order of ['012', '021', '102', '120', '201', '210'])
  for (let i = 0; i < 8; i++) {
    const ideal = i.toString(2).padStart(3, '0');
    const priority = trial(order, ideal, [4, 2, 1]);
    const trade = trial(order, ideal, [4, 3, 2]);
    assert.deepEqual(priority.examples, trade.examples);
    assert.equal(priority.expected, trade.expected);
    if (priority.expected === priority.observed) matched++;
    if (trade.expected !== trade.observed) failed++;
    const changed = correct(priority.rule, [trade.observed]);
    const unsettled = correct(priority.rule, [trade.observed, priority.observed]);
    const prior = correct(priority.rule, [null]);
    const codes = Array.from({ length: 8 }, (_, n) => n.toString(2).padStart(3, '0'));
    let differences = 0;
    for (const [i, a] of codes.entries())
      for (const b of codes.slice(0, i)) {
        const predictWith = (revision) => predict(priority.rule, [b, a], revision);
        assert.equal(predictWith(prior), predictWith());
        if (predictWith(changed) === predictWith()) assert.equal(predictWith(unsettled), predictWith());
        else {
          differences++;
          assert.equal(predictWith(changed), trade.observed);
          assert.equal(predictWith(unsettled), null);
        }
      }
    assert.equal(differences, 1);
    const n = priority.examples.length;
    turns[n] = (turns[n] ?? 0) + 1;
  }
assert.deepEqual([matched, failed], [48, 48]);
console.log(
  JSON.stringify(
    {
      sameEarlierChoices: 48,
      turns,
      priorityCorrect: matched,
      tradeOffWrong: failed,
      changedPairsPerRule: 1,
      allPairsTested: 28 * matched
    },
    null,
    2
  )
);
