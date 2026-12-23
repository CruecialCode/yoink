import { isDeepStrictEqual as equal } from 'node:util';

function json(value) {
  if (!equal(JSON.parse(JSON.stringify(value)), value))
    throw new Error(
      'Record JSON data. Give undefined, dates, nonfinite numbers and signed zero explicit tags if they matter.'
    );
}

function valid(rows) {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (row) =>
        !row ||
        typeof row !== 'object' ||
        !Object.hasOwn(row, 'event') ||
        Object.hasOwn(row, 'value') === Object.hasOwn(row, 'error')
    )
  )
    throw new Error('Each step needs an event and either its value or its error.');
  json(rows);
}

// Object keys have no observable order here. If order is part of the contract,
// record an array, even for a series of key/value pairs.
function firstDifference(a, b, path) {
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = Array.isArray(a)
      ? Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i)
      : [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      const left = Object.hasOwn(a, key),
        right = Object.hasOwn(b, key);
      if (left !== right)
        return { path: [...path, key], ...(left ? { reference: a[key] } : { replica: b[key] }) };
      if (!equal(a[key], b[key])) return firstDifference(a[key], b[key], [...path, key]);
    }
  }
  return { path, reference: a, replica: b };
}

export function compare(left, right) {
  valid(left);
  valid(right);
  if (left.length !== right.length || left.some((row, i) => !equal(row.event, right[i].event)))
    throw new Error('Replay the same complete input sequence on both sides.');
  const index = left.findIndex((row, i) => !equal(row, right[i]));
  return index < 0 ? null : { prefixLength: index + 1, ...firstDifference(left[index], right[index], []) };
}

// Each call must reset both implementations. A new event can invalidate an
// earlier command when shrinking, so replays must record errors as outcomes.
export async function isolate(events, reference, replica) {
  if (!Array.isArray(events) || !events.length) throw new Error('Supply a non-empty list of input events.');
  json(events);
  let runs = 0;
  async function replay(inputs) {
    const left = structuredClone(await reference(structuredClone(inputs)));
    const right = structuredClone(await replica(structuredClone(inputs)));
    runs++;
    const difference = compare(left, right);
    if (
      !equal(
        inputs,
        left.map((row) => row.event)
      )
    )
      throw new Error('The replay changed an input.');
    return { left, right, difference };
  }
  async function repeat(inputs) {
    const result = await replay(inputs);
    if (!equal(result, await replay(inputs)))
      throw new Error('Unstable replay. Check initial state, time and randomness.');
    return result.difference;
  }
  const first = await repeat(events);
  if (!first) return null;
  const trigger = first.prefixLength - 1;
  const select = (indices) => indices.map((i) => events[i]);
  const same = (diff, n) => equal(diff, { ...first, prefixLength: n });
  let prior = Array.from({ length: trigger }, (_, i) => i);
  const prefix = events.slice(0, trigger + 1);
  if (!same(await repeat(prefix), prefix.length))
    throw new Error('The reported failure depends on later events.');
  // Retain the triggering event and try removing progressively smaller blocks.
  for (let size = prior.length; size >= 1; size = Math.floor(size / 2)) {
    let changed;
    do {
      changed = false;
      for (let i = 0; i < prior.length; i += size) {
        const rest = prior.toSpliced(i, size);
        const trial = select([...rest, trigger]);
        if (!same((await replay(trial)).difference, trial.length)) continue;
        prior = rest;
        changed = true;
        break;
      }
    } while (changed);
  }
  const keep = [...prior, trigger],
    small = select(keep);
  const reduced = await repeat(small);
  if (!same(reduced, small.length))
    throw new Error('The reduced case did not reproduce the same difference.');
  return { first, reduced, events: small, keep, runs };
}
