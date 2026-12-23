# Track: research

You own the commands `render`, `css`, `sample` and `sheet`, and their tests, and you make four
small additions to finished code that other tracks wrote (named below). You build on top of the
merged browser, pixels and layers tracks. These came from a real run of the skill on a brand
site; [the field-notes index](../field-notes/INDEX.md) says which note each one answers.
Behaviour: [cli.md](../../references/cli.md) (render, css, sample, sheet),
[formats.md](../../references/formats.md) (`css.json`, `taste/summary.md`, the slot shape,
`assets/prompts.json`), [stage-3-taste.md](../../references/stage-3-taste.md),
[layers.md](../../references/layers.md) (the licensing tree, lint rule L3). Layout and rules:
[dev.md](../dev.md).

## render

`Y render <url> [--out <dir>] [--viewport ID]`: load any page headless with `scripts/lib/cdp.mjs`,
wait for load, fonts and network quiet (capped at 10 seconds), then write `dom.html` (the rendered
outer HTML), `text.txt` (visible text, one block per line, headings prefixed with `#` by level),
`full.png` (full page, capped at 12,000 px tall) and `media.json` (`{images, videos, audio,
fonts}`, each `{url, width, height, alt}` as available, including `srcset` candidates, CSS
background images and `<source>` URLs, largest first). Default `--out` is
`raw/pages/<host>-<path as kebab>` in the run, or a folder in the OS temp dir without a run. It
only reads: it clicks nothing and submits nothing. When the rendered text is under 200 characters,
print a warning that the page may need a login or more time.

## css

`Y css [--from <file or url>]...`: default input is `taste/measure/styles.css`. For a URL, fetch
the page with the global `fetch`, find `<link rel=stylesheet>` and `<style>`, fetch each sheet
(15 second limit, 5 MB cap each) and follow `@import` one level. Write `css.json` per formats.md
beside the input (or to `--out`). Parse with a small tokenizer that respects strings, comments,
`url()` and nested at-rules; do not split on braces with a regular expression.

- `font_faces`: one per `@font-face`, with `family`, `weight`, `style` and every `src` URL
  resolved against the sheet's URL. `rendered` is true when `digest.json` (if present) lists the
  family in `fonts.faces`.
- `families`, `colors`, `durations`, `easings`: declaration counts. Colours are normalised as in
  the digest; `var()` references are not colours.
- `vars`: every custom property declaration. `prefixes`: group names by their longest shared
  dash-separated prefix that covers at least three properties, and drop a framework's own
  (`--tw-`, `--radix-`, `--chakra-`, `--mui-`, `--bs-`) into `frameworks` evidence instead.
  `paired`: a property declared with different values under different selectors or media
  (`:root` and `.dark`, `[data-theme=dark]`, `prefers-color-scheme: dark`), with both.
- `frameworks`: by signature: `tailwind` (the `--tw-` properties or its preflight comment),
  `bootstrap`, `shadcn` (`--background`, `--foreground`, `--radius`, `--ring` together), `mui`,
  `chakra`.

## sample

`Y sample <image> [-n 8] [--crop x,y,w,h] [--json]`: the dominant colours of an image, for
inferred tokens. PNG is read with `scripts/lib/png.mjs`; other formats are converted to PNG first
with `ffmpeg` or macOS `sips` into the OS temp dir, and a clear error names both when neither
exists. Downsample to at most 200 px on the long side, quantise by median cut in a perceptual
space (OKLab or Lab), merge clusters closer than a small distance, and return `n` colours as
`[{value, share, role_hint}]` sorted by share, where `role_hint` is `ground` for the largest
low-saturation colour, `accent` for the most saturated, else `tone`. Human output is a table and
a ready-to-paste tokens fragment in which every token has `how: "inferred"` and the image as
`evidence`.

## sheet

`Y sheet [--out taste/contact-sheet.png]`: compose one PNG, 2,400 px wide, on the source's ground
colour with a 48 px margin and 24 px gutters: the first desktop slice (scaled to 1,400 wide) with
the first phone screen beside it; below, the palette, fonts and type-scale pieces and the
signature piece from `taste/canvas/shots/` (run `checkCanvas` to produce them when missing and
Chrome is available); below that, the first six hover pairs as rest and hover tiles. Scale with a
box filter you write; draw nothing but images and flat rectangles (no text: labels would need a
font renderer). Anything missing is left out and listed in the output. Deterministic for the same
inputs.

## Additions to finished code

- `scripts/commands/measure.mjs`: also write `dom.html`; make sure `styles.css` is written with
  the `/* source: <url> */` markers; add a `digest.warnings` entry when the page's rendered text
  is under 200 characters.
- `scripts/commands/drive.mjs`: the `interrupt` option of the `trace` step (stage 6 reference,
  and the `interrupt` block in formats.md): at the given share of the declared duration (or
  `at_ms`), run the trigger again (or the interrupt's own `trigger`), keep sampling until the
  motion settles, and compute `jump`. And in `scripts/commands/compare.mjs`: for a timing pair
  where the source trace has `interrupt`, also require the clone's `jump` within 0.05 of the
  source's, reported as `interrupt_jump_delta`.
- `scripts/commands/drive.mjs`, the `trace` step: when the watched element records no change,
  print a warning naming the trace, the selector and how many elements matched it ("trace
  stack-expand: nothing changed on the first of 3 elements matching @toast; select the one that
  moves"), set `"changed": false` in the trace file and the capture line, and leave
  `duration_ms` null. The run still exits 0: the gate decides.
- `scripts/commands/measure.mjs`, `fonts.families[].generic`: the first generic keyword in the
  element's font stack (`serif`, `sans-serif`, `monospace`, `cursive`, `fantasy`, `system-ui`,
  `ui-sans-serif`, `ui-serif`, `ui-monospace`, `ui-rounded`), else null. On a real page it was
  always null. Where the first family is a build-time alias (`__Inter_abc123`, `Mono`), also
  record `declared` (the stack as written) so a person can see what it stands for.
- `scripts/commands/manifest.mjs`: when it derives a copy key, replace any word from
  `forbiddenNames(target)` with `product` before de-duplicating (formats.md, `screens/copy.json`).
  `scaffold` already does this to its catalogue; with the manifest doing it first, the two agree
  and `compare`'s string check finds every key. Existing keys in a `copy.json` are migrated the
  same way on the next rebuild, and the change is printed.
- `scripts/commands/detect.mjs`: add `keys` to `instruments.json`: for each of `OPENAI_API_KEY`,
  `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `XAI_API_KEY`, `X_BEARER_TOKEN`,
  `TWITTER_BEARER_TOKEN`, `REPLICATE_API_TOKEN`, `FAL_KEY`, `ELEVENLABS_API_KEY`,
  `GITHUB_TOKEN`: `{name, set}`. The name and a boolean only. Never read, print, log or hash the
  value; test that the value does not appear anywhere in the output or the file.
- `scripts/commands/scaffold.mjs`: slots carry `license`, `match`, `upgrade`, `made_by` per
  layers.md, and the scaffold writes an empty `assets/prompts.json` (`{}`).
- `scripts/commands/lint-layers.mjs`: the extended rule L3 (a filled slot needs `made_by`; a
  `generated` one needs a `prompts.json` entry with `model`, `prompt` and `date`); with `--public`,
  a `commercial` or `unknown` slot needs `ours`. And in `scripts/commands/canvas.mjs`: a font
  specimen whose slot or token has a `swap` or `match` shows the word "match" beside the family
  name.

Keep each addition minimal and covered by a test in that command's own test file. If the code you
find does not match what the spec assumed, say so in your report rather than reshaping it.

## Tests

No network: a local fixture server for `render` and for `css --from <url>`. Cover: the interrupted trace on the fixture's toast (a transition: small `jump`) and on a
fixture element animated with a restarting keyframe (large `jump`), and the compare rule; `render`
on a fixture page whose content is added by script after load (the fetched HTML lacks it; `text.txt`
has it), `media.json` including a `srcset` and a CSS background; `css` on a hand-written sheet
with two `@font-face` rules (one unrendered), a brand prefix, a framework prefix, a light and dark
pair, an `@import`, comments and strings containing braces; `sample` on a generated image of
known colours returning them within a small tolerance with the right shares, and `--crop`;
`sheet` producing a PNG of the expected width from a small synthetic run and listing what was
missing; each addition to finished code.
