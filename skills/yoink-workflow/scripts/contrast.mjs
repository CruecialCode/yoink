import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const label = (x) => typeof x === 'string' && x.length > 0 && x === x.trim();
const unique = (xs) => xs.every(label) && new Set(xs).size === xs.length;

// Each pair of different actions must disagree on at least one observed fact.
// Keep every irreducible set of facts, including longer rivals to a shortcut.
export function contrasts({ cues, cases }) {
  if (!Array.isArray(cues) || !unique(cues) || !cues.length || cues.length > 12)
    throw new Error('Name 1–12 different cues.');
  if (
    !Array.isArray(cases) ||
    !unique(cases.map((row) => row?.id)) ||
    !cases.every(
      ({ facts, action }) =>
        label(action) &&
        Array.isArray(facts) &&
        facts.length === cues.length &&
        facts.every((x) => x === null || label(x))
    )
  )
    throw new Error('Supply distinct case IDs, one value per cue and a named action.');
  const differences = new Map(),
    conflicts = [];
  let comparisons = 0;
  for (const [i, a] of cases.entries())
    for (const b of cases.slice(i + 1)) {
      if (a.action === b.action) continue;
      comparisons++;
      const pair = [a.id, b.id],
        missing = [];
      let mask = 0;
      for (const [j, cue] of cues.entries()) {
        const x = a.facts[j],
          y = b.facts[j];
        if (x === null || y === null) missing.push(cue);
        else if (x !== y) mask |= 1 << j;
      }
      if (!mask) conflicts.push({ pair, missing });
      else if (!differences.has(mask)) differences.set(mask, pair);
    }
  if (!comparisons) throw new Error('Supply at least two different actions.');
  if (conflicts.length) return { comparisons, conflicts, sets: [] };

  const masks = [...differences.keys()],
    minimal = [];
  // Proper subsets are always smaller integers, so a single pass suffices.
  for (let m = 1; m < 1 << cues.length; m++) {
    if (minimal.some((s) => (s & m) === s)) continue;
    if (masks.every((d) => d & m)) minimal.push(m);
  }
  const sets = minimal.map((m) =>
    cues.flatMap((cue, i) => {
      const bit = 1 << i;
      if (!(m & bit)) return [];
      const witness = differences.get(masks.find((d) => (d & m) === bit));
      return [{ cue, witness }];
    })
  );
  return { comparisons, conflicts, sets: sets.sort((a, b) => a.length - b.length) };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node contrast.mjs cases.json');
    const result = contrasts(JSON.parse(readFileSync(process.argv[2], 'utf8')));
    console.log(JSON.stringify(result, null, 2));
    if (result.conflicts.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
