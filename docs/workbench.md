# Product workbench

Use the [portable skill](../skills/yoink/method.md) on its own for most work. This guide covers the private tooling, older product studies and full pipeline. Commands start at the repository root.

## Quick start

Try the two-minute study locally. The CLI needs Node 18+. Use Node 22.12+ for the portable scripts and Ghost. The hover example requires desktop Chromium.

```sh
yoink_tool() { node "$PWD/scripts/yoink.mjs" "$@"; }
yoink_tool help
npm exec --yes --package=@design-intelligence/ghost@0.37.0 -- node scripts/yoink.mjs check --study examples/hover-gap
node examples/hover-gap/verify.mjs
npm exec --yes --package=@design-intelligence/ghost@0.37.0 -- ghost pull brand --package examples/hover-gap/.ghost --no-events --no-materials
```

Or install Yoink once for your agents. The installer links the skill into each host folder it recognizes.

```bash
gh repo clone CruecialCode/yoink ~/.yoink/repo && sh ~/.yoink/repo/scripts/install.sh
```

Give your agent a reference.

> yoink https://example.com

For a full run by hand, start with a fresh run directory.

```bash
yoink_tool() { node "$HOME/.yoink/repo/scripts/yoink.mjs" "$@"; }

yoink_tool init example --name Example --kind web --url https://example.com
export YOINK_RUN="$PWD/runs/example"

yoink_tool measure https://example.com         # fonts, type, palette, spacing, motion: what actually renders
yoink_tool tokens draft                        # role-named tokens proposed from the measurements
yoink_tool slop scan                           # candidates for defaults nobody chose
yoink_tool drive screens/scenarios/home.json   # every state, with traces of every animation
yoink_tool ledger import --from manifest       # the evidence becomes ledger rows
yoink_tool scaffold clone --stack web          # the layered clone, seeded from the run
yoink_tool check                               # the gate: what is missing, unmeasured or unproven
```

`yoink_tool help` lists every command. Requirements: Node 18 or later and git. Chrome (or any Chromium) is
used to measure and drive web pages. [REA](https://github.com/morluto/rea), cua-driver and ffmpeg
are used when present. Yoink itself has no npm dependencies; stage 7 runs
`@design-intelligence/ghost@0.37.0` via `npx` (or global `ghost`) when building or validating a
`.ghost/` package.

## Install and auto-update, per host

The installed skill is one git clone at `~/.yoink/repo`, linked into each host's skills folder, so
one update reaches every host. The installed entry point runs `scripts/yoink-update` (at most once every 10 minutes
unless `--force`): a fast-forward pull with the fetch held to 10 seconds, skipped when there are
local changes, never failing the run. It prints the commit in use, which every stage report
records, and tells the agent to re-read `SKILL.md` when the update changed it.

| Host | Loads the skill from | Covered by `install.sh` |
|---|---|---|
| Claude Code | `~/.claude/skills/yoink` (or `$CLAUDE_CONFIG_DIR/skills`) | yes |
| Codex | `~/.codex/skills/yoink` (or `$CODEX_HOME/skills`) | yes |
| Cursor | `~/.cursor/skills/yoink` | yes |
| T3 Code | The Claude Code and Codex homes its providers run with | yes |
| Antigravity | `~/.agents/skills/yoink` (inferred; pass `--dir` for a custom skills folder) | yes (or `--dir`) |
| Other harnesses | `~/.agents/skills/yoink` | yes |
| Any other folder | `<folder>/yoink` | `--dir <folder>` |
| Any host, pinned | `npx skills add CruecialCode/yoink` (a copy; does not auto-update) | n/a |

Running `install.sh` again is safe: it updates the clone, replaces only symlinks named `yoink`, and
never touches a real folder. `--dry-run` previews, `--uninstall` removes the links. See what is
running with `yoink_tool version`; turn auto-update off for a session with `YOINK_NO_UPDATE=1`. Per-host
details: [docs/hosts.md](../docs/hosts.md).

Because the skill updates itself and then drives real apps, push access to this repository decides
what it does next. Keep that access as tight as access to the accounts it drives.

## The optional product pipeline

Ten stages, in order. Each writes its outputs and a report into the run folder, then passes a gate
(`yoink_tool check --stage N`). Stages are resumable: `yoink_tool status` says what exists and what is next.

| # | Stage | What it produces | Guide |
|---|---|---|---|
| 0 | Intake | `target.yaml`: surfaces, accounts, what may be touched; the instruments on this machine | [00-intake](../docs/stages/00-intake.md) |
| 1 | The team's own words, and recon | Quotes and intent from the team; nine kinds of public material, cited in `RECON.md` | [01-team-and-recon](../docs/stages/01-team-and-recon.md) |
| 2 | Voice of users | Loves and complaints, clustered, counted and quoted | [02-voice](../docs/stages/02-voice.md) |
| 3 | Taste, measured | Role-named tokens, numeric rules, a live canvas | [03-taste](../docs/stages/03-taste.md) |
| 4 | Human intent and slop | Every choice ruled human signal, convention or slop; `soul.md` | [04-intent-and-slop](../docs/stages/04-intent-and-slop.md) |
| 5 | How it is built | Stack, data model, API map; the team's claims settled | [05-build](../docs/stages/05-build.md) |
| 6 | Capture every screen and state | An inventory, then shots, traces and flows for all of it | [06-capture](../docs/stages/06-capture.md) |
| 7 | Spec, plan and `.ghost/` | The parity ledger, the idealization plan, builder guidance, the scaffold | [07-spec-and-ghost](../docs/stages/07-spec-and-ghost.md) |
| 8 | Parity and rubric | Side-by-side rounds until the ledger is done; a seven-dimension score | [08-parity-and-rubric](../docs/stages/08-parity-and-rubric.md) |
| 9 | Make it ours | Our brand through the layers and seams, with the source's restraint kept | [09-make-it-ours](../docs/stages/09-make-it-ours.md) |

Two safety rules hold throughout. Every action against the target is classified and logged before
it runs, and nothing that changes a real account runs unless `target.yaml` allows it. And
captures never leave the run folder, which ignores itself in git, except through `yoink_tool promote`,
which scrubs text and re-checks (always review images, recordings and usage rights by eye before
sharing).

## An earlier Sonner run

In an earlier cold run, an agent given the former product playbook ran Yoink end to end
on [Sonner](https://sonner.emilkowal.ski), Emil Kowalski's toast component, built the clone from
the layered scaffold, and had its work judged by fresh sessions from a different model family than
the builder. Sonner is small, public and rich in motion and micro-interaction (stacking, expand on
hover, swipe to dismiss), and its author has written about how it was built, so every stage is
exercised. The runner's brief is [docs/proof/runner-sonner.md](../docs/proof/runner-sonner.md), and
the promoted run lives in [examples/sonner/](../examples/sonner/).

| Measure | Result |
|---|---|
| Ledger rows matched, improved or diverged on purpose | 97.9% (320 of 327 matched; 0 improved, 0 diverged) |
| Hard rows matched (pixel, timing, probe, behaviour) | 94.8% (109 of 115) |
| Protected soul rows matched (changes to protected rows) | 100.0% (30 of 30 matched; 0 changed) |
| Judge model family (builder family) | anthropic (`claude-fable-5-2`; builder google `gemini-4-neon`) |
| Pass bar met | Yes, 7 of 7 dimensions pass on Round 5 ([rubric report](../examples/sonner/rubric/report.md)) |

| Rubric dimension | Computed | Judge | Final | Bar |
|---|---|---|---|---|
| Fidelity | 9.5 | 9 | 9 | >= 9 |
| Human signal | 10 | 10 | 10 | >= 9 |
| Slop | 10 | 10 | 10 | >= 8 |
| Complaints | 10 | 9 | 9 | >= 8 |
| Loved | 10 | 10 | 10 | >= 8 |
| Restraint | 10 | 9 | 9 | >= 8 |
| Evidence | 10 | 8 | 8 | >= 8 |

Side by side with an AI-generated landing page ([examples/ai-video-studio/](../examples/ai-video-studio/),
a Lovable template), the 98-entry slop catalog separates crafted software from generator defaults:

| Target | Scan candidates (weighted) | Ruled `slop` (weighted) | Measured clutter |
|---|---|---|---|
| [Sonner](../examples/sonner/reports/stage-4.md) | 1 (1) | 0 (0) | 17 text styles, 10 colours, 36 bordered, 0 pills, 3 shadows, 5 animations |
| [AI Video Studio](../examples/ai-video-studio/reports/stage-4.md) | 20 (40) | 17 (34) | 43 text styles, 48 colours, 165 bordered, 140 pills, 16 shadows, 28 animations |

## Documentation

| Read | For |
|---|---|
| [SKILL.md](../SKILL.md) | The installed entry point |
| [docs/stages/](../docs/stages/) | One human guide per stage: purpose, inputs, commands, outputs, pass criteria |
| [docs/design-rationale.md](../docs/design-rationale.md) | Why Yoink is shaped this way |
| [docs/slop-catalog.md](../docs/slop-catalog.md) | The 98-entry catalog: schema, signals, guardrails, how to grow it |
| [docs/rubric.md](../docs/rubric.md) | The seven dimensions, how scores are made, the judge rule, pass bars |
| [references/](../references/) | The full contracts: one file per stage, plus recon, `.ghost/`, ledger, layers, safety |
| [docs/inputs.md](../docs/inputs.md) | What was learned from each inspiration, and where it lives here |
| [docs/field-notes/](../docs/field-notes/INDEX.md) | Lessons from real runs, and where each one landed |
| [CHANGELOG.md](../CHANGELOG.md) | What changed, release by release |

## Development

```bash
node --test tests/                    # the whole suite, offline
node scripts/yoink.mjs check-secrets  # secret check on tracked files
node scripts/yoink.mjs hooks install  # secret check before every commit
```

The suite stays small on purpose. Tests guard secrets and scrubbing, the safety tripwires, the
CLI, and the core ledger, rubric, gate and slop-separation contracts. Design quality is judged by
the rubric and a different-family judge looking at real captures, not by snapshot or UI tests.
Code layout and the contributor contract: [docs/dev.md](../docs/dev.md).

## Inspirations and credits

Yoink is original code. These shaped its ideas, and are credited with thanks. What was taken
from each, and where it lives, is in [docs/inputs.md](../docs/inputs.md).

- [REA, Reverse Engineer Anything](https://github.com/morluto/rea): the forensic kit Yoink calls
  for bundles, binaries and live windows, and the idea of a reconstruction obligation ledger.
- [extract-taste](https://github.com/ibelick/skills) by [@Ibelick](https://x.com/Ibelick): taste
  is measured and shown, never described, and a hard gate keeps it honest.
- [Hallmark](https://github.com/Nutlope/hallmark): tiered gates, lint in a real browser,
  overrides on the record, and a reviewer in fresh context.
- [Emil Kowalski](https://emilkowal.ski): the polish workflow (worst-case data, layout shift,
  motion rules, Before, After and Why tables) and Sonner itself.
- [Anthropic's `frontend-design` skill](https://github.com/anthropics/skills): ground the design in
  the subject, and name where the generated centre currently sits.
- [@rakshaa_t](https://x.com/rakshaa_t): a North Star screen whose rules are extracted and
  approved, components before screens, motion prototyped first.
- [@poteto](https://x.com/poteto): you can only ask for what you can name. The source of
  [references/vocabulary.md](../references/vocabulary.md).
- [Fieldwork](https://fieldwork.software/writing/slop-mountain): Slop Mountain, on why model
  judges converge on the average, which is why Yoink's judges score against the source.
- [Ghost](https://github.com/block/ghost) by Block (`@design-intelligence/ghost`, Apache 2.0): the
  package format for `.ghost/`, and the lesson that brand intent is authored from evidence, never
  inferred by scanning.

## License

[MIT](../LICENSE).
