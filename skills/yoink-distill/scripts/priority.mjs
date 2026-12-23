// Each rule ranks three cues. A stronger cue decides even against both weaker ones.
const designs = Array.from({ length: 8 }, (_, n) => n.toString(2).padStart(3, '0'));
const orders = ['012', '021', '102', '120', '201', '210'];
const rules = designs.flatMap((prefer) => orders.map((order) => Object.freeze({ prefer, order })));
const pairs = designs.flatMap((a, i) => designs.slice(i + 1).map((b) => [a, b]));

function check(pair) {
  if (
    !Array.isArray(pair) ||
    pair.length !== 2 ||
    !pair.every((bits) => designs.includes(bits)) ||
    pair[0] === pair[1]
  ) {
    throw new Error('Give two different designs like ["101","010"], winner first for past decisions.');
  }
}

export function predict({ order, prefer }, pair, update) {
  check(pair);
  if (!orders.includes(order) || !designs.includes(prefer))
    throw new Error('Expected one complete priority rule.');
  if (update && pair.every((code) => update.pair.includes(code))) return update.prediction;
  const [a, b] = pair;
  const first = [...order].find((i) => a[i] !== b[i]);
  return a[first] === prefer[first] ? a : b;
}

export function infer(examples) {
  if (!Array.isArray(examples)) throw new Error('Provide a list of past decisions, even if empty.');
  for (const pair of examples) check(pair);
  const candidates = rules.filter((rule) => examples.every((pair) => predict(rule, pair) === pair[0]));
  let next = null;
  if (candidates.length > 1) {
    // Hold the three-way trade for a fresh test. Prefer a simpler contrast in a tie.
    const shown = examples.flat();
    const ranked = [];
    for (const pair of pairs) {
      const [a, b] = pair;
      const differences = [...a].filter((v, i) => v !== b[i]).length;
      if (differences === 3) continue;
      const votes = candidates.filter((rule) => predict(rule, pair) === a).length;
      const worst = Math.max(votes, candidates.length - votes);
      const repeated = pair.filter((x) => shown.includes(x)).length;
      ranked.push({ pair, worst, differences, repeated });
    }
    ranked.sort((a, b) => a.worst - b.worst || a.differences - b.differences || a.repeated - b.repeated);
    next = ranked[0].pair.slice();
  }
  return { candidates, next };
}

export function challenge({ order, prefer }) {
  const conflict = (keepTop) =>
    [...prefer]
      .map((bit, i) => ((i === Number(order[0])) === keepTop ? bit : String(1 - Number(bit))))
      .join('');
  return [conflict(true), conflict(false)];
}

// Of the 28 distinct comparisons, exactly one can separate a strict first
// priority from two lesser preferences that collectively outweigh it.
export function trade(rule, choices) {
  const pair = challenge(rule);
  const votes = choices.filter((choice) => choice !== null);
  if (!votes.every((choice) => pair.includes(choice)))
    throw new Error('The new choice must be from this trade, or null for a tie.');
  const prediction = votes.every((v) => v === votes[0]) ? (votes[0] ?? pair[0]) : null;
  return { pair, prediction, evidence: votes.length };
}
