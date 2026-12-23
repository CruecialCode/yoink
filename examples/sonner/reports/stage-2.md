# Stage 2: Voice of users, Sonner
Run: 2026-12-10T09:12:49Z. Depth: full. Yoink: 0.1.0 2613c8d 2026-12-10.

## Found
- Collected and ranked 10 user-voice items (2 loved, 8 complaints) with 3–5 verbatim quotes each from distinct users across `emilkowalski/sonner` GitHub issues, `shadcn-ui/ui` GitHub issues, and Hacker News (`hn.algolia.com`, including the 119-point discussion on *Building a Toast Component*, `#46135145`), spanning `2023-02-23` to `2026-12-07`, plus 3 thin signals.
- Top loved signals (to protect in Stage 4 / Stage 7):
  1. **Beautiful, clean defaults and seamless out-of-the-box feel** (`count=7, intensity=3, score=21`).
  2. **Simple imperative API and `toast.promise` ergonomics** (`count=4, intensity=3, score=12`).
- Top complaints (ranked by `count × intensity`):
  1. **Strict CSP incompatibility due to inline styles** (`score=66`, highest-reacted issue `#449`).
  2. **Vertical-only swipe-to-dismiss discoverability vs horizontal swipe** (`score=42`, `#274`/`#460`/`#141`; historically major, later addressed in v2 via `#544`).
  3. **`toast.promise` per-state configuration and `.unwrap()` ergonomics** (`score=34`, `#464`/`#339`).
  4. **Close button placement (top-left), hover-only discoverability, and dark/unstyled styling** (`score=24`, `#747`/`#224`/`#412`/`#433`).
  5. **Accessibility gaps: screen reader announcements, ARIA labels, and reduced-motion glitches** (`score=18`, `#306`/`#617`/HN `#46184146`/`#46183323`).
  6. **Toasts rendered above modal dialogs cannot be clicked or swiped** (`score=18`, `#667`).
  7. **Hardcoded `600px` mobile breakpoint and mobile offset viewport overflow** (`score=14`, `#376`/`#789`).
  8. **Dynamic and custom toast height changes break stacking and clipping** (`score=8`, `#748`/`#719`).
- Note on counting: `count` reflects distinct GitHub reactions/commenters or distinct HN/GitHub authors observed in the queried issues and threads; raw API dumps are stored under `raw/voice/`.

## Measured, read from code, by eye
- Nothing measured from the live site yet (Stage 2 stays off the product).
- Every quote in `voice/voice.json`, `voice/loved.md`, and `voice/complaints.md` is verbatim under 40 words, opened and verified from `gh` / `hn.algolia.com` responses in `raw/voice/`, with no handles, names, emails, or phone numbers.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 2 does not inspect the live site or shipped bundle (reserved for Stage 5) |
| cua-driver | no | Web target, logged out; nothing to drive natively |
| chrome | no | Stage 2 stays off the live product; GitHub and HN APIs supplied raw text directly |
| ffmpeg | no | No video or motion capture in Stage 2 |
| ffprobe | no | No video or motion capture in Stage 2 |
| node | yes | Ran `Y voice render`, `Y voice check`, `Y report 2`, and `Y check --stage 2` |
| python3 | yes | Parsed raw `gh` and HN Algolia JSON dumps in `raw/voice/` |
| gh | yes | Queried `emilkowalski/sonner` (top-reacted, most-commented, open, keyword searches) and `shadcn-ui/ui` issues/PRs |

## Unknowns
- X/Twitter replies and quote-posts were not queried via API because `X_BEARER_TOKEN` and `TWITTER_BEARER_TOKEN` are unset.
- Reddit `search.json` returned an empty/non-JSON response (likely blocked for automated clients without OAuth), so Reddit posts were not opened or quoted.
- `emilkowalski/sonner` has GitHub Discussions disabled (`has_discussions: false`).

## Next
- Pass `Y check --stage 2`, then move to Stage 3 (`taste/`) to measure `https://sonner.emilkowal.ski` with `Y measure`, `Y css`, `Y tokens draft`, `Y sheet`, and build the taste canvas.
