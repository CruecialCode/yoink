# Stage 1: The team's own words, Sonner
Run: 2026-12-10T09:09:12Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Sonner was solo-designed and engineered by Emil Kowalski; no external agency or design studio was involved. The API was inspired by Timo Lins's `react-hot-toast`.
- Primary sources read in full: Emil Kowalski's essays [*Building a toast component*](https://emilkowal.ski/ui/building-a-toast-component), [*Great Animations*](https://emilkowal.ski/ui/great-animations), [*You Don't Need Animations*](https://emilkowal.ski/ui/you-dont-need-animations), and [*CSS Transforms*](https://emilkowal.ski/ui/css-transforms), plus the `emilkowalski/sonner` README, release notes (v2.0.0–v2.0.8), Show HN submission (`item?id=34923625`), and maintainer comments on PR #708, Issue #690, and PR #644.
- Key intent findings recorded in `team.md`:
  - **Name:** French *sonner* ("to ring / to sound"), chosen over generic functional names (`react-toast`, `react-snackbar`) for elegance despite sacrificing literal discoverability.
  - **Motif:** A physical stacked notification deck that scales down for depth (`0.05 * index`), fans out on hover, and swipes away along the same axis it entered from.
  - **Against:** Generic functional naming, non-interruptible CSS keyframes, React Context boilerplate, and exposing animation-timing customization knobs.
  - **Never:** Refused PR #708 (`transitionDuration` prop) to keep Sonner opinionated; removed hover lift in PR #644 because it caused hover state bugs.
- Logged 9 concrete, checkable claims (`c-01` through `c-09`) in `claims.json` to verify in Stage 5.

## Measured, read from code, by eye
- Nothing measured from the live product or library source code yet (Stage 1 strictly avoids touching the product).
- All 9 quotes in `team.md` and `claims.json` were copied verbatim from fetched primary essays and `gh` API responses saved/inspected during this stage.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 1 does not touch the live site or inspect shipped bundles (reserved for Stage 5) |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | no | Stage 1 does not load the product; Emil's essays rendered server-side HTML cleanly via curl |
| ffmpeg | no | No video or motion capture in Stage 1 |
| ffprobe | no | No video or motion capture in Stage 1 |
| node | yes | Ran `Y report 1` and `Y check --stage 1` |
| python3 | yes | Stripped HTML tags from fetched `emilkowal.ski` essays and parsed HN Algolia JSON |
| gh | yes | Inspected `emilkowalski/sonner` repo metadata, README, releases, PR #558/#644/#708, Issue #690, and recent maintainer comments |

## Unknowns
- Emil Kowalski's X/Twitter announcement thread and media could not be pulled via the X API because `X_BEARER_TOKEN` and `TWITTER_BEARER_TOKEN` are unset.
- Whether the live demo site (`https://sonner.emilkowal.ski`) runs the latest v2.0.8 or an earlier version (including whether claim `c-07` about `translateY(%)` and `c-09` about lift removal hold on the deployed site) will be checked in Stage 5.

## Next
- Pass `Y check --stage 1`, then proceed to Stage 2 (`voice/`) to collect and rank what users love and complain about on GitHub issues/discussions, Hacker News, and X/web reviews.
