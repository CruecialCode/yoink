# Keep the failure that matters

## Two recordings

Use a private working folder. Each side records one JSON object per event in order. Each row needs `event` and exactly one of `value` or `error`. Include the observable effects and state that matter. Snapshot them when the event happens. Saving a mutable object by reference can put the final state into every row.

```jsonl
{"event":{"save":3},"value":"ok","effects":["saved"],"state":[3]}
{"event":{"save":3},"value":"ok","effects":[],"state":[3]}
```

In a second file, change just the second `effects` array to `["saved"]`. Run `node scripts/compare.mjs original.jsonl replica.jsonl`. The first wrong action is the second save, even though the caller sees the correct return value. Expect exit 1, `prefixLength: 2` and the path `["effects",0]`. Missing fields differ from explicit nulls. A missing side in the report means that field was absent. Matching files exit 0. Unequal inputs, incomplete replays or invalid records exit 2.

Use stable tags for undefined, NaN, signed zero, binary data or large integers. Compare times in the relevant units against an agreed tolerance in your adapter. Record order as arrays. JSON object property order does not count. Keep irrelevant clocks and random identifiers out of both recordings by controlling the fixture, never by deleting a field after seeing a miss. Output may contain the first differing values. Keep it private.

## Two repeatable implementations

Use only trusted local functions. The tool accepts data and your two replay functions. It does not load a program named in a capture. Each replay starts with empty, isolated state and returns one row per supplied action. It may be asynchronous. Record expected errors as data. Never run this loop against a live side effect.

```js
import { isolate } from './scripts/isolate.mjs';

function desk(alwaysWrite) {
  return events => {
    const saved = new Set();
    return events.map(event => {
      const write = alwaysWrite || !saved.has(event);
      saved.add(event);
      return { event, value: 'ok', effects: write ? ['saved'] : [] };
    });
  };
}
console.log(await isolate([8, 3, 4, 7, 3, 2], desk(false), desk(true)));
```

The first difference is on the fifth event. The reduced replay keeps indices 1 and 4, which are the two 3s. It is small enough to become a regression test. A matching pair returns null.

The tool repeats the full and reduced replays to catch some instability. It checks that the first divergent prefix really reproduces, keeps the triggering action and tries deleting blocks down to individual earlier events. It requires the same differing path and values. The result is locally reduced. It may miss a shorter history that needs reordered actions or several simultaneous deletions. If a new sequence is invalid, make the replay return the normal invalid-operation result. Never coerce it into a success.

For the original approach see [Zeller and Hildebrandt on reducing a failure-inducing input](https://www.st.cs.uni-saarland.de/papers/tse2002/). For the most informative next trial, change just the deciding input on the reduced case and predict the other outcome.
