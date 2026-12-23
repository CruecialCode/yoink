# Field notes: an Electron desktop app (2026-12-10)

From a real run on an Electron desktop app plus its website, on a copy of the skill whose scripts
were still landing (three skill commits were picked up mid-run). Each note must land in a stage
contract, script or check; where each one landed is recorded in [INDEX.md](INDEX.md).

## 1. cua-driver on a locked or covered screen freezes the framebuffer (high impact)

- **What we tried**: capturing live desktop screenshots of the app via
  `cua-driver call get_window_state` while the host Mac's physical display was locked or covered.
- **What failed**:
  1. Clicking elements via AX updated the accessibility tree live, **but the `get_window_state`
     PNG stayed frozen on the pre-lock GPU framebuffer** (even after `caffeinate -u -t 2`).
  2. Calling `cua-driver call` across separate CLI subprocesses without a persistent `"session"`
     invalidated `element_token`s (`stale_element_token`).
  3. Background clicks on Electron `AXPopUpButton` elements failed with
     `select_menu_would_raise_window`.
- **What worked, and what `references/instruments.md` and `stage-6-capture.md` should say**:
  for macOS Electron or Chromium apps when the physical screen may sleep or be in use, create an
  isolated virtual display with `cua-driver call agent_display '{"action":"create","width":1440,"height":900}'`,
  move the target window onto it with `set_window_frame`, pass a persistent `"session"` id and
  `"delivery_mode": "foreground"` to all calls, and **restore the window's original bounds and
  destroy the virtual display** on cleanup. This yields live GPU-painted screenshots without
  disturbing the user's physical display.

## 2. `rea analyze-javascript-application` times out on a large minified `main.js`

- **What we tried**: running `rea analyze-javascript-application` across the whole `app.asar`
  (4.9 MB, containing a 3.2 MB bundled `out/main/main.js`).
- **What failed**: analysis timed out after 300000 ms on file 5 (`out/main/main.js`), leaving a
  partial 143 MB JSON summary after completing files 1 to 4.
- **What worked, and what `references/instruments.md` and `stage-5-build.md` should say**:
  - Check bundle sizes inside `app.asar` first (`Y asar <path> --list`). When a single minified
    `main.js` exceeds about 1.5 MB, run `rea analyze-javascript-application --source-path <file>`
    on the preload, worker and bridge files first so structured evidence completes fast, and
    unpack `app.asar` (`Y asar --extract`) for targeted static inspection of the large bundle.
  - Modern Electron apps often ship their renderer **unpacked** in `Contents/Resources/renderer/`
    rather than inside `app.asar`. Check both locations.

## 3. `Y init --app` left `bundle_id: null`; references named commands that did not exist yet

- **What we tried**: `Y init <slug> --name "<App>" --kind electron --app /Applications/<App>.app`,
  then the commands `SKILL.md` names (`Y measure`, `Y voice`, `Y slop`, `Y intent`, `Y manifest`,
  `Y idealize`, `Y rubric`, `Y check`).
- **What failed**:
  1. `Y init --app` did not read `bundle_id` from `Info.plist` (`CFBundleIdentifier`), leaving
     `bundle_id: null` until edited by hand.
  2. Several commands named in `references/stage-*.md` were still pending (others, such as
     `Y ledger`, `Y canvas`, `Y compare`, `Y tokens`, `Y motion`, `Y restraint`, `Y scaffold`,
     `Y lint-layers` and the slop catalog, landed mid-run).
- **What the skill should say**:
  - Auto-read `CFBundleIdentifier` in `Y init --app` on macOS.
  - Keep a short "implemented versus manual fallback" note, or keep `Y help` in step with
    `references/cli.md` while commands are still landing.

## 4. `Y ledger import` is coupled to the schema of hand-written stage 6 files

- **What we tried**: `Y ledger import --from manifest|motion|copy|tokens` after writing
  `screens/manifest.json` and `screens/copy.json` by hand (since `Y manifest` was pending).
- **Friction**:
  - `--from copy` requires `{"strings": [{"key", "text", "seen_in"}]}`, not a flat
    `{"key": "text"}` object.
  - `--from motion` requires `manifest.motion[]` entries with `name`, `viewport`, `file`,
    `duration_ms` and `easing`, not just `id` and `file`.
- **What the skill should say**: document the exact JSON shapes of `screens/manifest.json` and
  `screens/copy.json` in `references/formats.md` (and `stage-6-capture.md`) so hand-made files
  import cleanly on the first try.

## 5. `Y canvas check` expects `canvas.js` and per-piece focus and reduced-motion rules

- **What we tried**: running `Y canvas check` on a hand-built `taste/canvas/index.html`.
- **What failed**: it reported a missing `taste/canvas/canvas.js` (written by `Y canvas init`) and
  flagged three shadow DOM pieces missing `:focus-visible` or `prefers-reduced-motion` rules
  inside each piece's own stylesheet.
- **What the skill should say**: `stage-3-taste.md` should say plainly that each piece needs its
  own `:focus-visible` and `@media (prefers-reduced-motion: reduce)` rules, because global
  `<style>` rules do not pierce shadow DOM.

## 6. Headless Chrome start-up, and a rubric for spec-only runs

- **What we tried**:
  1. Launching headless Chrome with `--remote-debugging-port=<port> --user-data-dir=...` to
     measure the website live over CDP.
  2. Running a stage 8 rubric review on a **spec-only run** (the brief said not to build the
     clone, and to stop after the spec, the plan and the judge's review).
- **Friction**:
  1. Chrome's `/json/list` did not expose a target within 6 s in this environment. Reading the
     values from the desktop app's unpacked renderer worked far better for a desktop-first app.
  2. `rubric/rubric.yaml` and `templates/judge-prompt.md` assumed a built clone (`clone_url`,
     `parity/round-N/report.json`, `matched` rows). A spec-only run needs an explicit spec review
     mode that says how each of the seven dimensions is scored on the spec, evidence, soul,
     idealization, seams and plan before any code exists.

## 7. A judge from another family when the preferred one is out of quota

- **What we tried**: starting the preferred different-family model as the blind judge.
- **What failed**: both routes to that provider were out of quota for several days.
- **What `SKILL.md` and `references/stage-4-intent.md` should say**: any **different model
  family** (`scripts/lib/family.mjs`: anthropic, openai, google and so on), running in a
  **fresh session** separate from any design-advisor session, satisfies the blind-judge rule.

## 8. `Y act` tripwire and account flag ergonomics

- **What worked**: the `Y act` tripwire caught "share" in a read-only command label and required
  `--ack`.
- **Friction**: with two accounts in `target.yaml`, `Y act` blocks with
  `2 accounts in target.yaml: name the account` when `--account` is omitted, and it also requires
  `--stage N`. Showing `--stage N --account <id>` in the one-line example in `SKILL.md` prevents
  wasted first calls.

## 9. Spec-only rubric and validator edge cases (second round)

- **The spec-only gate counted a missing `clone/` scaffold.** In spec mode (the brief said not to
  build the clone), the blind judge counted the absence of `clone/` as a stage 7 gate failure.
  `rubric.yaml` (spec mode) and `templates/spec-judge-prompt.md` should exempt the scaffold when
  the brief forbids building a clone.
- **`Y check-secrets` flagged public support addresses inside quoted public posts.** A file of
  scraped public posts under `voice/sources/` quoted two company support email addresses, and the
  evidence gate failed on two `email` findings. Either ignore public scrapes for non-credential
  addresses, or have stage 2 defang addresses on ingest.
- **`Y ledger verify` did not cross-check row ids in planned `idealize.json` changes.** It only
  checked rows already marked `improved`, so a phantom row id in a `planned` change passed until
  the judge caught it (now caught by `Y idealize check`).
- **`Y check-secrets` flagged a CSS variable name as a token.** A JSON key `"token": "--radius-panel"`
  in `taste/measure/digest.json` tripped the `field-token` pattern. Values that start with `--`
  (CSS custom properties) should be ignored by the secret scanner.
