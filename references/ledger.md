# The parity ledger

The ledger is the spec. Every complaint about a clone ("you missed the hover", "did you test
deleting everything?") is a ledger row nobody wrote. One row per thing the clone must reproduce,
each with evidence from the source, the measured value, the check it must pass, and a status that
only moves to `matched` with proof.

`parity-ledger.json` is the source of truth. `parity-ledger.md` is a view of it, rewritten by every
`Y ledger` command that changes a row; never edit the markdown.

## A row

```json
{
  "id": "motion-toast-enter",
  "kind": "motion",
  "title": "Toast enters from below: 400 ms, ease",
  "screen": "home",
  "priority": "P0",
  "source": {
    "evidence": [
      {"type": "trace", "ref": "screens/motion/toast-enter.desktop.trace.json"},
      {"type": "code", "ref": "https://github.com/org/repo/blob/main/src/styles.css#L120", "note": "transition: transform 400ms, opacity 400ms"}
    ],
    "measured": {"duration_ms": 400, "easing": "ease", "from": "translateY(100%)", "to": "translateY(0)"},
    "how": "measured"
  },
  "check": {"type": "timing", "ref": "toast-enter.desktop"},
  "status": "not-started",
  "protected": true,
  "soul": "soul-enter-from-below",
  "clone": {"evidence": [], "measured": {}, "result": null},
  "judge": null,
  "seam": null,
  "change": null,
  "notes": ""
}
```

| Field | Rule |
|---|---|
| `id` | Stable, kebab-case, unique, prefixed by kind: `scr-`, `state-`, `el-`, `int-`, `motion-`, `sound-`, `copy-`, `data-`, `backend-`, `token-`; or `ideal-` for a row that describes an idealization change's new behaviour |
| `kind` | `screen`, `state`, `element`, `interaction`, `motion`, `sound`, `copy`, `data`, `backend`, `token` |
| `priority` | `P0` people would notice in a minute; `P1` notice in a session; `P2` only side by side |
| `source.evidence` | At least one. `type`: `shot`, `trace`, `clip`, `probe`, `digest`, `code`, `rea`, `net`, `quote`, `doc`. `ref`: a file in the run that exists, or an `https://` URL. For `rea`, the note carries the Evidence id |
| `source.how` | `measured` (an instrument produced it), `read-from-code` (source, bundle, CSS, nib), `by-eye`. By-eye values are written with `≈` |
| `check.type` | `pixel`, `timing`, `probe`, `string`, `value` are decided by machine; `behavior` and `manual` by a judge with evidence |
| `check.ref` | The compare id: `<screen>.<state>.<viewport>` for `pixel`, `<id>.<viewport>` for `timing` and `probe`, the catalogue key for `string`, the token path (`color.ground`) for `value` |
| `status` | `not-started`, `built`, `matched`, `improved`, `diverged` |
| `protected`, `soul` | `protected: true` on a row that carries a soul decision (stage 4); `soul` names it. Set by `Y ledger import --from soul` or `Y ledger protect <id> --soul <soul id>` |
| `change`, `seam` | The idealization change or the seam that a row's `improved` or `diverged` status cites |

## Status rules (enforced by the tool)

- `built`: the clone has it. No proof needed. Says nothing about parity.
- `matched`: needs clone evidence that exists, and
  - a machine check: a passing result for `check.ref` in a `parity/round-N/report.json`. Set by
    `Y ledger sync`, never by hand;
  - a `behavior` or `manual` check: `--evidence` on both sides plus `--judge <model>`, where the
    judge is a different model family from whoever built the clone. Include a local file from
    the clone. A URL or a directory alone cannot establish what the reviewer saw.
- `improved`: the clone differs from the source here on purpose, as a cleanup. Needs
  `--change <id>`: a change in `idealize.json` that names this row. Refused on a protected row.
- `diverged`: we made it ours here. Needs `--seam <id>`, and that id must exist in `seams.md` and
  in `target.yaml` `intent`. Refused on a protected row unless `--user-approved "<their words>"`
  is given, which is recorded.
- Neither is ever a way to close a miss: both are decided in a plan before the build.
- A later round that fails a `matched` row moves it back to `built` with a note. Scores can go down.

## Score

- `parity = matched / (rows - improved - diverged)`: how faithful the unchanged rows are. Reported
  overall, for hard rows only, by kind, by priority and for protected rows, with the open rows
  listed (protected first, then P0) as the top misses.
- `done = (matched + improved + diverged) / rows`: how much of the ledger is settled.
- `changed = (improved + diverged) / rows`, and `improved / rows` against the idealization budget.

`Y ledger score` writes `parity/score.json` and appends to `parity/history.jsonl`.
Read unresolved essential rows first. Each P0 or protected row needs a match or a
user-approved divergence to pass the final review. A percentage alone cannot establish this.

## Filling it

Most rows are generated; write the rest by hand.

```
Y ledger import --from manifest   one screen row per screen, one state row per other state (pixel)
Y ledger import --from motion     one motion row per trace or clip (timing)
Y ledger import --from probes     one data or interaction row per probe (probe)
Y ledger import --from copy       one copy row per string in the catalogue (string)
Y ledger import --from tokens     one token row per token (value)
Y ledger import --from api        one backend row per endpoint (behavior)
Y ledger import --from soul       mark the rows each soul decision names as protected
Y ledger import --from artifact <pkg-ID>     paired questions with explicit expectations
Y ledger import --from rea <evidence.json>   REA reconstruction obligations as rows
```

A [paired artifact question](artifacts.md) gives a `digest` reference including its receipt and the question revision. The private check reopens stale evidence for review. Relink the original cases and import again after reviewing the change.

Importing the same evidence twice keeps one row and its notes. When the source changes,
refresh the import and run a new comparison. Investigate removed checks before accepting a
replacement. Add by hand what no import can see with `Y ledger add`:

- **interaction** rows: keyboard paths, drag, swipe, resize, focus order, what Escape does, what
  happens on the fifth item, what happens when everything is deleted.
- **data** rows: defaults for a new account, sort orders, limits, persistence across reload,
  optimistic updates, offline.
- **backend** rows: auth flow, realtime channels, rate limits, upload behavior and speed.
- **sound** rows, even when the answer is "no sound": write the row and match it.
- **soul** rows: every decision in `intent/soul.md` needs at least one protected row that would
  fail if the decision were lost. Absences count: "no shadow on any surface" is a row with a probe.

A row is the right size when one check decides it. "The settings page" is too big; "the settings
toggle animates its thumb 150 ms" is right.

## What the gate checks

Every row has existing source evidence and a `how`; every manifest screen, state, motion entry and
probe is the `check.ref` of some row; every `matched` row re-verifies; every `improved`
row cites a live change that names it and is not protected; every `diverged` row has a live seam;
every soul decision has a protected row; ids are unique; the rendered markdown is current.
