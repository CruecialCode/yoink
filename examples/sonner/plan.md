# Sonner: build plan

## Stack
- **React + Vite (`--stack react`)** — matches the source's React component architecture (`emilkowalski/sonner` is a React toast component and `sonner.emilkowal.ski` is a React site) while staying lightweight and fast to serve locally (`npm run build` + `node serve.mjs` on `http://127.0.0.1:4173`).
- **Zero dependency on `sonner`:** the clone reimplements the entire Observer store, `<ToastHost />` / `<ToastItem />` stacking engine, height tracking, momentum swipe physics, timer pause/resume, and CSS transitions cleanly from scratch in `behavior/` and `components/`. Neither the `sonner` npm package nor any copied source file from `raw/src/sonner` is used.
- **No external runtime libraries needed beyond React:** monochrome JSX syntax highlighting, 150ms copy-check animation, and top banner entrance are built directly with tokens and CSS transitions to keep transfer size and paint latency below the source's `392 ms` FCP/LCP.

## Layers
- `tokens/`: `tokens.json` (role-named tokens copied from `taste/tokens.json`) and generated `tokens.css` (`Y tokens build`). No literal colour, font, type size, radius, border, shadow, spacing, or timing appears in `components/` or `screens/`.
- `components/`: self-contained token-only components with every state (rest, hover, focus-visible, active, reduced-motion):
  - `ToastHost` & `ToastItem` (3-deep stack, hover fan-out, `:after` gap bridge, momentum swipe + damping, timer pause on hover/focus/hidden tab, rich colours, close button, action/cancel, promise 12-bar radial spinner + icon fade, custom/headless, `Alt+T` / `Escape` hotkey).
  - `Hero` (3-card masked decorative stack, 48px bold title, 17px subtitle, primary `#171717` CTA, secondary layered-shadow CTA with rising 16-stop `:after` hover sheen, Documentation link).
  - `CodeBlock` & `InstallBar` (monochrome syntax highlighter using only `#171717` / `#6f6f6f` / `#8f8f8f`, `#f8f8f8`-to-`#fcfcfc` gradient, 150ms copy/check icon toggle).
  - `DemoSection` (option buttons with rest/hover/active/focus-visible states synced to live code preview).
  - `AnnouncementBanner` (fixed top bar with spring-like ease entrance, responsive mobile text hiding, and `localStorage` dismissal).
  - `Footer` (top hairline, circular gradient avatar, author credit).
- `copy/`: `catalog.json` holding every user-facing string keyed without product words (`t('home.hero-title')`, etc.).
- `assets/`: `slots.json` registering `Inter` (`open:OFL-1.1`), `Mono` (local reference woff2 for private run, `JetBrains Mono` OFL-1.1 swap documented), footer avatar, and inline SVG status/UI icons. `assets/reference/` holds downloaded private reference files; zero audio assets.
- `behavior/`: `toastStore.js` (zero-context Observer singleton with `subscribe`, `publish`, `create`, `dismiss`, `success`, `info`, `warning`, `error`, `loading`, `promise` + `.unwrap()`, `custom`), `useDocumentHidden.js`, `syntaxHighlight.js`, and `adapters/storage.js` (wrapping `localStorage` and `navigator.clipboard` so components never touch globals directly).
- `screens/`: `HomeScreen.jsx` composing the components in the `672px` centered single-column layout (`56px` section gaps, `96px` hero-to-content gap, `16px` mobile side padding).

## Build order
1. **Scaffold & tokens:** Run `Y scaffold clone --stack react`, verify `tokens/tokens.css`, `copy/catalog.json`, `assets/slots.json`, and pass `Y lint-layers clone`. (Closes all `token-*` and `copy-*` rows.)
2. **Prototype the feel first — Observer store & `<ToastHost>` / `<ToastItem>`:** Implement the zero-context Observer store, `400ms ease` interruptible enter/stack/expand transitions, `14px` gap & `0.05` scale math, front-toast height matching, `:after` gap bridge, `4000ms` timer with hover/focus/hidden pause, `45px` / `0.11 px/ms` momentum swipe + `1/(1.5+|d|/20)` damping, `200ms ease-out` swipe-out, 12-bar spinner + `300ms` promise icon swap, rich colours, close button, action, custom/headless, and `Alt+T`/`Escape` hotkey. (Closes `motion-*`, `data-*`, `int-*`, `sound-none`, and all `state-toast-*` rows.)
3. **Homepage components & `HomeScreen`:** Build `AnnouncementBanner`, `Hero` (3-card masked stack + tactile 5-stop/16-stop sheen CTAs), `InstallBar`, `CodeBlock` (monochrome syntax), `Types`, `Position`, `Expand`, `Other`, `CoursePromo`, and `Footer` to pixel parity at `1440×900@1x` and `390×844@2x`. (Closes `scr-home-*`, `state-home-*`, `int-hero-sheen`.)
4. **Stage 8 parity loop:** Serve the built clone on `http://127.0.0.1:4173`, drive all 5 Stage 6 scenarios with `--side clone`, run `Y manifest --side clone`, `Y lint-layers`, `Y compare`, `Y ledger sync`, `Y slop scan --side clone`, `Y restraint`, fix top misses (protected & P0 first) until machine checks settle, then hand off for `NEEDS PARITY JUDGE`.
5. **Idealization:** Empty plan (`idealize.json`: 0 changes), so no post-parity divergence step is required.

## Checks
- **Pixel (`pixel`):** `Y compare` at `channel_threshold: 16`, `max_diff_pct: 1.0%`, exact equal dimensions (`1440×900` desktop, `390×844` phone).
- **Motion (`timing`):** `Y compare` within `17 ms` or `5%` duration, `<= 0.05` curve deviation, equal declared easing, and interrupted `jump` within `0.05` of source.
- **Probes (`probe`):** Deep equality on all 22 runtime probes (stack counts/transforms/heights, hover timer pause/resume, swipe dismiss/flick/cancel/damping, close/action/headless dismiss, hotkey, banner dismissal).
- **Copy (`string`) & Tokens (`value`):** Exact match in `copy/catalog.json` + rendered DOM text, and exact token values referenced in CSS/components.
- **Layer integrity & restraint:** `Y lint-layers clone` (`0` errors), `Y restraint` (`0` noise breaches), `Y slop scan --side clone` (`0` new candidates).
- **Behaviour (`behavior`):** Verified by a fresh different-family judge against both live source and clone.

## Risks
- **Font metric parity (`Inter` and `Mono`):** Even slight glyph-width differences on `npm install sonner` or JSX code blocks can push pixel diff over `1.0%`. Mitigation: serve the exact `Inter` (`open:OFL-1.1`) and private reference `Mono` woff2 files via `assets/reference/` slots (`use: private`) and verify font loading before screenshots.
- **Dynamic banner countdown (`8 days left to join.`):** Both source and clone evaluate against `2026-12-18T23:59:59-08:00` so the rendered day count matches on the same run date.
- **Toast stack height & timing precision:** Rapidly triggering 4 toasts and interrupting mid-flight (`at: 0.3`, `at: 0.7`) requires `useLayoutEffect` height measurement and non-batched state flush (`flushSync` or immediate state update) so `toast-stack-metrics` and interrupt `jump` match source within tolerance.
- **Mobile `< 600px` toast width and horizontal swipe:** Ensure `touch-action: none`, `width: calc(100% - 32px)`, and `16px` mobile edge offsets match source pixel-for-pixel at `390×844@2x`.

## Out of scope
- **Documentation pages** (`/getting-started`, `/toaster`, `/toast`, `/styling`, and any `/[...slug]` Nextra docs routes, plus the mobile docs drawer `vaul` and Nextra docs dark-mode switcher): explicitly excluded per project scope; the `Documentation` link renders on the homepage as a link without cloning docs subpages.
- **Vercel Analytics (`/_vercel/insights/script.js`):** Third-party telemetry is omitted in the local clone.
- **Cross-framework ports and npm package publishing (`sonner/dist/styles.css` CSP packaging):** Out of scope; this clone is a standalone React web application reimplementing the toast engine and homepage.
