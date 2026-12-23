# Sonner: flows and navigation map

## Navigation map
- `/` (Home page — in scope): Single-page interactive showcase with Hero, Installation, Usage, Types, Position, Expand, Other, Animations course CTA, Footer, and fixed `<Toaster />`.
  - `GitHub` (`a[href="https://github.com/emilkowalski/sonner"]`, external `_blank`).
  - `Documentation` (`a[href="/getting-started"]`, out of scope).
  - Top banner (`a[href="https://aiforui.dev/..."]`, external `_blank`; Close button persists `aiforui-dec-2026-banner` in `localStorage`).
  - Course CTA (`a[href="https://animations.dev/"]`, external `_blank`).
  - Footer author link (`a[href="https://emilkowal.ski/"]`, external `_blank`).

## Flow 1: Hero trigger & copy installation
- Trigger: Click `Render a toast` or click `npm install sonner` copy button.
- Steps:
  - `home.default` → hover `Render a toast` → `home.cta-hover` (background `#171717` → `#282828` in `200ms`).
  - `home.default` → hover `GitHub` → `home.github-hover` (`:after` 16-stop sheen rises `translateY(-100%)` in `200ms`).
  - `home.default` → click `Render a toast` → `toast-enter` (`400ms ease`) → `toast.hero-default` (`Sonner` + `An opinionated toast component for React.`).
  - `home.default` → click copy icon on `npm install sonner` → `home.install-copied` (copy SVG swaps to check SVG for `2000ms`).
  - `home.default` → click top banner `Close` → `home.banner-dismissed` (probe `banner-dismissed`: banner removed, `localStorage['aiforui-dec-2026-banner'] = 'true'`).
- Cancel / failure: Toast auto-dismisses after `4000ms` unless hovered/focused/hidden tab; clipboard write may fail silently if blocked.

## Flow 2: Toast types & async promise lifecycle
- Trigger: Click any button in `Types` (`Default`, `Description`, `Success`, `Info`, `Warning`, `Error`, `Action`, `Promise`, `Custom`).
- Steps:
  - `home.default` → click type button → active button highlights (`data-active="true"`, `#f3f3f3` fill, `#dbdbdb` border), code snippet updates, and toast enters (`toast.type-default` .. `toast.type-custom`).
  - `toast.type-action` → click `Undo` (`[data-action]`) → `onClick` logs `'Undo'` and toast dismisses immediately (`action-dismiss`: `remaining: 0`).
  - `toast.type-promise-loading` (`Loading...`, 12-bar radial spinner `1200ms linear`) → after `2000ms` resolve → `toast.type-promise-success` (`Sonner toast has been added`, spinner fades out `200ms`, checkmark scales `0.8 -> 1` in `300ms ease`).
  - `toast.type-custom` renders JSX inside default toast styling with `duration: 1000000` (stays until dismissed).
- Cancel / failure: If a promise rejects, transitions to `error` state (`Error`).

## Flow 3: Position switching, rich colours, close button, and headless
- Trigger: Click buttons in `Position` or `Other`.
- Steps:
  - `Position` (`top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`): updates `<Toaster position>`, dismisses existing active toasts, renders new toast at chosen corner/edge (`toast.pos-top-left` .. `toast.pos-bottom-right`), and updates `<Toaster position="..." />` snippet.
  - `Other -> Rich Colors Success/Error/Info/Warning`: enables `richColors={true}` and renders semantic pastel/border/ink toast (`toast.rich-success`, `toast.rich-error`, `toast.rich-info`, `toast.rich-warning`).
  - `Other -> Close Button`: toggles `closeButton`, renders `toast.close-button` with top-left `20×20` circular `×` button → click close button → toast dismisses (`close-btn-dismiss`: `remaining: 0`).
  - `Other -> Headless`: calls `toast.custom(...)` rendering unstyled card (`Event Created` / `Today at 4:00pm - "Louvre Museum"`, `toast.headless`) → click inline `×` → `toast.dismiss(id)` removes toast (`headless-dismiss`: `remaining: 0`).

## Flow 4: 3-deep stack, interrupted re-trigger, hover expand, and timer pause
- Trigger: Trigger multiple toasts rapidly, hover/unhover deck, or toggle `Expand`.
- Steps:
  - `home.default` → click `Render a toast` → mid-flight at `0.3` (`150ms`) or `0.7` (`301ms`) click again → `toast-enter-interrupt-early` / `toast-enter-interrupt-late` (`400ms ease`, `jump: 0.095`, smooth retarget without jump/reset).
  - Trigger 4 toasts → `toast.stack-collapsed` (`toast-stack-metrics`: 4 in DOM, 3 visible, 4th `data-visible="false"`, back toasts at `-14px`/`scale(0.95)` and `-28px`/`scale(0.90)` matching front height `74px`).
  - Hover front toast → `toast-expand` (`400ms ease`) → `toast.stack-expanded` (all visible toasts expand to `--initial-height` with `14px` gaps and `:after` hover bridges).
  - Move pointer away → `toast-collapse` (`400ms ease`) → `toast.stack-collapsed`.
  - Hover while timer runs (`1500ms` elapsed, hover `3500ms`) → `toast-timer-pause` (`aliveWhileHoveredAt5s: true`) → unhover and wait `3500ms` → `toast-timer-resumed` (`dismissedAfterResume: true`).
  - Click `Expand -> Expand` 3 times → `toast.expand-prop` (always fanned out without hover).
  - Press `Alt+T` with 2 toasts open → `toast-hotkey` (`expandedOnAltT: true`) → press `Escape` → `toast-hotkey-escape` (`collapsedOnEscape: true`).

## Flow 5: Momentum swipe-to-dismiss, velocity flick, snap-back, and rubber-banding
- Trigger: Drag front toast along allowed or disallowed axes.
- Steps:
  - Drag down `55px` (`>= 45px` threshold) at `bottom-right` → `toast-swipe-out` (`200ms ease-out` `swipe-out-down` animation) → `swipe-down-dismissed` (`remaining: 0`).
  - Drag right `100px` → `swipe-right-dismissed` (`remaining: 0`).
  - Fast short flick `36px` in `40ms` (`< 45px` threshold, velocity `> 0.11 px/ms`) → `swipe-flick-dismissed` (`remaining: 0`).
  - Slow short drag `16px` in `500ms` (`< 45px`, `< 0.11 px/ms`) → snaps back to `0px` (`swipe-cancel-kept`: `remaining: 1`).
  - Drag upward `-60px` (disallowed at `bottom-right`) → rubber-band damping `1 / (1.5 + |d|/20)` yields `-13.3px` (`toast-swipe-behaviors`: `dampedUpY: -13.3, isDamped: true`); releasing snaps back without dismissing.
- Reduced motion: Under `prefers-reduced-motion: reduce`, `home.reduced-motion` renders toast immediately with `transition: none !important; animation: none !important`.
