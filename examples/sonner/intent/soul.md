# Sonner: soul

## 1. Pure-white monochrome page framing one dark CTA and monochrome syntax highlighting    soul-monochrome-restraint
- Values: `#ffffff` ground (98.1% share), `#fcfcfc` controls, `#171717` ink and single dark CTA (hover `#282828`, never `#000000` on page text), `1px solid #f3f3f3` hairlines, `6px` control radius, `672px` column max-width, 5 page text sizes down to `13px`, monochrome syntax highlighting (`#171717`, `#6f6f6f`, `#8f8f8f`) over `#f8f8f8`-to-`#fcfcfc` 16px gradient, custom `Mono` face paired with `Inter`.
- Evidence: consistent (`taste/measure/digest.json#color`, `taste/measure/digest.json#counts`); defended (`team.md`, "It's in line with the toast design, page design, its name etc."); loved (`voice/voice.json#love-beautiful-defaults-feel`, 7 people).
- Protect: `scr-home-desktop`, `scr-home-phone`, `token-color-ground`, `token-color-ink`
- Never: add coloured syntax highlighting, introduce a second brand accent colour on the page, shrink page copy below `13px`, or swap `#171717` for pure `#000000` text.

## 2. Hero visual of 3 faded stacked toast cards behind the title plus tactile layered CTA    soul-hero-stack-tactile
- Values: 3 `.hero_toast` cards (`356px × 40px`, `6px` radius, `0 4px 12px rgba(0,0,0,0.1)`, `scale(0.9)` at `-60%`, `scale(0.95)` at `-30%`, `scale(1)` at `0`) clipped by `mask-image: linear-gradient(0deg, transparent 0, #000 35%)` behind the `48px` bold title (`margin-top: -20px`); secondary `GitHub` button (`152px × 40px`) with `linear-gradient(156deg, #fff, #f0f0f0)`, 5-stop elevation shadow, and rising 16-stop eased `#e8e8e8` `:after` hover sheen (`200ms`).
- Evidence: specific (`taste/measure/styles.css#.hero_button__qYlMs:after`, 16-stop gradient & 5-stop shadow); costly (`taste/measure/styles.css#.hero_toastWrapper__oeweV`, bespoke visual motif echoing the toast deck); consistent (`taste/measure/shots/desktop-01.png`).
- Protect: `int-hero-sheen`, `state-home-github-hover-desktop`, `token-shadow-button`
- Never: replace the hero stack with a generic icon or illustration, flatten the secondary CTA's 5-stop shadow or hover sheen into a plain bordered button, or remove the bottom fade mask.

## 3. 3-deep physical notification stack that fans out smoothly on hover    soul-stack-deck
- Values: 3 visible toasts (`position: absolute`, `width: 356px`, `padding: 16px`, `border-radius: 8px`, `1px solid #ededed`, `0 4px 12px rgba(0,0,0,0.1)`); back toasts scale down by `0.05 * index` (`1`, `0.95`, `0.9`) at `14px` vertical steps (`--gap: 14px`), match the front toast's height (`--front-toast-height`), and fade inner children to `opacity: 0`; hovering or focusing expands each toast to `--initial-height` spaced by `14px` with `:after` gap bridges (`calc(var(--gap) + 1px)`).
- Evidence: defended (`team.md`, Emil's *Building a toast component* stacking math & `:after` gap bridge); loved (`voice/voice.json#love-beautiful-defaults-feel`, 7 people); specific (`14px` gap off the `4px` grid, `0.05` scale step); costly (`taste/measure/styles.css`).
- Protect: `data-toast-stack-metrics-desktop`, `int-hover-gap-bridge`, `state-toast-stack-collapsed-desktop`, `state-toast-stack-expanded-desktop`
- Never: collapse to a flat unscaled list, omit the `:after` hover gap bridge, change the `14px` gap or `0.05` scale step, let taller back toasts peek awkwardly while stacked, or add a numeric stack-count badge.

## 4. Interruptible 400ms ease CSS transitions with faster 200ms ease-out swipe-out    soul-interruptible-ease
- Values: `transition: transform .4s, opacity .4s, height .4s, box-shadow .2s` using `ease` (explicitly slower and gentler than `ease-out`); `data-mounted` toggled after initial render (`translateY(100%) -> translateY(0)`); swipe-out dismissal animates in `200ms ease-out`; collapsed back toast removal uses `transform .5s, opacity .2s`.
- Evidence: defended (`team.md`, *Building a toast component* & *Great Animations* — explicitly defends `400ms ease` and CSS transitions over keyframes); specific (`400ms ease` intentionally breaks Emil's own `<300ms ease-out` general UI rule); costly (mid-flight retargeting on rapid triggers).
- Protect: `motion-toast-collapse-desktop`, `motion-toast-enter-desktop`, `motion-toast-enter-interrupt-early-desktop`, `motion-toast-enter-interrupt-late-desktop`, `motion-toast-expand-desktop`, `motion-toast-swipe-out-desktop`
- Never: replace CSS transitions with non-interruptible `@keyframes` for toast enter/stacking, speed enter up to `150ms` or switch it to `ease-out`, or add a bounce/overshoot spring.

## 5. Zero-context imperative toast() and toast.promise() API with spinner-to-icon swap    soul-promise-and-dx
- Values: Observer store (`ToastState` subscribe/publish) requiring no React Context or hooks to call `toast()`; `toast.promise()` transitions a 12-bar iOS-style radial CSS spinner (`1.2s linear infinite`, `-0.1s` stagger, `200ms` fade-out) into a `16px` status icon scaling `0.8 -> 1` in `300ms ease`.
- Evidence: defended (`team.md`, Observer pattern & DX sections); loved (`voice/voice.json#love-simple-api-and-promise`, 4 people); specific (`taste/measure/styles.css#.sonner-loading-bar` & `sonner-fade-in`); costly (12 individually delayed bars + smooth state swap).
- Protect: `int-observer-store`, `state-toast-type-promise-loading-desktop`, `state-toast-type-promise-success-desktop`
- Never: require React Context wrappers to trigger toasts, replace the 12-bar radial spinner with a generic rotating ring border, or swap promise states abruptly without the icon fade/scale transition.

## 6. Deliberate absences: zero sound, zero pills, opt-in status colour only, no animation knobs    soul-silence-and-absence
- Values: `0` audio files or earcons; `0` pill-shaped badges on the page; rich-colour pastel/ink triads (`success`, `info`, `warning`, `error`) appear exclusively inside opt-in `richColors` toasts; no animation-duration/easing customization props exposed.
- Evidence: consistent (`taste/measure/digest.json#counts` — `pills: 0`, `taste/measure/assets.json` — zero audio); defended (`team.md`, PR #708 refusal to add animation customization & "The less details users notice, the better").
- Protect: `sound-none`
- Never: add notification chimes or audio effects, add pill tags/status badges to the homepage, colour the page chrome, or expose arbitrary animation-speed sliders.

## 7. Momentum-based swipe-to-dismiss with pointer capture and opposite-direction friction    soul-momentum-swipe
- Values: Pointer-captured drag (`setPointerCapture`) tracks pointer 1:1 with `transition: none` while swiping; commits dismissal when drag exceeds the distance threshold or release velocity exceeds `0.11` px/ms along valid position-dependent swipe directions (e.g. down or right at `bottom-right`), and applies damping/friction rather than a hard stop when dragged in the opposite direction.
- Evidence: defended (`team.md`, *Building a toast component* & *You Don't Need Animations*); specific (`0.11` px/ms velocity threshold); costly (pointer capture, velocity math, opposite-axis damping).
- Protect: `data-swipe-cancel-kept-desktop`, `data-swipe-down-dismissed-desktop`, `data-swipe-flick-dismissed-desktop`, `data-swipe-right-dismissed-desktop`, `data-toast-swipe-behaviors-desktop`, `int-pointer-capture-drag`
- Never: require dragging past a rigid distance threshold without velocity detection, drop the drag when the pointer leaves the toast bounds, or hard-clamp opposite-direction drag with zero give.

## 8. 4000ms auto-dismiss timer that freezes on hover, focus, and hidden browser tabs    soul-invisible-timer
- Values: `4000ms` default auto-dismiss lifetime; pauses on pointer enter, expanded state, focus, and `document.hidden` (`visibilitychange`), tracking remaining time accurately across pause/resume cycles.
- Evidence: defended (`team.md`, `useIsDocumentHidden` under *The big little details*); consistent (applies across all timed toast variants); costly (remaining-time accounting across hover, focus, and tab visibility).
- Protect: `data-toast-timer-pause-desktop`, `data-toast-timer-resumed-desktop`, `int-tab-hidden-pause`
- Never: let toasts silently expire while the user's cursor is hovering, while the deck is expanded, or while the browser tab is hidden.
