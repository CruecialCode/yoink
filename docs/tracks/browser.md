# Track: browser

You own `scripts/lib/cdp.mjs`, `scripts/lib/selectors.mjs`, the commands `chrome`, `measure`,
`drive`, `api`, `manifest`, the fixture site in `tests/fixtures/site/`, and their tests. Behaviour:
[cli.md](../../references/cli.md), [formats.md](../../references/formats.md),
[stage-6-capture.md](../../references/stage-6-capture.md) (the scenario format is the contract),
[safety.md](../../references/safety.md). Layout and rules: [dev.md](../dev.md).

## cdp.mjs

- `launchChrome`: spawn Chrome with `--remote-debugging-pipe`, a fresh `--user-data-dir` under the
  OS temp folder, `--headless=new` unless headed, `--no-first-run --no-default-browser-check
  --disable-extensions --hide-scrollbars --mute-audio --force-color-profile=srgb
  --disable-background-timer-throttling --disable-renderer-backgrounding`. CDP messages are
  NUL-terminated JSON on fd 3 (write) and fd 4 (read). Kill Chrome and delete the profile on
  `close()` and on process exit or SIGINT.
- `attach(endpoint)`: for `--attach`. GET `<endpoint>/json/version` and `/json/list` with `http`,
  then speak CDP over a WebSocket you implement on `net` (HTTP upgrade, masked client frames,
  fragmented and 64-bit-length frames, ping and pong). Same `browser` and `page` interface.
  `close()` on an attached browser only disconnects.
- `openPage`: `Target.createTarget` plus `Target.attachToTarget` with `flatten: true`; enable Page,
  Runtime, Network, DOM, CSS; set the viewport with `Emulation.setDeviceMetricsOverride`.
  `evaluate` returns by value and throws a `YoinkError` carrying the page's exception text.
- Every CDP `send` has a 30 second deadline that names the method when it expires.

## selectors.mjs

`resolve(page, selector, aliases, side)` returns the element's centre point, box, accessible name
and visible text, or throws naming the selector. Forms: `css=…` (also the default when no prefix),
`text=Exact` (trimmed, whitespace-collapsed text of the deepest visible element that matches,
preferring interactive elements), `text~=part`, `role=button[name='…']` (explicit `role`
attribute or the implicit role of button, a, input, select, textarea, h1 to h6, img, li, nav,
dialog; name from aria-label, aria-labelledby, associated label, alt, title, then text), `@alias`
(looked up in the scenario's `aliases`, per side). Visible means non-zero box, not
`visibility: hidden`, not `display: none`, opacity above 0. The first visible match wins.

## drive

- For each viewport in the scenario (intersected with `--viewport`, defined in `target.yaml`): a
  fresh page, navigate to `start` on the base URL, wait for load plus `document.fonts.ready`, then
  the steps in order. Inject `*{caret-color:transparent!important}` on every document.
- Before every acting step (`navigate`, `hover`, `click`, `focus`, `press`, `release`, `key`,
  `type`, `scroll`, `drag`, and the trigger inside `trace` and `record`): build the action and call
  `gate()`. For `on` targets, include the resolved element's accessible name and text in what the
  tripwire sees, so a click on a button that says "Delete account" is caught whatever the label
  says. A blocked step fails the pass with exit 1 and the reason. Navigation outside the origins of
  `target.yaml` `urls` and `clone.url` is blocked.
- `--side clone`: the parity stage, account `clone`, every class allowed, reason "clone side: our own
  build". Still logged.
- `shot`: settle first (fonts ready; no running finite animation or transition, checked through
  `document.getAnimations()`, for up to 3 seconds; then two animation frames). Capture with
  `Page.captureScreenshot`; `full` captures beyond the viewport; `clip` is a selector (the element's
  box plus `pad`, clamped to the page) or a box. Write the PNG, the text file and one capture line.
  Text: for each visible element with its own non-empty text node, `{text, tag, role}`, in document
  order, limited to the clip when there is one.
- `press` sends mouse down on the element's centre and leaves it down; `release` sends mouse up.
- `key`: `Input.dispatchKeyEvent` with correct `key`, `code`, `windowsVirtualKeyCode` and
  modifiers for letters, digits, Enter, Escape, Tab, Space, Backspace, Delete, arrows, Home, End,
  PageUp, PageDown and chords with Meta, Control, Alt, Shift.
- `type`: focus the element, then `Input.insertText`.
- `drag`: mouse (or touch with `pointer: "touch"`) down at `from`, `steps` moves (default 20)
  spread evenly over `ms` (default 300), up at the end unless `hold`.
- `trace`: install a sampler in the page, then run the trigger. Each animation frame, for the first
  element matching `on` (it may not exist yet: keep looking), record `t` in ms since the trigger
  and `values`: each requested computed property plus `rect` (`x, y, w, h`). Collect `declared`
  from `element.getAnimations({subtree})`: transition property or animation name, duration, delay,
  easing, type, de-duplicated. Stop when nothing has changed for 200 ms after the first change, or
  at `max_ms` (default 2000). Compute `start_ms`, `end_ms`, `duration_ms` and `easing` as formats.md
  says. Write the trace file and one capture line.
- `record`: `Page.startScreencast` as PNG for `ms`, acknowledging each frame; write frames and
  `frames.json` with `t_ms` from the frame timestamps, relative to the trigger.
- `probe`: evaluate `js` (an expression; awaited if it returns a promise), JSON-serialisable result,
  written to `probes/<name>.<viewport>.json` as `{name, viewport, value}`.
- Network: on every page, log to `raw/net/<scenario id>.<side>.jsonl` as cli.md describes. Shapes:
  the same structure with each leaf replaced by its type name, arrays reduced to their first
  element's shape; bodies over 2 MB or not JSON get `"shape": null`. Header names only. Query
  values dropped (`?page=&q=`). A non-GET, non-HEAD, non-OPTIONS request to a target origin is also
  appended to `actions.jsonl` as `action: "net-write"`. With `safety.network: block-writes`, use
  the Fetch domain to fail such requests and log the decision as `blocked`.
- At the end: rebuild the manifest for that side; print one line per capture and a summary.
  `--keep-going` continues after a failed step and still exits 1.

## manifest

`registerCapture`, `buildManifest` (exports), and the command. Latest capture per id wins; a
capture whose file is gone is dropped with a warning. PNG size is read from the IHDR chunk (no
decoder needed). `copy.json`: every distinct text across the source's text files, with a stable
key (`<first screen it was seen on>.<kebab of the first 5 words>`, de-duplicated with a numeric
suffix; keys already in an existing `copy.json` are kept). Coverage per formats.md. Exit 0 even
with rows still `planned`: the gate decides.

## measure

Follow cli.md and formats.md exactly for the outputs. Notes:

- Visit at the desktop viewport, wait for load, fonts and 500 ms of network quiet (capped at 10
  seconds). Accept nothing, click nothing: this command only reads.
- The digest shape in formats.md is a contract three other tracks read: match every key and
  unit exactly (`size_px`, `duration_ms`, `tracking_em`, lower-case hex). Also write `styles.css`.
- The digest comes from one in-page walk over visible elements (cap 20,000): computed styles
  aggregated into the lists formats.md names, each entry with `count` and a `sample` (tag and up
  to 40 characters of text, or the selector path). Colours normalised to lower-case hex, or
  `rgba()` when not opaque. Text styles are keyed by family, size, line height, weight, tracking,
  transform and colour. `space` is a histogram of gap, padding and margin values with a `unit`
  guess (the largest of 4, 8, 5, 6, 10 that divides at least 70 percent of the values).
  `keyframes`: only names that appear in some element's computed `animation-name`, with the rule
  text read from `document.styleSheets` (a cross-origin sheet that cannot be read becomes a warning
  and is fetched and searched as text instead). `vars`: custom properties declared on `:root` or
  `html`. `classes`: the 300 most used class tokens. `icons.libraries`: detect stock sets by their
  markers (class names such as `lucide`, `fa-`, `ti ti-`, `ph-`, `material-symbols`; the
  heroicons and feather attribute signatures). `breakpoints`: every width in a media query. `icons`: inline SVG count, common sizes and
  stroke widths, icon-font families. `counts` as formats.md defines them: a pill is an element
  whose radius is at least half its height and whose width exceeds its height.
- `color.ground_shares`: decode the first desktop slice with `scripts/lib/png.mjs` (dynamic import;
  if absent, set it to null and add a warning), quantise to 4 bits per channel, report the top 8
  colours with their share.
- `meta.perf` from Navigation Timing, paint entries, an LCP observer and Resource Timing.
- Slices: scroll by one viewport height, settle, shoot, up to 12; then the full page (capped at
  12,000 px tall). Phone: the first three screens at the `phone` viewport.
- Hover pairs: up to 12 visible first-screen controls (buttons, links, inputs, `[role=button]`,
  `[tabindex]`), each shot at rest, hovered (after its transition ends) and focused, clipped to the
  element plus 16 px. `index.json` lists what changed between rest and hover among colour,
  background, border, shadow, transform, opacity and text decoration, with the transition.
- `--dark` re-measures with `prefers-color-scheme: dark` into `<out>-dark` when the palette changes.
- `--side clone` defaults `--out` to `parity/measure`. Export
  `async function measurePage(url, opts)` so `restraint` can call it.
- `copy.json` and `assets.json` as cli.md describes. Asset URLs keep their path and drop the query.

## chrome, api

`chrome start` uses a real debugging port (`--remote-debugging-port`, default 9377, fail clearly if
taken), detached so it outlives the command; state in `raw/chrome.json` (or the OS temp folder
without a run). `chrome stop` kills that pid only after checking it is still a Chrome with that
profile, and deletes the profile. `api build` per cli.md; path templates replace numeric, UUID and
long hex segments with `:id`.

## The fixture site

`tests/fixtures/site/serve.mjs` exports `start({port = 0, variant = 'source'})` returning
`{url, close}`; run directly it serves on 4173. Pages: `/` (a heading, a paragraph, a primary button
"Render a toast" with a hover and a focus style and a 150 ms colour transition, a secondary button
"Clear", an empty-state line shown when there are no toasts; clicking the primary button adds a
toast to an `ol` with a 400 ms `ease` transition on transform and opacity, stacking up to three),
and `/about` (text and a link back). `GET /api/items` returns JSON; `POST /api/items` echoes it,
for the network tests. No external requests, system fonts. `variant: 'drift'` serves the same site
with a different button colour, a 600 ms toast transition and one changed string: the gate's
end-to-end test uses it as a clone that must fail.

## Tests

Chrome-dependent tests skip without Chrome and must pass here. Cover: selector forms; a scenario
on the fixture producing shots, text, a trace with `duration_ms` within 17 ms of 400 and easing
`ease`, a probe, a record; the tripwire blocking a click on a button named "Delete" and the action
log showing it; `net-write` logging and `block-writes`; manifest rebuild, coverage and stable copy
keys; measure producing a digest with the fixture's known colours, text sizes and the 150 ms
transition; `chrome start` and `stop` leaving no process behind; `api build` on a generated log.
