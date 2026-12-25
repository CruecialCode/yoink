# Stage 9: Make it ours

Optional, and only when asked. Parity and the rubric come first: do not start this stage while P0
or protected rows are open, unless the user says so. Idealization (stage 7) made it the original
on a good day; this stage makes it ours, which is a different thing and has its own list. The clone was built in layers so that this stage edits layers, never
screens.

## Do

1. Confirm the plan with the user: each seam in `seams.md`, what it becomes, and the restraint
   rules it must keep. New intents go into `target.yaml` and `seams.md` before any code changes.
2. Apply each seam through its layer:

   | Change | Edit |
   |---|---|
   | Look: colour, type, radius, motion | `tokens/tokens.json`, then `Y tokens build` |
   | Voice and name | `copy/catalog.json` |
   | Logo, icons, fonts, images, sounds | fill `ours` in `assets/slots.json` |
   | Backend, model provider, store | a new adapter in `behavior/adapters/` |
   | New screens or features | new components and screens, built from the same tokens |

   Mark each place in code with `YOINK-SEAM:<id>` and set the seam's status to `applied`.

   From here two guidance packages apply: the target's `.ghost/` says how the reference does it,
   and our own brand package says how we do it. Builders gather and pull from both before each
   change. On a conflict ours wins, and the conflict is logged in `curator/conflicts.jsonl`
   ([ghost.md](ghost.md) "Two packages"). Corrections go through the curator step there.
3. For every ledger row a seam changes on purpose:
   `Y ledger set <id> --status diverged --seam <id> --note "<what it became>"`. A P0 or protected row
   cannot pass after divergence unless the user approves it by name: tell them which soul decision the seam
   would change and pass their words with `--user-approved`.
4. `Y restraint --fresh`: the clone's digest against the restraint rules. A breach (text smaller than the
   source's smallest, a new pill, a new border, a second accent, a new sound) is fixed, or accepted
   by the user by name and recorded in `seams.md`.
5. Re-run stage 8 on everything that should still match. A divergence in one layer must not move a
   row in another: if re-skinning breaks a layout row, the layering was wrong, and that is the bug
   to fix.
6. For a `public` build: `Y lint-layers <clone> --public` must pass. Every asset slot whose licence
   is not open is filled with our own asset or an open-licence swap, and the source's name, logo
   and copy are gone from the catalogue.

## Generating our own assets

Test the chosen tool with the [smallest authorised call](instruments.md#anything-that-needs-a-key).
Check cost and privacy before trying another provider. Say which route worked. For a generated
slot, point `made_by.ref` at its entry in [`assets/prompts.json`](formats.md#assetspromptsjson-in-the-clone).
`Y lint-layers` checks for a model, prompt and date.

For pictures in the source's style, use the [stage 3 evidence](stage-3-taste.md#8-imagery-and-the-style-bible)
and follow [the image review](style-forensics.md#7-agree-on-how-to-judge-it). Try the hardest
crop first. Check the actual result in the layout before extending the series. Other generated
assets still need a side-by-side comparison against the source and the restraint rules.

## The rule for divergence

Preserve the source's restraint. When the brief calls for [integration into an existing product](../skills/yoink/references/competition.md), a capability can move into shared search, identity, settings or another familiar place. Follow the same object there and back. Keep every action, as easy to find and in no more steps, and [run the list](../skills/yoink/references/kept.md#let-the-list-fail-the-design). A new control earns its place by making a specific decision clearer or a frequent journey easier. Check the result beside the unchanged baseline.

## Done when

Every seam is `applied` or deferred with a reason; diverged rows cite their seam; `Y restraint`
passes or its breaches are accepted by name; stage 8 passes on the rows that should still match;
`reports/stage-9.md`. Check: `Y check --stage 9`.

For generated imagery, verify [the handoff](style-forensics.md#9-hand-off-the-evidence)
manually. Report what the judge saw, any gaps and whether the final file was the one reviewed.
