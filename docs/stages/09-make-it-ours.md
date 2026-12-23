# Stage 9: Make it ours

Optional, and only when asked. Idealization made the clone the original on a good day; this stage
makes it ours: our name, our look, our backend. Because the clone was built in layers, it edits
layers and never rewrites screens. It starts only once parity and the rubric pass, unless the
user says otherwise.

## Inputs

- `seams.md` and `target.yaml` `intent`: every place we intend to diverge, and the restraint
  rules each must keep.
- The passing clone and ledger from [stage 8](08-parity-and-rubric.md).
- Two guidance packages: the target's `.ghost/` (how the reference does it) and our own brand
  package (how we do it). On a conflict ours wins, and the conflict is logged.

## How it works

1. **Confirm the plan** with the user: each seam, what it becomes, and its restraint rules.
2. **Apply each seam through its layer:**

| Change | Layer |
|---|---|
| Colour, type, radius, motion | `tokens/tokens.json`, then `Y tokens build` |
| Voice and name | `copy/catalog.json` |
| Logo, icons, fonts, images, sounds | `ours` in `assets/slots.json` |
| Backend, model provider, store | a new adapter in `behavior/adapters/` |
| New screens or features | new components and screens from the same tokens |

3. **Record each divergence** on its ledger rows, citing the seam. A protected row diverges only
   with the user's approval, by name.
4. **Check restraint.** `Y restraint` compares the clone's digest with the source's: a smaller
   text size, a new pill, a new border, a second accent or a new sound is a breach to fix or have
   accepted by name.
5. **Re-run stage 8** on everything that should still match. A change in one layer that moves a
   row in another means the layering was wrong.
6. **For a public build**, every asset slot whose licence is not open holds our own asset or an
   open-licence swap, and the source's name, logo and copy are gone.

Generated imagery is a judged loop, never one shot: a key check first, a pilot, three
compositions per scene, a fresh judge each round who opens the real references, and a record of
what made each asset.

## Commands

```bash
Y tokens build <clone dir>
Y ledger set <id> --status diverged --seam <seam id> --note "<what it became>"
Y restraint
Y lint-layers <clone dir> --public
Y report 9
Y check --stage 9
```

## Outputs

| File | Holds |
|---|---|
| The clone's layers | Tokens, copy, asset slots and adapters changed per seam, marked `YOINK-SEAM:<id>` |
| `seams.md` | Each seam `applied` or deferred with a reason; accepted restraint breaches |
| `parity-ledger.json` | Diverged rows citing their seam |
| `curator/conflicts.jsonl` | Every conflict between the target's guidance and ours |
| `assets/prompts.json` | What made each generated asset |

## Pass criteria

- Every seam is `applied` or deferred with a reason, and diverged rows cite their seam.
- `Y restraint` passes, or its breaches are accepted by name.
- Stage 8 passes on the rows that should still match.
- `Y check --stage 9` passes.

The rule for divergence: add nothing the source would not. Its calm was part of what was cloned.

Full contract: [references/stage-9-ours.md](../../references/stage-9-ours.md)
