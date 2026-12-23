# Stage 4: Human intent and slop, AI Video Studio (Lovable Template)
Run: 2026-12-10T16:36:00Z. Depth: light (read-only Part 2 slop benchmark). Yoink: 0.1.0 6099f71 2026-12-10.

## Why this page is AI-generated
`https://ai-video-studio-landing-page.lovable.app` self-identifies as an AI-generated template: it is hosted directly on `lovable.app`, listed in Lovable's official template showcase (`https://lovable.dev/templates`), sets `<meta name="author" content="Lovable" />` and `<meta name="twitter:site" content="@lovable_dev" />`, and renders a persistent `"Edit with Lovable"` badge in the bottom-right corner (`taste/measure/shots/desktop-01.png`–`desktop-12.png`). On the page itself, nearly every visual and copy choice exhibits unedited generator defaults: 6 of 7 sections open with identical pulsing-dot eyebrows (including tautological pairs like `"Recognition & Achievement"` above `"Awards & Recognition"`), 140 `rounded-full` pills and 165 bordered boxes crowd a marketing page, stock Unsplash imagery (sticky notes, red theater seats, `"SOCIAL MEDIA"` letter tiles) fills the capability cards, fictional `"WANTED"` team bios (`"Marcus 'The Pixel Bandit'"`, `"Maya 'The Code Crusher'"`) pair with formulaic em-dash triplet copy (`"launches, events, and announcements"`, `"investors, events, and premium content"`), and `backdrop-blur-sm` is applied even to an opaque red CTA button.

## Found
- `Y slop scan` detected **20 candidates (weighted 40, `0` skipped, `3` judge-only)** across 7 areas (`visual: 6`, `layout: 5`, `motion: 4`, `interaction: 2`, `imagery: 1`, `code: 1`, `copy: 1`).
- Weighing every candidate against screenshots, DOM, CSS, and the Stage 4 `intentional_when` rules (with no team essays or public user voice available for this generated template):
  - **17 candidates ruled `slop` (weighted 34):** `layout-cards-in-cards` (3), `layout-eyebrow-every-heading` (3), `motion-infinite-pulse` (3), `visual-dark-glow` (3), `imagery-stock-filler` (2), `interaction-hover-on-inert` (2), `interaction-no-form-states` (2), `motion-hover-lift-every-card` (2), `motion-unmotivated-effects` (2), `visual-bordered-everything` (2), `visual-glassmorphism` (2), `visual-indigo-accent` (2), `visual-pill-overload` (2), `code-transition-all` (1), `copy-rule-of-three` (1), `motion-one-easing-one-duration` (1), `visual-decorative-grid-background` (1).
  - **3 candidates ruled `convention` (weighted 6, honest false positives):**
    - `layout-numbered-markers` (`01`–`05` Concept -> Storyboard -> AI Production -> Post-production -> Master Delivery is a real chronological production sequence).
    - `layout-icon-card-row` (matched a 4+3 team `"WANTED"` portrait grid rather than a 3-icon feature-benefit row).
    - `layout-stock-email-close` (matched a 3-field studio `"Get In Touch"` project inquiry form rather than a generic newsletter sign-up).
- Side-by-side comparison vs Sonner (`https://sonner.emilkowal.ski`):
  - **Sonner:** `1` candidate, weighted `1`, `0` ruled `slop` (`17` text styles, `10` colours, `36` bordered, `0` pills, `3` shadows, `5` animations).
  - **`https://ai-video-studio-landing-page.lovable.app`:** `20` candidates, weighted `40`, `17` ruled `slop` (`43` text styles, `48` colours, `165` bordered, `140` pills, `16` shadows, `28` animations).

## Measured, read from code, by eye
- **Measured:** `Y measure --no-hover`, `Y css`, and `Y slop scan` on `https://ai-video-studio-landing-page.lovable.app` (read-only; no clicks, no form submissions).
- **Read from code:** Inspected `taste/measure/dom.html`, `taste/measure/digest.json`, `taste/measure/css.json`, and `intent/slop-candidates.json`.
- **By eye:** Inspected `taste/measure/shots/desktop-01.png` through `desktop-12.png` to separate real slop from the 3 layout/form false positives.

## Instruments
| Instrument | Used | For what, or why not |
|---|---|---|
| rea | no | Stage 5 skipped in this read-only Part 2 slop comparison |
| cua-driver | no | Read-only run; no interactive driving or clicks performed |
| chrome | yes | Loaded `https://ai-video-studio-landing-page.lovable.app` read-only for `Y measure --no-hover` and `Y slop scan` |
| ffmpeg | no | No video capture in read-only run |
| ffprobe | no | No audio/video probing in read-only run |
| node | yes | Ran `Y` CLI (`init`, `measure`, `css`, `slop scan`, `intent draft`, `promote`, `check`) |
| python3 | no | Not needed because all measurement, slop scanning, and ruling checks run through Node-based `Y` scripts |
| gh | no | No public source repository |

## Unknowns
- No team voice (Stage 1), user voice (Stage 2), blind intent judge, capture, or clone were run for this benchmark per Part 2 scope (`clone.build: false`).

## Next
- Promote `runs/ai-video-studio` to `examples/ai-video-studio` with `Y promote` and run `Y check` on the promoted folder.
