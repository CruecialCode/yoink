# yoink

When you ask an agent to recreate something you admire, it usually imitates the surface and misses the decisions that actually made the original work. A screenshot looks close, or a summary reads fine, while the timing, feel, or edge-case behavior falls apart.

**Yoink is my answer.** It is an agent skill and workbench for studying a reference (software, UI, motion, sound, design, a physical object, writing, film craft, a team's workflow, or a practitioner's judgment) and reproducing what makes it work. Everything starts from one question: what would give the copy away to someone who knows the original by heart?

**This repository is the public development home and workbench.** It holds the skill sources, the instrumented product workbench, the documentation, the proof studies, the lab, and the test suites. If you only want the portable skills without the workbench, install them from [yoink-skills](https://github.com/CruecialCode/yoink-skills).

**Both repositories are being continuously maintained.** Changes are built, tested, and pruned here first, then published to `yoink-skills`.

## install

If you just want the portable skills, use [yoink-skills](https://github.com/CruecialCode/yoink-skills) instead (`npx skills add CruecialCode/yoink-skills --skill yoink`, or `--skill '*'` for all 12).

To install directly from a local checkout of this repository:

```sh
gh repo clone CruecialCode/yoink ~/.yoink/repo
sh ~/.yoink/repo/scripts/install.sh --dry-run
sh ~/.yoink/repo/scripts/install.sh
```

The install script needs Node 22.12 or newer. It symlinks `~/.yoink/repo` into your agent skill folders. Review the `--dry-run` output before applying the links.

The root [SKILL.md](SKILL.md) entry point updates your local checkout on a new run and loads the portable skill at [skills/yoink/method.md](skills/yoink/method.md). Keep a checkout installation and a standalone `yoink-skills` installation in separate projects if your agent host would see both. See [docs/hosts.md](docs/hosts.md) for host details.

## get started

Two steps:

1. Clone this repository to `~/.yoink/repo`, inspect the dry run, and run `scripts/install.sh`.
2. Invoke `$yoink` in Codex or `/yoink` in Claude Code on a reference you want to study or rebuild.

The main skill works on its own and pulls in the companion skills when a domain calls for them. If you need help checking access for a reference, fixing host discovery, or walking through a first run, use [`yoink-setup`](skills/yoink-setup/SKILL.md).

## usage

Start a task with `$yoink` in Codex or `/yoink` in Claude Code, point it at the reference, and say how far you want to go.

A run only goes as deep as you ask. It can end with a direct answer, a study of how a reference works, a builder's brief, a faithful working copy, or a reusable skill (`yoink-distill` turns a practitioner's judgment into a portable skill).

For a single craft question, the portable skill is enough. For live software or full product replicas, the root [SKILL.md](SKILL.md) also pulls in the workbench references under `references/` for safety checks, coverage tracking, local artifact inspection, and ongoing runs. See [references/product.md](references/product.md) and [docs/workbench.md](docs/workbench.md).

## the approach

Yoink works from evidence, not imitation by eye:

1. Experience the original directly and pin down the exact edition and conditions.
2. Follow the [source trail](skills/yoink/references/sources.md) (credits, interviews, help articles, release notes, and community discussions) back to the people and decisions behind it.
3. Set up an [instrument](skills/yoink/references/instruments.md) that can see or hear the difference instead of guessing.
4. Find two explanations that both fit what you observed, then test the case where they diverge.
5. Tie every important "because" to evidence, or mark it clearly as a hunch.
6. Build a complete slice early, compare it against the original under matching conditions, and fix the first consequential difference.
7. For full replicas, track coverage across quiet states, interruptions, and exceptions.
8. Report clearly what remains different, substituted, or unknown.

## skills

The core skill lives at [skills/yoink/method.md](skills/yoink/method.md) and is loaded through the root [SKILL.md](SKILL.md). Eleven companion skills live beside it in `skills/`. The core skill routes to them as needed, or you can invoke any of them directly.

| skill | what it does |
| --- | --- |
| [`yoink`](skills/yoink/method.md) | Study a reference or compare a field and reproduce what makes it work. |
| [`yoink-code`](skills/yoink-code/SKILL.md) | Reproduce authorized software behavior, a data format, a transformation, or a local component contract. |
| [`yoink-design`](skills/yoink-design/SKILL.md) | Reconstruct the visual logic of a layout, brand, graphic, illustration, presentation, photograph, or color grade. |
| [`yoink-distill`](skills/yoink-distill/SKILL.md) | Turn a practitioner's demonstrations, drafts, edits, transcripts, or repeated decisions into a portable agent skill. |
| [`yoink-motion`](skills/yoink-motion/SKILL.md) | Recreate timing, movement, interruptions, or cuts from recordings, measured positions, or live interactions. |
| [`yoink-object`](skills/yoink-object/SKILL.md) | Reconstruct the proportions, geometry, construction, and tactile choices of a physical object. |
| [`yoink-setup`](skills/yoink-setup/SKILL.md) | Install or configure Yoink, check access for a reference, repair agent discovery, or guide a first run. |
| [`yoink-sound`](skills/yoink-sound/SKILL.md) | Rebuild a sound, chime, instrument, production choice, or mix from a reference. |
| [`yoink-test`](skills/yoink-test/SKILL.md) | Test a replica, extracted rule, or learned skill for fidelity and transfer using blind checks and fresh builder trials. |
| [`yoink-ui`](skills/yoink-ui/SKILL.md) | Recreate an app, website, control, or interaction across states, input devices, interruptions, persistence, and layout. |
| [`yoink-workflow`](skills/yoink-workflow/SKILL.md) | Recover a team's working process from real cases, handoffs, traces, notes, or corrections. |
| [`yoink-writing`](skills/yoink-writing/SKILL.md) | Reconstruct how a piece of writing earns a response across audience, evidence, order, and voice. |

## the workbench

Beyond the 12 portable skills, this repository holds the tooling and records used to run deep product studies and develop Yoink itself:

- `scripts/yoink.mjs` is the command dispatcher for instrumented product runs, paired with reference manuals and stage guides (0 through 9) in `references/`. Start with [references/product.md](references/product.md) and [docs/workbench.md](docs/workbench.md).
- `docs/` holds the design rationale, [development guide](docs/dev.md), [host notes](docs/hosts.md), [field notes](docs/field-notes/INDEX.md), rubric, slop catalog, stage notes, and track guides.
- [proof/](proof/) holds replayable proof studies, and `examples/`, `templates/`, `tests/`, and `release-tests/` hold fixtures and verification suites.
- [lab/](lab/) holds the blind evaluation harness used to test skill changes.

Keep personal captures, accounts, and private studies local to your own runs. They do not belong in the repository or in the portable skill distribution.

## how yoink and yoink-skills fit together

I maintain two repositories so people who just want the skills do not have to pull down the workbench:

- `CruecialCode/yoink` (this repository) is where Yoink is developed, tested, and extended, including the instrumented product workbench and internal documentation.
- [CruecialCode/yoink-skills](https://github.com/CruecialCode/yoink-skills) is the public package people install. It ships the 12 portable skills, the offline installer, versioned release ZIPs, the proof studies, the lab, and the [project site](https://cruecialcode.github.io/yoink-skills/).

Changes are built and proven in `yoink`, then shipped through `yoink-skills`.

## dream

Yoink stops at a faithful baseline so you know what actually made the original work before you change it.

When you want to preserve that faithful copy and take a separate version in a new direction on purpose, pair it with [Dream](https://github.com/CruecialCode/dream).

## maintenance

Both `yoink` and `yoink-skills` are being continuously maintained.

I maintain the skills through evidence rather than guesswork. The [lab](lab/) runs blind comparisons of builder answers with and without the skill, and you can judge pairs yourself on the [lab page](https://cruecialcode.github.io/yoink-skills/lab/). Before adding advice to a skill, I try deleting some first. Tooling changes start from real failing cases. See [docs/dev.md](docs/dev.md) and [CHANGELOG.md](CHANGELOG.md).

## license

[MIT](LICENSE)
