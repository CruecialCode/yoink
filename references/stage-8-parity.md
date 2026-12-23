# Stage 8: Parity and rubric

Start with the action someone came here to perform. Capture the same path, state and
viewport on both sides. Where possible, hide which build is which until the reviewer
has recorded the differences. Use separate sessions with equivalent starting data.

For software with Help, return to `Y help-map next --all --row ID` with the reviewer. Try one option that its siblings cannot prove. [Follow the actual result](coverage.md#prove-the-effect) through the service, the recipient and a fresh session. Run `Y help-map check --stage 8` before signoff.

## The round

```
1. Start the clone                 the command in target.yaml clone.start
2. Y drive <each scenario> --side clone
3. Y restraint --fresh            measure the current build
4. Y lint-layers <clone dir>
5. Y compare                       writes parity/round-N/
6. Y ledger sync                   machine-checked rows move to matched, or back to built
7. Y slop scan --side clone        no new slop came in with the build
8. The judge                       behaviour, manual and improved rows (below)
9. Y ledger score                  the parity score and the top misses
10. Fix the top misses, P0 and protected rows first. Go to 1.
```

Run the same scenario files that captured the source. If a scenario cannot run on the clone, that
is a finding: the clone lacks the element or the behaviour. Fix the clone, or add a per-side alias
for a selector; never weaken the scenario.

Build to exact parity first, with every idealization change off. Apply the changes afterwards,
one at a time, each followed by a round: an unchanged row that moves when a change lands is a bug
in the change.

## Reading a diff

Open `parity/round-N/<id>.side.png`: source, clone, difference. Fix the first difference you see,
then re-run, in this order, because each one moves everything after it:

1. Dimensions and layout: widths, positions, what wraps.
2. Type: family, size, weight, line height, tracking.
3. Colour and ink levels.
4. Borders, radii, shadows.
5. Spacing.
6. States: hover, press, focus, disabled.
7. Timing: duration, easing, delay, order.

A shot passes at 1.0 percent or fewer differing pixels with equal dimensions. Do not loosen the
thresholds to pass: a loosened threshold is flagged in the report and the gate. If a region cannot
match for a stated reason (a live timestamp, an advert, a random avatar), clip the shot to exclude
it and say so in the row's notes.

## Rows the plan changes

A row named by an applied idealization change will no longer match the source, on purpose. Mark it
`Y ledger set <id> --status improved --change <change id>`. The tool accepts that only when the
change exists in `idealize.json`, names that row, and the row is not protected. The change's own
`ideal-…` row describes the new behaviour and is matched by the judge like any behaviour row.

## The judge

Reserve a unique review directory per candidate, scope and round. Create outputs exclusively and stop on a collision. Freeze and hash the exact capture driver alongside the build before handing off. Keep failed runs and explain which assumption or product change each retry tests.

For playback, sample the visible window twice with both wall time and source time. Check that the frames differ in the media region and the clocks advance together. Prove pause and seek separately. An advancing timer alone cannot show that a viewer saw motion.

Machine checks decide `pixel`, `timing`, `probe`, `string` and `value` rows. A judge decides
`behavior` and `manual` rows, confirms each improvement, and reviews the side-by-sides for what a
pixel count cannot see.

- The judge is a model from a **different family** than the one that built the clone, started
  fresh, with no access to the builder's reasoning. Use your host's way of starting an agent on
  another provider ([hosts.md](../docs/hosts.md)). If your usual judge is unavailable (a quota,
  an outage), any other family will do, as long as it is a fresh session that has seen nothing of
  the run. If you cannot start one at all, leave those rows `built`, say so in the report, and
  ask the user for a judge. Never certify your own build.
- Give the judge `templates/judge-prompt.md` filled in: the run folder, the source and clone URLs,
  the rows to decide, the round's report, `intent/soul.md`, `voice/`, `idealize.md` and the
  target's `.ghost/` package. Nothing else. When the package has a `checks/` directory, the judge
  may run `npx -y @design-intelligence/ghost@0.37.0 review --package <run>/.ghost --base <round start> --node <ids for touched surfaces>`
  from the clone's git repository (or with `--diff <file>`) and read the packet beside the captures;
  otherwise read the governing nodes with `ghost pull --no-events --package <run>/.ghost <ids>`.
- For each row the judge exercises the behaviour on both sides (through `Y drive` scenarios or its
  own driving, under the same safety rules), then records a verdict with evidence from both:

  `Y ledger set <id> --status matched --evidence shot:<source file> --evidence shot:<clone file> --judge <model>`

  or leaves it `built` with a note saying exactly what differs.
- The judge writes `parity/round-N/judge.md`: a score out of 10 per screen with the reason, the
  rows it matched, the rows it refused and why, and anything it noticed that no row covers. Each
  uncovered difference becomes a new ledger row.

## Corrections feed the `.ghost/` package

Every correction in a round (a judge finding, a fix a builder makes after review, the user's
feedback) goes through the curator step in [ghost.md](ghost.md): a fact about the reference
becomes a small cited commit to the target's `.ghost/`; a preference of ours goes to our own
brand package; a correction seen on two or more targets becomes a Yoink field note. Log each one
in `curator/corrections.jsonl`.

## Try to disprove the match

A click proves that a control received input. Capture the consequence too. Does a submitted
item appear immediately, once, and survive reopening? Does a pointer crossing a gap stay on
target the whole way? Release a drag, then repeat it with cancellation. Check where the item
ends up in both cases. Use local fixtures or explicitly authorized test accounts.

Break one relevant behavior in a disposable copy. If the check still passes, fix the check.
[The hover example](../examples/hover-gap/DECONSTRUCTION.md) shows why checking only the
last frame misses a real failure. Record the missed case and evidence in the same judge report.

## Generated imagery

Use a manual row for replacement art and compare the delivered file to the original references.
Keep the [review evidence](style-forensics.md) private. If the picture is excluded from a screen
diff, document the region and link the row that checks it.

## The rubric

When the loop has settled, score the result. `rubric/rubric.yaml` defines seven dimensions; the
numbers that can be computed are computed, and the judge scores each dimension 0 to 10 beside
them, with evidence links.

The judge scores against **the source and its soul, never against abstract beauty**. A model asked
"is this good design?" rewards the average, which is how slop gets made. The only questions are:
is it the source, is the soul intact, is the noise gone, were the complaints fixed, and would a
person who loves the source recognise it at once.

| Dimension | Question | Computed from | Bar |
|---|---|---|---|
| Fidelity | Do unchanged rows match in stills, timing and behaviour? | share of unchanged hard rows matched | 9 |
| Human signal preserved | Is every soul decision present at its measured values? | share of protected rows matched; protected rows changed (must be 0) | 9 |
| Slop down-weighted | Is confirmed slop gone or quieter, with none added? | slop changes applied; weighted slop score, clone versus source; new candidate ids on the clone | 8 |
| Complaints addressed | Is each `fix` complaint resolved, shown side by side? | share of `fix` complaints whose change is applied and judged | 8 |
| Loved kept | Is each loved item intact? | share of loved items whose rows are all matched | 8 |
| Restraint | Is it within budget, and does nothing read as a redesign? | changed share of rows against the budget; `Y restraint` breaches | 8 |
| Evidence | Is every claim and row linked to evidence? | `Y ledger verify`, `Y check` | 8 |

```
Y rubric compute     writes rubric/scores.json: the computed metrics and a computed 0 to 10 per dimension
Y rubric judge <dimension> --score N --evidence TYPE:REF... --judge <model> [--note "…"]
Y rubric report      writes rubric/report.md and prints pass or fail
```

This is the rubric's `parity` mode, for a built clone. A run that stops before building is scored
in `spec` mode instead: see the end of [stage-7-spec.md](stage-7-spec.md).

Each dimension takes the lower of the measurement and the independent grade for this round.
The [rubric](../rubric/rubric.yaml) sets the minimums. Every P0 or protected row must
match or have explicit user approval for a planned divergence. No number of lower-priority
matches can clear an open essential row.

## Report

`reports/stage-8.md`, updated every round: the parity score (overall, hard rows only, by kind, by
priority), the score history, the top misses with their side-by-side files, what was fixed this
round, what is still open, and, once scored, the rubric table. State numbers as they are:
"matched 41 of 48 hard rows; 7 open, 2 of them protected".

## Done when

Report any remaining misses by name. A passing rubric can still leave lower-priority work
open. Claim full parity only when every unchanged row matches and the current evidence,
independent review, scores and reports pass verification.

Check: `Y check --stage 8`.
