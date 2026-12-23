import { readFileSync } from 'node:fs';

const label = (x) => typeof x === 'string' && x.trim().length > 0;
const unique = (xs) => new Set(xs).size === xs.length && xs.every(label);

function choose({ rules, cases }) {
  if (
    !Array.isArray(rules) ||
    rules.length < 2 ||
    !unique(rules) ||
    !Array.isArray(cases) ||
    !cases.length ||
    !unique(cases.map((row) => row?.ask))
  )
    throw new Error('Name at least two unique rules and one unique case.');
  for (const { predicts, saw, cost = 1 } of cases) {
    if (
      !Array.isArray(predicts) ||
      predicts.length !== rules.length ||
      !predicts.every((p) => p === null || label(p)) ||
      (saw !== undefined && !label(saw)) ||
      !Number.isFinite(cost) ||
      cost < 0
    ) {
      throw new Error(
        'Give one prediction per rule, using text or null. Use text for saw and a nonnegative number for cost.'
      );
    }
  }
  const tried = cases.filter((row) => row.saw !== undefined);
  const live = rules
    .map((_, i) => i)
    .filter((i) => tried.every((row) => row.predicts[i] === null || row.predicts[i] === row.saw));
  const surviving = live.map((i) => rules[i]);
  if (live.length < 2)
    return { surviving, next: null, result: live.length ? 'one remaining hypothesis' : 'contradiction' };

  let best;
  for (const { ask, predicts, saw, cost = 1 } of cases) {
    if (saw !== undefined) continue;
    const groups = new Map();
    let unknown = 0,
      largest = 0;
    for (const i of live) {
      const result = predicts[i];
      if (result === null) {
        unknown++;
        continue;
      }
      const size = (groups.get(result) ?? 0) + 1;
      groups.set(result, size);
      largest = Math.max(largest, size);
    }
    const worst = unknown + largest;
    if (
      worst < live.length &&
      (!best || worst < best.worstRemaining || (worst === best.worstRemaining && cost < best.cost))
    ) {
      best = { next: ask, worstRemaining: worst, cost, predictions: live.map((i) => predicts[i]) };
    }
  }
  return best ? { surviving, ...best } : { surviving, next: null, result: 'need a different observation' };
}

try {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length) throw new Error('Usage: node probe.mjs cases.json');
  const result = choose(JSON.parse(readFileSync(path, 'utf8')));
  console.log(JSON.stringify(result, null, 2));
  if (!result.next && result.surviving.length !== 1) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
