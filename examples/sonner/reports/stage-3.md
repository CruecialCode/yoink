# Stage 3: Taste, measured, Sonner
Run: 2026-12-10T09:16:59Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Measured `https://sonner.emilkowal.ski/` in light and dark schemes (`Y measure` and `Y measure --dark`): the homepage is light-only (`dark: the palette does not change`), although loaded Nextra/Sonner CSS contains 23 light/dark custom property pairs for docs and themed `<Toaster />`.
- Core visual restraint (`taste/measure/digest.json`): 220 elements, 124 text nodes, 234 words, 17 text styles across 5 sizes (`48px`, `17px`, `16px`, `14px`, `13px`; minimum `13px`), 10 rendered colours, 98.1% `#ffffff` ground share, 0 pills, 3 shadows, 5 transitions, 0 active keyframes on load, and 4 SVGs (no stock icon library).
- Built CSS (`taste/measure/css.json` and `taste/measure/styles.css`): 4 stylesheets (Tailwind v3.4.14 utility sheet, inline Next/Sonner sheets, homepage CSS module). Revealed the exact toast rules (`400ms ease` enter/stack/height/opacity transitions, `200ms ease-out` swipe-out exit, `500ms` collapsed back-toast exit, `1200ms linear` 12-bar spinner, `300ms ease` promise icon fade, `100ms` close-button fade, `border-radius: 8px`, `padding: 16px`, `gap: 6px`, `0 4px 12px rgba(0,0,0,.1)` shadow) and micro-details such as the 16-stop eased `:after` hover sheen on the secondary GitHub button (`linear-gradient(156deg, #fff, #f0f0f0)` + rising `#e8e8e8` fade in `200ms`).
- Fonts: `Inter` (variable 100–900 woff2, SIL OFL-1.1) and `Mono` (local woff2 `8be09eaeca21f2bf-s.p.woff2`, licence unverified—recorded with JetBrains Mono OFL-1.1 as public swap).
- Sound and haptics: **No sound** — zero audio files in `assets.json` and no audio cues.
- Performance and feel (`meta.perf`): TTFB `129 ms`, FCP `392 ms`, LCP `392 ms`, load `353 ms`, 23 requests, `393 KB` transfer (`261 KB` scripts), interruptible CSS transitions, zero layout shift after load.
- Authored `taste/tokens.json` (role-named tokens across color, font, type, radius, space, border, shadow, motion, empty sound), `taste/rules.md` (8 numeric rules + `Feels`, `Swaps`, `Avoid`), `taste/canvas/index.html` (generated palette/fonts/type-scale plus authored `stack-signature`, `hero-actions`, `demo-buttons`, `stack-motion`, and `settings-application`), `taste/summary.md`, and `taste/contact-sheet.png`.
- Review status: the taste reading (`rules.md`, `summary.md`, `canvas/index.html`) is **unreviewed** by a human in this autonomous run.

## Measured, read from code, by eye
- **Measured** (`Y measure`, `Y measure --dark`, `hover/index.json`): all computed colours, ground shares, font families/sizes/weights/line-heights, border widths/colours, radii, spacing histogram, container max-widths (`672px`/`692px`), button transitions/hover/focus diffs, SVG counts, and load timings (`ttfb 129 ms`, `fcp 392 ms`, `lcp 392 ms`).
- **Read from code** (`taste/measure/styles.css` via `Y css`): toast component CSS rules (`[data-sonner-toast]`, richColors HSL tokens, swipe-out keyframes, loading spinner keyframes, `.hero_button__qYlMs:after` gradient sheen, `.hero_toastWrapper__oeweV` mask-image).
- **By eye**: inspected all 7 measure screenshots (`desktop-01..03`, `desktop-full`, `phone-01..03`), hover captures, canvas piece captures, and `taste/contact-sheet.png` to confirm visual alignment and hierarchy.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 3 measures rendered taste and loaded CSS via Chrome; REA web bundle analysis runs in Stage 5 |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | yes | Used via `Y measure`, `Y measure --dark`, `Y canvas check`, and `Y sheet` to capture computed styles, screenshots, hover/focus pairs, and canvas verification |
| ffmpeg | no | No video recording in Stage 3; toast motion timing was read directly from loaded CSS and will be traced via `Y drive` in Stage 6 |
| ffprobe | no | Paired with ffmpeg; not needed in Stage 3 |
| node | yes | Ran `Y measure`, `Y css`, `Y tokens draft`, `Y canvas init`, `Y canvas check`, `Y sheet`, `Y report 3`, and `Y check --stage 3` |
| python3 | yes | Split loaded stylesheets in `taste/measure/styles.css` and inspected font headers |
| gh | no | Not needed in Stage 3 (loaded CSS and DOM came directly from the live site) |

## Unknowns
- Exact typeface identity and license of the custom `Mono` woff2 (`8be09eaeca21f2bf-s.p.woff2`) loaded via `next/font/local` (will inspect the public website source in Stage 5 to determine whether it is open or commercial).
- Computed hover/focus styles and live runtime transitions of rendered toasts (default, expanded, swiped, promise, rich colors, close button, headless) — `Y measure` captures the resting homepage before clicking any toast triggers; live toast states will be captured and traced in Stage 6.

## Next
- Pass `Y check --stage 3`, then enter Stage 4 (`intent/`): run `Y slop scan`, `Y intent draft`, rule on every item with evidence, generate `intent/judge-questions.json`, and pause for the blind intent judge.
