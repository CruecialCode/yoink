# Stage 6: Capture every screen and state, Sonner
Run: 2026-12-10T10:04:46Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Authored `screens/inventory.json` (54 total rows: **48 captured**, **6 n/a** with reasons, **0 blocked**, **0 planned**) and 5 reusable `Y drive` scenarios (`home.json`, `toast-types.json`, `toast-positions.json`, `toast-stack-motion.json`, `toast-swipe.json`) with per-side `@alias` selectors so the exact same files drive the clone in Stage 8.
- Captured across both desktop (`1440x900@1x`) and phone (`390x844@2x`): **61 screenshots**, **8 motion traces** (all fitted via `Y motion --write`), **22 runtime probes**, and **127 distinct copy strings** in `screens/manifest.json` and `screens/copy.json`.
- Key measured motion & interaction results:
  - Enter (`toast-enter.desktop` & `.phone`): `400ms ease` (fit error `0.0014`, `0.0002`, declared deviation `0`).
  - Interrupted enter (`toast-enter-interrupt-early` at `150ms` / `0.3` and `toast-enter-interrupt-late` at `301ms` / `0.7`): `400ms ease`, smooth mid-flight retargeting (`jump: 0.095`).
  - Hover expand & collapse (`toast-expand`, `toast-collapse`): `400ms ease` (fit errors `0.0011`, `0.0012`).
  - Swipe-out exit (`toast-swipe-out.desktop` & `.phone`): `200ms ease-out` CSSAnimation `swipe-out-down`.
  - 4-toast stack (`toast-stack-metrics` desktop & phone): 4 in DOM, 3 visible, 1 hidden (`data-visible="false"`); heights `74px / 70px / 66px`, transforms `matrix(1,0,0,1,0,0)`, `matrix(0.95,0,0,0.95,0,-14)`, `matrix(0.9,0,0,0.9,0,-28)`.
  - Timer pause & resume (`toast-timer-pause`, `toast-timer-resumed`): stays alive at `5000ms` while hovered (`aliveWhileHoveredAt5s: true`) and auto-dismisses after unhover (`dismissedAfterResume: true`).
  - Swipe behaviors (`swipe-down-dismissed`, `swipe-right-dismissed`, `swipe-flick-dismissed`, `swipe-cancel-kept`, `toast-swipe-behaviors`): `55px` down dismisses (`0`), `100px` right dismisses (`0`), fast `36px/40ms` flick (`> 0.11 px/ms`) dismisses (`0`), slow `16px/500ms` drag snaps back (`1`), and upward `-60px` drag rubber-bands to `-13.3px`.
  - Keyboard (`toast-hotkey`, `toast-hotkey-escape`): `Alt+T` expands all toasts (`true`), `Escape` collapses (`true`).
  - Dismiss controls: `Undo` action (`0`), close button (`0`), headless close (`0`), and banner Close (`bannerVisible: false, stored: true`).
- Refreshed `api/endpoints.json` via `Y api build` from `raw/net/*.jsonl` (`345` requests across `5` logs; only `GET /getting-started` Next.js `<Link>` prefetch appeared, confirming zero application API endpoints).
- Verified `actions.jsonl`: all actions are `class: read`, `decision: allowed`, `0` mutations.
- Updated `voice/voice.json` `maps_to.screens` and wrote `screens/flows.md`.

## Measured, read from code, by eye
- **Measured** (`Y drive`, `Y motion --write`, `Y manifest`): all 61 screenshots, 8 exact CSS animation/transition traces with fitted curves and interrupt jumps, 22 DOM/computed-style probes, and 127 strings.
- **Read from code**: verified `toast.custom` / `window.getSelection()` guard (`src/index.tsx:374`) explained why desktop mouse drags over toast text were ignored until `pointer: "touch"` was used on swipe drags.
- **By eye**: spot-checked `toast.stack-collapsed.desktop.png`, `toast.stack-expanded.desktop.png`, `toast.rich-success.desktop.png`, and `toast.headless.desktop.png` to confirm crisp toast layout, shadows, rich colours, and headless card rendering.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 6 captures runtime screens, traces, and probes via `Y drive`; REA static analysis completed in Stage 5 |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | yes | Used via `Y drive` across 5 scenarios at desktop (`1440x900@1x`) and phone (`390x844@2x`) viewports |
| ffmpeg | no | All Sonner animations are CSS transitions/animations captured directly at exact frame precision via `Y drive` `trace` + `Y motion --write` |
| ffprobe | no | Paired with ffmpeg; not needed because CSS traces captured exact timing |
| node | yes | Ran `Y drive`, `Y motion --write`, `Y api build`, `Y manifest`, `Y voice map`, `Y report 6`, and `Y check --stage 6` |
| python3 | yes | Inspected probe/trace JSON outputs and updated `screens/inventory.json` values and `voice/voice.json` screen mappings |
| gh | no | Not needed in Stage 6 |

## Unknowns
- Tab-hidden timer pause (`document.hidden` / `visibilitychange`) was verified from source code in Stage 5 (`src/hooks.tsx`) rather than simulated via background tab switching in headless Chrome; it will be implemented faithfully and verified by code/unit behavior in the clone.
- Documentation pages (`/getting-started`, `/toaster`, `/toast`, `/styling`) were intentionally excluded as out of scope (`docs.pages: n/a`).

## Next
- Pass `Y check --stage 6`, then proceed to Stage 7 (`parity-ledger.json`, `idealize.json`/`idealize.md`, `plan.md`, `seams.md`, `voice/voice.json` dispositions, and layered clone scaffold).
