## Seams
| id | intent | layer | where | status |
|---|---|---|---|---|
| (none) | `intent: []` — faithful 1:1 private clone; no ownership divergence requested | — | — | n/a |

## Restraint: what the divergence must keep
- Smallest text on the homepage is `13px`; no new text size below `13px` (`min_text_px >= 13`), at most `5` distinct text sizes and `17` text styles on the resting page.
- Monochrome page surface: at most `10` rendered page colours (`#ffffff` ground `>= 95%`, `#171717` ink, zero pure `#000000` page copy, single dark CTA); opt-in rich-colour triads inside status notifications only.
- Zero pill badges (`pills: 0`), at most `36` bordered elements, `3` shadow levels (none heavier than `0 4px 12px rgba(0, 0, 0, 0.1)`), and `5` resting transitions.
- Zero audio files or sound effects (`audio_files: 0`).
- Zero CSS `@keyframes` on toast enter or stack repositioning (`400ms ease` interruptible transitions preserved).

## Accepted breaches
- (none)
