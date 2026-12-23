# Sonner: how it is built

## Architecture
`https://sonner.emilkowal.ski` is a static/SSR Next.js App Router marketing and interactive documentation site deployed on Vercel, demonstrating Emil Kowalski's React toast library (`emilkowalski/sonner`, v2.0.8). There is no application backend, database, or user authentication; all state is client-side in React component state, the `ToastState` Observer singleton, and a single `localStorage` flag for dismissing the time-boxed top announcement banner.

```text
[Next.js App Router Root Layout (app/layout)]
  ├── Fonts: Inter (next/font/google) + local Mono (woff2)
  ├── Announcement Banner (Framer Motion spring, localStorage dismiss)
  └── Home Page (app/page, client component)
        ├── Local React state: position, expand, richColors, closeButton
        ├── Interactive Demo Sections (Hero, Installation, Usage, Types, Position, Expand, Other, Course, Footer)
        │     └── calls toast() / toast.success|info|warning|error|promise|custom|dismiss()
        │           │
        │           ▼
        │     [ToastState Observer Singleton (no React Context)]
        │           │ publish()
        │           ▼
        └── <Toaster /> (subscribes in useEffect, renders <section aria-live="polite"><ol><li>...)
              └── CSS custom properties (--index, --toasts-before, --offset, --front-toast-height,
                  --initial-height, --swipe-amount-x/y) + CSS transitions (400ms ease / 200ms swipe-out)
```

## Stack
- **Site framework:** Next.js App Router + React (`vendor_fingerprint: Next.js, React` in REA `raw/rea/bundle.json`, `ev_66c54b74bda6a459ce2efb8c41ef65073bf99300a45cdf0c31f3300e65001dbe`).
- **Styling:** Tailwind CSS v3.4.14 (`d3c34f3db69ee6d3.css`) + CSS Modules (`7b0eceac7b77c819.css`) + inline Sonner component stylesheet (`14,918 bytes`).
- **Site UI helpers (observed in `app/page` and `app/layout` chunks):**
  - `prism-react-renderer` (monochrome syntax highlighting theme using `--gray12`, `--gray11`, `--gray9`).
  - `framer-motion` / `motion` (copy-button check/copy icon `AnimatePresence` 150ms swap; top announcement banner spring entrance `duration: 0.55, bounce: 0, delay: 0.5`; `whileTap: { scale: 0.97 }` on banner close button).
  - `copy-to-clipboard` (install command and code block copy).
  - `vaul` (mobile docs drawer, only rendered on non-`/` docs routes).
  - `@vercel/analytics` (`/_vercel/insights/script.js`).
- **Library (`emilkowalski/sonner` v2.0.8, MIT):** TypeScript + React (`>=18`), zero runtime dependencies, bundled with `bunchee 6.3.3` (`raw/src/sonner/package.json`).
- **Hosting:** Vercel (`sonner.emilkowal.ski`).

## Routes and windows
- `/` — Interactive homepage (in scope): Hero, Installation, Usage, Types, Position, Expand, Other, Animations course CTA, Footer, and live `<Toaster />`.
- `/[...slug]` (e.g., `/getting-started`, `/toaster`, `/toast`, `/styling`) — Documentation pages observed in REA chunk list (`app/[...slug]/page-a54e565ee1f1d3aa.js`, `app/[...slug]/layout-706c753376714cdc.js`). Explicitly out of scope for this run.
- `/_next/image` — Next.js image optimization route (used for `/emil.jpeg` footer avatar, 24×24).

## State and data model
- **Observer store (`ToastState` in `raw/src/sonner/src/state.ts`):**
  - `subscribers[]`, `toasts[]` (capped at `MAX_HISTORY_SIZE = 100` for dismissed toasts), `dismissedToasts: Set`, `pendingDismissals: Map<id, rAF>`.
  - Methods: `toast()`, `message()`, `success()`, `info()`, `warning()`, `error()`, `loading()`, `promise()` (returning `id` + `.unwrap()`), `custom(jsx)`, `dismiss(id?)`, `getHistory()`, `getToasts()`.
  - Replays active toasts to newly subscribed `<Toaster />` instances; cancels pending rAF dismissals if the same `id` is re-created immediately.
- **`<Toaster />` runtime state (`raw/src/sonner/src/index.tsx`):**
  - `toasts: ToastT[]`, `heights: HeightT[]` (updated via `useEffect` + `useLayoutEffect` measuring `getBoundingClientRect().height`), `expanded: boolean`, `interacting: boolean`, `actualTheme: 'light' | 'dark'`.
  - Constants (verified in both `src/index.tsx` and live chunk `375-ec3151eeb7452471.js`): `VISIBLE_TOASTS_AMOUNT = 3`, `VIEWPORT_OFFSET = '24px'`, `MOBILE_VIEWPORT_OFFSET = '16px'`, `TOAST_LIFETIME = 4000`, `TOAST_WIDTH = 356`, `GAP = 14`, `SWIPE_THRESHOLD = 45`, `TIME_BEFORE_UNMOUNT = 200`, velocity threshold `0.11` px/ms, damping `1 / (1.5 + Math.abs(delta) / 20)`, hotkey `['altKey', 'KeyT']` + `Escape`.
  - **Note on CSS scale trick:** `styles.css` writes `--scale: var(--toasts-before) * 0.05 + 1; transform: translateY(calc(var(--lift-amount) * var(--toasts-before))) scale(calc(-1 * var(--scale)));` — because CSS custom property substitution is textual (unparenthesized), `calc(-1 * var(--toasts-before) * 0.05 + 1)` evaluates to `1 - 0.05 * index` (`0.95` for index 1, `0.90` for index 2).
- **Homepage demo state (`app/page-ca4ed441dbbf6f32.js`):**
  - `expand: false`, `position: 'bottom-right'`, `richColors: false`, `closeButton: false`, plus active tab selections for Types (`Default`..`Custom`), Other (`Rich Colors Success`..`Headless`), and 2000ms copy feedback timers.
  - Note: `"Types -> Custom"` sets `duration: 1000000`; `"Types -> Promise"` resolves after `2000ms` with `{ name: 'Sonner' }` -> `"Sonner toast has been added"`; `"Position"` buttons dismiss all active toasts before firing a new toast; `"Other -> Close Button"` and `"Other -> Headless"` both toggle `closeButton`.
- **Browser storage (`raw/rea/page.json`, `ev_5d09158add5ab40c3d07c72da83940a3920d3e5b6e246419c01ccd47d527349b`):**
  - Empty on initial visit (`local_storage_keys: []`, `usage_bytes: 0`). Clicking the announcement banner's Close button writes `localStorage.setItem('aiforui-dec-2026-banner', 'true')`.

## API
Static site with zero application API endpoints (`api/endpoints.json`: `"endpoints": []`, built by `Y api build`; will be refreshed after Stage 6 network capture). The only third-party script observed in REA is Vercel Insights (`/_vercel/insights/script.js`); REA's single bare `call:fetch` hit in `bundle.json` is an empty-string Next.js runtime helper, not a product API.

## Auth
None — completely public, logged-out site (`safety.mutations: deny`).

## Realtime
None — no WebSockets, SSE, or polling endpoints.

## Performance
Measured on `https://sonner.emilkowal.ski/` at desktop `1440x900@1x` (`taste/measure/digest.json#meta.perf`):
- TTFB: `129 ms` (`94 ms` on second dark-scheme pass)
- FCP: `392 ms` (`332 ms` second pass)
- LCP: `392 ms` (`332 ms` second pass)
- Load: `353 ms` (`317 ms` second pass)
- Requests: `23`
- Total transfer: `393,013 bytes` (`~384 KB`), of which scripts are `261,096 bytes` (`~255 KB`).
- Target for clone: FCP/LCP `<= 400 ms`, zero console errors, zero layout shift, interruptible 60fps CSS transitions.

## Assets and fonts
- **Fonts:**
  - `Inter` (`100 900` variable `.woff2`, `48,684 bytes` Latin subset `e4af272ccee01ff0-s.p.woff2`) — open license (`open:OFL-1.1`).
  - `Mono` (local `.woff2`, `24,154 bytes` `8be09eaeca21f2bf-s.p.woff2`) — exact foundry/license not stated in repo (website folder is not in public `emilkowalski/sonner` main branch); treated as `unknown` per licensing tree, reference URL recorded for private run and `JetBrains Mono` (`open:OFL-1.1`) designated as public swap.
- **Images:**
  - `/emil.jpeg` served via `/_next/image` (`24×24`, circular avatar in footer, `368 bytes` optimized).
  - `/favicon.ico` (`36,004 bytes`).
- **Icons:** Inline SVGs in code (status icons: Success, Info, Warning, Error 20×20; Close 12×12 stroke 1.5; Copy/Check 14×14 stroke 1.5; Headless close 14×14; Banner arrow 16×16; Course arrow 16×16). No external icon library or icon font.
- **Audio / Video:** None (`0` sound files).

## AI
Not an AI product (none).

## Claims
All 9 Stage 1 claims in `claims.json` are settled:
- `c-01` (**partly**): Enter, stack collapse/expand, and non-swipe exit use interruptible `400ms` CSS transitions via `data-mounted` toggled in `useEffect` (`src/index.tsx:155-158`, `src/styles.css:89`), but swipe-out dismissal (`200ms ease-out`), promise icon fade (`300ms`/`200ms`), and the 12-bar spinner (`1.2s`) use CSS `@keyframes` (`src/styles.css:382-428, 677-706`).
- `c-02` (**verified**): `position: absolute`, `--scale: var(--toasts-before) * 0.05 + 1`, `--y` with `--lift-amount` (`14px`) and `scale(...)`, and `height: var(--front-toast-height)` when collapsed (`src/styles.css:85, 297-301`, confirmed in live CSS).
- `c-03` (**verified**): `SWIPE_THRESHOLD = 45`, `velocity > 0.11`, `setPointerCapture`, and damping `1 / (1.5 + Math.abs(delta) / 20)` verified in `src/index.tsx:40, 321-391` and live chunk `375-ec3151eeb7452471.js` (with v2 multi-direction `swipeDirections`).
- `c-04` (**verified**): `TOAST_LIFETIME = 4000`, timer pauses on `expanded || interacting || isDocumentHidden`, `useIsDocumentHidden` listens to `visibilitychange` (`src/index.tsx:31, 203-241`, `src/hooks.tsx:3-15`, live chunk `375`).
- `c-05` (**verified**): `[data-sonner-toast][data-expanded='true']::after` bridges `calc(var(--gap) + 1px)` above each expanded toast (`src/styles.css:283-290` and live CSS).
- `c-06` (**verified**): `ToastState = new Observer()` in `src/state.ts:27-326`; zero React Context used.
- `c-07` (**partly**): Enter/non-swipe front exit use `translateY(±100%)`, but stacked/expanded positions use pixel offsets + `scale()`, horizontal swipes use `translateX()`, and `height` (a layout property), `opacity`, and `box-shadow` are also transitioned (`src/styles.css:89, 297-327`).
- `c-08` (**verified**): `offset.current = heightIndex * gap + toastsHeightBefore` applied via `--offset` (`src/index.tsx:130-150`, `src/styles.css:324-327`).
- `c-09` (**verified**): Hover lift is removed; `data-lifted` is never set in `src/index.tsx` and no hover-lift transform rule exists in `src/styles.css` or live CSS.

## Unknowns
- REA `analyze-web-bundle` hit its 30s per-script deadline on one large chunk (`scr_42f4dd5c`: `_next/static/chunks/7f2298ca-843cbc5c6b19937d.js`, likely React/Next runtime or syntax-highlighter vendor chunk); static analysis of that chunk is marked unavailable in `raw/rea/bundle.json`.
- Public source maps are not published on `sonner.emilkowal.ski` (`obs.source_maps.items: []`), and the `website/` folder is not present in the public `emilkowalski/sonner` `main` branch (only the library `src/` and Playwright `test/` app are in the repo). The exact foundry license of the self-hosted `Mono` woff2 therefore remains `unknown`.
- Static REA bundle analysis proves structure and shipped constants, not runtime execution; all live toast interactions, positions, interrupts, and swipes will be dynamically measured in Stage 6.
