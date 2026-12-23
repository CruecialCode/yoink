# The `yoink` CLI

`Y` = `node <this skill's folder>/scripts/yoink.mjs`. Node 18+, no npm install. Chrome or any
Chromium is needed for `measure`, `drive` and the canvas check; ffmpeg for video input to `motion`.

## Conventions

- `--run <dir>` selects the run. Default: `$YOINK_RUN`, else the current folder if it holds a
  `target.yaml`. Every path a command writes into JSON is relative to the run folder.
- `--json` prints one machine-readable JSON value on stdout. Without it, a short human summary.
- Exit codes: `0` done, `1` a check failed or an action was blocked, `2` bad usage.
- Commands are idempotent. Three logs are append-only and never rewritten: `actions.jsonl`,
  `screens/captures.jsonl` (and `clone-screens/captures.jsonl`), `parity/history.jsonl`. A file that
  would be overwritten with different bytes is first moved to `<its folder>/.history/<UTC stamp>/`.
- Nothing prints a secret. Header values, cookies, tokens and storage values are never written;
  see [safety.md](safety.md).

## The run folder

```
runs/<slug>/
  .gitignore              "*": a run is never committed, in any repo
  target.yaml             stage 0
  instruments.json        stage 0
  actions.jsonl           every action taken against the target, all stages
  reports/stage-N.md      one per stage run
  team.md  claims.json    stage 1
  voice/                  stage 2: voice.json  loved.md  complaints.md
  taste/                  stage 3: measure/  tokens.json  rules.md  canvas/
  intent/                 stage 4: slop-candidates.json  intent-map.json  soul.md  judge-*.json
  build.md  api/          stage 5
  raw/                    HAR, network logs, cloned source, REA Evidence. Never promoted.
  screens/                stage 6, the source: inventory.json captures.jsonl manifest.json
                          shots/ text/ motion/ probes/ flows.md
  parity-ledger.json .md  stage 7
  plan.md  seams.md       stage 7
  idealize.json .md       stage 7: the intended improvements
  clone/                  the layered clone (or wherever target.yaml clone.path points)
  clone-screens/          stage 8, the clone, same shape as screens/
  parity/round-N/         stage 8: side-by-sides, diffs, report.json, report.md, judge.md
  parity/score.json  parity/history.jsonl
  rubric/                 stage 8: scores.json  report.md
```

## Commands

### artifact

See [packages and paired observations](artifacts.md) for a worked example. Scanning needs Python 3.9+.
Checking video intervals needs ffprobe. Use `--run` and `--json` on every subcommand.

```sh
Y artifact scan PATH [--max-files N] [--max-mib N] [--assets-like TEXT] [--account ID]
Y artifact view ID [--find TEXT] [--kind file|member|bundle|index|asset] [--signature TYPE]
Y artifact refs ID ROW [--find TEXT]
Y artifact path ID FROM_ROW TO_ROW
Y artifact audit ID [--find TEXT] [--issues]
Y artifact diff LEFT RIGHT [--find TEXT]
Y artifact link ID raw/PLAN.json
Y artifact check ID [PATH] [--account ID]
```

Inventories and evidence stay in `raw/artifacts/`. Use `--limit` and `--offset` on view, refs, path, audit or diff.

### update, version: which Yoink is running

```
Y update [--force] [--strict]     the same as scripts/yoink-update
Y version
sh scripts/install.sh [--dry-run] [--uninstall] [--dir <skills dir>]...
```

The installed skill is a git clone, and `update` fast-forwards it from its own `origin` (a fetch
with a time limit, then a local fast-forward; no hooks run and nothing from the new tree is
executed): at most 10 seconds on the network, never when tracked files are modified, never failing the run. It prints the commit it
ends on and, when `SKILL.md` or a reference changed, the line `RE-READ SKILL.md: it changed in
this update.` It checks at most once every 10 minutes unless forced; `YOINK_NO_UPDATE=1` turns it
off. `version` prints the version, commit, date, path, origin and whether auto-update is on.
`install.sh` clones or updates `~/.yoink/repo` and links it into each agent host's skills folder,
replacing only symlinks, never a real folder.

### init, detect, status

```
Y init <slug> [--name N] [--kind web|electron|native-mac|mobile] [--url U]... [--app /X.app]
              [--repo URL]... [--dir runs]
Y detect [--run D]
Y status [--run D]
```

`init` creates the run folder, a filled `target.yaml`, an empty ledger, the folders above and the
self-ignoring `.gitignore`, then runs `detect`. `Y report <stage>` writes a stage report skeleton
with the instruments table and the `Yoink:` field filled in. On an existing run it changes nothing and says so.
`detect` writes `instruments.json`: one entry per instrument
(`rea`, `cua-driver`, `chrome`, `ffmpeg`, `ffprobe`, `node`, `python3`, `gh`, `playwright`) as
`{name, available, path, version, note}`, a `keys` list saying which well-known API key variables
are set (names only, never values), plus what it can tell about the target
(`app.exists`, `app.runtime: electron|native|unknown`, `app.asar`). `status` lists each stage's
required outputs as present or missing, the ledger score, and the next stage to run.

### act: the gate for actions Yoink does not perform itself

```
Y act --stage N --class <class> --label "<what, on what, why>" [--instrument cua-driver|rea|manual]
      [--account ID] [--target "<app, window or url>"] [--ack "<reason>"] [-- <command...>]
```

Classifies the action against `target.yaml`, appends it to `actions.jsonl`, and only then runs the
command after `--`. Blocked actions exit `1` and run nothing. With no command it records an action
you are about to take through an MCP tool: proceed only on exit `0`. Classes and rules are in
[safety.md](safety.md).

### voice: what users say

```
Y voice check [--dispositions]      validate voice/voice.json
Y voice render                      write voice/loved.md and voice/complaints.md from it
Y voice map                         suggest maps_to rows and screens from the ledger and manifest
```

`check` fails on an item with fewer than three quotes, a quote without an `https://` link, a
handle or an email address in a quote's attribution, a missing count or intensity, or a score that
is not count times intensity. With `--dispositions` it also fails on any complaint without a
disposition and reason, and any loved item not marked `protect`. Shape: [stage-2-voice.md](stage-2-voice.md).

### measure, tokens, restraint: the taste instruments

```
Y measure <url> [--out taste/measure] [--viewport ID]... [--dark] [--no-hover] [--side source|clone]
Y measure --attach <endpoint> [--target-id ID]     measure the page already open in a running browser or Electron app
Y tokens draft            propose taste/tokens.json from the digest (never overwrites; writes .draft)
Y tokens build <clone>    regenerate <clone>/tokens/tokens.css from <clone>/tokens/tokens.json
Y restraint [--fresh] [--clone-url URL]   source digest versus clone digest: the noise budget
```

```
Y render <url> [--out raw/pages/<name>] [--viewport ID]      any page, rendered: dom.html, text.txt, full.png, media.json
Y css [--from <styles.css | url>]...                         the built stylesheet summarised into taste/measure/css.json
Y sample <image> [-n 8] [--crop x,y,w,h]                     dominant colours of an image, for inferred tokens
Y sheet [--out taste/contact-sheet.png]                      one image of the product at a glance
```

`render` is for pages you need to read, not measure: research pages, case studies, app shells
whose fetched HTML is empty. It only reads. `css` works from `styles.css`, or without a browser
from a URL (it fetches the page and every stylesheet it links). `sample` reads PNG directly and
converts other formats with ffmpeg or `sips` when present. `sheet` composes the first desktop
slice, the first phone screen, the palette, fonts and signature pieces of the canvas and the hover
pairs.

`measure` writes, under `--out`:

- `shots/`: `desktop-NN.png` viewport slices top to bottom, `desktop-full.png`, `phone-NN.png`
- `hover/`: `<n>-<name>.rest.png`, `.hover.png`, `.focus.png` for each first-screen control, and
  `hover/index.json` with each control's selector, name, transition and the properties that changed
- `digest.json`: what actually renders. Keys: `meta`, `fonts` (families with share of text, loaded
  faces with weight, style and URL), `type` (distinct text styles: family, size, line, weight,
  tracking, transform, colour, count, sample, tags), `color` (text, fill, border colours with
  counts; `ground_shares` from pixels of the first screen), `border`, `radius`, `shadow`,
  `gradient`, `space` (gap, padding and margin histogram, `unit` guess), `width`, `transition`,
  `keyframes` (only those in use, with rule text), `vars` (root custom properties), `breakpoints`,
  `icons`, `counts` (elements, text nodes, bordered elements, pill-shaped elements, distinct sizes),
  `warnings` (canvas or WebGL first screen, cross-origin stylesheets it could not read)
- `styles.css`: the text of every stylesheet the page loaded; `dom.html`: the rendered DOM
- `copy.json`: every visible string with a selector, role and tag
- `assets.json`: fonts, images, SVG, audio and video with URL, bytes and where used

`restraint` reuses a saved measurement when available. Use `--fresh` after edits.
An explicit `--clone-url` also measures again. It compares the
digests' `counts`. It fails when the clone is noisier than the source: smaller smallest text, or
more text sizes, text styles, colours, bordered elements, pill shapes, shadows or animations. A
breach the user accepted is listed by metric name under `## Accepted breaches` in `seams.md`.

### slop, intent: soul and noise

```
Y slop scan [--side source|clone] [--url URL] [--no-browser]
Y slop lint                         validate the catalog
Y slop refresh [--from URL|FILE]...  candidates from new sources into the review queue
Y slop queue [list | accept <id> --area A | reject <id> --reason "…"]
Y intent draft                      one item per token, rule, pattern, candidate and loved item
Y intent questions                  the blind question set for the judge
Y intent merge                      record the judge's answers beside the lead's rulings
Y intent soul                       the soul.md skeleton from items marked as soul
Y intent check
```

`slop scan` runs every catalog entry against the digest, the copy, the stylesheet text and, with a
browser, the live page, and writes `intent/slop-candidates.json` (or `parity/slop-candidates.json`
for the clone). A hit is a candidate, never a verdict. `intent check` enforces the ruling rules:
every item classed; `slop` only with a catalog hit plus two more kinds of evidence; no item that
has `defended`, `loved` or `consistent` evidence classed as slop; every scan candidate and loved
item covered; `soul.md` in step with the map. Catalog and detectors: [slop.md](slop.md). The
stage: [stage-4-intent.md](stage-4-intent.md).

### drive: the web capture engine

```
Y drive <scenario.json> [--side source|clone] [--base-url URL] [--viewport ID]... [--account ID]
        [--attach <endpoint> [--target-id ID]] [--headed] [--chrome PATH] [--keep-going]
```

Give a file relative to the working directory or run folder, or a name from
`screens/scenarios/`. Each viewport gets a separate temporary browser context.
`--attach` uses the existing session and window size and leaves the window open.
`--base-url` defaults to the first URL in
`target.yaml` for the source and to `clone.url` for the clone. On the clone side any base URL is
allowed (it is our own build, wherever it is served); on the source side it must be one of the
target's own origins. Every step is classified and logged
before it runs. Writes to `screens/` (source) or `clone-screens/`
(clone), appends `captures.jsonl`, rebuilds `manifest.json`. The scenario format is in
[stage-6-capture.md](stage-6-capture.md). The same scenario file runs on both sides: that is what
makes the parity stage a comparison of like with like.

Network: every request is summarised to `raw/net/<scenario>.<side>.jsonl` as method, URL without
query values, status, type, sizes, timing, header names only, and the shape (keys and types, no
values) of JSON bodies. A non-GET request to a target origin is logged as `net-write`; with
`safety.network: block-writes` it is aborted.

### chrome: a browser other instruments can attach to

```
Y chrome start <url> [--port 9377] [--headed]     prints {endpoint, target_id, pid}
Y chrome stop
```

Starts Chrome on a temporary profile with a loopback debugging port, so REA's browser commands
(`rea analyze-web-bundle <endpoint> <target_id>`) have something to attach to. `stop` kills it and
deletes the profile. State is kept in `raw/chrome.json`.

### asar: read an Electron app's archive

```
Y asar <app.asar> --list [--json]
Y asar <app.asar> --extract <dir> [--only <glob>]...
```

Lists or unpacks an ASAR without Electron. Unpacked files in `app.asar.unpacked` are noted, not
copied. Extract into `raw/`.

### api

```
Y api build        raw/net/*.jsonl -> api/endpoints.json and api/README.md
```

Groups requests by method and path template; lists query names, statuses, content types and the
merged body shapes. Values never appear.

### motion

```
Y motion <video | frames-dir | trace.json> [--out FILE] [--fps 60] [--crop x,y,w,h] [--threshold 0.01]
Y motion clip.mp4 --cue change|red|green|blue [--crop x,y,w,h] [--gate 100,32,14]
                  [--from-ms N] [--to-ms N] [--threshold 0.01] [--locate] [--anchors x,y,x,y] [--out FILE] [--json]
```

For a flash, reflection or state cue, use [the presentation clock](../skills/yoink-motion/references/cues.md). Measure each sample in a time window, including holds. The result identifies the source by digest and gives crossing brackets. Add `--locate` for the centroid, bounds and crop contact of matching pixels in the source frame. An absent cue has a null region. For small shifts, `--anchors x,y,x,y` tracks the movement of the first detail relative to the second. [Choose anchors on the source image](../skills/yoink-motion/references/cues.md#did-the-subject-shift-with-the-camera). An [artifact observation](artifacts.md#repeat-a-number-in-the-footage) can repeat the measurement on the cited clip. Keep it separate from positional traces. The ordinary motion reader also detects a return to the original state. It reports the normalized distance from the starting sample with `signal: "distance-from-start"` and `fit: null` when the endpoints coincide and the middle changes.

Timing from evidence. Video goes through ffmpeg at `--fps`; a frames folder needs a `frames.json`
of `{file, t_ms}`; a trace is the output of a `trace` step. Result:
`{how: frames|trace, fps, start_ms, end_ms, duration_ms, curve: [{t, p}], fit: {bezier, named,
error, overshoot}, approx}`. Frame input gives duration to within one frame and an approximate
curve (`approx: true`): good for how long, weak for the shape, especially when something moves
further than its own size. A trace gives both exactly, so prefer a trace wherever one is possible.

### manifest

```
Y manifest [--side source|clone]
Y manifest add --kind shot|motion|probe --file F [--screen S --state T | --name N] --viewport V
               [--instrument NAME] [--side source|clone]
```

Rebuilds `manifest.json` and `copy.json` from `captures.jsonl`, verifies every file, reads sizes
from the PNGs, and reports coverage against `inventory.json`: captured, not applicable, blocked,
and still planned. `add` registers a capture made by another instrument (cua-driver, REA, ffmpeg).

### compare

```
Y compare [--round N] [--only ID]... [--channel-threshold 16] [--max-diff-pct 1.0]
Y compare <a.png> <b.png> --out <dir>
```

Pairs source and clone by id (`<screen>.<state>.<viewport>` for shots, `<id>.<viewport>` for motion
and probes). Shots: pixel diff, changed regions as boxes, a side-by-side image (source, clone,
diff). Motion: duration delta, largest curve deviation, declared easing equality. Probes: deep
equality. Writes `parity/round-N/` with `<id>.side.png`, `<id>.diff.png`, `report.json`,
`report.md`. Defaults: a pixel differs when any channel differs by more than 16; a shot passes at
1.0 percent or fewer differing pixels and equal dimensions; motion passes within 17 ms or 5 percent
of duration and 0.05 curve deviation.

### ledger

```
Y ledger add --kind K --id ID --title T [--screen S] [--priority P0|P1|P2]
             --evidence TYPE:REF[:note]... [--measured k=v]... --how measured|read-from-code|by-eye
             [--check TYPE[:ref]] [--note N]
Y ledger add --from-json <file|->                    an array of rows
Y ledger import --from manifest|motion|probes|copy|tokens|api|soul|rea|artifact [<file-or-ID>]
Y ledger set <id> --status not-started|built|matched|improved|diverged [--evidence TYPE:REF]...
             [--judge NAME] [--change ID] [--seam ID] [--user-approved "…"] [--note N]
Y ledger protect <id> --soul <soul id>               mark a row as carrying a soul decision
Y ledger sync [--round N]                             apply a compare report to the rows it covers
Y ledger score | render | verify | list [--status S] [--kind K] [--priority P] [--protected]
```

Format and rules: [ledger.md](ledger.md).

### idealize: the intended improvements

```
Y idealize check                    every change cites a fix complaint or a slop ruling, names its
                                    rows, touches no protected row, and the total is within budget
Y idealize render                   write idealize.md from idealize.json
Y idealize status                   planned, applied and judged, per change
```

### rubric: the scorecard

```
Y rubric compute [--mode spec|parity]   the computed metrics and scores, into rubric/scores.json
Y rubric judge <dimension> --score N --evidence TYPE:REF... --judge <model> [--note "…"] [--mode M]
Y rubric report [--mode M]              rubric/report.md; exit 1 when the pass bar is not met
```

Two modes: `parity` scores a built clone; `spec` scores a run that stops after the spec and plan.
The default is `parity` once a parity round exists, else `spec`. Scores for the two are kept apart
(`rubric/scores.json`, `rubric/spec-scores.json`; `report.md`, `spec-report.md`). In `spec` mode
the judge must be a different family from the model that wrote the spec (`ruled_by` in
`intent/intent-map.json`).

Dimensions, metrics and the pass bar are data in `rubric/rubric.yaml`; a run may carry its own
copy at `rubric/rubric.yaml` to override. A dimension's score is the lower of the computed score
and the judge's. The judge must be from a different family than `clone.built_by`. See
[stage-8-parity.md](stage-8-parity.md).

### canvas

```
Y canvas init        copy the canvas into taste/canvas/, generate Palette, Fonts, Type scale
Y canvas build       re-inject tokens and regenerate those three; authored pieces are untouched
Y canvas check       the gate's canvas checks alone; with Chrome, loads it and shoots each piece
```

### scaffold, lint-layers

```
Y scaffold <dir> [--stack web|react|zgx] [--force]
Y lint-layers <clone dir> [--public]
```

`scaffold` writes the layered clone seeded from the run: tokens from `taste/tokens.json`, the copy
catalogue from `copy.json`, asset slots from `assets.json`, seams from `target.yaml`. `lint-layers`
enforces the layer rules. Both are specified in [layers.md](layers.md).

### scrub, check-secrets, promote, hooks

```
Y scrub <path>... [--write] [--shapes]
Y check-secrets [--staged] [<path>...]
Y promote --to <folder> [--dry-run] [--clone]
Y hooks install
```

`scrub` finds, and with `--write` redacts, secrets in text, JSON and HAR; `--shapes` reduces JSON
bodies to shapes. `check-secrets` fails on secret shapes or forbidden file kinds in the given or
staged files. `promote` checks a scrubbed copy before replacing a destination. Choose an
empty or new folder outside the run, or an unchanged previous export of the same run.
Edited exports and old exports without a receipt need a new destination. `--clone` includes
an external clone. Inspect media separately. The study package stays private.
`hooks install` sets up the staged text check before commit.

### check: the gate

```
Y check --study DIR [--json]
Y check [--run D | <promoted folder>] [--stage N] [--json] [--no-browser]
```

Use [the study example](../examples/hover-gap/DECONSTRUCTION.md) for a reusable answer.
`--study` looks for a source pointer in the answer or its `RECON.md`, runs `ghost validate`,
scans those documents and `.ghost/` for private text, and rechecks logged permissions.
It does not verify claims, permissions for unlogged actions, binaries or clone behavior.

By default, check the whole build or the whole spec if `clone.build: false`.
`--no-browser` leaves canvas behavior unverified.

Fails, with file and reason, on: a missing stage output; a stage report missing a required section
or the instruments table; a voice item without three linked quotes; a rule without a number; an
intent item without a class or a slop ruling without its evidence; a soul decision without a
protected row; a ledger row without evidence, or matched without proof; a protected row changed;
an idealization change without a cited complaint or slop ruling, or over budget; a token named
after the source; a screen in the manifest that no ledger row covers; an inventory row still
`planned`; a claim without a verdict after the build stage; a canvas missing a required piece,
holding a placeholder or throwing console errors; a layer-lint error in the clone; a rubric
dimension without a computed and a judged score; a mutation in the action log that `target.yaml`
did not allow; any secret. `--stage N` checks
stages 0 to N only. The full list per stage is at the end of each stage reference.
