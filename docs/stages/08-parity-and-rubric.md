# Stage 8: Parity and rubric

The loop that makes the clone match, then the scorecard that says whether it is good. Same route,
same state, same viewport, source beside clone: pixels, timing, behaviour. It runs after every
build round until the ledger says done, and the final scores come from a judge of a different
model family. A model never certifies its own build.

## Inputs

- The built clone, running, and the scenario files that captured the source in
  [stage 6](06-capture.md).
- The ledger, `idealize.json`, `soul.md`, `voice/` and the `.ghost/` package from
  [stage 7](07-spec-and-ghost.md).

## The round

1. Start the clone, drive every scenario against it, rebuild its manifest, lint its layers.
2. `Y compare` writes side-by-side images and a report; `Y ledger sync` moves machine-checked rows.
3. `Y slop scan --side clone` checks that no new slop came in with the build.
4. The judge decides behaviour and manual rows and confirms improvements, with evidence from both
   sides, and writes `judge.md` plus two reviews in character (the source's design lead and the
   founder, grounded in their public words and labelled as simulated).
5. `Y ledger score`, then fix the top misses, protected and `P0` first. Repeat.

Diffs are fixed in a fixed order, because each one moves everything after it: dimensions and
layout, type, colour, borders and radii, spacing, states, timing. A shot passes at 1 percent or
fewer differing pixels. Thresholds are never loosened to pass. Exact parity comes first, with
every idealization change off; changes are then applied one at a time, each followed by a round.

Every correction in a round feeds the curator loop: facts about the reference go to the target's
`.ghost/`, our preferences to our brand package, and repeated lessons to Yoink itself.

## Commands

```bash
Y drive screens/scenarios/<scenario>.json --side clone
Y manifest --side clone
Y lint-layers <clone dir>
Y compare
Y ledger sync
Y slop scan --side clone
Y ledger set <id> --status matched --evidence shot:<source> --evidence shot:<clone> --judge <model>
Y ledger score
Y rubric compute
Y rubric judge <dimension> --score N --evidence TYPE:REF --judge <model>
Y rubric report
Y check --stage 8
```

## The rubric

Seven dimensions: fidelity, human signal preserved, slop down-weighted, complaints addressed,
loved kept, restraint and evidence. Each is computed where it can be and judged beside the
numbers, and the dimension's score is the lower of the two. The judge scores against the source
and its soul, never against abstract beauty. Details: [docs/rubric.md](../rubric.md).

**Pass bar:** no dimension below 8; fidelity and human signal at least 9; at least 90 percent of
ledger rows matched, improved, or diverged on purpose with a reason.

## Outputs

| File | Holds |
|---|---|
| `parity/round-N/` | `report.json`, side-by-side images, `judge.md`, `personas.md` |
| `parity/score.json` | Parity overall, for hard rows only, by kind and priority; top misses |
| `rubric/scores.json`, `rubric/report.md` | Computed and judged score per dimension, and pass or fail |
| `reports/stage-8.md` | The score history, top misses, what was fixed, the rubric table |

## Pass criteria

- Every row is `matched`, `improved` or `diverged`, or the user accepts the rest by name.
- The last round has a report, `judge.md` from a different family, and `personas.md` with its disclaimer.
- `parity/score.json` matches the ledger, and every `matched` row re-verifies.
- Every rubric dimension has a computed and a judged score, and the rubric passes.
- `Y check --stage 8` passes.

Full contract: [references/stage-8-parity.md](../../references/stage-8-parity.md)
