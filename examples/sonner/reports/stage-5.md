# Stage 5: How it is built, Sonner
Run: 2026-12-10T09:27:09Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Cloned `https://github.com/emilkowalski/sonner` (v2.0.8, MIT) into `raw/src/sonner` and inspected `package.json`, `src/index.tsx`, `src/state.ts`, `src/hooks.tsx`, `src/assets.tsx`, and `src/styles.css`.
- Ran REA `analyze-web-bundle` (`raw/rea/bundle.json`, `ev_66c54b74bda6a459ce2efb8c41ef65073bf99300a45cdf0c31f3300e65001dbe`) and `inspect-web-page` (`raw/rea/page.json`, `ev_5d09158add5ab40c3d07c72da83940a3920d3e5b6e246419c01ccd47d527349b`) against `https://sonner.emilkowal.ski` via `Y chrome start`/`stop`.
- Confirmed the deployed site is a Next.js App Router + React application hosted on Vercel (`Tailwind v3.4.14` + CSS Modules + `prism-react-renderer` + `framer-motion` + `copy-to-clipboard` + `@vercel/analytics`), shipping Sonner v2.0.x (`VIEWPORT_OFFSET = 24px`, `MOBILE_VIEWPORT_OFFSET = 16px`, `TOAST_LIFETIME = 4000`, `TOAST_WIDTH = 356`, `GAP = 14`, `SWIPE_THRESHOLD = 45`, `velocity > 0.11`, damping `1 / (1.5 + |delta|/20)`, multi-direction `swipeDirections`).
- Updated `space.edge` in `taste/tokens.json` from `32px` to `24px` (v2.0.x deployed value) and rebuilt `taste/canvas/index.html`.
- Settled all 9 Stage 1 claims in `claims.json`: **7 verified** (`c-02`, `c-03`, `c-04`, `c-05`, `c-06`, `c-08`, `c-09`), **2 partly** (`c-01` — swipe-out, promise icons, and spinner use `@keyframes`; `c-07` — expanded/stacked offsets use px + `scale()`, horizontal swipe uses `translateX()`, and `height`/`opacity`/`box-shadow` also transition).
- Static site with zero backend API endpoints (`api/endpoints.json`: `endpoints: []`, built via `Y api build`; will be refreshed after Stage 6 network logging).
- Stage 4 feedback from code inspection: reading `src/index.tsx` and `app/page` confirmed our Stage 4 soul rulings (`costly` evidence for pointer capture, damping `1/(1.5+|d|/20)`, 12-bar radial spinner, and bespoke monochrome Prism theme).

## Measured, read from code, by eye
- **Measured** (`raw/rea/page.json`, `taste/measure/digest.json`): empty initial browser storage (`usage_bytes: 0`, `local_storage_keys: []`), zero console errors, load perf (`ttfb 129 ms`, `fcp 392 ms`, `lcp 392 ms`, `23` requests, `393 KB` transfer).
- **Read from code** (`raw/src/sonner/src/*`, `raw/rea/bundle.json`, downloaded Next.js chunks `app_page`, `app_layout`, `375`): every toast constant, Observer state machine, swipe/damping math, hotkey (`Alt+T` / `Escape`), and exact demo button triggers (including `Custom` `duration: 1000000`, `Promise` `2000ms` delay, `Position` dismissing active toasts, and `Other` toggling `closeButton` on both `Close Button` and `Headless`).
- **By eye**: none in Stage 5.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | yes | Ran `rea analyze-web-bundle --fetch-source-maps` (`raw/rea/bundle.json`, `ev_66c54b...`) for vendor fingerprints, chunks, routes, endpoints, and source maps, and `rea inspect-web-page` (`raw/rea/page.json`, `ev_5d0915...`) for storage keys and console state |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | yes | Started via `Y chrome start https://sonner.emilkowal.ski` for REA to attach over CDP, then stopped via `Y chrome stop` |
| ffmpeg | no | No video or frame extraction in Stage 5 |
| ffprobe | no | Paired with ffmpeg; not needed in Stage 5 |
| node | yes | Ran `Y chrome start/stop`, `Y api build`, `Y canvas build`, `Y report 5`, and `Y check --stage 5` |
| python3 | yes | Parsed REA JSON outputs, fetched homepage Next.js chunks, and verified minified constants |
| gh | no | Used `git clone --depth 1` directly into `raw/src/sonner` |

## Unknowns
- REA `analyze-web-bundle` hit its 30s per-script deadline on chunk `7f2298ca-843cbc5c6b19937d.js` (`scr_42f4dd5c`), leaving static analysis of that single chunk unavailable.
- Source maps are not publicly served (`obs.source_maps.items: []`), and the `website/` directory is not in the public `emilkowalski/sonner` `main` branch, so the exact foundry license of the local `Mono` woff2 remains `unknown`.
- Runtime execution of every toast type, position, swipe, expand, hover, timer, and interruption will be dynamically captured and verified in Stage 6.

## Next
- Pass `Y check --stage 5`, then enter Stage 6 (`screens/`): write `screens/inventory.json`, author reusable `Y drive` scenarios covering the homepage and every toast behavior/motion/interruption at desktop and phone widths, build `screens/manifest.json` + `screens/flows.md`, and refresh `api/endpoints.json`.
