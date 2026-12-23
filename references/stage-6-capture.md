# Stage 6: Capture every screen and state

Drive the product exhaustively and keep the evidence. The small things are the product: the hover,
the toast, the pop-under, the empty state, what a new account starts with, what happens when you
delete everything. Whatever is not captured here will not be in the clone.

Safety first: read [safety.md](safety.md). Every action goes through `Y drive` or `Y act`. Use
[vocabulary.md](vocabulary.md) for examples of interactions and measurements.

## 1. Write the inventory before driving

`screens/inventory.json`: one row per thing to capture. Build it from the routes and windows found
in stage 5, the menus, and a first read-only walk through the product.

Use the list to find relevant states. Record blocked paths with the reason. Use `n/a` when
someone might reasonably expect a state that this product lacks.

| States | |
|---|---|
| default, scrolled, hover, press, focus (keyboard), selected, disabled | per control that has them |
| loading, empty, error, offline, partial, very long content, very many items | per surface |
| first run, onboarding, new-account defaults, signed out, permission prompts | per product |
| dark mode, reduced motion, phone width, narrow window, wide window | per surface |

Then the **interactions** and **flows**. Give each interaction and motion row a descriptive `term` and, once captured, its measured `value`: "rubber banding, 0.55 resistance, 300 ms
return" is a row someone can build and check.

| | |
|---|---|
| Keyboard | Tab order, shortcuts, what Escape and Enter do, focus after a dialog closes |
| Pointer | Drag, swipe, long press, right click, scroll behaviour, double click, hover intent |
| Window (desktop) | Move by dragging, resize to minimum, full screen, split, close and reopen, multiple windows, menu bar items, tray |
| Feedback | Toasts, notifications, sounds, badges, progress, copy-to-clipboard confirmations |
| Edges | The second item, the hundredth item, the last item deleted, undo, a slow network |
| Worst case | The longest name, an empty field, 200 items, a narrow window, text at 200 percent: where the layout breaks is part of what it is |
| Destructive and paid | Delete, archive, sign out, upgrade: on a scratch account, or up to the final confirm |
| Motion | Every enter, exit, layout shift and gesture that animates |

## 2. Web: scenarios

A scenario is a JSON file in `screens/scenarios/`. `Y drive <file>` runs it on each viewport from a
fresh browser context, and later runs the same file against the clone. Attached sessions keep their state.

```json
{
  "id": "home",
  "start": "/",
  "viewports": ["desktop", "phone"],
  "aliases": {"toast": {"source": "[data-toast-source]", "clone": "[data-toast]"}},
  "steps": [
    {"do": "shot", "screen": "home", "state": "default"},
    {"do": "shot", "screen": "home", "state": "full", "full": true},
    {"do": "hover", "on": "role=button[name='Render a toast']"},
    {"do": "shot", "screen": "home", "state": "cta-hover", "clip": "role=button[name='Render a toast']", "pad": 24},
    {"do": "trace", "name": "toast-enter", "on": "@toast", "props": ["transform", "opacity"],
     "trigger": {"do": "click", "on": "text=Render a toast"}, "max_ms": 1500},
    {"do": "shot", "screen": "home", "state": "toast-open"},
    {"do": "probe", "name": "toast-count", "js": "document.querySelectorAll('[role=status] li').length"},
    {"do": "key", "keys": "Tab"},
    {"do": "shot", "screen": "home", "state": "first-focus"}
  ]
}
```

| Step | Fields | Does |
|---|---|---|
| `navigate` | `url` | Go to a path or URL on the target's origins |
| `shot` | `screen`, `state`, `clip` (selector or `{x,y,w,h}`), `pad`, `full` | Settle, then screenshot; also saves the visible text. Id is `<screen>.<state>.<viewport>` |
| `hover`, `click`, `focus` | `on` | Pointer or focus on one element |
| `press`, `release` | `on` | Mouse down without up, for the pressed state; `release` lets go |
| `key` | `keys` (`"Escape"`, `"Meta+K"`) | A key or chord, subject to the key rule |
| `type` | `on`, `text` | Type into a field |
| `scroll` | `to` (selector), `y`, or `by` | Scroll the page or a container (`in`) |
| `drag` | `from`, `to` or `by` (`{dx,dy}`), `ms`, `steps`, `pointer` (`mouse` or `touch`), `hold` | A drag or swipe at a controlled speed |
| `wait` | `ms`, or `for` (selector) with `state` (`visible`, `hidden`), or `idle: true` | Wait for time, an element, or animations to finish |
| `trace` | `name`, `on`, `props`, `trigger` (a step), `max_ms`, `subtree`, `interrupt` (`{"at": 0.3}` or `{"at_ms": 120}`, optionally its own `trigger`) | Fire the trigger and record the element's animated properties every frame, plus the browser's own declared durations and easings. With `interrupt`, fire again part-way through and keep recording: the trace then shows whether the motion retargets from where it was or jumps |
| `record` | `name`, `trigger`, `ms`, `fps`, `clip` | Screencast frames for motion a trace cannot see (canvas, video, layout of many elements) |
| `probe` | `name`, `js` | Evaluate an expression and save its JSON value: counts, order, storage keys, computed values |
| `emulate` | `media` (`{"prefers-color-scheme": "dark"}`) | Media features |
| `resize` | `width`, `height` | Change the viewport mid-scenario |

- Selectors: `text=Exact text`, `text~=contains`, `role=button[name='…']`, `css=…` (the default),
  or `@alias`. Prefer `text=` and `role=`: they work on the source and the clone alike. When only a
  CSS hook exists, declare an alias with one selector per side.
- Any acting step may carry `class` (default `read`), `label`, and `only: ["desktop"]`.
- A page that renders after load (most apps): begin with
  `{"do": "wait", "for": "<something that only exists once it has rendered>"}` and
  `{"do": "wait", "idle": true}` before the first shot, or the shot catches it mid-entrance.
- One scenario per surface or flow, short enough to re-run in under a minute. Later states should
  not depend on fragile earlier ones: start a new scenario from a URL where you can.
- A step that fails stops that viewport's pass; fix the scenario and re-run. Earlier captures stay.
- Logged-in web apps: `Y drive --attach <endpoint>` drives a browser that is already signed in. The
  account is then `real`: the key rule and the mutation rules apply in full.

A trace watches one element: the first that matches `on`. In a stack or a list the element that
moves is often not the first (the front toast stays put while the ones behind it fan out), and a
trace of the wrong one records nothing: `Y drive` says so, and the gate rejects a motion entry
with no duration. Select the element that moves (`css=[data-index='1']`, `css=li:nth-child(2)`),
or write one trace per element.

Interruption: for anything a user can trigger twice quickly (a toast, a toggle, a menu, a drag
release), trace it once plainly and once with `interrupt` at 0.3 and at 0.7 of its duration. A
source that retargets smoothly and a clone that restarts from zero look identical in every
screenshot and feel completely different.

Timing: use `trace` wherever the motion is CSS or Web Animations; it reads the declared duration
and easing exactly. Use `record` (frames at 60 fps) for everything else and run `Y motion` on it.
Write down both the duration and the easing; "about 300 ms" is not a measurement.

## 3. Desktop apps

- **Electron.** The renderer is a web page. If the user agrees to a relaunch, start the app with
  `--remote-debugging-port` and use `Y drive --attach` and `Y measure --attach`: scenarios, traces
  and probes all work inside it. Window chrome, the menu bar, the tray and native dialogs are
  captured through cua-driver.
- **Before any desktop capture**, read the cua-driver section of [instruments.md](instruments.md):
  one session label for the whole capture, and a virtual display when the Mac's screen may be
  locked or in use. On a locked or covered screen the screenshots freeze while the accessibility
  tree keeps moving, and nothing warns you.
- **Native.** cua-driver: `get_window_state` for a screenshot plus the accessibility tree of one
  window, element-targeted `click` and `set_value`, `invoke_menu` to walk every menu,
  `set_window_frame` for resize behaviour. Wrap every action in `Y act`, and register each
  screenshot with `Y manifest add`.
- **Motion.** Record the window at 60 fps and run `Y motion <video> --crop …` (commands in
  [instruments.md](instruments.md)).
- Walk every menu-bar item and write each as a row, including the disabled ones: menus are the
  product's own inventory of what it can do.
- On a real account without permission to mutate, shortcuts are read from menus and help, never
  pressed.

## 4. Mobile

Use the host's device tools to open the app, and capture each screen as a screenshot and each
motion as a screen recording. Register them with `Y manifest add`; viewport is the device.

## 5. Build the manifest and the flow map

`Y manifest` rebuilds `screens/manifest.json`, `screens/copy.json` and the coverage numbers. Keep
going until nothing in the inventory is `planned`.

Then tie the earlier stages to what you captured: `Y voice map` suggests, for each loved item and
complaint, the screens and states it is about; confirm them in `voice/voice.json`. Check that
every soul decision in `intent/soul.md` has a capture that shows it, at its measured values. A
soul decision with no capture cannot be protected: capture it now.

Write `screens/flows.md`: the flow map. One section per flow: the trigger, each step as
`screen.state → action → screen.state` with the capture id, and where it can fail or be cancelled.
Include the map of navigation: which surface opens which.

## Done when

No inventory row is `planned`; every `n/a` and `blocked` has a reason; `manifest.json` verifies
(every file exists, sizes read from the images); every motion entry has a measured duration;
`flows.md` exists; `actions.jsonl` shows what was done and holds no unpermitted mutation;
`reports/stage-6.md` lists what could not be captured. Check: `Y check --stage 6`.
