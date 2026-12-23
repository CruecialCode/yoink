# Complaints

Ranked by score, which is count (distinct people) times intensity (1 in passing, 2 a clear opinion, 3 strong feeling or a consequence). Searched 2023-02-23 to 2026-12-07.

## Incompatibility with strict CSPs due to inline styles

`complaint-strict-csp-inline-styles`. Count 22, intensity 3, score 66. Quotes from 2024-06-13 to 2024-07-30.

> Sonner does not work with strict CSPs as there's inline styles.

[github.com](https://github.com/emilkowalski/sonner/issues/449), 2024-06-13

> I'm currently (manually) creating hashes of the computed inline styles and using `unsafe-hashes` to allow them.

[github.com](https://github.com/emilkowalski/sonner/issues/449#issuecomment-2166002302), 2024-06-13

> Certain components don't work when unsafe-inline is not defined in the CSP, a security incompatibility

[github.com](https://github.com/shadcn-ui/ui/issues/4461), 2024-07-30

Maps to: screens `home.default`, `toast.hero-default`; rows `scr-home-desktop`; stylesheet injection and inline style attributes on toasts (partially addressed in v2 via CSS file).

Disposition: out-of-scope. Applies to downstream npm consumers running strict style-src CSP headers; this clone is a standalone local web app serving static CSS stylesheets rather than an npm package.

## Vertical-only swipe-to-dismiss felt unintuitive compared to horizontal swipe

`complaint-swipe-direction-discoverability`. Count 14, intensity 3, score 42. Quotes from 2023-09-21 to 2025-01-03.

> Oh, i didn't know that, i thought i was supposed to swipe it to some horizontal side (left/right) to dismiss it.

[github.com](https://github.com/emilkowalski/sonner/issues/141#issuecomment-1729804862), 2023-09-21

> I use Sonner in production, and our users are always trying to dismiss toasts by swiping right instead of up

[github.com](https://github.com/emilkowalski/sonner/issues/274#issuecomment-2382899674), 2024-09-30

> I had to double check the docs because swipe-to-dismiss appeared to not work, until realizing I need to swipe down. I think the majority of users are used to swiping right to dismiss toasts.

[github.com](https://github.com/emilkowalski/sonner/issues/460#issuecomment-2568748523), 2025-01-03

> Another argument for supporting horizontal swipe-to-dismiss is precedent; notifications are dismissed horizontally on MacOS and Android.

[github.com](https://github.com/emilkowalski/sonner/issues/460#issuecomment-2405654097), 2024-10-10

Maps to: screens `toast-swipe-out`, `toast-swipe-behaviors`, `toast.pos-bottom-right`; rows `data-swipe-down-dismissed-desktop`, `data-swipe-right-dismissed-desktop`, `motion-toast-swipe-out-desktop`; swipe-to-dismiss gesture directions (addressed in Sonner v2 via PR #544 adding horizontal swipe directions).

Disposition: keep. Already resolved in the live Sonner v2.0.x target (supports both vertical and outward horizontal swipe directions, matching soul-momentum-swipe).

## Limited per-state configuration and awaiting on toast.promise

`complaint-promise-config-flexibility`. Count 17, intensity 2, score 34. Quotes from 2024-02-18 to 2024-07-08.

> Currently, `toast.promise` supports basic customization of messages for different states (loading, success, error), but lacks support for detailed configurations like different actions and descriptions for each state.

[github.com](https://github.com/emilkowalski/sonner/issues/464), 2024-07-02

> I've been struggling with the same thing here. I would love to have the same action buttons in my promise messages, but it lacks a lot of flexibility.

[github.com](https://github.com/emilkowalski/sonner/issues/464#issuecomment-2214007432), 2024-07-08

> Is it possible to expose promise from `toast.promise` to be able to await it? Maybe chaining a `.unwrap()` call could make it awaitable

[github.com](https://github.com/emilkowalski/sonner/issues/339), 2024-02-18

Maps to: screens `toast.type-promise-loading`, `toast.type-promise-success`; rows `state-toast-type-promise-loading-desktop`, `state-toast-type-promise-success-desktop`; toast.promise state options and .unwrap() API.

Disposition: out-of-scope. Downstream library API request for custom per-state action buttons inside toast.promise; the homepage demo only exercises loading/success text transitions (and .unwrap() is already shipped in v2).

## Close button placement (top-left), discoverability, and dark/unstyled styling

`complaint-close-button-placement-styling`. Count 12, intensity 2, score 24. Quotes from 2023-11-13 to 2026-02-26.

> the default close button on toast notifications is positioned in the top-left corner rather than the more conventional top-right corner.

[github.com](https://github.com/emilkowalski/sonner/issues/747), 2026-02-26

> The close button is only visible on hover, which isn't easily discoverable for users. They may well not know the functionality exists if they never hover over the component.

[github.com](https://github.com/emilkowalski/sonner/issues/224), 2023-11-13

> There are no styles applied to the close button in dark mode:

[github.com](https://github.com/emilkowalski/sonner/issues/412), 2024-05-06

> I encountered the same issue. I believe it makes more sense for the closeButton to have no styles when {unstyled: true} is applied.

[github.com](https://github.com/emilkowalski/sonner/issues/433#issuecomment-2551398338), 2024-12-18

Maps to: screens `toast.close-button`, `close-btn-dismiss`; rows `state-toast-close-button-desktop`, `data-close-btn-dismiss-desktop`; close button position, visibility, and styling in light/dark/unstyled modes.

Disposition: keep. Top-left circular 20x20 close button is an intentional opinionated detail of the live source homepage; dark mode is not present on the light-only homepage.

## Accessibility gaps: screen reader announcements, ARIA labels, and reduced-motion glitches

`complaint-accessibility-reduced-motion`. Count 6, intensity 3, score 18. Quotes from 2024-01-19 to 2025-12-07.

> New toasts are not announced when using some screen readers like window's narrator (`ctrl+Start+Enter` on Windows 10/11) as well as old versions of iOS's VoiceOver

[github.com](https://github.com/emilkowalski/sonner/issues/306), 2024-01-19

> Not too hopeful with accessibility, as it isn't pleasant to use at all with reduced motion enabled. They flicker when added and linger around when swiped away.

[news.ycombinator.com](https://news.ycombinator.com/item?id=46184146), 2025-12-07

> It’s notable that accessibility isn’t mentioned once in this post, or, in fact, in the component’s documentation. It's a red flag for sure.

[news.ycombinator.com](https://news.ycombinator.com/item?id=46183323), 2025-12-07

> Currently, it has the ARIA-label `aria-label="Close Button"`. For multilingual applications, it would be perfect to have the ability to customize this label based on the application's language.

[github.com](https://github.com/emilkowalski/sonner/issues/617), 2025-04-01

Maps to: screens `home.reduced-motion`, `toast-hotkey`; rows `state-home-reduced-motion-desktop`, `data-toast-hotkey-desktop`; ARIA live region semantics, customizable ARIA labels, and prefers-reduced-motion transitions.

Disposition: keep. Live Sonner v2.0.8 already ships aria-live="polite", closeButtonAriaLabel, and prefers-reduced-motion media query disabling transitions/animations; OS screen-reader/Headless UI dialog quirks are outside this single-page clone.

## Toasts rendered above modal dialogs cannot be clicked or swiped

`complaint-modal-dialog-pointer-events`. Count 6, intensity 3, score 18. Quotes from 2025-07-17 to 2026-10-29.

> the toast renders visually above the modal but does not respond to swipe/dismiss interactions. Pointer events appear to be captured or blocked.

[github.com](https://github.com/emilkowalski/sonner/issues/667), 2025-07-17

> This will also close the dialog if the toast is in the backdrop area. The solution works only if you also add this to `DialogPrimitive.Content`

[github.com](https://github.com/emilkowalski/sonner/issues/667#issuecomment-3989558189), 2026-03-03

> A toast fired from inside a modal Dialog renders on top and its action button looks clickable, but `body` has `pointer-events: none` and the toaster inherits it.

[github.com](https://github.com/emilkowalski/sonner/issues/667#issuecomment-6501643605), 2026-10-29

Maps to: screens `toast.hero-default`; rows `state-toast-hero-default-desktop`; toaster pointer-events layering when modal dialogs lock body pointer events.

Disposition: out-of-scope. Involves third-party Radix UI / shadcn-ui modal dialogs setting body pointer-events: none; no modal dialog exists on the Sonner homepage.

## Hardcoded 600px mobile breakpoint and mobile offset viewport overflow

`complaint-mobile-breakpoint-and-offset`. Count 7, intensity 2, score 14. Quotes from 2024-03-20 to 2026-09-29.

> Sonner has a fixed `600px` as the mobile breakpoint, but that's different from our design system(`720px`).

[github.com](https://github.com/emilkowalski/sonner/issues/376), 2024-03-20

> This should be a feature, not great having to edit the source or overpower the styling

[github.com](https://github.com/emilkowalski/sonner/issues/376#issuecomment-2474471052), 2024-11-13

> Below the 600px breakpoint the toaster's own box is larger than the viewport and sits past the right edge.

[github.com](https://github.com/emilkowalski/sonner/issues/789), 2026-09-29

Maps to: screens `toast.hero-default`, `toast.stack-collapsed`; rows `scr-home-phone`, `state-toast-stack-collapsed-phone`; mobile responsive layout below 600px and horizontal toaster offsets.

Disposition: out-of-scope. Custom mobileBreakpoint prop is a downstream library customization feature; 1:1 parity requires preserving the source 600px breakpoint and 16px mobile offsets on phone width.

## Dynamic and custom toast height changes break stacking and clipping

`complaint-dynamic-custom-toast-height`. Count 4, intensity 2, score 8. Quotes from 2025-12-04 to 2026-03-04.

> When using `toast.custom()`, stacking a short custom toast in front of a tall custom toast causes the bottom of the taller toast to remain visually exposed beneath the shorter one.

[github.com](https://github.com/emilkowalski/sonner/issues/748), 2026-03-04

> if toast B's height is different than toast A's height, you would expect the positioning / sizing of the toast container to accommodate this change, but it doesn't

[github.com](https://github.com/emilkowalski/sonner/issues/719), 2025-12-04

> I am experiencing the same bug. I noticed it through the toast.promise API, when loading toasts have different height from the actual success / error toasts.

[github.com](https://github.com/emilkowalski/sonner/issues/719#issuecomment-3807334701), 2026-01-27

Maps to: screens `toast.type-custom`, `toast.headless`, `toast.stack-collapsed`; rows `state-toast-type-custom-desktop`, `state-toast-headless-desktop`; toast height recalculation on update and stacked clipping of taller custom toasts.

Disposition: out-of-scope. Height clipping bug only triggers when stacking arbitrary multi-height third-party custom JSX toasts; the homepage custom and headless examples render at fixed single heights.

## Thin signals

Fewer than three quotes: listed, but never a reason for a change.

- Toasts as a clean audit trail of UI actions: "Toasts as an audit trail of actions taken across the UI seems nice to me though, otherwise the alternative affordances disappear as you click around. Sonner does it quite well" ([news.ycombinator.com](https://news.ycombinator.com/item?id=46200004), 2025-12-09)
- Swipe state stuck on pointercancel or triggered during slow text selection drag: "After a `pointercancel` the toast stays in the swiping state, and from then on it follows the mouse on plain hover, with no button pressed" ([github.com](https://github.com/emilkowalski/sonner/issues/779#issuecomment-6124624038), 2026-10-12); "Dragging right across the title of a fresh, dismissible toast to select text can swipe the toast away." ([github.com](https://github.com/emilkowalski/sonner/issues/804), 2026-11-27)
- Skepticism about the non-descriptive name 'Sonner': "Despite being the first point made, i feel that it’s likely the name didn’t contribute to its success, and possibly worked against it. It’s not discoverable and it doesn’t tell the reader much of anything." ([news.ycombinator.com](https://news.ycombinator.com/item?id=46183520), 2025-12-07)
