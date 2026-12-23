# Field notes

A run can expose a reproducible bug, a useful technique or a choice specific to one project.
Keep private evidence in the run. Record only the transferable observation here.

## How a new set of notes is folded in

Reproduce the failure or check it against independent examples. Fix a shared problem where
it starts (contract, script, check) and link the evidence that the fix worked. Save generic
notes as `docs/field-notes/<kind-of-run>-<date>.md` (no private product names); a
project-specific decision stays with that project. The tables below record what landed at the
time of each run.

## Brand pass on a fintech brand, 2026-12-09 ([notes](brand-pass-2026-12-09.md))

| # | Note | Contract | Script | Check | Status |
|---|---|---|---|---|---|
| 1 | Find the design credits first | [stage-1-team.md](../../references/stage-1-team.md) source 0 and the `Design credits` heading | `Y render` for studio and portfolio pages that are app shells | gate, team stage: a design credit or `Not found:` with searches | landed |
| 2 | Extract tokens from built CSS: `@font-face`, family and hex counts, the brand's own custom properties, light and dark pairs | [stage-3-taste.md](../../references/stage-3-taste.md) "Built CSS" row and the tokens rules; shape in [formats.md](../../references/formats.md) `css.json` | `Y css`; `Y measure` writes `styles.css` | gate, taste stage: `css.json` exists when `styles.css` does | landed |
| 3 | Render the SPA, do not just fetch it | [stage-1-team.md](../../references/stage-1-team.md) (rendering), [stage-3-taste.md](../../references/stage-3-taste.md) "Web page" row | `Y render`; `Y measure` writes `dom.html`, `copy.json`, `assets.json` | `digest.warnings` names a shell page that rendered empty | landed |
| 4 | Social pulls through the API with media expansions at full size; series templates as their own pattern | [stage-1-team.md](../../references/stage-1-team.md) source 8 and the `Series and templates` heading; [stage-2-voice.md](../../references/stage-2-voice.md) for user media; `raw/social/index.json` in [formats.md](../../references/formats.md) | None: the pull uses whatever API tool the host has | gate, team stage: the heading is present; promotion never copies `raw/social/` | contract |
| 5 | Font licensing decision tree | [layers.md](../../references/layers.md) "The licensing tree" and the slot fields `match`, `upgrade`; [stage-3-taste.md](../../references/stage-3-taste.md) fonts rule | `Y scaffold` writes the slot fields | `Y lint-layers --public` fails a commercial slot with no `ours`; the canvas labels a matched face "match" | landed |
| 6 | Generation steps need a key check, a fallback, and a log of which model made each asset | [stage-9-ours.md](../../references/stage-9-ours.md) "Generating our own assets"; [instruments.md](../../references/instruments.md) "Anything that needs a key"; `assets/prompts.json` in [formats.md](../../references/formats.md) | `Y detect` lists which key variables are set, by name only | `Y lint-layers` L3: a filled slot needs `made_by`, and a generated one needs its `prompts.json` entry | landed |
| 7 | Sample painted colours from hero imagery and label them inferred | [stage-3-taste.md](../../references/stage-3-taste.md) "Imagery" row; `how: inferred` in [formats.md](../../references/formats.md) | `Y sample` | gate, taste stage: accepts `inferred`; an inferred token needs an image as evidence | landed |
| 8 | Intent-quotes checklist: name, motif, what they react against, who the hero is, what they never say | [stage-1-team.md](../../references/stage-1-team.md) "The intent checklist" and the `Intent` heading; [stage-4-intent.md](../../references/stage-4-intent.md) starts from those five lines | None needed | gate, team stage: all five lines, each with a link or `Not found:` | landed |
| 9 | Simulated founder and design lead reviews | [Independent review](../../references/stage-8-parity.md#the-judge) | Exercise the behavior directly | Record the observed effect | retired the simulations |
| 10 | A contact sheet, and the taste in three lines at the top | [stage-3-taste.md](../../references/stage-3-taste.md) "The summary and the contact sheet"; shape in [formats.md](../../references/formats.md) | `Y sheet` | gate, taste stage: `summary.md` has three lines, `contact-sheet.png` exists | landed |

- **Note 4.** Media pulled from social stays in `raw/` and is never promoted or committed: it is
  other people's work, and often other people's faces.

## Electron desktop app, 2026-12-10 ([notes](electron-desktop-2026-12-10.md))

A real run on an Electron desktop app, on a copy of the skill whose scripts were still landing.

| # | Note | Contract | Script | Check | Status |
|---|---|---|---|---|---|
| 1 | cua-driver on a locked or covered screen: screenshots freeze while the accessibility tree moves; tokens go stale without a session; background clicks on a web select are refused | [instruments.md](../../references/instruments.md) cua-driver section: one session label, a virtual display with `agent_display` and `set_window_frame`, restore afterwards, `screen_locked` means stop; [stage-6-capture.md](../../references/stage-6-capture.md) "Before any desktop capture" | None: these are cua-driver calls, made through `Y act` | The action log shows the move and the restore | landed (contract). Parameter names checked against `cua-driver describe` on this Mac |
| 2 | `rea analyze-javascript-application` times out on one large minified file; the renderer is often unpacked beside the archive | [instruments.md](../../references/instruments.md) "Look before you analyse"; [stage-5-build.md](../../references/stage-5-build.md) Electron step 0 | `Y asar --list` and `--extract --only` | gate, build stage: REA used, or a reason | landed |
| 3 | `Y init --app` left `bundle_id: null`; references named commands that did not exist yet | [SKILL.md](../../SKILL.md) "When something is missing": do the step by hand to the format, and re-run the update | `Y init` reads `CFBundleIdentifier` (XML or binary plist) | test in `tests/cli.test.mjs` | landed |
| 4 | Hand-written `manifest.json` and `copy.json` did not match what `Y ledger import` reads | [formats.md](../../references/formats.md): the required fields per capture kind, "do not write the manifest by hand", and copy.json against catalog.json | `Y manifest add` registers captures made by other instruments | `Y ledger import` names the missing field | landed |
| 5 | Canvas pieces need their own focus and reduced-motion rules; a hand-built canvas lacked `canvas.js` | [stage-3-taste.md](../../references/stage-3-taste.md): rules go inside each piece's own style, and always start from `Y canvas init` | `Y canvas init` | `Y canvas check`, per piece | landed |
| 6a | Headless Chrome with a debugging port did not list a target in time | Not needed: `Y measure` and `Y drive` talk to Chrome over a pipe, with no port to wait on | `scripts/lib/cdp.mjs` | browser tests | already solved. `Y chrome start`, which does use a port for REA, waits for the target |
| 6b | The rubric assumed a built clone; this run stopped at the spec | [stage-7-spec.md](../../references/stage-7-spec.md) "If the run stops here: the spec review"; a `spec` block per dimension in `rubric/rubric.yaml`; [spec-judge-prompt.md](../../templates/spec-judge-prompt.md) | `Y rubric --mode spec` | gate: spec scores complete, judge from another family, `spec-review.md` present | landed |
| 7 | The usual judge was out of quota | [stage-4-intent.md](../../references/stage-4-intent.md), [stage-8-parity.md](../../references/stage-8-parity.md), [hosts.md](../hosts.md): any other family, in a fresh session that has seen nothing of the run | `scripts/lib/family.mjs` decides what counts as different | `Y intent merge`, `Y ledger set`, `Y rubric judge` refuse a same-family judge | landed |
| 8 | `Y act` needs `--stage` and, with two accounts, `--account`; the examples did not show it | [SKILL.md](../../SKILL.md) (Start safely), [safety.md](../../references/safety.md), every example in [instruments.md](../../references/instruments.md) | `Y act --stage` now takes any stage number or id (it rejected 8 and 9) | test in `tests/cli.test.mjs` | landed |

A second batch from the same run's spec review (item 9 of the notes):

| # | Note | Contract | Script | Check | Status |
|---|---|---|---|---|---|
| 9a | A run told not to build a clone had the missing scaffold counted against it | `clone.build: false` in `target.yaml` ([formats.md](../../references/formats.md), [stage-0-intake.md](../../references/stage-0-intake.md)); stage 7 skips the scaffold; [spec-judge-prompt.md](../../templates/spec-judge-prompt.md) says a missing clone is not a gap | `loadTarget` defaults `clone.build` to true | gate: no clone, scaffold or parity check when it is false; the rubric defaults to spec mode | contract landed |
| 9b | Public support addresses inside quoted posts tripped the secret check | [stage-2-voice.md](../../references/stage-2-voice.md): no addresses or numbers in a quote, public or not; raw scrapes live in `raw/voice/`, which never leaves the run | None: the scanner stays strict about addresses on purpose | `Y check-secrets`; `Y voice check` rejects an address in a quote | landed. Declined: allow-listing "public" addresses, because the scanner cannot tell a company's support address from a person's |
| 9c | A change in `idealize.json` named a ledger row that does not exist, and `Y ledger verify` did not notice | [stage-7-spec.md](../../references/stage-7-spec.md): `Y idealize check` | `Y idealize check` fails a row id that is not in the ledger | gate, spec stage | landed |
| 9d | The secret check flagged design tokens (`"token": "--radius-panel"`) and a rubric's `"author"` | None needed | `scripts/lib/secrets.mjs`: a value that is plainly a name (a CSS custom property, or lower-case words joined by dots or dashes) is never a secret, whatever its field is called; `author` is no longer matched by `auth`; scrub and scan now apply the same test | tests in `tests/secrets.test.mjs`, including that a real token under the same key is still caught | landed |

Found by the design lead while trying the merged tools on a real page, and treated the same way:

| # | Finding | Contract | Script | Check | Status |
|---|---|---|---|---|---|
| L1 | `Y drive` timed out on the first step of a real site: a client router's `replaceState` after load starts and stops "loading" with no load event | None needed | `scripts/commands/drive.mjs` waits for the frame to stop loading | regression test in `tests/drive.test.mjs` | landed |
| L2 | A trace of a stack watched the one element that does not move and recorded nothing, silently | [stage-6-capture.md](../../references/stage-6-capture.md): a trace watches one element | `Y drive` warns and marks the trace unchanged | gate, capture stage: a motion entry needs a duration | landed |
| L3 | A product named with an ordinary word ("Notes") forbade that word in every token, component and key | [formats.md](../../references/formats.md) `names_forbidden` in `target.yaml` | `forbiddenNames` uses the explicit list when present | test in `tests/cli.test.mjs` | landed |
| L4 | The update's local fast-forward could be killed after two seconds on a loaded machine, leaving a lock that blocks every later update | [cli.md](../../references/cli.md) update | only the fetch is held to 10 seconds | update tests | landed |
| L5 | Copy keys containing the product's name were renamed in the clone but not in the source, so the string check missed them | [formats.md](../../references/formats.md): a key never carries the product's name | manifest and scaffold apply the same rule | compare's string check | landed |
| L6 | An interrupted trace re-found its element every frame. On a stack that puts the newest toast first it switched to the new toast at the second click and reported a jump that never happened (0.50 on a real page; 0.10 once fixed) | [stage-6-capture.md](../../references/stage-6-capture.md): a trace watches one element | the trace keeps the node it first found | regression test in `tests/drive.test.mjs`, on a newest-first variant of the fixture | landed |
| L7 | The slop scan flagged a real, hand-made page twice: every bordered element counted as a box, and grey syntax colours in code samples counted as faint body text | [slop.md](../../references/slop.md): what `boxed-containers` and `grey-small-text` count | `scripts/lib/slop/`; two catalog entries | measured on three pages: 40 candidates on a generated fixture, 0 on a crafted one, 0 on the real page | landed |
| L8 | A full run of the test suite left hundreds of megabytes of temp folders behind; after a night of builders running it the leftovers were 26 GB and a builder hit a full disk | None needed | `tests/_helpers.mjs` removes every temp folder a test made when its process exits | measured: 627 folders before a full run, 628 after | landed |
| L9 | Following the stage 8 round as written failed the gate: nothing re-rendered `parity-ledger.md` after a sync | [ledger.md](../../references/ledger.md): the markdown is rewritten by every ledger write | `saveLedger` renders | test in `tests/ledger.test.mjs` | landed |
| L10 | A trace's start landed one frame late about half the time, so identical motion on source and clone could fail its curve check | None needed | `summariseTrace` compares a rounded time with rounded times | test in `tests/drive.test.mjs` | landed |
| L11 | The page ground was reported as `#fefefe`, a colour that is nowhere on the page: the average of a `#fcfcfc` ground and its white cards | [formats.md](../../references/formats.md) `ground_shares` | each group of near colours reports its most common exact colour | test in `tests/measure.test.mjs` | landed |
| L12 | A fresh stage report failed the gate with two lines per instrument (16 failures for one thing to do) | None needed | one failure naming the instruments left blank | test in `tests/status-report.test.mjs` | landed |

## Visual style forensics, 2026-12-10

The [76 observations](visual-style-forensics-2026-12-10.md) came from one illustration
project. Its figure sizes, staging, prompt workarounds and batch counts belong to that run.

The [current method](../../references/style-forensics.md) keeps the transferable checks.
Measure published work, test a new use in its actual layout, and have a fresh judge inspect
the candidate against the originals. The [rubric](../../templates/style-rubric.md) and
[review prompt](../../templates/style-judge-prompt.md) guide that comparison.
[Stage 3](../../references/stage-3-taste.md) and [stage 9](../../references/stage-9-ours.md)
identify which checks are manual.
