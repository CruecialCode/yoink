# Judge report: Sonner, round 4
Judge: claude-fable-5-2, anthropic. Builder: Gemini 4 Neon, google.

Judged on 2026-12-16 against the live source and the clone at `http://127.0.0.1:4173`, Chrome only,
at 1440 x 900 and 390 x 844. Every probe, its raw numbers and its pictures are in
`parity/round-4/judge/`. Source-side actions were read-only and logged before they ran: 281
judge-harness entries for the source and 281 for the clone in `actions.jsonl`, none blocked, no
non-GET request to the source. Three source actions did not get a log line of their own: two clicks
on "Render a toast" in the reduced-motion probe ran under a line labelled as a hover, and one page
reload in the touch probe ran under the line for the tap that followed it. Shift+Tab, which went
unlogged in round 3, now goes through the gate.

## Verdict

In stills, yes, completely: all 60 captured states are the same state on both sides, and the
largest difference the clone is responsible for in any of them is one or two code glyphs
antialiased differently. In the motion
the source is known for, yes: enter, stack, fan-out, collapse, six rapid clicks, hovering part-way
through an entrance, the promise hand-over, every swipe I could think of (from padding, from text,
right button, outside the bounds, against the exit, a cancelled touch), the 4 s timer and its
pauses all measure the same to within a frame. Every difference round 3 refused is gone, including
the three changes the plan never asked for. A daily user would still catch it in two places, both
on the demo page and both in motion. Click a copy button: the source shrinks and fades the
clipboard icon out and the check in over about 330 ms, the clone swaps them in one frame. Click two
Position buttons within four seconds: the source drops the old toast unseen and brings the new one
up in place, the clone shows the old toast at the new position for 200 ms, on top of the new one,
and slides both sideways across the screen when the horizontal position changes. Neither is a
soul decision, and both are small, but the source's author is an animation teacher and these are
the two places where the clone has no animation where he made one, and has one where he made none.

## Scores

| Screen | Score | Reason |
|---|---|---|
| Home, desktop, at rest | 9 | Needs the diff image and then a 5x zoom: 71 pixels in the Usage code block, one `s` and one `n` antialiased differently because the clone splits code tokens at different places (0.03 px drift). Everything else in the frame is equal, including every section position to 0.01 px. |
| Home, phone, at rest | 9 | The same code glyphs, 417 device pixels. |
| Home, hover | 10 | Dark CTA 0 pixels; GitHub sheen 29 pixels by 1 of 255 with the same curve in, out and interrupted; banner arrow, demo buttons, copy buttons and all three underline greys equal. |
| Home, keyboard focus | 10 | 46 Tab and 3 Shift+Tab stops: same element, same ring; six focus crops pixel-identical. The blue ring is gone. |
| Home, copy buttons | 6 | The source animates the icon swap (fade and scale to 0.5 and back, about 150 ms each way, again in reverse 2 s later); the clone swaps instantly. Seen on the first click, on all six copy buttons. |
| Home, resized | 10 | Nine widths from 1440 to 320: same breakpoint, offsets, hero stack and page heights; the Types paragraph wraps to three lines at 480 px on both. |
| Home, text selection | 8 | Page, code and toast text highlight the same grey; the banner line highlights system blue on the source and grey on the clone. Only seen if you select the banner. |
| Toast, stills, desktop | 10 | 26 states: toaster region differs by at most 2 of 255. All six positions are now six different pictures. |
| Toast, stills, phone | 9 | 25 states. 24 differ by at most 2 of 255 in the toaster region and the headless toast is 356 px on both. In the expanded stack the lower edge of two cards differs by up to 14 of 255 along a one-device-pixel line, because a clone toast is 1/64 px taller. Needs the diff image. |
| Toast, enter, stack, expand, collapse | 10 | Frame for frame, including six clicks 70 ms apart and a hover that starts while the third toast is still arriving and leaves at 150 ms. |
| Toast, promise hand-over | 10 | Spinner 1 to 0 and 16 px to 12.8 px on its centre, icon 0.8 to 1: 20 frames a side agree to 0.001. Two promises 300 ms apart resolve in the same order at the same times. |
| Toast, swipe with a mouse | 10 | Padding, text, right button, pointer 300 px outside, slow cancel, upward damping, flicks: identical. Exit from release identical down and sideways, four runs each. |
| Toast, swipe by touch | 10 | Down, sideways and a cancelled touch (stuck at 30 px on both). |
| Toast, timer | 10 | Hidden-tab pause resumes with 3008 ms and 3011 ms left of 3000; two cycles 2005 ms and 2010 ms. |
| Toast, position changed while one is showing | 6 | Clone shows a ghost of the old toast for 200 ms and slides the list sideways for 400 ms; the source does neither. Seen by anyone who tries the Position row the natural way. |
| Reduced motion, in motion | 10 | Enter, fan-out and swipe exit are all instant on both. |
| Sound | 10 | Nothing on either side. |

## Matched this round

All twelve `behavior` and `manual` rows left open by round 3.

- `int-hero-sheen` (protected, soul 2): 16 stops at the source's positions and authored alphas; 0 pixels differ at rest, 29 by 1 of 255 at full hover; rise, fall and interruption identical. `judge/sheen.*.json`, `judge/sheen-hover.*.png`.
- `motion-promise-spinner-handoff`: one wrapper now; scale ends at 0.8 on its centre, opacity 0.591 at 48 ms on both. `judge/swap.*.json`.
- `int-swipe-from-text`: six drags from the description text give the same selection and the same swipe amount at every sample. `judge/seldrag.*.json`.
- `int-swipe-secondary-button`: neither side starts a swipe. `judge/capture.*.json`.
- `int-pointercancel-swipe-state`: both stay stuck 30 px down in the swiping state. The unplanned repair is gone. `judge/touch.*.json`.
- `int-swipe-first-move`: 0, 20, 30, 40, 50, 60 px on both. `judge/swipeout.*.json`.
- `state-focus-ring-links-and-copy`: `judge/focus.sheet.png`, `judge/explore.tab.json`.
- `state-home-banner-live-drift`: the clone has today's banner, at rest, on hover and on focus, desktop and phone. `judge/banner-live.*.png`, `judge/bannerhover.*.json`.
- `state-home-subpixel-drift`: every heading and the footer at the same y to 0.01 px. `judge/structure.*.json`.
- `el-document-head-meta`: description, theme-color, color-scheme equal.
- `copy-types-paragraph-nbsp`: `judge/wrap-480.*.png`.
- `token-link-underline-colors`: course and footer underlines equal at rest and on hover; the banner underline this row named no longer exists on the source.

Regression checks on rows matched in round 3, all still equal: `int-hover-gap-bridge`,
`int-tab-hidden-pause`, `int-observer-store`, `int-pointer-capture-drag`, `sound-none`.

## Refused

None of the rows waiting for judgment. No machine-matched row was set back: I opened all 60
side-by-side images (51 on quarter-size contact sheets to check that each is the right state and
the same state on both sides, the other 9 whole), diffed all 60 pairs at a threshold of zero,
and zoomed every band that differs by more than 2 of 255. What I found in them is in the next
section. One caution that is about the capture and not the clone: in `home.full.desktop` and
`home.full.phone` the source shot has no footer avatar, because the source loads it lazily and the
full-page capture never scrolled. The rows pass on the 1 % threshold while the pictures visibly
differ. Scrolled by hand, both sides show the avatar and the footer crop is pixel-identical
(`judge/footer-bottom.*.png`), so the rows stay matched.

## Not covered

Six rows added, each with source evidence, each left `built` with the clone's value in its note.

| Row | Priority | Difference |
|---|---|---|
| `motion-position-switch-live-toast` | P1 | Change position while a toast is showing. Source: old toast at opacity 0 from the first frame, new toast enters at its final x. Clone: old toast jumps to the new position at opacity 1 and fades over 200 ms; when x changes the list slides sideways for 400 ms (715 to 542 px, 887 to 1060 px). `judge/z.posswitch-bottom-center.png`, `judge/posswitch.*.json`. |
| `motion-copy-icon-swap` | P1 | Source: clipboard out (opacity 1 to 0, scale 1 to 0.5, about 150 ms), check in (0 to 1, 0.5 to 1, about 150 ms), reversed from 2030 ms. Clone: swapped in the first frame, back at 2015 ms, no fade or scale. `judge/copyanim.sheet.png`, `judge/explore2.copyanim.json`. |
| `state-selection-highlight-banner` | P2 | Source scopes the grey `::selection` to the page wrapper, so banner text highlights system blue; the clone sets it globally. `judge/z.selpic.png`. |
| `el-code-token-spans` | P2 | Clone puts spaces in their own spans; later tokens sit 0.02 to 0.03 px off and one or two glyphs per block antialias differently (up to 58 of 255 on 41 to 75 pixels). `judge/z.home-711.png`. |
| `el-footer-avatar-asset` | P2 | Clone's avatar has no `loading="lazy"` and is a different encode of the same picture (311 pixels, up to 10 of 255). `judge/z.avatar-desktop.png`. |
| `state-toast-height-subpixel` | P2 | A two-line toast is 73.703 px tall for 73.688 px; fanned-out cards sit up to 0.05 px low, which shows only on phone at 2x as a one-device-pixel edge line (up to 14 of 255). `judge/z.expand-phone.png`. |

Seen and not made rows, because nothing shows: a default toast carries `data-type="normal"` where
the source has an empty attribute; during a swipe-out the source leaves `data-swiping="true"` and
the clone clears it (the exit frames are identical); the
banner text's line-height is 20 px for 21 px with the glyphs on the same pixels; the button-row
mask gradient uses ink for black; buttons carry `type="button"` and links `rel="noreferrer"`.

## Could not judge

- The `alt+T` hotkey: letters and chords are blocked on the source by `references/safety.md`. The machine probe row for it passes; I did not repeat it.
- A real finger, trackpad momentum, and a right click that opens the system menu: all input was synthetic.
- A real tab switch: `document.hidden` was emulated and a `visibilitychange` dispatched.
- Screen reader announcements. The live-region attributes, labels, roles and tab stops are equal on both sides (`judge/explore2.a11y.json`); what a screen reader says was not heard.
- Safari and Firefox. Everything here is Chrome, and the code-glyph and avatar findings are sub-pixel effects that can differ by engine.
- A dark page: with a dark colour scheme preferred both sides stay light and the shots are equal, so there is no dark state to compare.
- Whether the copy buttons put the same text on the clipboard: reading the clipboard was not attempted on either side.
- The banner beyond today. The source has changed it once during this run and can again.
