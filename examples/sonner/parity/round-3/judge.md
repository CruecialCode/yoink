# Judge report: Sonner, round 3
Judge: claude-fable-5-2, anthropic. Builder: Gemini 4 Neon, google.

Judged on 2026-12-16 against the live source and the clone at `http://127.0.0.1:4173`, Chrome only,
at 1440 x 900 and 390 x 844. Every probe, its raw numbers and its screenshots are in
`parity/round-3/judge/`. Source-side actions were read-only and logged before they ran (301
judge-harness entries in `actions.jsonl`, none blocked), with one lapse: three Shift+Tab presses in
the tab-order probe were sent to the source without a log line.

## Verdict

In stills, and in the stack motion that made the source famous, yes: a daily user would be fooled.
Every toast in every type, position and colour is pixel-equal on desktop (largest difference 2 of
255 on one channel), the three-card stack, its fan-out, the gap bridge, the 400 ms ease enter and
its mid-flight retargeting under six rapid clicks, the 4 s timer and its pauses all measure the
same to within a frame. In the hand, no. Put a mouse on a toast's text and drag: the source selects
the words and the toast stays where it is, the clone throws the toast away. Press Tab four times:
the source puts a grey ring on "Documentation", the clone puts a blue one, the only blue on the
page. Those two take under a minute to meet. Behind them sit smaller ones that need an instrument:
the promise spinner shrinks and fades twice over, the GitHub sheen has 8 gradient stops where the
soul names 16, a right-button drag dismisses, a cancelled touch is quietly repaired. Three of these
are changes the plan never asked for, on a run whose plan is "no changes". Separately, the source
itself moved after capture: its announcement banner was replaced, so today the first 46 px of the
two pages differ through no fault of the builder.

## Scores

| Screen | Score | Reason |
|---|---|---|
| Home, desktop, at rest | 8 | Needs the diff image: banner link underline is `#8f8f8f` where the source has `#a1a1aa`; lower sections sit 0.26 to 0.34 px low, which rounds to a 1 px shift of the Position row at some scroll positions. Scored against the 10 December capture; against today's source the banner alone would make it a 6. |
| Home, phone, at rest | 8 | Same two differences; the drift is 1 device px from Expand downward. |
| Home, hover | 9 | Dark CTA, GitHub sheen in motion, demo buttons and copy buttons identical; two link underlines hover to the wrong grey (`#8f8f8f` for `#a1a1aa`, `#171717` for `#858585`). |
| Home, keyboard focus | 6 | Links and the install copy button show the browser's blue ring where the source shows a 2 px ring in the text colour; code-block copy buttons show a different ring. A keyboard user sees it on the fourth Tab. |
| Home, resized | 8 | Breakpoint at 600 px, toaster offsets and hero stack match at nine widths; one paragraph wraps to two lines where the source has three near 480 px (a no-break space was lost). |
| Toast, stills, desktop | 10 | 23 captured states plus my own capture of the three positions the round missed: toaster region max channel difference 2 of 255. I could not tell them apart at 5x. |
| Toast, stills, phone | 8 | All equal except the headless toast, 358 px wide where the source is 356 px. |
| Toast, enter, stack, expand, collapse | 10 | Same positions frame for frame, including six clicks 70 ms apart; identical settled, expanded and collapsed layouts with six toasts; identical one-by-one departure times. |
| Toast, promise hand-over | 7 | Icon entry identical. The spinner leaves at 0.64 scale and drifts 1.6 px where the source leaves at 0.8 on its centre, and fades faster (opacity 0.35 for 0.59 at 50 ms). Visible in slow motion on the detail users singled out. |
| Toast, swipe with a mouse | 6 | From the padding: identical, including the 200 ms ease-out exit measured from release. From the text, which is most of the card: the source selects text and does not swipe, the clone swipes. Right-button drag dismisses in the clone only. |
| Toast, swipe by touch | 8 | Down and sideways swipes identical. A cancelled touch leaves the source stuck and the clone tidy. |
| Toast, timer | 10 | 4006 ms and 4022 ms untouched; hidden-tab pause resumes with 3016 ms and 3009 ms left of 2998; all 13 timed types between 3989 and 4023 ms; Custom persists on both. |
| Sound | 10 | Nothing on either side. |

## Matched this round

- `int-hover-gap-bridge`: 15 px `::after` on each expanded card; a pointer walked up through both 14 px gaps one pixel at a time never dropped the hover; one second at rest in a gap kept the stack open. `judge/bridge.*.json`.
- `int-tab-hidden-pause`: numbers above; a second hide-and-show cycle left 2000 ms and 1997 ms of 1999. `judge/hidden.*.json`.
- `sound-none`: audio constructors, `play`, speech and vibrate instrumented, all zero; no media requests. `judge/sound.*.json`.
- `int-observer-store`: `toast()` and `toast.promise()` from plain handlers on both sides, same three states and timings; the clone's store is a module singleton with no React context anywhere. The spinner fade is not part of this row.
- `int-pointer-capture-drag`: with the pointer 300 px above the toast the swipe amount tracked 10, 30, 80 px on both sides, capture taken on both, release dismissed, a short slow drag snapped back, upward damping identical from the second move.

## Refused

- `int-hero-sheen` (protected, soul 2): the `::after` gradient has 8 stops; the source has 16, and 16 is the value the row and the soul state. Angle, shadow, size, offset, opacity, 200 ms rise, fall and interruption all match, and the rendered cost is 36 pixels off by 1 of 255 at full hover. One declaration at `clone/components/hero/hero.css:115`.
- `motion-toast-swipe-out-desktop`, `motion-toast-swipe-out-phone` (machine rows, still failing): the builder's note that this is only a slicing artefact is half right. From release the exit is identical. Before release the clone moves on the first pointermove and the source does not, which is what shifts the curve.
- `state-toast-close-button-phone`, `state-toast-type-action-phone` (machine rows, still failing): the toasts are pixel-equal; the failing pixels are page text 1 device px low behind them.
- Set back from matched, `state-toast-headless-phone`: passed at exactly 1.00 % with the toast 2 px too wide.
- Set back from matched, `state-toast-pos-top-right-desktop`, `state-toast-pos-bottom-left-desktop`, `state-toast-pos-bottom-center-desktop`: on both sides these three shots are byte-identical to the top-center shot. The toast covered the buttons and the clicks never landed, so the rows were matched on a picture of a different state. My own capture of all six positions shows the same toast rectangle on both sides (`judge/pos-*.png`); the machine check needs a real capture.

## Not covered

Eleven rows added, each with source evidence, each left `built` with the clone's value in its note.

| Row | Priority | Difference |
|---|---|---|
| `int-swipe-from-text` | P1 | Drag from a toast's text: source selects text, amount stays 0, toast stays; clone selects nothing and dismisses. |
| `int-swipe-secondary-button` | P1 | Source ignores the right button; clone swipes and dismisses. |
| `int-pointercancel-swipe-state` | P1 | Source stays stuck 30 px down in the swiping state after a cancelled touch; clone snaps back. An unplanned fix of a thin-signal complaint. |
| `motion-promise-spinner-handoff` | P1 | Spinner fade and scale applied twice in the clone. |
| `state-focus-ring-links-and-copy` | P1 | Blue default focus ring on links and the install copy button; different ring on code copy buttons. |
| `state-home-banner-live-drift` | P1 | The source's banner changed after capture: one full-width link, 39 px, new wording, no close button. Banner rows are matched against a banner that is gone. |
| `int-swipe-first-move` | P2 | Clone follows the pointer one move event earlier. |
| `token-link-underline-colors` | P2 | Three underline greys. |
| `state-home-subpixel-drift` | P2 | 0.26 to 0.36 px of accumulated height from Expand or Other downward. |
| `copy-types-paragraph-nbsp` | P2 | Lost no-break space, different wrap near 480 px. |
| `el-document-head-meta` | P2 | No meta description or theme-color. |

Seen and not made rows, because nothing shows: the footer avatar loads eagerly (the source's lazy
image was simply not loaded yet in `home.full`), the Undo button's line-height is 16 px for 18 px
inside a fixed 24 px box, the headless toast has two fewer wrapper elements, buttons carry
`type="button"`.

## Could not judge

- The `alt+T` hotkey: letters and chords are blocked on the source by `references/safety.md`.
- A real finger, trackpad momentum, and a right click that opens the system menu: all input was synthetic.
- A real tab switch: `document.hidden` was emulated and a `visibilitychange` dispatched.
- Reduced motion while something is moving: only the still was compared.
- Screen reader announcements, Safari and Firefox, dark colour scheme.
- The old banner's hover and focus states: the source no longer serves it.
- 40 of the 61 side-by-side images were opened whole. The other 21, all phone toast states, were read as native-resolution crops of the toaster region with their diff (`judge/toasts.phone.*.png`), plus the difference bands for the rest of the frame.
