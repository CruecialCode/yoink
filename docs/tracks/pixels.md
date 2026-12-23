# Track: pixels

You own `scripts/lib/png.mjs`, `scripts/lib/easing.mjs`, the commands `compare`, `motion`,
`tokens`, `restraint`, and their tests. Behaviour: [cli.md](../../references/cli.md),
[formats.md](../../references/formats.md), [stage-8-parity.md](../../references/stage-8-parity.md),
[layers.md](../../references/layers.md). Layout and rules: [dev.md](../dev.md).

## png.mjs

Decode 8-bit and 16-bit (reduced to 8) greyscale, greyscale with alpha, RGB, RGBA and palette
(with tRNS) images, all five filters, to RGBA. Interlaced input: a clear `YoinkError`. Verify the
signature and chunk CRCs. Encode RGBA 8-bit with per-row adaptive filtering and zlib level 6.
Export also `pngSize(buffer)` (from IHDR only) and `crop(image, {x, y, w, h})`.

## easing.mjs

`bezierAt(x1, y1, x2, y2, t)` (progress at time fraction t, solving x by Newton then bisection),
`NAMED` (linear, ease, ease-in, ease-out, ease-in-out as control points), `parseEasing(string)`
(named, `cubic-bezier(...)`, `linear`; `steps()` and `linear(...)` lists return
`{kind: 'other', text}`), `fitBezier(points)` where points are `{t, p}` in 0..1: a coarse grid
search over the four control points followed by coordinate refinement, returning
`{bezier, named, error, overshoot}` (`named` when a named curve is within 0.01 RMS of the fit;
`overshoot` is the largest amount p exceeds 1 or drops below 0), `resample(points, n)`, and
`maxDeviation(a, b)` over 21 resampled points.

## motion

Per cli.md. Three inputs:

- **Trace file**: pick the primary property (the one with the largest normalised change; for
  `transform` use the translation, scale or rotation component that changes most, parsed from the
  matrix; for colours the channel distance; otherwise the numeric value). Progress is
  `(v - first) / (last - first)`. `curve`, then `fit`. `approx: false`. When `declared` gives a
  `cubic-bezier` or named easing, report it as `easing` and report the fit's deviation from it as
  `declared_fit_error`.
- **Frames folder** with `frames.json`: decode each PNG, optionally crop, and measure each frame's
  mean absolute difference from the first frame (`d0`) and from the last (`d1`). Start is the first
  frame whose `d0` exceeds `--threshold` of the full range; end is the first frame after which `d1`
  stays under it. Progress per frame is `d0 / (d0 + d1)`. `approx: true`.
- **Video**: `ffprobe` for the size, then `ffmpeg -i <in> -vf fps=<fps>[,crop=w:h:x:y] -f rawvideo
  -pix_fmt rgb24 -` read from stdout frame by frame (no temp files), then as for frames. Without
  ffmpeg: a `YoinkError` that says so.

`--out` writes the result; `--write` (trace input) adds `curve`, `fit` and `approx` to the trace
file in place. Always print duration, start, end, fit and whether it is approximate.

## compare

- Two-file mode and run mode, per cli.md. In run mode, pair `screens/manifest.json` with
  `clone-screens/manifest.json`; the round number defaults to one more than the highest existing
  `parity/round-N`. Thresholds come from `target.yaml` `parity`, flags override, and `loosened` is
  true when any threshold is looser than the defaults in cli.md.
- **pixel**: equal dimensions required to pass. Compare on the union canvas; area present on one
  side only counts as different. A pixel differs when any of R, G, B, A differs by more than the
  channel threshold. `diff_pct` to two decimals. `regions`: mark 16 px cells holding any differing
  pixel, merge touching cells into boxes, report up to 10, largest first. The side-by-side image is
  source, clone and diff in a row with 16 px gutters on `#808080`, where the diff panel is the
  clone in greyscale at half contrast with differing pixels in `#ff00ff`. The diff panel alone is
  also saved as `<id>.diff.png`.
- **timing**: load both trace or frames files, run the motion analysis on each, then
  `duration_delta_ms`, `curve_max_dev` and `easing_equal` (declared easings equal after
  normalising whitespace; null when either side has none). Pass when the duration delta is within
  17 ms or 5 percent of the source's duration, whichever is larger, and the curve deviation is at
  most 0.05; when both sides are traces with declared easings, `easing_equal` must also be true.
- **probe**: deep equality of `value`; `diffs` lists up to 20 paths with both values.
- **string**: for each string in `screens/copy.json`, pass when the clone's catalogue
  (`<clone>/<layers.copy>/catalog.json`, located through `yoink.clone.json`) holds that key with
  exactly that text, and the text appears in a clone text file for one of the ids in `seen_in`.
- **value**: for each token in `taste/tokens.json`, pass when the clone's `tokens/tokens.json` holds
  a deeply equal `value` at the same path and the token's CSS variable prefix (`--<group>-<name>`)
  occurs in at least one file under the clone's components or screens folders.
- `report.json` and `report.md` per formats.md. `report.md`: the summary, then a table of failures
  first (id, type, the number that failed, the side-by-side file), then passes. Exit 1 when anything
  fails or is missing on the clone side, 0 otherwise. Skip string and value checks with a note when
  the clone folder does not exist.

## tokens

- `draft`: from `taste/measure/digest.json`, write `taste/tokens.json.draft` (and `tokens.json`
  itself only when it does not exist). Roles by rule: `color.ground` the largest ground share (else
  the most common fill), `color.ink` the most common text colour, `color.ink-soft` the next,
  `color.line` the most common border colour, `color.accent` the most saturated colour that is
  used at least twice, further fills as `surface`, `surface-2`; `font.sans`, `font.mono`,
  `font.serif` by family share and generic class; `type.*` named `display`, `title`, `heading`,
  `body`, `small`, `caption` by descending size (suffix numbers when there are more); `radius.*`
  as `control`, `panel`, `pill` by ascending value; `space.unit` and `space.step-N`;
  `shadow.raised`; `motion.*` as `fast`, `base`, `slow` by ascending duration with their easing.
  Every token gets `how: "measured"` and an `evidence` pointer into the digest. Never use a word
  from `forbiddenNames(target)`.
- `build <clone>`: read `<clone>/tokens/tokens.json`, write `tokens.css` with a `:root` block,
  names per formats.md, a header comment saying it is generated, deterministic order.
- Export `tokensToCss(tokens)` and `cssVarName(group, name, key)` for the canvas and scaffold.

## restraint

Compare `taste/measure/digest.json` `counts` with the clone's (`parity/measure/digest.json`; when
it is missing and `clone.url` answers, produce it by running the CLI's `measure --side clone`).
A breach is: clone `min_text_px` below the source's, or clone `text_sizes`, `text_styles`,
`colors`, `bordered`, `pills`, `shadows` or `animations` above the source's. Print a table of
metric, source, clone, verdict. Breaches named under `## Accepted breaches` in the clone's or run's
`seams.md` are reported as accepted. Exit 1 on any unaccepted breach. `--json` gives the table.

## Tests

Build images in memory with your encoder. Cover: PNG round trips for each colour type you can
generate, and decoding a PNG made by another encoder (generate one with
`zlib.deflateSync` by hand using filter 0, and one from Chrome's output checked in as a small
fixture under 2 KB); identical images give 0 percent; a known 10 by 10 change in a 100 by 100 image
gives 1.00 percent and one region with the right box; a dimension mismatch fails; the side-by-side
has the expected size; bezier evaluation against known values (`ease` at t 0.5 is about 0.8024);
fitting recovers `ease`, `linear` and `cubic-bezier(0.2, 0, 0, 1)` from samples within 0.02;
motion on a synthetic trace gives the declared duration; motion on a synthetic frames folder (a
square moving for 20 of 40 frames at 60 fps) gives a duration within one frame of 333 ms; a video
test that makes a clip with ffmpeg's `lavfi` source and skips without ffmpeg; timing, probe, string
and value comparisons on a small synthetic run; `tokens draft` on a synthetic digest never emits a
forbidden name; `tokens build` output is stable; restraint flags a clone with one more text size
and accepts it when listed.
