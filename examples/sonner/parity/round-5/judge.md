# Judge report: Sonner, round 5
Judge: claude-fable-5-2, anthropic. Builder: Gemini 4 Neon, google.

Judged on 2026-12-16, 08:18Z to 09:10Z, against the live source and the clone at
`http://127.0.0.1:4173`, Chrome only, at 1440 x 900 and 390 x 844. Every probe, its raw numbers and
its pictures are in `parity/round-5/judge/`. Source-side actions were read-only and logged before
they ran: 676 judge-harness entries for the source, 760 for the clone, and 15 GETs of the source's
public HTML and script files, none blocked. A separate check recorded every request the source page
made while I rendered toasts, switched position, copied and scrolled: 24, all GET
(`judge/netcheck.source.desktop.json`).

Four things about this round's evidence that a reader should know first.

- **The source banner changed between the two machine captures.** Its day count is computed from
  the clock and went from 3 to 2 at 07:59:59Z, after the source shots (07:10Z to 07:23Z) and
  before the clone shots (08:10Z). Every desktop pair in `parity/round-5/` therefore differs in
  the banner line (565 pixels, up to 217 of 255) and the one failed string is this. At 08:18Z both
  sides read "2 days left" and the banner crops are 0 pixels apart. It is a stale capture, not a
  clone difference.
- **28 of the clone's 60 shots were not re-taken after the 03:09 code change** (23 phone toast
  states and five small home crops are from 02:23 to 02:27 local). Their passes compare the source
  with the previous build. I took all of those states again on both sides against the clone as it
  runs now (`judge/still-*.png`, `judge/stills.diff.*.json`); none regressed.
- **A fault in my own harness, present in rounds 3 and 4.** Clipped screenshots taken after the
  page had scrolled used viewport coordinates where the helper expects page coordinates, so they
  pictured the wrong region. Round 4's "footer crop is pixel-identical" rested on a picture of the
  Usage code block; three of the six focus crops and the two link-hover crops were also of the
  wrong place. Fixed in `judge/harness.mjs`, all re-taken. The focus and hover conclusions hold
  with correct pictures. The footer one does not: the avatar differs (see Refused).
- **The clone's dev server stopped at about 03:49 local**, between two probes, with no clone file
  changed. I restarted it with `npm run dev` as the brief allows. Nothing was measured while it
  was down.

Not logged individually: pointer moves that park the cursor between steps. In the copy-button
probes the park position (700, 10) is over the banner link, so the source's banner was hovered
there without its own log line. In the clipboard probe `navigator.clipboard.writeText` and
`document.execCommand` were wrapped in my own browser to record what was written.

## Verdict

Yes. Someone who uses the source every day would be fooled, in stills and in motion. The two
things round 4 said a daily user would catch are gone: the copy icon now fades and shrinks out and
the check fades in with the source's own values, and changing position while a toast is showing is
frame for frame the source's, with no ghost and no sideways slide. All 60 still states are the
same state on both sides, and in fresh captures the toaster region never differs by more than 1 of
255. Enter, stack, fan-out, collapse, the promise hand-over, the timer and its pauses, and every
swipe I tried (twenty-odd variants now, including up and down at the top, left and right at the
bottom-left, the middle card of a fanned-out stack, and a drag that starts during the entrance)
measure the same to within a frame. What is left needs an instrument to find: the copy icon's
first fade starts two frames late; one or two code glyphs per block antialias differently; the
footer avatar is a different rendering of the same picture; a selection highlight in the banner is
one pixel row shorter. Two differences are behavioural and one of them the builder introduced this
round: with reduced motion set, the source still animates the copy icon and the clone swaps it
instantly, a change the plan does not ask for.

## Scores

| Screen | Score | Reason |
|---|---|---|
| Home, desktop, at rest | 9 | Needs the diff image and a 4x zoom: 71 pixels in the Usage code block (the `s` of toast, the `n` of sonner), unchanged from round 4. With the footer in view, the 24 px avatar differs in all 478 of its pixels by up to 10 of 255. Everything else is equal. |
| Home, phone, at rest | 9 | The same code glyphs, 417 device pixels. The avatar differs by 5 pixels of 1 of 255 at 2x. |
| Home, hover | 10 | Dark CTA 0 pixels; GitHub sheen 29 pixels of 1 of 255, and 775 of 1 of 255 caught mid-transition; banner arrow and course link 0 pixels. |
| Home, keyboard focus | 10 | 46 Tab and 3 Shift+Tab stops: same element, same ring. Six ring crops, this time of the right places, 0 pixels apart. |
| Home, copy buttons | 9 | All six animate with the source's authored values and put the same text on the clipboard in 18 of 18 cases. The first fade starts 29 ms after the click for the source's 1.5 ms, found only by sampling every frame. |
| Home, copy buttons, reduced motion | 6 | Source animates as usual; clone swaps in one frame. A user with reduced motion set sees it on the first click. |
| Home, resized | 10 | Nine widths from 1440 to 320: same breakpoint, offsets and heights; the Types paragraph wraps to three lines at 480 px on both. |
| Home, text selection | 9 | Banner text now highlights system blue and page text grey on both. The banner highlight is 20 px tall for 21 px: one pixel row, needs the diff. |
| Home, first frames after load | 8 | Source shows the build-time "8 days left" for 80 ms (cold) or one frame (warm) before the live count; the clone never shows it. Found by reading the text every frame. |
| Toast, stills, desktop | 10 | 26 states re-taken: at most 2 of 255 outside the code glyphs, and the toast boxes equal to 0.01 px. |
| Toast, stills, phone | 10 | 26 states re-taken against the current build: at most 1 of 255 outside the code glyphs. The edge line in the fanned-out stack is gone. |
| Toast, enter, stack, expand, collapse | 10 | Frame for frame, including six clicks 70 ms apart, seven types 120 ms apart, and a hover that starts mid-entrance. |
| Toast, promise hand-over | 10 | Spinner out and icon in agree to 0.03 over 30 frames; three promises 150 ms apart, hovered while they resolve, stay inside the clone's own run-to-run noise. |
| Toast, swipe with a mouse | 10 | Round 4's set plus eight new variants, all on the same curve. The only gaps are one-frame phase offsets that also appear between two runs of the clone. |
| Toast, swipe by touch | 10 | Down, sideways and a cancelled touch (stuck at 30 px on both). |
| Toast, timer | 10 | Lifetimes 3990 to 4023 ms on both; hidden-tab pause resumes with 2991 to 3013 ms left on the source and 2976 to 2991 ms on the clone over three runs, inside the 25 ms polling step. |
| Toast, position changed while one is showing | 10 | Old toast at opacity 0 from the first frame, new toast at its final x throughout, on both. Also equal with a stack of three, two switches 150 ms apart, and a switch 100 ms into an entrance. |
| Toast, options changed while toasts are showing | 10 | Expand turned on and off under three toasts, and close-button, rich-colour, headless and default toasts mixed in one stack then fanned out: same boxes, colours and controls every frame. |
| Reduced motion, toasts | 10 | Enter, fan-out and swipe exit instant on both. |
| Sound | 10 | Nothing on either side. |

## Matched this round

Three of the six rows round 4 opened, each done on both sides.

- `motion-position-switch-live-toast` (P1): the same three switches as round 4. Shots 100 ms after
  the click differ by 3 to 6 pixels of 1 of 255. `judge/posswitch.*.json`,
  `judge/z.posswitch-bottom-center.png`, `judge/trace.pos-*.desktop.json`.
- `state-toast-height-subpixel` (P2): height 73.6875 and tops 802.3125, 714.625, 626.9375 on both
  at 1440; 754.3125, 666.625, 578.9375 on both at 390. `judge/leftovers.*.json`,
  `judge/expanded-three.*.png`.
- `state-selection-highlight-banner` (P2): matched on what the row states, the colours. The banner
  picture still differs along one pixel row for a different reason, the text's line-height, which
  is now its own row. `judge/z.selpic.png`, `judge/explore2.selection.json`.

Re-confirmed and re-stamped with this round's evidence:

- `state-home-banner-live-drift`: both sides carry today's banner at rest, on hover and on focus,
  desktop and phone, 0 pixels apart. The source's bundle has the same close time and the same
  rounding rule as the clone's banner component.
- `token-link-underline-colors`, `state-focus-ring-links-and-copy`: still matched; the wrong-region
  crops they cited are replaced with correct ones. `judge/focus.sheet.png`.

Regression checks on protected rows, all still equal: `int-hero-sheen`, `int-hover-gap-bridge`,
`int-tab-hidden-pause`, `int-observer-store`, `int-pointer-capture-drag`, `sound-none`, the promise
swap, swipe from text, swipe out down and sideways, the cancelled touch, and the boxes and
lifetimes of all fourteen toast types at both widths.

## Refused

Four rows left `built`, each with its note in the ledger.

- `motion-copy-icon-swap` (P1). Fixed in everything but its start. Both sides: clipboard out over
  150 ms ease-out to opacity 0 and scale 0.5, check in over 150 ms ease-out, the reverse 2 s later;
  a second click at 80, 300 or 1000 ms restarts the 2 s on both. The source's fade starts 1.2 to
  1.5 ms after the click, the clone's 28.9 to 29.0 ms. For the first 130 ms the clone's clipboard
  is more opaque: 0.82 for 0.56 at 47 ms, 0.51 for 0.30 at 80 ms, 0.26 for 0.10 at 113 ms. The
  clone still swaps at 162 ms, so its fade is cut at opacity 0.076. The reverse starts 10 ms late.
  Nobody will see this on a 14 px icon; it is over this run's 17 ms and 0.05 thresholds, so the
  row stays open and the call on whether to chase it is the orchestrator's.
  `judge/copyanim2.*.json`, `judge/copyswap.*.json`.
- `el-code-token-spans` (P2). Unchanged, as the builder's report says. The clone still puts spaces
  in their own spans; later tokens sit 0.02 to 0.03 px off; the same 71, 417, 75 and 41 pixels
  differ. `judge/z.code-usage.png`.
- `el-footer-avatar-asset` (P2). `loading="lazy"` is now set. The bitmap is not the one the source
  serves: the source uses a srcset through its image optimiser (32 px at 1x, 48 px at 2x), the
  clone one 400 px JPEG. At 1440 all 478 avatar pixels differ by up to 10 of 255.
  `judge/z.avatar-desktop.png`.
- `copy-home-3-days-left-to-enroll` (P1, a machine string check, not mine to match). Not a clone
  miss: the source copy was captured an hour before the count rolled over. It will fail again each
  day until source and clone copy are captured in the same hour or the check stops comparing the
  number.

No machine-matched row was set back. I looked at all 60 side-by-side images (54 on contact sheets,
six whole), diffed all 60 pairs at a threshold of zero and zoomed every band over 2 of 255. Each
band is one of four known things: the banner day count, the code glyphs, the avatar, or 1 of 255
noise. One caution about the capture: both `home.full` pairs now show no avatar on either side,
because neither lazy image had loaded, so the avatar difference cannot be seen there at all.

## Not covered

Three rows added, each with source evidence, each left `built`.

| Row | Priority | Difference |
|---|---|---|
| `motion-copy-icon-swap-reduced-motion` | P2 | With `prefers-reduced-motion: reduce` the source animates the copy icon exactly as without it. The clone swaps in the first frame and back in one frame at 2015 ms. Not in `idealize.md`. `judge/copyreduced.*.json`. |
| `el-banner-text-line-height` | P2 | Banner text spans are 21 px tall at y=9 on the source, 20 px at y=9.5 on the clone. Glyphs land on the same pixels; a selection highlight is one row shorter (346 pixels, up to 104 of 255). `judge/z.selpic.png`. |
| `state-banner-first-paint-built-count` | P2 | On load the source shows the day count from its last build ("8 days left") for 80 ms cold, 11 ms warm, then the live count. The clone renders in the browser and never shows it. A side effect of the source's static HTML that changes with each of its deploys; whether to reproduce it is the plan's call. `judge/load.*.json`. |

Seen and not made rows, because nothing shows: the copy buttons write through
`navigator.clipboard.writeText` where the source uses `document.execCommand('copy')`, with the same
text every time; with three toasts stacked, the source's outgoing toasts are 7 px shorter for one
frame at opacity 0 after a position switch; the headless toast has two fewer wrapper elements with
the same box and pixels; toast containers carry a 24 px line-height for 19.5 px with no text of
their own; plus the attribute differences listed in round 4.

## Could not judge

- The `alt+T` hotkey: letters and chords are blocked on the source by `references/safety.md`. The machine probe for it passes.
- The banner below one day and after it closes. The clone's hours and minutes wording and its disappearance follow the source's code, read from the bundle; neither has happened yet.
- A real finger, trackpad momentum, a right click that opens the system menu: all input was synthetic.
- A real tab switch: `document.hidden` was emulated.
- Screen reader announcements. The live-region attributes, labels, roles and tab stops are equal; what a screen reader says was not heard.
- Safari and Firefox. The code-glyph and avatar findings are sub-pixel and resampling effects that can differ by engine.
- What a click on the banner link does beyond opening the same address: the source sends an analytics event on that click, and I did not click it.
- Load timing as a user on a network would feel it: the clone is served from this machine by a dev server, the source from a CDN.
