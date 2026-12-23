# Track: layers

You own the commands `scaffold`, `lint-layers`, `canvas`, the templates `templates/canvas/`,
`templates/scaffold/` and `templates/seams.md`, and their tests. Behaviour:
[layers.md](../../references/layers.md), [stage-3-taste.md](../../references/stage-3-taste.md)
(the canvas), [cli.md](../../references/cli.md), [formats.md](../../references/formats.md). Layout
and rules: [dev.md](../dev.md).

## scaffold

`Y scaffold <dir> [--stack web|react] [--force]`. Refuses a non-empty target without `--force`;
with it, writes only files that do not exist yet. Seeds from the run when the inputs exist, and
from small neutral defaults when they do not (so it also works with no run, for tests).

Both stacks produce the folders in layers.md plus `yoink.clone.json`, `seams.md`, a `README.md`
that explains the layers in ten lines and how to run it, and a `.gitignore` holding
`assets/reference/` and `node_modules/`.

- `tokens/tokens.json` copied from `taste/tokens.json`; `tokens/tokens.css` generated (import
  `tokensToCss` from `commands/tokens.mjs` dynamically; if that module is absent, generate with a
  local fallback that follows the naming in formats.md).
- `copy/catalog.json` from `screens/copy.json` (key to text), plus the `t()` helper: returns the
  string, and in development warns once per missing key and returns the key.
- `assets/slots.json` from `taste/measure/assets.json`: one slot per font, image, icon, sound and
  video, ids like `font-1`, `image-hero`, kebab-case and free of forbidden names; `license:
  "unknown"`, `reference: null`, `ours: null`. Plus `assets/reference/.gitkeep`-free empty folder
  note in the README, `assets/ours/`, and the `asset(id)` helper that returns `ours`, else
  `reference`, else throws naming the slot.
- `behavior/adapters/backend.js` (the interface, documented), `behavior/adapters/backend.local.js`
  (an in-memory implementation), `behavior/adapters/index.js` (the one place that picks the
  implementation, tagged `YOINK-SEAM:backend` only if that seam exists in the run), and
  `behavior/flows.md` seeded from `screens/flows.md`.
- `seams.md` from the run's `seams.md` if present, else from `templates/seams.md` filled from
  `target.yaml` `intent`.
- One example component and one screen that pass the lint, showing the pattern: a button with
  rest, hover, press, focus and disabled states built only from token variables, its label from
  `t()`, a header comment naming its evidence.

`--stack web`: `index.html`, `src/main.js`, `src/lib/{t,asset}.js`, `components/<name>/<name>.js`
and `.css`, `screens/home.js`, and `serve.mjs`: a static server on `PORT` or 4173 bound to
127.0.0.1, with correct content types and no dependencies. `node serve.mjs` must serve a page that
renders the example with no console errors.

`--stack react`: `package.json` (react, react-dom, vite, @vitejs/plugin-react; scripts `dev`,
`build`, `preview` on port 4173), `vite.config.js`, `index.html`, `src/main.jsx`,
`src/lib/{t,asset}.js`, components and screens as `.jsx` with CSS files beside them. Nothing is
installed by the scaffold.

Both write `clone.stack`, `clone.url` and `clone.start` hints to stdout for the user to put in
`target.yaml`; the scaffold does not edit `target.yaml`.

## lint-layers

`lintLayers(cloneDir, {publicUse})` and the command, rules L1 to L7 in layers.md. Read layer paths
from `yoink.clone.json`. Scan `.css`, `.js`, `.jsx`, `.ts`, `.tsx`, `.html` under the components
and screens folders (and `src/` minus `src/lib`), skipping `node_modules`, `dist`, `build`.

- L1, in CSS (files, `<style>` blocks, and `style=` attributes; for JS style objects and template
  literals do a best-effort check of the same properties): for the properties layers.md lists, the
  value must be made only of `var(--…)`, `calc()` over variables and unitless numbers, the keywords
  layers.md allows, percentages, and `0`. Flag hex colours, `rgb()`, `hsl()`, named colours, raw
  lengths, raw times, `cubic-bezier()` and font names. Shorthands are checked part by part
  (`border: 1px solid var(--color-line)` flags `1px`; `border: var(--border-hairline)` passes).
  Layout properties (width, height, inset, position, grid and flex placement, transform) are not
  checked.
- L2: JSX text children, and string literals passed to `textContent`, `innerText`, `aria-label`,
  `placeholder`, `title`, `alt`, `label`. In HTML: text nodes and those attributes. Ignore
  strings with no letters, single characters, and anything inside a `t(` call.
- L3: any path containing `assets/reference/` or `assets/ours/` outside the assets folder and
  `src/lib/asset.*`.
- L4: collect `YOINK-SEAM:<id>` tags everywhere in the clone (except `seams.md`); parse the seams
  table. A tag with no row fails; a row with status `applied` and no tag fails; a `planned` row
  with no tag is fine.
- L5: token names, component folder and file names, catalogue keys and slot ids checked against
  `names_forbidden` in `yoink.clone.json` (whole-word, case-insensitive, split on dashes, dots and
  camel case).
- L6: `fetch(`, `new XMLHttpRequest`, `new WebSocket`, `new EventSource`, `navigator.sendBeacon`.
- L7: every `t('key')` literal key exists in the catalogue.
- `--public`: also fail any slot whose `license` does not start with `open:` and whose `ours` is
  null, and any catalogue string containing a forbidden name.
- `yoink-allow: <reason>` on the same line or the line above exempts that line; a missing reason
  is itself an error. Output: `file:line rule message`, a count per rule, the allow list. Exit 1
  on any error. `--json` gives the full structure.

## canvas

The taste canvas is yours to design: one `index.html` and one `canvas.js` that open from disk in
any current browser. It is a calm board, not a slide deck.

- Token variables live in a `<style id="yoink-tokens">` block in `<head>`, generated from
  `taste/tokens.json`. The page header shows the product name, the `Feels` line, the rules and the
  `Avoid` line read from `taste/rules.md` at build time.
- A piece is `<section class="piece" id data-kind data-name data-w>` holding a declarative shadow
  root (`<template shadowrootmode="open">`), so its styles cannot leak and the token variables
  still inherit. Kinds: `palette`, `fonts`, `type-scale`, `signature`, `element`, `motion`,
  `application`.
- `canvas.js` (no dependencies, under 300 lines): lays pieces out in a wrapping board at their
  `data-w` width (default 420, `signature` up to 960), labels each with its name (click copies the
  name), a Play and Pause control that sets `--yoink-play: paused` so piece animations can honour
  it, `?piece=<id>` showing one piece alone at 1:1 with no chrome, and a polyfill that attaches
  shadow roots by hand where declarative shadow DOM is missing. The board ground follows the
  source: light or dark by the luminance of `color.ground`.
- Generated pieces sit between `<!-- yoink:generated palette -->` and
  `<!-- /yoink:generated palette -->` markers (same for `fonts` and `type-scale`). `canvas build`
  replaces only what is between markers and the token style block. Authored pieces go after the
  marker `<!-- yoink:pieces -->` and are never touched. `canvas init` refuses to overwrite an
  existing canvas.
- Palette: one strip, each colour's band as wide as its share (from the token's `share` if
  present, else from `digest.json` `color.ground_shares` and counts, else equal), with hex, role and
  name under it. Fonts: a specimen per family in that family, falling back visibly when the face
  is not available. Type scale: each `type.*` token as a line at its real size, labelled
  `role, weight, size/line, tracking`.
- `checkCanvas(runDir)` (export) returns errors for: the file missing; a required kind missing
  (`palette`, `fonts`, `type-scale`, exactly one `signature`, at least two `element`, exactly one
  `application`, and at least one `motion` unless `<html data-no-motion="reason">` is set);
  duplicate ids; placeholder text (`TODO`, `TBD`, `lorem ipsum`, `placeholder`, `{{`); an authored
  piece that uses no token variable; a piece with `animation` or `transition` and no
  `prefers-reduced-motion` rule; a piece whose interactive element has no `:focus-visible` rule;
  a remote stylesheet, script or image (fonts excepted) as a warning. When
  `scripts/lib/cdp.mjs` and Chrome are available, also load the file headless, fail on console
  errors and uncaught exceptions, and shoot each piece alone to `taste/canvas/shots/<id>.png`,
  returning the paths.

## templates/seams.md

The shape in layers.md: the seams table, the restraint section with a comment telling the writer
to derive numeric rules from `taste/rules.md` and the digest counts, and `## Accepted breaches`.

## Tests

Cover: scaffold of both stacks into a temp folder from a small synthetic run and from no run; the
fresh web scaffold passing `lint-layers`, and its `serve.mjs` answering on a free port with the
right content types (start it, fetch `/`, stop it); the fresh react scaffold passing `lint-layers`;
each of L1 to L7 failing on a minimal bad file and passing on the fixed one, including shorthand
parsing and the allow comment; `--public` failing on an unfilled proprietary slot; `canvas init`
and `build` preserving an authored piece byte for byte while replacing generated ones;
`checkCanvas` catching each error it lists; the headless load (skips without Chrome or cdp.mjs).
