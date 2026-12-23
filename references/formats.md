# File formats

The files a run is made of. Scripts read and write exactly these shapes; an agent may write any of
them by hand. Paths inside JSON are relative to the run folder. JSON is two-space indented with a
trailing newline. Times are UTC ISO 8601.

## target.yaml

A small YAML subset: nested maps, block lists, inline lists of scalars (`[a, b]`), comments, plain
or quoted scalars. No anchors, no multi-line strings.

```yaml
name: Example
slug: example
kind: web                   # web | electron | native-mac | mobile
urls:
  - https://example.com
app:
  path: null                # /Applications/Example.app
  bundle_id: null
repos: []                   # public source, if any
# names_forbidden: [example] # words no token, component or key may contain; default: derived
#                           # from the slug, the name and the host
people: []                  # founders, designers: names and handles for stage 1
accounts:
  - id: none
    kind: none              # none | scratch | real
    note: logged out
safety:
  mutations: deny           # deny | scratch-only | allow
  allow: []
  allow_accounts: []
  network: observe          # observe | block-writes
viewports:
  - id: desktop
    width: 1440
    height: 900
    dpr: 1
  - id: phone
    width: 390
    height: 844
    dpr: 2
    mobile: true
depth:                      # skip | light | full, per stage
  team: full
  voice: full
  taste: full
  intent: full
  build: full
  capture: full
intent: []                  # what we will make ours later; each entry becomes a seam
#  - id: brand
#    change: our own name, logo and voice
#    layers: [copy, assets]
clone:
  build: true               # false: this run stops at the spec and plan; no clone is built or required
  path: clone               # relative to the run, or absolute
  stack: null               # chosen in stage 7: web | react | zgx | other
  url: http://127.0.0.1:4173
  start: node serve.mjs     # run from clone.path
  built_by: null            # the model that builds the clone; the judge must be another family
parity:
  channel_threshold: 16
  max_diff_pct: 1.0        # also timing_ms 17, timing_pct 5, curve_dev 0.05; anything looser is flagged
idealize:
  max_changed_share: 0.15   # the most the cleanup may change; protected rows never change
use: private                # private | public
```

## instruments.json

```json
{"detected_at": "…", "host": {"platform": "darwin", "arch": "arm64"},
 "yoink": {"version": "0.1.0", "sha": "a1b2c3d…", "date": "2026-12-10", "dirty": false},
 "instruments": [{"name": "rea", "available": true, "path": "/…/rea", "version": "6.8.0", "note": ""}],
 "target": {"app": {"exists": false, "runtime": "unknown", "asar": null}}}
```

## Stage reports: reports/stage-N.md

```markdown
# Stage N: <name>, <target>
Run: <UTC time>. Depth: full. Yoink: 0.1.0 a1b2c3d 2026-12-10.

## Found
## Measured, read from code, by eye
## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | yes | analyze-web-bundle on the home page: framework, routes, endpoints |
| cua-driver | no | web target, logged out: nothing to drive natively |
## Unknowns
## Next
```

The `Yoink:` field is the version, short commit and commit date of the skill that produced the
stage (`Y version`; `Y report <stage>` fills it in), so any run can be traced to the exact code
and contracts behind it. All five headings are required. The instruments table has one row per instrument that
`instruments.json` lists as available; `Used` is `yes` or `no`, and the third cell is never empty.

## claims.json (stage 1, closed in stage 5)

```json
{"claims": [{"id": "c-01", "claim": "Toasts animate with CSS transitions, not keyframes",
  "quote": "…", "source": "https://…", "verify": "read the bundle's CSS for transition rules",
  "verdict": null, "evidence": [], "note": ""}]}
```

`verdict` is `null` until stage 5, then `verified`, `refuted`, `partly` or `unverifiable`. Every
verdict but `unverifiable` needs evidence (`{type, ref, note}` as in the ledger).

## Private package records

`Y artifact scan` writes `raw/artifacts/<pkg-ID>.json` with a schema number, scan policy, coverage,
omissions and rows. Each row has a one-based `row`, a `kind` and a relative `path`. A declaration
also has an `owner` row and its zero-based `ordinal` in that file. Use the scoped package ID whenever
citing a row. The same number can refer to another declaration after a scan with different limits.

`Y artifact path` returns a [paged chain](artifacts.md#follow-a-chain). Its `route` includes the input rows,
status and, when resolved, the build index file row. `hops` counts direct links. `reachable` excludes
the starting bundle. `mutual` counts the starting bundle and others on return paths, or zero without a
cycle. `returns` means the reader found a route back from the chosen destination. `unresolved` and
`ambiguous` count distinct missing and duplicate labels per visited source. `incomplete` counts
visited entries with partial or missing lists. These are observations of retained declarations only.

`Y artifact link` takes a [private plan](artifacts.md) and writes `raw/artifacts/<pkg-ID>.links.json`.
It pins the plan, its observations and any analysis records. For an interaction claim use the exact
`citations[].ref` from `Y artifact check` as evidence of type `digest`. Keep both records in the run.
Promotion omits the private files.

## taste/tokens.json

```json
{"color":  {"ground": {"value": "#fcfcfc", "role": "page background", "how": "measured",
                       "evidence": "taste/measure/digest.json#color.fill"}},
 "font":   {"sans": {"value": "Inter, system-ui, sans-serif", "role": "interface", "how": "measured",
                     "evidence": "…", "swap": null}},
 "type":   {"body": {"value": {"size": "14px", "line": "20px", "weight": 400, "tracking": "0"},
                     "role": "body text", "how": "measured", "evidence": "…"}},
 "radius": {}, "space": {}, "border": {}, "shadow": {},
 "motion": {"enter": {"value": {"duration": "400ms", "easing": "ease"}, "role": "…",
                      "how": "read-from-code", "evidence": "…"}},
 "sound":  {}}
```

`how` is `measured`, `read-from-code`, `by-eye` or `inferred` (sampled from imagery by a script:
it describes a mood and was never a UI value). Groups are fixed; token names are kebab-case roles. A name must not contain the target's name,
slug or host words, nor a product-specific word from the source's own token names. In CSS a scalar
token is `--<group>-<name>`; an object token is one variable per key, `--<group>-<name>-<key>`.

## taste/rules.md

```
Feels: calm and precise; light ground, one black action; motion that settles fast
Rules:
- Ink #171717 / #6f6f6f on #fcfcfc; borders #ededed at 1px; never pure black text
- Body 14/20 at 400; headings 600 at 48/48, tracking -0.03em
- Enter 400ms ease; exit 200ms; nothing moves more than 16px
Swaps: none
Avoid: second accent colour, text under 13px, shadows heavier than 0 4px 12px at 10%
```

3 to 8 rules, one line each, 140 characters at most, every rule with a number. `Feels` and `Avoid`
are required; `Swaps` when a font was replaced.

## taste/measure/: digest.json, styles.css, copy.json, assets.json

Written by `Y measure`. `styles.css` is the text of every stylesheet the page loaded, concatenated
with a `/* source: <url> */` line before each. The digest is what actually renders. Every list is
sorted most used first; `count` is the number of elements (or text nodes) using the value.

```json
{"meta": {"url": "https://…/", "title": "…", "at": "…", "scheme": "light",
          "viewport": {"id": "desktop", "width": 1440, "height": 900, "dpr": 1},
          "perf": {"ttfb_ms": 40, "fcp_ms": 310, "lcp_ms": 420, "load_ms": 600,
                   "requests": 31, "transfer_bytes": 412000, "script_bytes": 250000}},
 "fonts": {"families": [{"family": "Inter", "generic": "sans-serif", "declared": "Inter, system-ui, sans-serif", "share": 0.93, "count": 412}],
           "faces": [{"family": "Inter", "weight": "400", "style": "normal", "url": "https://…/x.woff2", "loaded": true}]},
 "type": [{"family": "Inter", "size_px": 14, "line_px": 20, "weight": 400, "tracking_em": 0,
           "transform": "none", "color": "#171717", "count": 96, "sample": "Render a toast", "tags": ["p", "button"]}],
 "color": {"text": [{"value": "#171717", "count": 320}], "fill": [{"value": "#ffffff", "count": 41}],
           "border": [{"value": "#ededed", "count": 14}],
           "ground_shares": [{"value": "#fcfcfc", "share": 0.91}]},
 "border": [{"width_px": 1, "style": "solid", "color": "#ededed", "count": 14}],
 "radius": [{"px": 6, "count": 22}],
 "shadow": [{"value": "0 4px 12px rgba(0, 0, 0, 0.1)", "count": 3}],
 "gradient": [{"value": "linear-gradient(90deg, #6366f1, #a855f7)", "stops": ["#6366f1", "#a855f7"], "on": "background", "count": 2}],
 "space": {"unit": 4, "values": [{"px": 16, "kind": "gap", "count": 40}]},
 "width": [{"px": 672, "what": "max-width", "count": 3}],
 "transition": [{"property": "opacity", "duration_ms": 150, "delay_ms": 0, "easing": "ease", "count": 12, "sample": "button"}],
 "keyframes": [{"name": "spin", "duration_ms": 1000, "easing": "linear", "iteration": "infinite", "count": 1, "rule": "@keyframes spin { … }"}],
 "vars": [{"name": "--radius", "value": "0.5rem"}],
 "classes": [{"name": "rounded-lg", "count": 14}],
 "breakpoints": [640, 768, 1024],
 "icons": {"svg_count": 12, "sizes": [{"px": 16, "count": 8}], "stroke_widths": [{"value": 2, "count": 8}],
           "libraries": [{"name": "lucide", "count": 8}], "icon_fonts": []},
 "counts": {"elements": 640, "text_nodes": 210, "words": 480, "text_styles": 9, "text_sizes": 5,
            "min_text_px": 13, "colors": 11, "bordered": 14, "pills": 0, "shadows": 2, "animations": 3},
 "warnings": []}
```

Colours are lower-case hex, or `rgba()` when not opaque. A radius of at least half the element's
height is recorded as `9999`. `classes` is the 300 most used class tokens. `icons.libraries` names
a stock set when its markers are present (`lucide`, `heroicons`, `feather`, `fontawesome`,
`material`, `phosphor`, `tabler`). `counts` are the numbers `Y restraint` compares.

`css.json`, written by `Y css` from `styles.css`:

```json
{"sheets": [{"url": "https://…/app.css", "bytes": 184000}],
 "font_faces": [{"family": "Example Display", "weight": "400", "style": "normal", "src": ["https://…/display.woff2"], "rendered": false}],
 "families": [{"family": "Inter", "count": 41}],
 "colors": [{"value": "#171717", "count": 63}],
 "vars": {"count": 212,
          "prefixes": [{"prefix": "--acme-color-", "count": 48, "examples": ["--acme-color-ink"]}],
          "paired": [{"name": "--acme-color-ground", "values": ["#ffffff", "#0b0b0c"], "where": [":root", "[data-theme=dark]"]}]},
 "durations": [{"value": "150ms", "count": 22}], "easings": [{"value": "cubic-bezier(.2,0,0,1)", "count": 9}],
 "frameworks": ["tailwind"]}
```

`rendered` is whether the face is also in the digest's `fonts.faces`: a declared face that this
page never renders is often the display face. `frameworks` names utility or component CSS it
recognises by signature (`tailwind`, `bootstrap`, `shadcn` variables, `mui`, `chakra`).

`copy.json` is `{"strings": [{"text": "…", "tag": "h1", "role": "heading", "selector": "…"}]}`, in
document order. `assets.json` is `{"assets": [{"kind": "font", "url": "…", "bytes": 21000,
"used_by": "body text"}]}` with kinds `font`, `image`, `svg`, `audio`, `video`.

## taste/summary.md and the contact sheet

```markdown
# <Product> in three lines
1. A toast library for React and its one-page site: for people who want notifications that feel designed.
2. Near-white ground, one black action, 14/20 text; everything settles in 400 ms `ease`.
3. The stack: toasts pile up three deep, fan out on hover, and flick away.

![Contact sheet](contact-sheet.png)
```

Exactly three numbered lines, each 200 characters at most; the second carries at least one number.
`contact-sheet.png` is written by `Y sheet`.

## raw/social/index.json

`{"posts": [{"url": "https://…", "date": "2026-03-01", "text": "…", "media": ["raw/social/1.jpg"], "series": "customer-card"}]}`.
It lives in `raw/` and is never promoted: the media is someone else's work.

## recon/RECON.md, recon/walkthroughs/, raw/recon/ (stage 1)

`recon/RECON.md` has the headings in [recon.md](recon.md); its `## Sources` table has a row for
each of the nine categories (`careers`, `team-x`, `help`, `api`, `video`, `changelog`, `trust`,
`packages`, `bundles`), each with an `https://` link, `Not found:` or `Blocked:`.
`recon/walkthroughs/<video>.md` is the timestamped breakdown of one video. Downloads, frames and
transcripts live in `raw/recon/video/<video>/` and are never promoted:

```
raw/recon/video/<video>/frames/scene-0001.png, t-00005.png
raw/recon/video/<video>/index.json      {"url": "https://…", "duration_s": 612, "frames": [{"file": "frames/scene-0001.png", "t": 3.2, "kind": "scene"}]}
raw/recon/video/<video>/transcript.md   one line per caption: [mm:ss] text
```

## assets/prompts.json (in the clone)

Key by the slot's `made_by.ref`, defaulting to the slot ID. `Y lint-layers` requires a
non-empty `model`, `prompt` and `date` for generated files. Record the actual provider and
the evidence used for comparison. For a [style study](style-forensics.md) include the
candidate ID to trace the final file to its review.

```json
{"image-hero": {
  "model": "<model used>", "prompt": "<final prompt>", "date": "2026-12-10",
  "matched_against": "raw/art/clean/cover.png", "candidate": "hero.r1.a",
  "scores": "assets/_rounds/scores.json", "private": false
}}
```

If any reference is private, set `private: true`, record the verified retention setting
and keep the entire study local. Check the generated file, prompts and review for private
material before any export. A clean secret scan cannot establish image privacy.

## raw/art/index.json

Record sources once. Crops use `[x, y, width, height]` in original pixels. Use
[the source classes](style-forensics.md#1-gather-the-real-art) and explain exclusions in
`note`. Keep artwork in `raw/`.

```json
{"works": [{
  "id": "cover", "class": "authentic", "mode": "A", "source": "<published URL>",
  "file": "raw/art/originals/cover.jpg", "size": [1600, 1600],
  "clean": "raw/art/clean/cover.png", "crop": [48, 48, 1504, 1340]
}], "not_found": [{"what": "portrait cover", "tried": ["<collection URL>"]}]}
```

## taste/style/measure.json

Use the [measurement checklist](style-forensics.md#4-measure-the-checklist) to pick the
comparisons that matter. Record the same fields for each comparable work. Derive ranges
from authentic examples within one mode. A range observed in a sample describes that sample.

```json
{"tool": "raw/art/tools/measure.py", "bins": {"text_zone": "upper 30%"},
 "works": [
   {"id": "cover", "m4_value": {"median": 98, "text_zone": {"median": 74, "spread": 12}}},
   {"id": "hero.r1.a", "m4_value": {"median": 97, "text_zone": {"median": 73, "spread": 45}}}
 ]}
```

Here the medians are close. Check the proposed headline over the second image to see
whether the wider spread affects legibility.

## taste/style-bible.md, style-prompt.txt, style-rubric.md

[Parts 5–7](style-forensics.md#5-write-the-style-bible) describe the rules, prompt and
review. Fill the [rubric](../templates/style-rubric.md) only for a generation job.

## assets/_rounds/ (in the clone)

Keep a full-size candidate under `round-N/full/` and give it one ID throughout. The
[independent review](../templates/style-judge-prompt.md) goes in `round-N/judge.md` with
the display crops and supporting measurements. Retain the best eligible version in `best/`.

- `prompts.json` holds each request by ID. Follow `base` to trace revisions, ending at
  `null` for a new composition. The judge doesn't read this file.
- `scores.json` records the review for each candidate. Use `error` without scores if a file
  could not be generated or judged. Record the effect of a revision after review.
- `results.json` and `winners-contact-sheet.jpg` are the [handoff](style-forensics.md#9-hand-off-the-evidence).
  Derive the result from the selected candidate. Include the slot, file, scores, `passed`,
  `confirmed` and any gap. Give the crop centre, text area and marks to add where applicable.
  When all candidates are disqualified, leave the selection null and report why.

Example entries in `prompts.json` and `scores.json` for one slot follow.

```json
{"hero.r1.a": {"model": "<model used>", "refs": ["cover"], "base": null, "prompt": "<as sent>"}}
```

```json
{"bar": 9, "slots": [{"slot": "image-hero", "rounds": [{
  "round": 1, "judge": "<reviewer>", "report": "round-1/judge.md",
  "candidates": [{"id": "hero.r1.a", "file": "round-1/full/hero.r1.a.png",
    "hard_fail": null, "scores": {"style": 9, "composition": 8, "surface": 9, "content": 9}}],
  "winner": "hero.r1.a", "passed": false
}], "final": {"candidate": "hero.r1.a", "confirmed": true, "passed": false,
  "gap": "The horizon cuts through the second line of the phone headline."}}]}
```

## screens/inventory.json

The plan for stage 6, written before driving and kept current. One row per thing to capture.

```json
{"rows": [{"id": "home.default", "screen": "home", "state": "default", "kind": "state",
           "how": "open /", "status": "captured", "reason": null},
          {"id": "toast-swipe", "screen": "home", "state": "swipe", "kind": "interaction",
           "term": "swipe threshold", "value": "45 px or 0.11 px/ms", "how": "drag a toast right",
           "status": "captured", "reason": null},
          {"id": "home.error", "screen": "home", "state": "error", "kind": "state",
           "how": "", "status": "n/a", "reason": "static page, no request can fail"}]}
```

`kind`: `state`, `interaction`, `motion`, `flow`. An `interaction` or `motion` row names what it
is with a descriptive `term` and carries a numeric measurement in `value` once captured.
See [vocabulary.md](vocabulary.md) for examples. Status can be `planned`, `captured`, `n/a`,
`blocked`. `n/a` and `blocked` need a reason. A row is captured when a capture with that
`<screen>.<state>` (shots) or that id (motion, probes) exists.

## screens/captures.jsonl, manifest.json

`captures.jsonl` is append-only, one capture per line. `manifest.json` keeps the latest capture per
id plus coverage. `clone-screens/` has the same two files for the clone.

```json
{"kind": "shot", "id": "home.default.desktop", "screen": "home", "state": "default",
 "viewport": "desktop", "file": "screens/shots/home.default.desktop.png", "url": "https://…/",
 "route": "/", "width": 1440, "height": 900, "dpr": 1, "clip": null,
 "text": "screens/text/home.default.desktop.json", "instrument": "yoink-drive",
 "scenario": "home", "step": 3, "ts": "…", "sha256": "…"}
{"kind": "motion", "id": "toast-enter.desktop", "name": "toast-enter", "viewport": "desktop",
 "file": "screens/motion/toast-enter.desktop.trace.json", "how": "trace", "duration_ms": 400,
 "easing": "ease", "instrument": "yoink-drive", "scenario": "home", "step": 5, "ts": "…"}
{"kind": "probe", "id": "toast-stack.desktop", "name": "toast-stack", "viewport": "desktop",
 "file": "screens/probes/toast-stack.desktop.json", "instrument": "yoink-drive", "ts": "…"}
```

```json
{"side": "source", "built_at": "…", "viewports": [],
 "shots": [], "motion": [], "probes": [],
 "coverage": {"captured": 0, "na": 0, "blocked": 0, "planned": []}}
```

Each entry of `shots`, `motion` and `probes` is a capture line exactly as above. **Do not write
`manifest.json` by hand**: register each capture you made with another instrument using
`Y manifest add` and let `Y manifest` build the file. If you must write it, these are the fields
`Y ledger import` and `Y compare` need:

| In | Required |
|---|---|
| `shots[]` | `kind: "shot"`, `id` (`<screen>.<state>.<viewport>`), `screen`, `state`, `viewport`, `file`, `width`, `height` |
| `motion[]` | `kind: "motion"`, `id` (`<name>.<viewport>`), `name`, `viewport`, `file`, `how`, `duration_ms`, `easing` |
| `probes[]` | `kind: "probe"`, `id` (`<name>.<viewport>`), `name`, `viewport`, `file` |

`text/<id>.json` is the visible text of that shot: `[{"text": "…", "tag": "button", "role":
"button"}]`. `screens/copy.json`, rebuilt with the manifest, is every distinct string:
`{"strings": [{"key": "home.render-a-toast", "text": "Render a toast", "role": "button",
"seen_in": ["home.default.desktop"]}]}`. It is a list of objects under `strings`, each with `key`,
`text` and `seen_in`; a flat `{key: text}` object is the clone's `catalog.json`, a different file. Keys are stable once assigned. A key never carries the product's name: where the text does, the
key says `product` (`home.product-is-fast`), so the same key works in the source's catalogue, in
the clone's and in the ledger, and still means something after the name changes.

A capture made by another instrument is registered with
`Y manifest add --kind shot --screen S --state T --viewport V --file <png> --instrument cua-driver`.

## api/endpoints.json

Written by `Y api build` from the network logs. Shapes only, never values.

```json
{"built_at": "…", "sources": ["raw/net/home.source.jsonl"], "requests": 41,
 "endpoints": [{"method": "GET", "origin": "https://api.example.com", "path": "/v1/items/:id",
   "count": 3, "query": ["page"], "statuses": [200], "content_types": ["application/json"],
   "request_headers": ["authorization", "content-type"],
   "request_shape": null, "response_shape": {"id": "string", "tags": ["string"]},
   "scenarios": ["home"]}]}
```

A static site has `"endpoints": []`; say so in `build.md`.

## Motion: trace and frames files

```json
{"how": "trace", "name": "toast-enter", "viewport": "desktop", "selector": "…",
 "declared": [{"property": "transform", "type": "CSSTransition", "duration_ms": 400,
               "delay_ms": 0, "easing": "ease"}],
 "samples": [{"t": 0, "values": {"opacity": "0", "transform": "matrix(1, 0, 0, 1, 0, 60)"}}],
 "start_ms": 0, "end_ms": 400, "duration_ms": 400, "easing": "ease",
 "curve": [{"t": 0, "p": 0}], "fit": {"bezier": [0.25, 0.1, 0.25, 1], "named": "ease",
 "error": 0.004, "overshoot": 0}, "approx": false}
```

An interrupted trace also carries `"interrupt": {"at_ms": 120, "jump": 0.02}`: `jump` is the
largest change in progress between two consecutive frames around the interruption, as a share of
the full travel. A value near the ordinary per-frame step means it retargeted; a large one means
it snapped or restarted. `Y compare` requires the clone's `jump` to be within 0.05 of the
source's.

`Y drive` writes `declared`, `samples`, `start_ms`, `end_ms`, `duration_ms` and `easing` (from the
declared animation when there is one, else from the first and last sample that changed).
For gestures, `declared[].start_ms` records the browser animation start after any delay,
relative to the trigger. Check the drag and the release separately.
`Y motion <file> --write` adds `curve`, `fit` and `approx`. A frames file has `"how": "frames"`,
`fps`, no `declared`, and `"approx": true`.

A `record` step writes `screens/motion/<name>.<viewport>.frames/` holding PNG frames and a
`frames.json` of `[{"file": "0001.png", "t_ms": 0}]`.

## parity/round-N/report.json

```json
{"round": 1, "at": "…", "thresholds": {"channel": 16, "max_diff_pct": 1.0, "timing_ms": 17,
  "timing_pct": 5, "curve_dev": 0.05, "loosened": false},
 "results": [
  {"id": "home.default.desktop", "type": "pixel", "pass": true, "diff_pct": 0.31,
   "dimensions_equal": true, "source": "screens/shots/…png", "clone": "clone-screens/shots/…png",
   "side": "parity/round-1/home.default.desktop.side.png",
   "diff": "parity/round-1/home.default.desktop.diff.png",
   "regions": [{"x": 0, "y": 0, "w": 10, "h": 10, "pixels": 37}]},
  {"id": "toast-enter.desktop", "type": "timing", "pass": true, "duration_delta_ms": 0,
   "curve_max_dev": 0.01, "easing_equal": true},
  {"id": "toast-stack.desktop", "type": "probe", "pass": false, "diffs": [{"path": "count",
   "source": 3, "clone": 2}]},
  {"id": "home.render-a-toast", "type": "string", "pass": true},
  {"id": "color.ground", "type": "value", "pass": true}],
 "missing": {"clone": [], "source": []},
 "summary": {"pass": 4, "fail": 1, "missing": 0}}
```

New passing results include `source_sha256`, a fingerprint of the evidence used for that
check. A changed file, string or token invalidates its old result. Older reports lack this
history. Repeat the comparison to establish it. Rerun capture after editing the clone.

`string` passes when the clone's catalogue holds the key with the source's exact text and that text
is rendered in the clone's capture of a screen where the source showed it. `value` passes when the
clone's token equals the source's and the token's variable is used somewhere in the clone's
components, screens or `src/` styles.

## parity/score.json

```json
{"round": 1, "at": "…", "rows": 120, "matched": 96, "built": 10, "not_started": 4,
 "improved": 6, "diverged": 4,
 "parity": 0.873, "parity_hard": 0.84, "done": 0.883, "changed": 0.083, "improved_share": 0.05,
 "protected": {"rows": 14, "matched": 14, "changed": 0, "parity": 1},
 "by_kind": {"motion": {"rows": 9, "matched": 8, "parity": 0.889}},
 "by_priority": {"P0": {"rows": 30, "matched": 28, "parity": 0.933}},
 "top_misses": [{"id": "…", "title": "…", "priority": "P0", "protected": false, "status": "built"}]}
```

`parity` is `matched / (rows - improved - diverged)`. `parity_hard` counts only rows whose check is
`pixel`, `timing`, `probe`, `behavior` or `manual`: token and copy rows are easy to match, and must
not be allowed to carry the score. `done` is `(matched + improved + diverged) / rows`.

## voice/, intent/, idealize.json, rubric/

`voice/voice.json`: shape in [stage-2-voice.md](stage-2-voice.md). `intent/intent-map.json` and
`intent/soul.md`: [stage-4-intent.md](stage-4-intent.md). `intent/slop-candidates.json`:
[slop.md](slop.md). `idealize.json`: [stage-7-spec.md](stage-7-spec.md).

`intent/judge-questions.json` and `intent/judge-answers.json`:

```json
{"questions": [{"id": "q-5f2a91c0",
  "question": "Look at the three cards under the hero. Were they designed for this product, or are they a stock feature row?",
  "shots": ["taste/measure/shots/desktop-02.png"],
  "options": ["human-signal", "convention", "slop"]}]}
{"judge": "<model>", "answers": [{"id": "q-5f2a91c0", "class": "slop", "confidence": 0.8,
  "saw": "Three identical cards, a stock line icon each, generic headings"}]}
```

The questions file never contains the lead model's ruling, its evidence, a catalog entry's name or
the item's id (which would give the catalog id away): a question's id is a hash of the item id,
and `Y intent merge` maps answers back.

`rubric/scores.json`:

```json
{"at": "…", "round": 3, "rubric_version": 1,
 "dimensions": [{"id": "fidelity", "min": 9,
   "computed": {"score": 9.4, "metrics": [{"metric": "unchanged_hard_matched_share", "value": 0.97, "score": 9.4}]},
   "judge": {"score": 9, "model": "…", "evidence": [{"type": "shot", "ref": "parity/round-3/home.default.desktop.side.png"}], "note": "…"},
   "score": 9, "pass": true}],
 "ledger_share": 0.93, "pass": true, "failed": []}
```

## .ghost/ and curator/ (stage 7 onward)

`.ghost/` is a Ghost package (`schema: ghost.package/v1`, pinned to
`@design-intelligence/ghost@0.37.0`): `manifest.yml`, `glossary.md`, `brand.md`, `materials/` and
`<kind>.<slug>.md` nodes, shaped as in [ghost.md](ghost.md) and seeded from `templates/ghost/`.
Copy cited local evidence into `.ghost/materials/` and reference it as `materials/<file>`; keep
run-relative paths in rule prose only. The package is its own git repository.

`curator/corrections.jsonl`, one line per correction:

```json
{"date": "2026-12-10", "from": "judge", "what": "The empty inbox shows one line, not an illustration", "route": "target", "commit": "a1b2c3d", "evidence": "parity/round-2/judge.md#inbox"}
```

`from` is `user`, `judge` or `builder`; `route` is `target`, `ours` or `yoink`.
`curator/conflicts.jsonl`, one line per conflict between the target's package and ours:
`{"date", "task", "target_node", "ours_node", "decision": "ours", "note"}`.

## The clone: yoink.clone.json, assets/slots.json, copy/catalog.json

```json
{"stack": "web", "run": "../", "slug": "example",
 "layers": {"tokens": "tokens", "components": "components", "copy": "copy", "assets": "assets",
            "behavior": "behavior", "screens": "screens"},
 "names_forbidden": ["example"]}
```

`slots.json` is `{"slots": [ … ]}` with the slot shape in [layers.md](layers.md). `catalog.json` is
a flat object of key to string.
