# Stage 7: Clone spec, build plan, idealization plan, Sonner
Run: 2026-12-10T10:09:19Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Populated `parity-ledger.json` (**307 total rows**, verified via `Y ledger verify`):
  - Imported from Stage 6/3: `2` screens, `59` states, `8` motion traces, `22` data/interaction probes, `127` copy strings, `83` tokens (`301` rows).
  - Hand-authored `6` behavior/sound rows (`sound-none`, `int-tab-hidden-pause`, `int-observer-store`, `int-hover-gap-bridge`, `int-pointer-capture-drag`, `int-hero-sheen`) so every soul decision and invisible runtime detail is tested.
  - Marked **30 protected rows** covering all **8 soul decisions** in `intent/soul.md`, and synced `intent/soul.md`'s `Protect:` lines via `Y intent soul`.
- Set dispositions for all 10 items in `voice/voice.json` (`2` loved -> `protect` with `maps_to.rows`; `8` complaints -> `3 keep`, `5 out-of-scope`, `0 fix`) and passed `Y voice check --dispositions`.
- Authored an empty idealization plan in `idealize.json` (`0` changes, `0%` of `15%` budget) and rendered `idealize.md` via `Y idealize render` (passed `Y idealize check`): Stage 4 confirmed zero slop items and all Stage 2 complaints are either already fixed in live v2.0.x, core soul choices, or outside the scope of this single-page demo.
- Authored `plan.md` (React + Vite stack, zero `sonner` dependency, layered build order, risks, and explicit Out of Scope section excluding documentation pages) and `seams.md` (`intent: []`, numeric restraint rules from `taste/rules.md` and `digest.json#counts`).
- Scaffolded the layered React clone via `Y scaffold runs/sonner/clone --stack react` (`25` files seeded from `tokens.json`, `screens/copy.json`, `assets.json`, `flows.md`, and `seams.md`), updated `target.yaml` (`stack: react`, `url: http://127.0.0.1:4173`, `start: npm run dev`), and verified `Y lint-layers runs/sonner/clone` passes cleanly.

## Measured, read from code, by eye
- **Measured**: all 301 imported ledger rows trace directly to Stage 3 digests/tokens and Stage 6 screenshots, fitted motion traces, probes, and copy extracts.
- **Read from code**: the 6 hand-authored behavior/sound rows cite `raw/src/sonner/src/*`, `taste/measure/assets.json`, and `taste/measure/styles.css`.
- **By eye**: none in Stage 7.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 7 turns earlier measurements and REA findings into the ledger, plans, and scaffold |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | yes | Used during `Y check --stage 7` full gate verification of `taste/canvas/index.html` |
| ffmpeg | no | No video extraction in Stage 7 |
| ffprobe | no | Paired with ffmpeg; not needed in Stage 7 |
| node | yes | Ran `Y ledger import/add/protect/verify`, `Y intent soul`, `Y voice render/check`, `Y idealize check/render`, `Y scaffold`, `Y lint-layers`, `Y report 7`, and `Y check --stage 7` |
| python3 | yes | Updated `voice/voice.json` dispositions and audited `screens/copy.json` keys |
| gh | no | Not needed in Stage 7 |

## Unknowns
- Exact pixel diff margins when running the built React clone against the 61 source screenshots (especially around `Inter` / `Mono` font metrics and the dynamic top banner countdown) will be measured in Stage 8 Round 1.

## Next
- Pass `Y check --stage 7`, install dependencies inside `runs/sonner/clone`, build the layered React clone (reimplementing the entire toast engine and homepage without depending on `sonner`), run the Stage 8 parity loop (`Y drive --side clone`, `Y manifest --side clone`, `Y lint-layers`, `Y compare`, `Y ledger sync`, `Y slop scan --side clone`, `Y restraint`) until machine checks settle, then leave the clone running and stop at `NEEDS PARITY JUDGE`.
