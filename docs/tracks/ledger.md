# Track: ledger

You own the commands `ledger` and `asar`, `templates/ledger.json`, and their tests. Behaviour:
[ledger.md](../../references/ledger.md) is the contract; also [cli.md](../../references/cli.md)
and [formats.md](../../references/formats.md). Layout and rules: [dev.md](../dev.md).

## ledger

The file is `{"version": 1, "target": "<slug>", "rows": [...]}`. Rows are kept sorted by kind (in
the order ledger.md lists them) then id, so diffs stay small. Every write validates the whole file.

- **add**: flags or `--from-json` (a file or `-` for stdin; an array of rows, or of partial rows
  completed with defaults: `priority: P1`, `status: not-started`, empty `clone`). Reject: a
  duplicate id, an id not kebab-case or without its kind's prefix, a missing `how`, no evidence,
  evidence whose `ref` is neither an `https://` URL nor an existing file in the run (a `#fragment`
  is ignored for the existence check), an unknown `kind`, `check.type` or evidence `type`.
  `--evidence TYPE:REF[:note]`: split on the first colon for the type; for the rest, a ref that
  starts with `https://` or `http://` runs to the next `:` that is followed by a space or to the
  end, so URLs keep their colons. `--measured k=v` parses numbers and booleans.
- **import**: ids and fields per source, deterministic, idempotent (an existing row keeps its
  status, notes, priority and clone block; its source evidence and measured values are refreshed).

  | Source | Reads | Row |
  |---|---|---|
  | `manifest` | `screens/manifest.json` shots | state `default`: kind `screen`, id `scr-<screen>-<viewport>`; others: kind `state`, id `state-<screen>-<state>-<viewport>`. Check `pixel:<screen>.<state>.<viewport>`. Evidence `shot:<file>`. `P0` for default states on the first viewport, else `P1` |
  | `motion` | manifest motion | id `motion-<name>-<viewport>`, check `timing:<name>.<viewport>`, measured `duration_ms` and `easing`, evidence `trace:` or `clip:<file>`, `P0` |
  | `probes` | manifest probes | kind `data`, id `data-<name>-<viewport>`, check `probe:<name>.<viewport>`, evidence `probe:<file>` |
  | `copy` | `screens/copy.json` | id `copy-<key>`, check `string:<key>`, measured `text`, evidence `doc:screens/copy.json`, `P1` (`P2` for strings over 120 characters) |
  | `tokens` | `taste/tokens.json` | id `token-<group>-<name>`, check `value:<group>.<name>`, measured `value`, `how` from the token, evidence from the token's pointer or `digest:taste/tokens.json`, `P1` |
  | `api` | `api/endpoints.json` | kind `backend`, id `backend-<method>-<path as kebab>`, check `behavior`, evidence `net:api/endpoints.json`, `P1` |
  | `soul` | `intent/intent-map.json` and `intent/soul.md` | Creates no rows. For each soul decision, set `protected: true` and `soul: <id>` on every row its `Protect:` line names (and on rows listed under the item's `rows` in the intent map), and raise their priority to `P0`. Report every soul decision that ends up with no protected row: that is an error exit |
  | `rea <file>` | an REA obligation ledger Evidence JSON | Be tolerant: look for an array of obligations under `normalized_result` (keys such as `obligations`, `ledger.obligations`, `page.obligations`, `items`); each becomes a row with id `backend-rea-<kebab of its id or title>` (kind `backend` unless its own kind or category says screen, interaction or data), title from its title or description, check `behavior`, evidence `rea:<file>` with the Evidence id as the note, `how: read-from-code`. If no such array is found, fail naming the top-level keys seen |

  Ids are lower-cased, with every run of characters outside `a-z0-9` turned into one dash. Print
  how many rows were added, refreshed and left alone.
- **set**: the status rules in ledger.md, exactly. `matched` on a machine check
  (`pixel`, `timing`, `probe`, `string`, `value`) is refused from the command line with a message
  pointing at `ledger sync`. `matched` on `behavior` or `manual` needs at least one `--evidence`
  that is new clone-side evidence, at least one source evidence on the row, and `--judge`. The
  judge's family must differ from the family of `target.yaml` `clone.built_by`: use
  `differentFamily` from `scripts/lib/family.mjs`. With `built_by` unset: refuse, and say to set it. `improved` needs `--change`
  naming a change in `idealize.json` whose `rows` include this row; refused when the row is
  protected. `diverged` needs `--seam` naming an id present both in `target.yaml` `intent` and in
  the seams table of the run's `seams.md` (or the clone's); on a protected row it also needs
  `--user-approved "<words>"`, stored on the row. `--note` appends a dated line to `notes`.
- **protect**: `Y ledger protect <id> --soul <soul id>` sets the two fields by hand; the soul id
  must exist in `intent/soul.md` (headings end with the id, see the stage 4 reference).
- **sync**: read `parity/round-N/report.json` (latest by default). For each row with a machine
  check whose `check.ref` and type match a result: pass sets `matched`, with `clone.evidence` set
  to the round's file for that id (the side-by-side for pixel; the clone's trace, frames or probe
  file for timing and probe; `doc:parity/round-N/report.json#<id>` for string and value) and
  `clone.result` to the result object; fail sets `built` (and when the row was `matched`, appends
  the note `regressed in round N`). A ref listed under `missing.clone` leaves the row
  `not-started`. `improved` and `diverged` rows are never touched. If the report says `loosened: true`, refuse
  unless `--allow-loosened`, and then note it on every row it matches. Print what moved.
- **score**: `scoreLedger` per formats.md and ledger.md (parity, parity_hard, done, changed,
  improved_share and the protected block), written to `parity/score.json` with the
  latest round number; append to `parity/history.jsonl` only when the round or the numbers differ
  from the last line. Human output: the score as a percentage with its counts, hard-row score, by
  kind, by priority, then up to 15 top misses.
- **render**: `parity-ledger.md`, deterministic: the score block, then one table per kind with id,
  title, priority, status, check, the measured values in short form, and source and clone evidence
  as relative links. Says at the top that it is generated.
- **verify**: `verifyLedger` returns problems for: schema errors; missing or non-existent source
  evidence; a `matched` machine row whose latest round result for its ref is missing or failing; a
  `matched` judged row without judge or clone evidence; an `improved` row whose change is gone, no longer names it, or which is protected; a `diverged`
  row whose seam is gone; a soul decision with no protected row (only once `intent/soul.md`
  exists); a
  stale `parity-ledger.md` (render in memory and compare). Exit 1 with one line per problem.
- **list**: filters combine; human output is a compact table; `--json` the rows.

## asar

Read the ASAR format directly: an 8-byte size pickle, then the header pickle holding a JSON index
(`files` nested by folder; each file has `size`, `offset` as a string, optionally `unpacked`,
`executable`, `link`). File data starts after the header. `--list` prints paths with sizes
(`--json` gives `[{path, size, unpacked}]`). `--extract <dir>` writes files under the folder,
refusing any path that would escape it (no `..`, no absolute paths, links are listed, not
followed), skipping `unpacked` files with a note; `--only <glob>` (repeatable; `*`, `**` and `?`)
filters. Never executes anything.

## Tests

Cover: add by flags and by JSON, each rejection; URL evidence with a note; every import source on
a small synthetic run, twice, proving the second import changes nothing and preserves a status set
in between; `set` refusing hand-matching of machine rows, the same-family judge, a missing
`built_by`, and a seam that is in only one of the two places; sync moving rows both ways and
refusing a loosened report; score numbers on a hand-counted ledger, including `parity_hard` and the
diverged rows leaving the denominator; history not growing on a repeat; render being stable and
verify catching a stale one; verify catching a deleted evidence file. For asar: build a small
archive in the test by writing the format by hand, then list and extract it, and prove a crafted
`../` entry is refused.

Also cover: `improved` accepted only with a change that names the row and refused on a protected
row; `diverged` on a protected row refused without `--user-approved`; `import --from soul`
protecting the named rows and failing on a soul decision with none; `list --protected`; the score's
`protected` block and `done` share on a hand-counted ledger.
