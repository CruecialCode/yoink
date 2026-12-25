# Changelog

All notable changes to Yoink are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

- [Simplify without losing anything](skills/yoink/references/kept.md). List every ability and how people find it, then run `node scripts/kept.mjs LIST.tsv`. It fails when one goes missing, gets harder to find or takes more steps without the owner's own words. Then [walk real jobs](skills/yoink/references/kept.md#the-list-looks-back-jobs-look-forward) taken from what users write to each other: a complete list can still leave the work undone. `Y idealize check` asks the same of every planned change.

- [Check small movements against a second landmark](skills/yoink-motion/references/cues.md#did-the-subject-shift-with-the-camera) with `Y motion --cue change --anchors x,y,x,y`. Uncertain matches leave a gap. Package studies repeat both measurements.

- [Trace the shortest bundle chain](references/artifacts.md#follow-a-chain) between two Unity declarations. See which paths return to the start and keep direct dependency checks within their original build.

- [Check a measured cue](references/artifacts.md#repeat-a-number-in-the-footage) against the exact recording and window cited in a package study. Linking repeats the measurement and keeps the source and report together.

- Measure a flash or colour change on the original presentation clock with [`Y motion --cue`](skills/yoink-motion/references/cues.md). A return to the first frame now retains the intervening motion.

- Inspect local packages, trace resource declarations in either direction and compare revisions with [`Y artifact`](references/artifacts.md). Tie claims to time ranges, PNGs or probe values. Reopen a match when its evidence changes.

- Rewrite the portable skill around direct observation, source material and a working copy. Keep the full product pipeline available in the [workbench](docs/workbench.md).
- Detect changes to the portable skill when the installed clone updates. Load it from [the private entry point](SKILL.md).
- Add a [Sana Learn model](proof/sana/), a separate Dream experiment and [blind trials for maintainers](lab/).

## 0.1.0 - 2026-12-16

The first release: the full pipeline, its contracts, scripts and gates.

### Added

- **A ten-stage pipeline**, each stage with a reference contract, a report template and a gate
  (`Y check --stage N`): intake, the team's own words, voice of users, taste measured, human
  intent and slop, how it is built, capture every screen and state, spec and plan, parity and
  rubric, and make it ours. Stages are resumable and idempotent, and `Y status` says what is next.
- **The parity ledger** (`Y ledger`): one row per screen, state, element, interaction, motion,
  sound, string and behaviour, imported from the evidence and verified against it. A row is
  matched only by a pixel diff, a timing trace, a probe or a judge from another model family.
- **Measurement instruments**: `Y measure` (computed fonts, type, palette, spacing, transitions
  and keyframes in headless Chrome), `Y css`, `Y render`, `Y sample`, `Y drive` (scenario files
  that drive source and clone alike, with traces of every animation), `Y motion`, `Y asar`,
  `Y compare`, `Y manifest`, `Y api` and a live taste canvas (`Y canvas`).
- **A 98-entry sourced slop catalog** in seven areas (visual, layout, copy, motion, interaction,
  imagery, code), drawn from 43 public sources. Every entry names the default it collapses to and
  when it is usually intentional. `Y slop scan`, `Y slop lint`, and `Y slop refresh` with a
  review queue.
- **Human intent ruling** (`Y intent`): every choice classed as human signal, convention or slop.
  Slop needs a catalog hit plus two more kinds of evidence, and `defended`, `loved` or `consistent`
  evidence overrides the catalog. A blind judge from another family rules on unclear items. The
  product's defining decisions become `soul.md` and protected ledger rows.
- **Voice of users** (`Y voice`): loves and complaints clustered, counted, ranked and quoted with
  links, each complaint given a disposition.
- **The idealization plan** (`Y idealize`): every intended difference cites a complaint or a slop
  ruling, draws its replacement from the product's own signals, and stays within a budget of
  15 percent of rows and zero protected rows.
- **The rubric** (`Y rubric`): seven dimensions (fidelity, human signal, slop, complaints, loved,
  restraint, evidence), each the lower of a computed score and a different-family judge's score,
  in build mode or spec-only mode (`clone.build: false`).
- **Recon**, part of stage 1: a SOURCES checklist of nine kinds of public material (careers pages,
  team posts, help centre, API and MCP docs, walkthrough videos with frames and timestamped
  transcripts, changelogs, trust and status pages, packages, bundles and sitemaps), written up in
  `recon/RECON.md` with every source cited. Public material only.
- **The `.ghost/` target package and curator loop**: stage 7 writes builder guidance in Ghost's
  `ghost.package/v1` format (pinned to `@design-intelligence/ghost@0.37.0`) from observed
  evidence only, with `templates/ghost/`. Builders gather and pull from it, judges review against
  it, our own brand package wins any conflict once a clone becomes ours, and every correction
  becomes a small cited commit routed to the target, to us, or to Yoink.
- **A layered clone scaffold** (`Y scaffold`, `Y lint-layers`, `Y tokens`): tokens, components,
  screens, copy, asset slots and behaviour behind adapters, with a font and asset licensing tree,
  seams for making it ours, and restraint rules checked by `Y restraint`.
- **Safety on real accounts** (`Y act`): every action classified and logged before it runs,
  mutations blocked unless `target.yaml` allows them, and a tripwire for risky labels.
- **Secrets never leave a run**: runs ignore themselves in git, `Y promote` scrubs and re-checks,
  and `Y check-secrets` runs as a pre-commit hook (`Y hooks install`).
- **Auto-update** (`scripts/install.sh`, `scripts/yoink-update`, `Y update`, `Y version`): one
  clone linked into every host's skills folder, fast-forwarded at the start of each run without
  ever blocking it.
- **Documentation**: a README, a human guide per stage in `docs/stages/`,
  `docs/design-rationale.md`, `docs/slop-catalog.md`, `docs/rubric.md`, and an MIT licence.
- **Field-note hardening** from real runs (a brand pass, an Electron desktop app, a visual
  style-forensics loop): design credits first, tokens from built CSS, rendering app shells, a
  font licensing tree, key checks before generation, reviewer personas, a contact sheet,
  cua-driver on a locked screen, large Electron bundles, spec-only rubric mode, judge fallback
  across families, and the style-forensics workflow. Each note and where it landed is in
  `docs/field-notes/INDEX.md`.
- **A lean offline test suite**: guards secrets, safety, the CLI and the core ledger, rubric, gate
  and slop-separation contracts; design quality is judged by the rubric rather than snapshot tests.
