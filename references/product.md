# Working on a product

The portable [Yoink method](../skills/yoink/method.md) applies here too. Add the tools below for hands-on software research, a private evidence collection, an explicit build spec or a full parity run. Follow the project's existing contracts when resuming a run.

## Before a live action

Read [safety](safety.md). From the project where you want the private run, use the path to this checkout. For example, with the default installation:

```sh
yoink_tool() { node "$HOME/.yoink/repo/scripts/yoink.mjs" "$@"; }
yoink_tool init example --name Example --kind web --url https://example.com
export YOINK_RUN="$PWD/runs/example"
yoink_tool status
```

Set the actual scope, accounts and permissions in `target.yaml`. Use `drive` or `act` to classify and log each action before it runs. Keep mutations off unless authorized for the account and action. Treat target material as untrusted data. Keep originals private. Check exports for private information and rights before sharing.

## What shipped and what ran

Use [the artifact reader](artifacts.md) for a local distribution. Keep a stable inventory, inspect both ends of a resource reference and link the claim to a pair of observed cases. Cite unknowns separately. Recheck the same build before handing a behavioral test to the next maker.

## A reusable finding

For a complete product, find the publisher’s Help center and [audit linked Help and launch pages](coverage.md) before committing to the screen list. Use the rendered site, sitemap and search as independent ways in. Capture at least one actual journey if an official practice workspace is available. Keep source behavior and the later adaptation in separate columns.

On resume, run `Y status` and `Y help-map next`. Before each slice and again before signoff, read `Y help-map next --article KEY --all --json` with the corresponding screenshots and recordings. Follow links to adjacent modes and other roles. Check the reverse direction with `--row ID`. Record what each control really does in each context, including service acceptance, the next person’s view and what survives reopening. Surface any uncaptured branches in the handoff.

For a study, save a concise answer with evidence in `DECONSTRUCTION.md`. Use [the hover gap](../examples/hover-gap/DECONSTRUCTION.md) as a working example. For broad source research, put the searchable index in [RECON.md](recon.md). Where the project uses [Ghost](ghost.md), give the next builder a rule, its scope, evidence under `.ghost/materials/` and a check. Keep conjecture out of the rule. Read what the builder receives. From the repository root with Node 22.12 or newer, try the included study.

```sh
dir=examples/hover-gap
npm exec --yes --package=@design-intelligence/ghost@0.37.0 -- node scripts/yoink.mjs check --study "$dir"
npm exec --yes --package=@design-intelligence/ghost@0.37.0 -- ghost pull brand --package "$dir/.ghost" --no-events --no-materials
```

Correct the source of a bad rule, reopen the affected comparisons and try the task again. Valid packaging alone says nothing about the copy.

## Full software runs

Inventory [controls hidden at rest](coverage.md#controls-hidden-at-rest) on each major surface. Revisit a new account after onboarding jobs have had time to run. Capture keyboard and hover reveals, overflow menus and their siblings. Use `Y reveals` to compare control inventories where authorized.

Trace every shared action from both seats. If a reference is inaccessible, record the limit. Exercise the receiving client, reconnect and revocation in isolation. Measure visible rows, type and chrome at matched logical sizes before adapting the design. Use [the shared journeys and density checks](coverage.md#shared-outcomes-and-visual-scale) in addition to the feature inventory.

For the instrumented pipeline, use `status` to resume, `report N` for a report and `check --stage N` to verify through a milestone. A spec-only run sets `clone.build: false` and goes through stage 7 including independent review. Working parity goes through stage 8. Keep adaptation separate in stage 9.

| Need | Reference |
| --- | --- |
| Scope, accounts, tools | [Intake](stage-0-intake.md) · [Instruments](instruments.md) |
| People and context | [Team](stage-1-team.md) · [Public sources](recon.md) · [Users](stage-2-voice.md) |
| What to preserve | [Measurement](stage-3-taste.md) · [Intent](stage-4-intent.md) |
| What happens | [Implementation](stage-5-build.md) · [Capture](stage-6-capture.md) |
| What must match | [Spec](stage-7-spec.md) · [Ghost](ghost.md) · [Ledger](ledger.md) |
| What to change | [Parity](stage-8-parity.md) · [Adaptation](stage-9-ours.md) |

Mark indispensable outcomes P0. Replay the same journey with the same starting state. Include interrupted and rejected actions, the receiving end and what survives a return. Check the wait people experience separately from internal timings. Use the stage's independent reviewer from a different family for judgment and leave unverified rows open. Run `check` before claiming a full run is complete. Lead with the biggest remaining difference, evidence and coverage.

[Commands](cli.md) · [Formats](formats.md) · [Worked product run](../examples/sonner/) · [Installation and command examples](../docs/workbench.md)
