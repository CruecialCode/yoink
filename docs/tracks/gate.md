# Track: gate

You own the commands `check`, `status`, `promote`, `rubric` and `report`, the end-to-end test, and
their tests. You build last, on top of every other track, and you are the one who finds out
whether the pieces fit: when two tracks disagree about a file shape, [formats.md](../../references/formats.md)
decides, and you report the mismatch instead of papering over it. Behaviour:
[cli.md](../../references/cli.md), the "Done when" section of every stage reference,
[stage-8-parity.md](../../references/stage-8-parity.md) and `rubric/rubric.yaml` for the rubric.
Layout and rules: [dev.md](../dev.md).

## check

`checkRun(dir, {stage})` and the command. Stages come from `scripts/lib/stages.mjs`; iterate that
table, never a literal list. For each stage up to `--stage` (default: every stage that has started,
meaning any of its outputs or its report exists), check:

- **All stages**: each output in the table exists and is non-empty; the report exists with the
  `Yoink:` field on its second line (a version, then a short commit or `no-git`) and the
  five headings of formats.md and an instruments table that has a row for every instrument
  `instruments.json` marks available, `Used` being `yes` or `no` and the third cell non-empty; no
  placeholder text in any output (`TODO`, `TBD`, `lorem ipsum`, `{{`, `<target>`, `<UTC time>`).
- **intake**: `loadTarget` succeeds.
- **team**: `team.md` has the headings of the stage 1 reference; at least three blockquotes each
  followed within two lines by an `https://` link, or a line starting `Few quotes:` giving the
  reason; under `## Intent`, the five lines `Name`, `Motif`, `Against`, `Hero`, `Never`, each
  with an `https://` link or the words `Not found:`; under `## Design credits`, a link or
  `Not found:`; `claims.json` has claims or `none_found`.
- **voice**: `voice check` (import its function).
- **taste**: tokens valid (fixed groups, kebab-case names, no forbidden name, at least four
  colours, every token has `how`); rules valid (3 to 8, each 140 characters at most and
  containing a digit, `Feels` and `Avoid` present); `checkCanvas`; `taste/summary.md` has exactly
  three numbered lines of 200 characters at most, the second containing a digit;
  `taste/contact-sheet.png` exists; `css.json` exists when `styles.css` does; a token with
  `how: inferred` has an image file as evidence.
- **intent**: `intent check`; the candidates file exists.
- **build**: `build.md` has every heading of the stage 5 reference with text under each;
  `api/endpoints.json` parses; every claim has a verdict and, unless `unverifiable`, evidence that
  exists; the report's instruments table has `yes` for `rea` or a reason of 20 characters or more.
- **capture**: the manifest verifies (rebuild it in memory and compare); no inventory row is
  `planned`; every `interaction` and `motion` row has a `term` that is a first-column entry of a
  table in `references/vocabulary.md` (compared case-insensitively, and matching any one of a
  comma-separated cell's names) or starts with `other:`, and a captured one has a non-empty
  `value` containing a digit; every `n/a` and `blocked` row has a reason; every motion entry has a `duration_ms`;
  `flows.md` exists; `actions.jsonl` is non-empty and holds no entry with `decision: allowed`
  whose class the target does not permit (re-run `classify` on each logged action).
- **spec**: `verifyLedger`; every shot, motion entry and probe in the source manifest is the
  `check.ref` of some row; every soul decision has a protected row; `voice check --dispositions`;
  `checkIdealize`; `plan.md` and `seams.md` have their headings; unless `clone.build` is `false` in
  `target.yaml`, the clone folder exists with a `yoink.clone.json` and `lintLayers` has no errors.
  With `clone.build: false`, nothing about the clone, the scaffold or a parity round is ever a
  failure, `status` shows the parity and ours stages as "not in this run", and the rubric's
  default mode is `spec`.
- **spec review** (only when `rubric/spec-scores.json` exists): it has a computed and a judged
  score for every dimension, the judge's family differs from `ruled_by`, and
  `rubric/spec-review.md` exists with its headings.
- **parity**: a round exists; `parity/score.json` equals `scoreLedger` now; the last round's
  `judge.md` exists and names a judge whose family differs from `clone.built_by`; the last
  round's `personas.md` exists, opens with a line starting `Simulated reviews, written by`, and
  has the sections `## As the design lead` and `## As the founder`; the report was
  not made with loosened thresholds (or says so); `rubric/scores.json` has a computed and a judged
  score for every dimension in the rubric, and `rubric/report.md` is current.
- **ours**: when its report exists: every seam is `applied` or has a deferral reason; `restraint`
  passes or its breaches are accepted.
- **Always**: `checkPaths` over the folder finds no secret. For a promoted folder (no `raw/`,
  not self-ignoring) this is the full check; for a run, skip `raw/`.

**Reasons are checked, not just present.** Wherever a rule above asks for a reason (an `n/a` or
`blocked` inventory row, a complaint's disposition, a change's `why`, an accepted breach, a
`yoink-allow` comment, a deferred slop item, an instrument not used, a seam deferred), put it
through one exported helper, `checkReason(text)`: at least 20 characters, and something left once
stock phrases are removed (`intentional`, `by design`, `design choice`, `looks better`, `not
needed`, `not applicable`, `n/a`, `none`, `out of scope` and their variants). A reason that
fails is a failure naming the file and the text. The same reason used word for word on more
than three items in one file is a warning.

Output: failures grouped by stage as `stage file: reason`, then warnings, then a one-line total.
Exit 1 on any failure. `--json` gives `{ok, failures, warnings, stages: [{n, id, started, ok}]}`.
A check that cannot run because a tool is absent (Chrome for the canvas load) is a warning that
says what was not checked, never a silent pass.

## status and report

`status`: one line per stage from the table: started or not, outputs present over required, the
gate result for that stage, and the next stage to work on. Then the ledger score line and, when it
exists, the rubric line. `report <stage>` writes `reports/stage-N.md` from the template if it does
not exist, with the run time, the depth from `target.yaml`, the `Yoink:` field from `stamp()` in
`scripts/lib/version.mjs` and the instruments table pre-filled from `instruments.json` (one row
each, `Used` blank), and prints the path. `status` also prints the `Yoink:` stamp of each stage
report and warns when they differ: stages of one run produced by different versions. It never overwrites.

## rubric

- **Modes.** `--mode parity` (a built clone) uses each dimension's `question` and `computed`;
  `--mode spec` (no clone yet) uses the dimension's `spec.question` and `spec.computed`. Default:
  `parity` when any `parity/round-N/report.json` exists, else `spec`. The two never share a file:
  parity writes `rubric/scores.json` and `rubric/report.md`; spec writes
  `rubric/spec-scores.json` and `rubric/spec-report.md`, whose first line says "Spec review: no
  clone has been built". In spec mode the judge's family must differ from
  `intent/intent-map.json` `ruled_by` (refuse when it is unset), and `scores.json`'s shape gains
  `"mode"`. Spec metrics:

  | Metric | Value |
  |---|---|
  | `ledger_measured_share` | rows whose `source.how` is `measured` or `read-from-code`, over all rows; `null` with no rows |
  | `manifest_covered_share` | shots, motion entries and probes in the source manifest that are the `check.ref` of some row, over all of them; 1 when the manifest is empty and the inventory has no captured rows |
  | `inventory_planned_count` | inventory rows still `planned` |
  | `soul_protected_share` | soul decisions with at least one protected row, over all soul decisions; `null` with none |
  | `planned_protected_changes` | protected rows named in any change's `rows` |
  | `intent_problems` | the number of problems from the intent check |
  | `slop_planned_share` | intent items ruled `slop` that are cited by a change or carry `"deferred": "<reason>"` (reason checked with `checkReason`), over all such items; 1 when there are none |
  | `fix_complaints_planned_share` | `fix` complaints cited by a change, over all `fix` complaints; 1 when there are none |
  | `undisposed_complaints` | complaints with no disposition |
  | `loved_mapped_share` | loved items whose `maps_to.rows` is non-empty, all existing, and all `P0` or protected, over all loved items; `null` with none and no `thin_signal` |
  | `planned_share_over_budget` | rows named by changes over all rows, divided by the budget's `max_changed_share` |
  | `idealize_problems` | the number of problems from `checkIdealize` |
  | `ledger_problems`, `gate_failures` | as in parity mode, with the gate run for stages up to `spec` |

- `compute`: load `rubric/rubric.yaml` (the run's own copy if present, else the skill's). Compute
  every metric, then each metric's score: for `direction: min`,
  `10 × clamp((value − floor) / (full − floor), 0, 1)`; for `max`,
  `10 × clamp((floor − value) / (floor − full), 0, 1)`; one decimal. A dimension's computed score
  is its lowest metric score. A metric that cannot be computed is `null` with a `why`, and makes
  the dimension's computed score `null`, which fails. Metrics:

  | Metric | Value |
  |---|---|
  | `unchanged_hard_matched_share` | `parity_hard` from `scoreLedger` |
  | `protected_matched_share` | protected rows matched over protected rows; `null` when there are none |
  | `protected_changed_count` | protected rows that are `improved`, or `diverged` without `user_approved` |
  | `slop_addressed_share` | intent items ruled `slop` (and not marked `"deferred": "<reason>"`) that are cited by a change whose status is `applied` and whose `ideal-` row is matched, over all such items; 1 when there are none |
  | `new_slop_candidates` | candidate ids in `parity/slop-candidates.json` that are not in `intent/slop-candidates.json`; `null` when the clone scan is missing |
  | `slop_weight_ratio` | the clone's weighted score over the source's; when the source's is 0, 1 if the clone's is 0, else the clone's plus 1 |
  | `fix_complaints_resolved_share` | complaints with disposition `fix` cited by an applied change whose `ideal-` row is matched, over all `fix` complaints; 1 when there are none |
  | `loved_intact_share` | loved items whose `maps_to.rows` is non-empty and all matched, over all loved items; `null` when there are none and no `thin_signal` |
  | `changed_share_over_budget` | `improved_share` over the budget's `max_changed_share` |
  | `restraint_breaches` | unaccepted breaches from `restraint` (import its function; `null` when it cannot run) |
  | `ledger_problems` | the number of problems from `verifyLedger` |
  | `gate_failures` | failures from `checkRun` for the stages before parity |

  Write `rubric/scores.json` per formats.md, keeping any judge scores already recorded.
- `judge <dimension>`: needs `--score` (0 to 10), at least one `--evidence` that exists, and
  `--judge`, whose family must differ from `clone.built_by` (refuse when `built_by` is unset).
  Recorded with the date. Re-judging replaces the earlier score and keeps it under `history`.
- `report`: recompute, then for each dimension `score = min(computed, judge)` (missing either is a
  fail), `pass` when the score is at least the dimension's `min`. Overall pass needs every
  dimension to pass and the ledger's `done` share to be at least `pass.ledger_min_share`. Write
  `rubric/report.md`: the verdict line, a table (dimension, computed, judge, score, bar, pass),
  each metric with its value, each judge note with its evidence links, and what failed. Exit 1
  when it does not pass. Deterministic apart from the recorded dates.

## promote

`Y promote --to <folder> [--dry-run]`: copy the committable subset of the run to the folder (which
must be outside the run and either absent or a previous promotion of the same slug). Copy:
`target.yaml`, `instruments.json`, `actions.jsonl`, `reports/`, `team.md`, `claims.json`, `voice/`,
`taste/` (without `styles.css`), `intent/`, `build.md`, `api/`, `screens/`, `clone-screens/`,
`parity-ledger.*`, `plan.md`, `seams.md`, `idealize.*`, `parity/`, `rubric/` (all without any
`personas.md`: a simulated review of a named person is working material, not something to
publish), and the clone folder
as `clone/` when it is inside the run or `--clone` is given. Never copy: `raw/`, `.history/`,
`.gitignore`, `node_modules/`, `dist/`, `assets/reference/`, any forbidden file kind. In the copied
`target.yaml`, replace each account's `note` with an empty string. Then scrub the copy in place,
run `checkPaths` on it, and fail (removing nothing, saying what was found) if anything remains.
Then run `checkRun` on the copy and report its result. Print the size of the copy and its largest
five files. `--dry-run` lists what would be copied and what would be skipped.

## The end-to-end test

One test, `tests/e2e.test.mjs`, that runs the whole pipeline mechanically on the fixture site with
no model in the loop, skipping without Chrome: `init`; `measure`; `tokens draft` accepted as is;
`canvas init` plus the minimum hand-written pieces from a fixture; a hand-written `voice.json`,
`team.md`, `claims.json`, intent map and soul from fixtures; `slop scan`; `drive` a scenario on
the source; `ledger import` from every source; `scaffold --stack web` and replace its example with
a copy of the fixture site adapted to the layers; `drive --side clone`; `compare`; `ledger sync`;
`ledger score`; `rubric compute`. Assert: matching rows are `matched`; against the fixture's
`drift` variant the changed colour, the 600 ms transition and the changed string each fail their
own row and nothing else; `check --stage spec` passes on the good run; `promote` produces a folder
that passes `check-secrets`. Keep it under 60 seconds.

## Tests

Besides the end-to-end: every `check` rule failing on a minimal broken run and passing when fixed
(build runs from small fixture builders in the test, not from checked-in trees); `status` on an
empty and a half-done run; `report` not overwriting; each rubric metric on a hand-counted run; the
scoring formula at full, floor and between; `judge` refusing a same-family judge and missing
evidence; `report` failing when a judge score is missing; `promote` leaving out `raw/` and a
planted forbidden file, scrubbing a planted token, and refusing a target inside the run.
