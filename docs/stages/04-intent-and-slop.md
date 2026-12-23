# Stage 4: Human intent and slop

Separate the decisions a person made from the defaults nobody chose. The first are the product's
soul and are protected at full fidelity. The second may be quietly cleaned up later. Everything
else is convention and is copied as it is. This is where a clone tool goes wrong in both
directions, so nothing here is decided by pattern matching: the catalog flags, evidence rules.

## Inputs

- `team.md` and its five intent lines, `claims.json`, `voice/voice.json`.
- `taste/`: the digest, `css.json`, tokens, rules and shots.
- The slop catalog in `catalog/slop/` ([docs/slop-catalog.md](../slop-catalog.md)).

## How it works

1. **Scan.** `Y slop scan` runs every catalog entry and writes candidates with evidence. A hit is
   a candidate, never a verdict.
2. **List the decisions.** `Y intent draft` writes one item per token, rule, pattern, motion,
   candidate and loved item. Add what it cannot see: the signature interaction, the copy's voice,
   what is conspicuously absent.
3. **Rule on each item**: `human-signal`, `convention` or `slop`.

| Human signal needs one of | Slop needs `catalog` plus two of |
|---|---|
| `specific`: a value off the category's average | `center`: the framework default, unchanged |
| `consistent`: the same choice everywhere | `inconsistent`: at odds with the product's other choices |
| `costly`: custom type, a shader, a bespoke interaction | `unmentioned`: no team quote, no user names it |
| `defended`: the team explains it | |
| `loved`: users name it | |

   Any `defended`, `loved` or `consistent` evidence beats any number of catalog hits (a `slop`
   ruling is refused whenever one of those three is present). When evidence is thin,
   the class is `convention`: doubt protects the source. Absence counts as a decision too ("one
   accent colour", "nothing animates on load").
4. **The blind judge.** Unsettled items go to a model from a different family, in a fresh session,
   which rules from screenshots without seeing the lead's answer. Disagreements default to
   `convention` unless one side has `defended` or `loved` evidence.
5. **The soul.** The ten or so decisions that make it feel the way it does, each with exact
   values, two evidence types and a `Never` line. They become protected ledger rows in stage 7.

## Commands

```bash
Y slop scan               # writes intent/slop-candidates.json
Y intent draft            # writes intent/intent-map.json, one item per thing to rule on
Y intent questions        # the blind question set: no rulings, no catalog names
Y intent merge            # records the judge's answers beside the lead's rulings
Y intent soul             # a soul.md skeleton for items marked as soul
Y intent check
Y report 4
Y check --stage 4
```

By hand: every ruling and its evidence, and the words of `soul.md`.

## Outputs

| File | Holds |
|---|---|
| `intent/slop-candidates.json` | Catalog hits with evidence, and judge-only questions |
| `intent/intent-map.json` | Every item with its class, evidence and judge answer |
| `intent/judge-questions.json`, `intent/judge-answers.json` | The blind judge's inputs and verdicts |
| `intent/soul.md` | 3 to 15 decisions with values, evidence and `Never` lines |

## Pass criteria

- Candidates exist, and every item in the intent map has a class.
- Every `human-signal` has evidence; every `slop` has `catalog` plus two more types.
- Every scan candidate and every loved item has an item.
- `soul.md` lists 3 to 15 decisions, each with values, two evidence types and a `Never` line.
- Judge answers are merged, or the report says why there are none.
- `Y check --stage 4` passes.

Full contract: [references/stage-4-intent.md](../../references/stage-4-intent.md)
