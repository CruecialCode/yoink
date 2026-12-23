# Stage 6: Capture every screen and state

Drive the product exhaustively and keep the evidence. The small things are the product: the
hover, the toast, the empty state, what a new account starts with, what happens when you delete
everything. Whatever is not captured here will not be in the clone.

## Inputs

- Routes and windows from [stage 5](05-build.md), sitemap routes and walkthrough frames from recon.
- `target.yaml` safety rules: every action is classified and logged, and mutations are blocked
  unless allowed for that account.
- `intent/soul.md` and `voice/voice.json`, so every soul decision and voice item gets a capture.

## How it works

1. **Inventory first.** Before driving, write one row per surface times state: default, hover,
   press, focus, selected, disabled, loading, empty, error, offline, very long content, first run,
   new-account defaults, dark mode, reduced motion, phone width. Each row ends `captured`, `n/a` or
   `blocked`, with a reason. Writing `n/a` is how you prove you looked.
2. **Interactions and flows.** Keyboard, pointer, window behaviour, feedback, edge cases, worst
   cases, destructive and paid flows (on a scratch account, or up to the final confirm), and every
   motion. Each gets a vocabulary term and a measured value.
3. **Web: scenarios.** A scenario is a JSON file of steps (`shot`, `hover`, `click`, `key`,
   `drag`, `trace`, `record`, `probe` and more). `Y drive` runs it on each viewport, and later runs
   the same file against the clone. Traces record animated properties every frame, and with an
   interruption they show whether motion retargets or jumps.
4. **Desktop and mobile.** Electron renderers are driven like web pages over a debugging port;
   window chrome, menus and native UI go through cua-driver, wrapped in `Y act`. Mobile uses the
   host's device tools. Every capture made outside `Y drive` is registered with `Y manifest add`.
5. **Manifest and flow map.** Rebuild the manifest, map voice items to captures, and write the
   flow map: each flow as `screen.state → action → screen.state`, with where it can fail.

## Commands

```bash
Y drive screens/scenarios/home.json          # shots, text, traces, probes, frames
Y drive <scenario> --attach <endpoint>       # a signed-in browser or Electron renderer
Y act --stage 6 --account <id> --class read --label "<what and why>" -- <command>
Y motion <video | frames-dir> --crop x,y,w,h # duration and easing from 60 fps frames
Y manifest add --kind shot --file F --screen S --state T --viewport V
Y manifest                                   # screens/manifest.json, copy.json, coverage
Y voice map                                  # suggest the captures each voice item is about
Y report 6
Y check --stage 6
```

## Outputs

| File | Holds |
|---|---|
| `screens/inventory.json` | Every surface and state, each captured, `n/a` or `blocked` with a reason |
| `screens/scenarios/*.json` | The scenario files, reused against the clone in stage 8 |
| `screens/manifest.json`, `screens/copy.json` | Every capture with its id, file, size and timing; every string |
| `screens/shots/`, `screens/motion/`, `screens/probes/` | The evidence itself |
| `screens/flows.md` | The flow map and the navigation map |
| `actions.jsonl` | Every action taken, classified, with its decision |

## Pass criteria

- No inventory row is still `planned`; every `n/a` and `blocked` has a reason.
- The manifest verifies: every file exists, and sizes are read from the images.
- Every motion entry has a measured duration.
- `flows.md` exists, and `actions.jsonl` holds no unpermitted mutation.
- The report lists what could not be captured.
- `Y check --stage 6` passes.

Full contract: [references/stage-6-capture.md](../../references/stage-6-capture.md)
