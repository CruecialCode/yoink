import { readFileSync } from 'node:fs';
import { infer, challenge, predict, trade } from './priority.mjs';

function nameCues(cues, bits) {
  return [...bits].map((b, i) => cues[i][b]);
}

function interview({ cues, examples, compare, test, recheck }) {
  if (
    !Array.isArray(cues) ||
    cues.length !== 3 ||
    !cues.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((s) => typeof s === 'string' && s.trim()) &&
        pair[0].trim() !== pair[1].trim()
    )
  ) {
    throw new Error('Supply three pairs of contrasting cue labels.');
  }
  const { candidates, next } = infer(examples);
  const result = { remaining: candidates.length };
  let revised;
  if (test !== undefined || recheck !== undefined) {
    if (!test || candidates.length !== 1)
      throw new Error('Finish the comparisons before testing a new subject.');
    const [rule] = candidates;
    const validate = (trial) => {
      if (
        !Array.isArray(trial.pair) ||
        trial.pair.length !== 2 ||
        !challenge(rule).every((v) => trial.pair.includes(v))
      ) {
        throw new Error('The test must put the strongest preference up against the other two.');
      }
      return trial.choice;
    };
    revised = trade(rule, [validate(test)]);
    result.nextPrediction = revised.prediction;
    if (recheck !== undefined) revised = trade(rule, [test.choice, validate(recheck)]);
    result.afterTests = revised;
  }
  if (compare !== undefined) {
    if (!candidates.length)
      throw new Error('Resolve the conflicting observations before comparing a new pair.');
    const votes = new Set(candidates.map((rule) => predict(rule, compare, revised)));
    result.prediction = votes.size === 1 ? [...votes][0] : null;
  }
  const show = (bits) => ({ bits, design: nameCues(cues, bits) });
  if (next) return { ...result, ask: next.map(show) };
  if (!candidates.length) {
    process.exitCode = 1;
    return {
      ...result,
      conflict: 'No fixed priority fits. Check for a missing cue, a tie or a change of context.'
    };
  }
  const [rule] = candidates;
  const preferences = nameCues(cues, rule.prefer);
  const pair = challenge(rule);
  return {
    ...result,
    priority: [...rule.order].map((i) => preferences[i]),
    testOnNewWork: pair.map(show),
    expected: pair[0]
  };
}

try {
  if (process.argv.length > 3) throw new Error('Usage: node prefer.mjs [observations.json]');
  const input = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'));
  console.log(JSON.stringify(interview(input), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
