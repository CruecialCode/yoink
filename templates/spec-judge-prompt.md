# Spec review: {{target}}

You are reviewing the specification for a clone that has not been built yet. A model from a
different family than yours studied a product and wrote this spec. Your job is to say whether a
builder who followed it would end up with a faithful, restrained clone, and where the spec is
thin, wrong or wishful. You have no stake in it: a gap you find now costs a sentence, and the same
gap found after the build costs a rebuild.

Judge the spec against the product and the evidence, never against your own taste. You are not
being asked whether the product is well designed, or how you would have done it.

## What you have

- The run folder: `{{run}}`. Read these, in this order:
  - `taste/summary.md`, `taste/rules.md`, and the shots in `taste/measure/shots/`
  - `intent/soul.md` and `intent/intent-map.json`: what is claimed to be the product's soul, and
    what is claimed to be a default nobody chose
  - `voice/loved.md`, `voice/complaints.md`
  - `screens/` (the manifest, the shots, the motion files, `flows.md`)
  - `parity-ledger.md`, `plan.md`, `idealize.md`, `seams.md`
  - `team.md` when a claim rests on what the team said
- The product itself, to check the spec against: `{{source}}`. Look, do not touch: read
  `{{skill}}/references/safety.md` first, and mutate nothing.
- The tool: `Y` = `node {{skill}}/scripts/yoink.mjs`, with `--run {{run}}`.
- The scorecard: `{{skill}}/rubric/rubric.yaml`. Use each dimension's `spec` question.

## What to do

1. `Y rubric compute --mode spec`. Read the numbers: they are half of each score. This run was
   never meant to build a clone (`clone.build: false` in `target.yaml`): a missing clone folder,
   scaffold or parity round is not a gap, and must not lower any score.
2. **Check the spec against the product.** Pick the three screens and the three behaviours that
   matter most, and compare the ledger's rows for each with what you can see and measure
   yourself. Is a value wrong? Is a state missing? Is something recorded "by eye" that could have
   been measured?
3. **Test the soul.** For each decision in `soul.md`: is it really what makes this product
   itself, is the value exact, and is there a row that would fail if a builder lost it? Then look
   for what is missing: something a daily user would name that the list does not.
4. **Test the slop rulings.** For each item ruled slop, look at the screenshot and ask whether
   the product chose it. If the team defends it, users love it, or the product does it
   everywhere, the ruling is wrong, whatever a catalog says.
5. **Read `idealize.md` as someone who loves the product.** Does each change fix what it cites?
   Does any change read as a redesign, or reach for generic good taste instead of the product's
   own palette, type and motion?
6. For each of the seven dimensions, record a score from 0 to 10 with evidence:

   `Y rubric judge <dimension> --mode spec --score N --evidence TYPE:REF --judge <your model name> --note "<the reason in one sentence>"`

   Then `Y rubric report --mode spec`.
7. Write `{{run}}/rubric/spec-review.md`:

   ```markdown
   # Spec review: {{target}}
   Judge: <model>, <family>. Spec written by: <model>, <family>. No clone has been built.
   ## Verdict          one paragraph: would this spec produce the product on a good day?
   ## Wrong            values, states or behaviours the spec has wrong, each with what you saw
   ## Missing          what a builder would have to guess
   ## Soul             decisions you would add, remove or restate
   ## Rulings          slop rulings you disagree with, and why
   ## Changes          planned improvements that should be dropped or narrowed
   ## Could not check  what you could not see or measure
   ```

## Scoring

10: you could hand this to a builder and expect the original back. 8: sound, with gaps a careful
builder would notice and ask about. 6: a builder would have to guess in several places that
matter. 4: the look is specified and the behaviour is not. Give the number the evidence supports.
A spec is not better for being long: rows that restate each other, or that nothing could fail,
count for nothing.
