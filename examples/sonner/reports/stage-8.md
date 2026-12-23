# Stage 8: Parity and rubric, Sonner
Run: 2026-12-16T08:16:30Z. Depth: full. Yoink: 0.1.0 6099f71 2026-12-10.

## Found
- Built a from-scratch layered React clone (`runs/sonner/clone`) with zero dependency on the `sonner` npm package (only `react`, `react-dom`, `vite`, `@vitejs/plugin-react`), clean `Y lint-layers` (`0` errors across L1–L7), and clean `vite build`.
- Ran 5 machine-checked parity rounds against `http://127.0.0.1:4173`:
  - **Round 1:** `269/307` matched (`87.6%`, hard `62.9%`, 2 restraint breaches).
  - **Round 2:** `290/307` matched (`94.5%`, hard `82.5%`, `0` restraint breaches; `127/127` copy, `83/83` tokens, `22/22` probes, `2/2` screens).
  - **Round 3:** `297/307` matched (`96.7%`, hard `89.7%`). Blind judge (`claude-fable-5-2`) verified 5 of 6 judged rows (`int-hover-gap-bridge`, `int-tab-hidden-pause`, `sound-none`, `int-observer-store`, `int-pointer-capture-drag`), refused `int-hero-sheen` (8 vs 16 gradient stops), reopened 4 shots (`headless` phone 358px vs 356px, plus 3 desktop position shots where the `top-center` toast had blocked the button clicks), and added 11 concrete behavioral/visual rows (`318` rows total).
  - **Round 4:** Fixed all 20 open rows from Round 3 and re-captured both live `https://sonner.emilkowal.ski` and `http://127.0.0.1:4173` consistently on 2026-12-16 (`301/301` machine-checked items passing). Blind judge (`claude-fable-5-2`) matched **all 12 open rows** (`318/324 = 98.1%`, `30/30` protected, 6/7 rubric dimensions passing — Human Signal 9/9, Slop 10/8, Complaints 10/8, Loved 9/8, Restraint 9/8, Evidence 8/8; Fidelity 8/9), and added 6 new rows (2 P1s: `motion-position-switch-live-toast`, `motion-copy-icon-swap`; 4 P2s: `state-selection-highlight-banner`, `state-toast-height-subpixel`, `el-code-token-spans`, `el-footer-avatar-asset`).
  - **Round 5:** Fixed both P1 rows and 3 of the 4 P2 items without touching the Dec 16 source captures:
    - **`motion-position-switch-live-toast` (P1):** Added `key={position}` to `<ol>` in `clone/components/toast/toastHost.jsx` and removed `transition: transform` from `[data-toast-list]` in `clone/components/toast/toastHost.css` so changing position while a toast is open unmounts the old list cleanly (old toast starts unmounted at `opacity: 0` and exits unseen, new toast enters at final `x` with zero ghost toast and zero sideways slide).
    - **`motion-copy-icon-swap` (P1):** Implemented `AnimatedCopyIcon` (`150ms ease-out` exit `opacity 1→0, scale 1→0.5`, then `150ms ease-out` enter `opacity 0→1, scale 0.5→1`, reversed at `2000ms`, instant under `prefers-reduced-motion: reduce`, zero rest-state transition/animation) across all 6 copy buttons (`InstallBar` + 5 `CodeBlock`s) in `clone/components/code-block/codeBlock.jsx` & `codeBlock.css`.
    - **`state-selection-highlight-banner` (P2):** Moved `<ToastHost />` inside `.homepage-wrapper` (`clone/screens/home.jsx`) and scoped `::selection` to `.homepage-wrapper ::selection` (`clone/screens/home.css`, removed global rule from `clone/src/base.css`) so page, code, and toast text highlight `#dbdbdb` while banner text highlights system blue.
    - **`state-toast-height-subpixel` (P2):** Switched `[data-description]` to unitless `line-height: 1.4` (`clone/components/toast/toastHost.css`) so two-line toasts measure `73.6875px` (`73.688px`) instead of `73.703px`.
    - **`el-footer-avatar-asset` (`loading="lazy"`):** Added `loading="lazy"` on the footer avatar `<img>` in `clone/components/footer/footer.jsx` (bringing `home.full.desktop` and `home.full.phone` down to `0.01%` pixel diff).
    - Left `el-code-token-spans` (P2, 0.03px sub-pixel glyph antialiasing) untouched to avoid risking any regression in the 60 matched stills or 129 matched copy strings.
    - **Machine comparison (`parity/round-5/report.md`):** **`300` passed, `1` failed, `0` missing** — `60/60` screenshots (`<= 1%`, including `home.install-copied.desktop` at `0%` and `home.full.{desktop,phone}` at `0.01%`), `8/8` motion traces, `21/21` probes, `83/83` tokens, `128/129` strings. The sole string diff (`home.3-days-left-to-enroll`) occurred only because both live `https://sonner.emilkowal.ski` and our clone compute the banner countdown from `new Date("2026-12-18T23:59:59-08:00")`, which legitimately rolled over from `"3 days left"` (captured on source at `07:20 UTC`) to `"2 days left"` (captured on clone at `08:10 UTC`) at midnight PST (`2026-12-16T08:00:00Z`); both live sites currently display `", 2 days left to enroll!"` identically.
    - **Ledger (`parity/score.json`):** `317/324` matched (`97.8%`, hard `106/112 = 94.6%`, `30/30` protected, `32/32` P0, `280/283` P1, `0` improved, `0` diverged).
- `Y restraint --fresh --clone-url http://127.0.0.1:4173`: `within budget` — exact 8-for-8 match (`min_text_px 13/13`, `text_sizes 5/5`, `text_styles 17/17`, `colors 10/10`, `bordered 36/36`, `pills 0/0`, `shadows 3/3`, `animations 5/5`).
- `Y slop scan --side clone`: `1` candidate (`interaction-celebratory-toast`), `weighted 1`, `0` skipped, `3` judge-only (matches source).

## Measured, read from code, by eye
- **Measured:** All 60 screenshots (`60/60` <= 1% pixel diff, `home.install-copied.desktop` 0%, `home.full.{desktop,phone}` 0.01%), 8 motion traces (`8/8` pass timing & curve), 21 probes (`21/21` 0 diffs), 128/129 strings (only `home.3-days-left-to-enroll` rolled over at midnight PST on both live source and clone), 83 tokens (`83/83`), fresh `Y restraint` (`8/8` exact), and clone `Y slop scan` (`weighted 1`).
- **Read from code:** Layer compliance (`Y lint-layers`: `0` errors), zero `sonner` dependency (`package.json`), clean `vite build`, and `Y ledger verify` (`324 rows`, `0` errors).
- **By eye:** Inspected Fable's Round 4 probe outputs (`posswitch.source.desktop.json`, `posswitch.clone.desktop.json`, `explore2.copyanim.json`, `structure.diff.desktop.json`).

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Static bundle/page analysis was completed in Stage 5; Stage 8 compares live clone behavior and visuals via Chrome and `Y` tools |
| cua-driver | no | All source and clone captures and interactions ran via `Y drive` over Chrome CDP |
| chrome | yes | Drove all 5 scenarios on both live source and clone (`Y drive`), measured fresh clone restraint (`Y restraint`), and ran clone slop scan |
| ffmpeg | no | No video capture needed; all motion verified via CDP rAF traces |
| ffprobe | no | No audio/video media files on target or clone |
| node | yes | Ran Vite dev/build server, `Y` CLI (`drive`, `motion`, `manifest`, `compare`, `ledger import/sync/render/verify/score`, `idealize render`, `lint-layers`, `restraint`, `slop scan`, `check`) |
| python3 | no | All comparison and checks ran via Node-based `Y` scripts |
| gh | no | No GitHub queries needed during clone parity loop |

## Unknowns
- 6 Round 4 judge-added rows (`motion-position-switch-live-toast`, `motion-copy-icon-swap`, `state-selection-highlight-banner`, `state-toast-height-subpixel`, `el-code-token-spans`, `el-footer-avatar-asset`), the live midnight-PST countdown rollover string (`copy-home-3-days-left-to-enroll`), and the Round 5 rubric re-score await the fresh blind parity judge (`parity/round-5/judge.md`, `parity/round-5/personas.md`, `rubric/scores.json`).

## Next
- Stop and hand off `NEEDS PARITY JUDGE` for Round 5 with the clone running at `http://127.0.0.1:4173`.
- Once the Round 5 blind judge finishes and passes the bar, promote `runs/sonner` to `examples/sonner`, run `Y check` on both promoted folders, commit, and deliver the final report.
