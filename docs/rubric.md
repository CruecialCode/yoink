# The rubric

The rubric is how a Yoink run is scored once the parity loop has settled. Seven dimensions, each
scored 0 to 10, each with a computed half (numbers from the ledger and the scans) and a judged
half (a model from a different family, with evidence). The definitions are data in
[`rubric/rubric.yaml`](../rubric/rubric.yaml); this page explains them.

The judge scores against **the source and its soul, never against abstract beauty**. A model
asked "is this good design?" rewards the average, which is how slop gets made. The only questions
are: is it the source, is the soul intact, is the noise gone, were the complaints fixed, and would
someone who loves the source recognise it at once.

## How a score is made

1. **Each metric is scored linearly.** A metric has a `floor` (score 0) and a `full` (score 10).
   `direction: min` means higher is better (a share of rows matched); `direction: max` means lower
   is better (a count of problems). A value past `full` scores 10; past `floor`, 0.
2. **A dimension's computed score is its lowest metric.** One weak number is not averaged away.
3. **A dimension's final score is `min(computed, judged)`.** The judge cannot lift a dimension the
   numbers fail, and the numbers cannot pass a dimension the judge refuses. Each needs the other.

So fidelity 9 needs at least 90 percent of unchanged hard rows matched, and human signal 9 needs
95 percent of protected rows matched with none changed, and in both cases a judge who agrees.

## The seven dimensions

| Dimension | Judged question | Computed metrics (full / floor) | Bar |
|---|---|---|---|
| **Fidelity** (`fidelity`) | Do the rows the plan leaves unchanged match the source in stills, timing and behaviour? | `unchanged_hard_matched_share` (1 / 0) | 9 |
| **Human signal preserved** (`human-signal`) | Is every decision in `soul.md` present in the clone at its measured values? | `protected_matched_share` (1 / 0.5); `protected_changed_count` (0 / 1) | 9 |
| **Slop down-weighted** (`slop`) | Is each confirmed slop item removed or quieted, and is the clone free of slop the source did not have? | `slop_addressed_share` (1 / 0); `new_slop_candidates` (0 / 5); `slop_weight_ratio`, clone over source (1 / 2) | 8 |
| **Complaints addressed** (`complaints`) | Is each complaint marked `fix` resolved, shown side by side with the source? | `fix_complaints_resolved_share` (1 / 0) | 8 |
| **Loved kept** (`loved`) | Is each thing users love intact: same behaviour, same values, same feel? | `loved_intact_share` (1 / 0) | 8 |
| **Restraint** (`restraint`) | Would someone who loves the source recognise this instantly as the original on a good day, with nothing that reads as a redesign? | `changed_share_over_budget`, 1 is exactly on budget (1 / 2); `restraint_breaches` (0 / 5) | 8 |
| **Evidence** (`evidence`) | Is every row, ruling, complaint and change linked to evidence that exists and says what is claimed? | `ledger_problems` (0 / 10); `gate_failures` (0 / 10) | 8 |

What each one guards:

- **Fidelity** is the 1:1 promise. "Hard" rows are the ones checked by pixels, timing traces,
  probes, behaviour or a judge; token and copy rows are easy to match and are not allowed to carry
  the score.
- **Human signal** is the soul. A single protected row changed drops the dimension to 0.
- **Slop** checks both directions: the source's confirmed slop is quieter, and the clone has not
  grown new slop of its own (`Y slop scan --side clone`).
- **Complaints** and **loved** come from stage 2: fix what users dislike, and never lose what they
  love.
- **Restraint** is the guard against a redesign: changes inside the budget (15 percent of rows,
  zero protected), and `Y restraint` finds nothing added that the source would not have (a smaller
  text size, a new pill, a new border, a second accent).
- **Evidence** is the honesty check: `Y ledger verify` and the stage gates.

## The judge

- **A different model family** from the one whose work is judged, decided by
  `scripts/lib/family.mjs` (anthropic, openai, google, xai and so on). In parity mode that means a
  different family from `clone.built_by`; in spec mode, from the model that wrote the spec
  (`ruled_by` in `intent/intent-map.json`). `Y rubric judge` refuses a same-family judge.
- **A fresh session** that has seen nothing of the run: no advisor thread, no earlier
  conversation about the product. Started with `templates/judge-prompt.md` (parity) or
  `templates/spec-judge-prompt.md` (spec), filled in, and nothing else.
- **Blind to the lead's reasoning.** The judge gets the run's evidence, the ledger and the
  captures, never the builder's notes about what it thinks it got right.
- **No second family available?** Judged rows stay unconfirmed and the report says so. A model
  never certifies its own work.

Each judged score is recorded with its evidence:

```bash
Y rubric judge fidelity --score 9 --evidence shot:parity/round-3/home.default.desktop.side.png --judge <model> --note "…"
```

## Two modes: build and spec

| | `parity` (build mode) | `spec` (spec-only mode) |
|---|---|---|
| When | The run builds a clone; the default once a parity round exists | The run stops after the spec and plan: `clone.build: false` in `target.yaml`, or no parity round yet |
| What is judged | The built clone against the source | Whether the spec would produce a faithful, restrained clone. It proves nothing about a clone |
| Fidelity asks | Do unchanged rows match? | Could a builder rebuild each screen from the ledger and its evidence alone, without guessing a value? (`ledger_measured_share`, `manifest_covered_share`, `inventory_planned_count`) |
| Human signal asks | Is every soul decision present? | Does `soul.md` name what makes it itself, each with a protected row? (`soul_protected_share`, `planned_protected_changes`) |
| Slop asks | Is confirmed slop quieter, with none added? | Is each slop ruling supported, and is anything chosen on purpose being called slop? (`intent_problems`, `slop_planned_share`) |
| Complaints asks | Is each `fix` complaint resolved? | Does each planned fix address what users said? (`fix_complaints_planned_share`, `undisposed_complaints`) |
| Loved asks | Is each loved item intact? | Is every loved thing in rows that would fail if it were lost? (`loved_mapped_share`) |
| Restraint asks | Within budget, nothing reads as a redesign? | Does any planned change read as a redesign? (`planned_share_over_budget`, `idealize_problems`) |
| Evidence asks | Everything linked? | Everything linked? (`ledger_problems`, `gate_failures`) |
| Writes | `rubric/scores.json`, `rubric/report.md` | `rubric/spec-scores.json`, `rubric/spec-report.md`, `rubric/spec-review.md` |

With `clone.build: false`, nothing asks for a scaffold or a running clone, and the gate never counts
their absence against the run. The two modes keep their scores in separate files.

## Pass bars

A run passes when all of these hold:

- **No dimension below 8.**
- **Fidelity and human signal at least 9.**
- **The ledger at least 90 percent done**: rows matched, improved or diverged on purpose, over all
  rows (`ledger_min_share: 0.9`).

The bar is the same in both modes.

## Commands

```bash
Y rubric compute [--mode spec|parity]      # the computed half, into rubric/scores.json
Y rubric judge <dimension> --score N --evidence TYPE:REF... --judge <model> [--note "…"]
Y rubric report [--mode spec|parity]       # rubric/report.md; exit 1 when the bar is not met
```

A run may carry its own `rubric/rubric.yaml` to override the defaults.
