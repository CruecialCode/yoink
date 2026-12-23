# Layers: built 1:1, easy to make ours

A clone that is one tangle of screens has to be rewritten to be re-skinned. A clone in layers is
re-skinned by editing one file per layer. `Y scaffold` creates the layers; `Y lint-layers` keeps
them honest.

```
clone/
  yoink.clone.json     stack, layer paths, the run this came from
  tokens/              tokens.json (role-named) and the generated tokens.css
  components/          built only from tokens; one folder per component, every state
  copy/                catalog.json: every string, by key
  assets/              slots.json, ours/, reference/ (gitignored)
  behavior/            flows, data, and adapters/ in front of every backend
  screens/             compositions of components; no styling of their own beyond layout
  seams.md             where we will diverge, and the restraint the divergence must keep
```

## tokens/

`tokens.json` is copied from `taste/tokens.json`: colour, type, radius, space, border, shadow,
motion, sound. Names are roles (`color.ground`, `color.ink-soft`, `motion.enter`), never the
source's name, product words or their own token names. `Y tokens build` writes `tokens.css`
(`--color-ground`, `--motion-enter-duration`, `--motion-enter-easing`, `--type-body-size`).
Swapping this one file swaps the whole look.

## components/

Each component is built only from tokens, shows every state the source has (rest, hover, press,
focus, selected, disabled, loading, empty, error), and names the evidence it was built from in a
header comment (`// evidence: screens/shots/home.cta-hover.desktop.png, ledger el-cta`).

## copy/

`catalog.json` maps keys to strings: `{"hero.title": "…", "toast.default": "…"}`. Components and
screens read strings with `t('hero.title')`. The voice is rewritten in one place.

## assets/

`slots.json` lists every icon, font, image and sound the source uses:

```json
{"id": "font-display", "kind": "font", "role": "headlines", "source_url": "https://…/x.woff2",
 "reference": "reference/font-display.woff2", "license": "commercial",
 "match": {"name": "Instrument Serif", "license": "open:OFL-1.1", "note": "match: closest open face; narrower at display sizes"},
 "upgrade": "License the original from its foundry and place it in ours/",
 "ours": "ours/instrument-serif.woff2", "made_by": {"kind": "open", "ref": null}}
```

`license` is `open:<SPDX>`, `commercial`, `system` or `unknown`. `made_by.kind` says where `ours`
came from: `open` (an open-licence file), `licensed` (we hold a licence), `drawn` (made by hand or
in code) or `generated` (a model made it; `ref` is its key in `assets/prompts.json`).

**The licensing tree**, for fonts first and for every other asset the same way:

1. **Open licence** (OFL, Apache, MIT, CC0): use it, from its official source. `license:
   open:<SPDX>`.
2. **System face** (San Francisco, Segoe, Roboto on its platform): reference it by name; ship no
   file. `license: system`.
3. **Commercial** (a foundry face, a stock photo, a licensed icon set): never copy the file into
   anything we deliver. Record the file's URL as evidence, pick the closest free equivalent, write
   it in `match` and say "match" wherever it is shown, and note the licensed original as the
   `upgrade`.
4. **Unknown**: treat as commercial until someone finds the licence. `reference/` is gitignored and holds the
source's own files. Code asks for `asset('font-sans')` and gets `ours` when it is filled, else the
reference. A private, educational clone may run on the reference layer. Anything public must fill
every slot whose licence is not open with our own asset or an open-licence swap; `Y lint-layers
--public` fails otherwise.

## behavior/

Flows and data. Every backend sits behind an adapter with a small interface
(`behavior/adapters/<name>.js` and a default mock or local implementation), so the AI layer, the
API or the store can be swapped without touching a screen. Components never call `fetch`,
`WebSocket` or a vendor SDK directly.

## seams.md

Written in stage 7 from `target.yaml` `intent`, before any building.

```markdown
## Seams
| id | intent | layer | where | status |
|---|---|---|---|---|
| brand | our name and voice | copy, assets | copy/catalog.json, slots logo-* | planned |
| ai | swap the model provider | behavior | behavior/adapters/ai.js | planned |

## Restraint: what the divergence must keep
- Smallest text 13 px; no new size below it. 4 text sizes in total; add none.
- 1 accent colour, used on at most 1 element per screen.
- No pills, badges or borders the source does not have: 0 pill shapes, hairlines only on inputs.
- No sound the source does not make.

## Accepted breaches
- (none)
```

Each seam is marked in code with a comment tag, `YOINK-SEAM:<id>`, at the exact place the
divergence plugs in. The restraint rules are numeric and come from the taste rules and the source
digest's counts. `Y restraint` measures the clone against the source's counts and fails when the
clone is noisier; a breach the user accepts is written under `Accepted breaches` as
`- <metric>: <reason>`. The lesson behind this section:
after a faithful copy, every later complaint was about added noise (tiny text, pills, borders,
busy screens). The source's calm is part of what was cloned.

## The lint

`Y lint-layers <clone>` fails on:

| Rule | Fails when |
|---|---|
| L1 tokens only | A component or screen sets colour, font, type size, weight, line height, tracking, radius, shadow, transition, animation, gap, padding or margin with a literal instead of a token. `0`, `auto`, `inherit`, `currentColor`, `transparent`, `none` and percentages are fine |
| L2 copy | A user-facing string literal appears in a component or screen (text, `aria-label`, `placeholder`, `title`, `alt`) |
| L3 assets | Code references a file in `assets/reference/` or `assets/ours/` directly instead of a slot; or a slot has `ours` filled and no `made_by`; or `made_by.kind` is `generated` with no entry in `assets/prompts.json` |
| L4 seams | A `YOINK-SEAM:<id>` tag has no row in `seams.md`, or an applied seam has no tag |
| L5 names | A token, component or key is named after the source (its name, slug or host words) |
| L6 adapters | A component or screen calls `fetch`, `XMLHttpRequest`, `WebSocket` or `EventSource` |
| L7 catalogue | A key is used that the catalogue lacks |

A line may opt out with `yoink-allow: <reason>` in a comment; every use is counted and listed.

## Stacks

Match the source's stack unless there is a reason not to, and write the reason in `plan.md`.
`Y scaffold --stack web` is dependency-free HTML, CSS and ES modules served by `node serve.mjs`.
`--stack react` is React with Vite. For a native Mac clone, build with ZGX (Zeron's Rust host with
a hot-reloading Luau UI; docs at zgx.zeron.sh): keep the same layers, with tokens as a Luau table
generated from `tokens.json`, copy as a string table, and adapters as host functions. Never add
the product being cloned as a dependency: the clone reimplements it.

### Native hosts

Use `Y scaffold <dir> --stack zgx` for a Luau module kit. It needs a Rust host.
Keep source units in the recorded roles until the host point scale is known.
For an existing application, keep the study private. Mirror the actual reviewed
modules into their layers and verify their hashes against the build inputs
before each round. Remove the sample screen. A scaffold cannot prove an app runs.

For `zgx`, the lint checks common Luau presentation fields, display strings,
network calls and catalogue keys. It also checks direct asset paths and seam
tags in host files. Try a deliberate fault in a disposable module before trusting
a pass. Use the host compiler, library lint and native inspector for the rest.
Compare interactive outcomes separately from pixels when the platform changes.
