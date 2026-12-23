# Sonner: the team's own words

## Sources
| Source | Link | What it gave | Date |
|---|---|---|---|
| Emil Kowalski essay: *Building a toast component* | https://emilkowal.ski/ui/building-a-toast-component | Naming origin, stacking/swipe/hover/timer implementation details, observer pattern architecture, DX and beauty philosophy | Accessed 2026-12-10 |
| Emil Kowalski essay: *Great Animations* | https://emilkowal.ski/ui/great-animations | Why Sonner uses `ease` and a slightly slower duration than `ease-out`, interruptible CSS transitions vs keyframes | Accessed 2026-12-10 |
| Emil Kowalski essay: *You Don't Need Animations* | https://emilkowal.ski/ui/you-dont-need-animations | Two stated purposes of Sonner's enter animation and spatial consistency with swipe-down dismissal | Accessed 2026-12-10 |
| Emil Kowalski essay: *CSS Transforms* | https://emilkowal.ski/ui/css-transforms | Claim that Sonner animations use CSS `transform` and percentage-based `translateY()` | Accessed 2026-12-10 |
| GitHub repository & README | https://github.com/emilkowalski/sonner | Positioning ("An opinionated toast component for React"), MIT license, minimal `<Toaster />` + `toast()` usage | Accessed 2026-12-10 |
| GitHub PR #708 & Issue #690 comments | https://github.com/emilkowalski/sonner/pull/708#issuecomment-3521285376 | Maintainer refusal of animation-duration customization prop to keep Sonner opinionated | 2025-11 |
| GitHub PR #644 & Releases (v2.0.0–v2.0.8) | https://github.com/emilkowalski/sonner/pull/644 | Removal of lift interaction due to hover state bugs; release history through v2.0.8 | 2025-05 – 2026-08 |
| Show HN launch post | https://news.ycombinator.com/item?id=34923625 | Original Show HN title ("Show HN: Sonner – an opinionated toast component for React", 2 points, 0 comments) | 2023-02-24 |
| Design credit / agency / podcast searches | Web searches (`dribbble.com`, `behance.net`, `are.na`, `layers.to`, podcast/interview queries) | Confirmed no external design agency or separate brand studio; solo design-engineered by Emil Kowalski | Accessed 2026-12-10 |
| X / Twitter social feed | `X_BEARER_TOKEN` / `TWITTER_BEARER_TOKEN` unset | Not fetched via API; announcement video tweet referenced in *Building a toast component* | Accessed 2026-12-10 |

## Design credits
Designed and built by **Emil Kowalski** (Design Engineer; author of `emilkowal.ski` and `animations.dev`, formerly at Vercel and Linear). No external brand agency, studio case study, Dribbble/Behance/Are.na/Layers brand identity project was found (searched `"sonner" "emilkowalski"` across `dribbble.com`, `behance.net`, `are.na`, `layers.to`, and `"designed by"`). His own write-up [*Building a toast component*](https://emilkowal.ski/ui/building-a-toast-component) serves as the primary design case study and explicitly credits Timo Lins's `react-hot-toast` as the inspiration for the imperative API design.

## In their words

> My thinking was that naming things based on their function feels cheap. react-toast, react-snackbar, react-notifications, they all feel boring and generic to me. I wanted something more unique and elegant. The way I came up with Sonner is I looked up French words related to notifications. Sonner, which means “to ring” was one of them. While I’m sacrificing discoverability and clarity, it feels elegant to me. It’s also a name that feels different, which is important if I want it to stand out.

https://emilkowal.ski/ui/building-a-toast-component

> I believe Sonner took off immediately because of the stacking animation which was done by some companies before, but never open sourced. This is what made people fall in love with this tiny component, it just felt right when you saw it animate.

https://emilkowal.ski/ui/building-a-toast-component

> When it comes to the code, I initially used CSS keyframes for the animations, but they aren’t interruptible. ... CSS transitions, on the other hand, can be interrupted and retargeted, even before the first transition has finished, so I used them instead.

https://emilkowal.ski/ui/building-a-toast-component

> The easing and duration of the animation fits the vibe of the whole library. It’s a bit slower than usual and uses ease as the easing type rather than ease-out to make it feel more elegant. It’s in line with the toast design, page design, its name etc.

https://emilkowal.ski/ui/great-animations

> Sonner’s enter animation, on the other hand, has two purposes:
> - Having a toast suddenly appear would feel off, so we animate it in.
> - Because it comes from and leaves in the same direction, it creates spatial consistency, making the swipe-down-to-dismiss gesture feel more intuitive.

https://emilkowal.ski/ui/you-dont-need-animations

> The less details users notice, the better. It means the experience is intuitive. They don’t have to think about how it work and can focus at the task at hand. They appreciate it more that way, even if only on a subconscious level.

https://emilkowal.ski/ui/building-a-toast-component

> One is that the developer experience is good. No hooks, no context, you insert `<Toaster />` once and you call `toast()` to create a toast. That’s it. Two is that it looks good. It has nice defaults and good animations. This is the real differentiator. People simply like beautiful things. Beauty is generally underutilized in software so you can use it as leverage to stand out.

https://emilkowal.ski/ui/building-a-toast-component

> Thanks, but this is an opinionated to toast and I'd like to minimize the amount of animation customization. Hope this makes sense!

https://github.com/emilkowalski/sonner/pull/708#issuecomment-3521285376

> While it looks better with lift, it was causing some hover state bugs.

https://github.com/emilkowalski/sonner/pull/644

## Intent
- **Name:** Derived from the French verb *sonner* ("to sound / to ring", as in *sonner la cloche*), chosen intentionally to reject generic functional names like `react-toast` or `react-snackbar` in favour of something "unique and elegant" even at the cost of literal discoverability. — https://emilkowal.ski/ui/building-a-toast-component
- **Motif:** The physical, stacked notification deck that glides up, compresses into layered depth cards (`scale(0.95)`, `scale(0.9)`), fans out on hover, and flicks away with momentum along the same axis it entered from. — https://emilkowal.ski/ui/building-a-toast-component and https://emilkowal.ski/ui/you-dont-need-animations
- **Against:** Generic, boring, functional toast libraries (`react-toast`, `react-snackbar`, `react-notifications`), non-interruptible CSS keyframe animations that jump when toasts fire rapidly, React Context/hook boilerplate, and over-configurable animation knobs. — https://emilkowal.ski/ui/building-a-toast-component and https://github.com/emilkowalski/sonner/pull/708#issuecomment-3521285376
- **Hero:** Developers who want notifications with great defaults and beauty out of the box—and end users who benefit from invisible, frictionless details without having to notice them ("The less details users notice, the better... They don't have to think about how it work and can focus at the task at hand"). — https://emilkowal.ski/ui/building-a-toast-component
- **Never:** Never require React Context or hooks just to trigger a toast; never animate with uninterruptible keyframes; never expose heavy animation-duration customization that compromises the opinionated feel ("I'd like to minimize the amount of animation customization"); never let visual flourishes break interaction reliability (removed the hover "lift" interaction in PR #644 when it caused hover state bugs). — https://emilkowal.ski/ui/building-a-toast-component, https://github.com/emilkowalski/sonner/pull/708#issuecomment-3521285376, https://github.com/emilkowalski/sonner/pull/644

## Principles
1. **Cohesive, slightly slower elegance over raw speed.** Although Emil generally recommends `< 300ms` `ease-out` for UI, Sonner intentionally uses `400ms ease` because "It's a bit slower than usual and uses ease as the easing type rather than ease-out to make it feel more elegant. It's in line with the toast design, page design, its name etc." (https://emilkowal.ski/ui/great-animations)
2. **Interruptible, spatially consistent motion.** Every transition uses CSS transitions rather than keyframes so rapid triggers retarget smoothly mid-flight, and entering/exiting along the same axis makes swipe-to-dismiss intuitive. (https://emilkowal.ski/ui/building-a-toast-component, https://emilkowal.ski/ui/you-dont-need-animations)
3. **Invisible details accumulate into quality.** Pausing timers on hidden tabs (`document.hidden`), bridging gaps between stacked toasts with `:after` pseudo-elements so hover never drops, pointer capture during drag, and upward-drag friction all serve an experience users feel rather than consciously inspect. (https://emilkowal.ski/ui/building-a-toast-component)
4. **Zero-boilerplate DX with opinionated defaults.** Drop `<Toaster />` once and call `toast()` anywhere via an observer store—no Context, no hooks, plus an interactive docs/demo site so developers can feel the component before installing it. (https://emilkowal.ski/ui/building-a-toast-component)
5. **Beauty as leverage.** "People simply like beautiful things. Beauty is generally underutilized in software so you can use it as leverage to stand out." (https://emilkowal.ski/ui/building-a-toast-component)

### Inferences
- Because Emil explicitly ties the `400ms ease` motion to "the toast design, page design, its name etc.", the demo homepage's restraint (monochrome palette, generous whitespace, quiet typography) is likely designed as a deliberate frame to keep focus on the toast stack rather than competing with it. (To be verified in Stages 3–4.)

## Series and templates
- `X_BEARER_TOKEN` and `TWITTER_BEARER_TOKEN` are not set in this environment, so Emil Kowalski's X feed was not pulled via API into `raw/social/`.
- From *Building a toast component* (https://emilkowal.ski/ui/building-a-toast-component), Emil mentions creating announcement videos focused on the stacking animation for the 2023 launch on X and embedding interactive sandboxes directly in his blog essays. No recurring brand social card series template was found for Sonner itself.

## Stated architecture and stack
- **Library:** React + TypeScript (`emilkowalski/sonner`, MIT license, bundled with `bunchee` per release notes v2.0.5).
- **State management:** Observer pattern (`ToastState` observable subscribed to by `<Toaster />`) rather than React Context or hooks, allowing imperative `toast()` / `toast.promise()` calls from anywhere.
- **Rendering & layout:** `<ol>` list containing `position: absolute` `<li>` toasts styled through `data-*` attributes (`data-mounted`, `data-expanded`, `data-front`, etc.) and CSS custom properties (`--offset`, `--toasts-before`, `--scale`, `--y`, `--swipe-amount`).
- **Animation:** CSS transitions (`transition: transform 400ms ease`) driven by a `useEffect` mount flip (`mounted: false -> true`) and percentage/pixel CSS transforms rather than CSS `@keyframes`.
- **Site:** Custom interactive documentation and demo site at `https://sonner.emilkowal.ski` hosted on Vercel (evidenced by Vercel deployment comments in PR #708 referencing `rootDirectory: website`).

## Claims to verify
1. `c-01`: Toasts animate via interruptible CSS transitions (`400ms ease`), not CSS `@keyframes`, using `data-mounted` toggled after initial render.
2. `c-02`: Stacked toasts use `position: absolute`, scale down by `0.05 * index`, offset by `gap * index`, and match the front toast's height while collapsed.
3. `c-03`: Swipe dismissal is momentum-based: removes the toast when drag distance reaches the threshold or velocity exceeds `0.11` px/ms, with pointer capture and resistance/friction in the opposite direction.
4. `c-04`: Default auto-dismiss duration is 4 seconds (`4000ms`), paused on hover and paused when the browser tab is hidden (`document.hidden` / `visibilitychange`).
5. `c-05`: An `:after` pseudo-element fills the gap between expanded toasts to preserve hover state when moving the cursor across gaps.
6. `c-06`: State is managed with an Observer pattern (`ToastState` subscribe/publish) with no React Context required to call `toast()`.
7. `c-07`: Toast enter/exit animations use CSS `transform` (`translateY`) exclusively rather than layout properties.
8. `c-08`: Expanded toast positions compute `--offset` as `heightIndex * GAP + sum(preceding toast heights)`.
9. `c-09`: The hover "lift" interaction was removed in v2.0.4 (PR #644) to avoid hover state bugs.
