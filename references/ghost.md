# The `.ghost/` package: builder guidance for the target

The ledger says what must match. It cannot tell a builder, in the middle of a task, how the
reference handles a case nobody wrote a row for: an empty state on a screen not yet captured, the
voice of an error message, the spacing of a new card. Every run therefore writes a `.ghost/`
package for the target: small decision files that say when they apply, point at real evidence,
and give concrete guidance. Builders read it before they make anything; the QA critic reviews
against it.

The format is [Ghost](https://github.com/block/ghost) (`@design-intelligence/ghost`, Apache 2.0),
pinned at **0.37.0**. Ghost is an early preview whose package format can change in minor
versions, so the version is pinned everywhere it is named.

## The rule that matters most: observed, never inferred

Ghost's own history is the warning. Its authors spent months trying to infer brand intent by
scanning code and concluded that a scanner cannot tell a decision from an accident or a default
nobody touched. So:

- **Every decision cites observed evidence**: a capture, a frame, a measured token, a ledger row,
  a document with its URL. No value is derived from how often something appears in code.
- **Anything uncertain is a hypothesis**, written under `## Hypotheses` with what would confirm
  it. A hypothesis is never phrased as a rule.
- **The package is written from the run's evidence, never from the clone.** Rebuilding it from
  what a builder made would launder the builder's guesses into guidance.

## When

Written in stage 7, after the ledger, `soul.md` and the idealization plan exist, and before any
build. Updated by the curator after every correction (below). Stage 8 judges and stage 9 builders
read it.

## Layout

```
<run>/.ghost/
  manifest.yml               schema: ghost.package/v1, id: <slug>-reference, cover: brand
  glossary.md                the kinds this package uses: foundation, pattern, context
  brand.md                   the cover: the target in one page; the one "## If no guidance applies"
  foundation.<topic>.md      rules that hold everywhere: color, type, layout, motion, voice, controls, states
  pattern.<surface>.md       one surface each: its bound structure and a Skeleton
  context.<situation>.md     what bends in one named situation (first run, error, empty, a phone)
  materials/<file>           curated evidence copied from the run (captures, frames, traces, tokens)
  checks/<id>.md             optional review assertions (seed with `ghost checks init`, then write real checks to run `ghost review`)
```

Start from [templates/ghost/](../templates/ghost/): copy it to `<run>/.ghost/`, set the `id`,
rename `pattern.example.md` per surface, and write a foundation per topic the evidence covers.
Make `.ghost/` its own small git repository when it is first written
(`git -C <run>/.ghost init`), so every later change is a commit with its evidence. The run folder
ignores itself in git; the package keeps its own history.

## A decision file

```markdown
---
for: "Building or changing the toast stack: a new toast, its position, stacking, expand on hover, swipe to dismiss."
requires:
  - foundation.motion
materials:
  - materials/home.toast-stack.desktop.png
  - materials/toast-enter.desktop.trace.json
  - materials/tokens.json
  - locator: https://example.com/docs/toasts
    note: the team's own description of stacking, read 2026-12-10
---

One paragraph: what this surface is for and the stance it takes, in the reference's own words where
they exist.

## Rules

- Toasts stack bottom right, 14 px apart when expanded and 8 px scale-stepped when collapsed (ledger: `state-home-toast-stack`; trace: `screens/motion/toast-enter.desktop.trace.json`).
- Enter: translateY 100% to 0 over 400 ms, `cubic-bezier(0.21, 1.02, 0.73, 1)` (token `motion.toast-enter`).

## Hypotheses

- Hypothesis: the stack caps at three visible toasts. Seen in one capture only; confirm by rendering five.

## Skeleton

<the literal opening structure a builder starts from, last in the file>
```

Every decision file:

- **Has a `for:` line** naming the situation it applies to, written as a task ("Building or
  changing X"), never as a topic ("Toasts"). Quote any YAML `for:` or `note:` string that contains
  `: ` (colon-space) so strict YAML parsers accept it.
- **Points at real evidence.** Copy cited evidence files into `<run>/.ghost/materials/` and list
  them in `materials:` as `materials/<file>` (never `.ghost/materials/<file>`, never `..`, and
  never bare run-relative paths: Ghost 0.37.0 resolves bare paths inside the package first, then
  from the working directory's git root, never from the package's parent). Also list `https:`
  locators (docs, posts) with a note and the date read. Keep full run paths as pointers in rule
  text only, in parentheses at the end of each rule (ledger row, capture path, token, quote).
- **Gives concrete guidance**: measured values, token names from `taste/tokens.json`, the
  reference's own words for labels. Never adjectives alone: "calm" is not guidance; "one accent
  colour, used only on the primary action" is.
- **Has a `## Skeleton`** wherever structure matters (a surface, a card, a dialog): the literal
  markup or component tree a builder starts from, placed last.
- **Contains no em dashes.** Use a colon, a comma or two sentences. They are a known machine tell
  and Ghost's guidance is read by machines.

`brand.md` is the cover, pulled with every request. It states the target in one paragraph, lists
its `## Never` lines (from `soul.md` and the team's intent checklist), and has exactly one
`## If no guidance applies` section across the whole package: what a builder does when no node
covers the task (build from the foundations and the nearest captured surface, list what was not
backed by guidance, and add nothing the reference would not).

What goes where:

| Evidence | Becomes |
|---|---|
| `intent/soul.md` decisions and the team's `Never` lines | `brand.md`, and the foundation each decision belongs to |
| `taste/tokens.json`, `taste/rules.md`, the digest | `foundation.color`, `foundation.type`, `foundation.layout` |
| Motion traces and `references/vocabulary.md` terms | `foundation.motion` and each pattern's motion rules |
| `screens/copy.json`, help-centre terminology from recon | `foundation.voice` |
| Captured surfaces, walkthrough frames and their breakdowns | one `pattern.<surface>.md` each |
| First-run, empty, error and phone captures | `context.<situation>.md` |
| Items ruled slop in `intent/intent-map.json` | Recorded as facts with their ruling id. The package describes the reference; only `idealize.json` decides a change |

## Validate

```bash
npx -y @design-intelligence/ghost@0.37.0 validate --package <run>/.ghost
```

It must report 0 errors and no `material-locator-dead` warnings (every local material sits under
`<run>/.ghost/materials/` and is referenced as `materials/<file>`, so validation passes from any
working directory). When `<run>/.ghost/` exists, `Y check --stage 7` also checks that the
manifest names `ghost.package/v1`, every node has a `for:` line, no node contains an em dash,
`brand.md` exists, and exactly one `## If no guidance applies` section exists.

## Using it

**Builders**, before building any component, screen or behaviour (pass `--no-events` so `gather`
and `pull` do not dirty `.ghost/.events` inside the package's git repo):

```bash
npx -y @design-intelligence/ghost@0.37.0 gather --no-events --package <run>/.ghost "<the task in your own words>"
npx -y @design-intelligence/ghost@0.37.0 pull --no-events --package <run>/.ghost <node ids that apply>
```

`gather` prints every node with its `for:` line; the builder decides which apply. `pull` prints
the cover and the chosen nodes, inlines text materials and points at images.

**The QA critic** (stage 8 judge, or any reviewer): when `<run>/.ghost/checks/` exists (seeded with
`ghost checks init` with real checks written), run
`ghost review --package <run>/.ghost --base <round start> --node <ids for touched surfaces>` from
the clone's git repository (or with `--diff <file>`), and read the packet beside the captures. Pass
`--node` because local materials live inside `.ghost/materials/` rather than matching clone file
paths. Checks in `checks/` are for review only: a builder never sees them, so nobody can write to
the test. When the package has no `checks/` directory, `ghost review` exits 2 ("No checks
directory"); read the governing guidance with `ghost pull --no-events --package <run>/.ghost <ids>`
instead.

### Two packages: the reference and ours

When a clone becomes our product (stage 9, or a build whose `target.yaml` intent makes it ours),
two packages apply: the target's `.ghost/` says how the reference does it, and our own brand
package says how we do it.

- **During parity (stages 7 and 8) only the target package applies.** The job is 1:1; our brand
  would read as a miss on every row.
- **When making it ours, our package wins on every conflict, and every conflict is logged** in
  `<run>/curator/conflicts.jsonl`, one line each:
  `{"date", "task", "target_node", "ours_node", "decision": "ours", "note"}`.
- Loading both at once: a host wrapper that supports `--ref <target .ghost dir>` loads the target
  as a reference beside the primary brand package. Ghost 0.37.0 itself takes one `--package` (plus
  an optional `--universal`), so without a wrapper run `gather` and `pull` once against each
  package and apply the precedence by hand.

## The curator: corrections make the next run smarter

Every correction to a Yoink result becomes a small, cited change. Corrections come from the
user's feedback, from judge and QA findings, and from fixes a builder makes after review.

1. **Route it.**

   | The correction says | It goes to |
   |---|---|
   | "The reference actually does X" | The target's `.ghost/`: a rule, a material, a hypothesis confirmed or dropped |
   | "We want it our way" | Our brand package, never the target's |
   | The same correction on two or more targets | Yoink itself: a field note in `docs/field-notes/<kind-of-run>-<date>.md`, folded into a stage contract, script or check per [INDEX.md](../docs/field-notes/INDEX.md) |

2. **Make the smallest change**: no change, a new material, one edited rule, or one new node.
   Never regenerate a package wholesale.
3. **One commit per correction**, in the repository that holds the package. The message says
   who corrected what, when, and cites the evidence: the judge report path, the screenshot, the
   user's words with their date. A correction with no evidence is a hypothesis, and goes under
   `## Hypotheses`.
4. **Validate** after each change, and append the correction to
   `<run>/curator/corrections.jsonl`:
   `{"date", "from": "user"|"judge"|"builder", "what", "route": "target"|"ours"|"yoink", "commit", "evidence"}`.

A brand package's `manifest.yml` `id` is never changed by an agent: ownership of a brand is a
human decision.

## Done when

`<run>/.ghost/` validates with 0 errors; every decision file has its `for:` line, evidence
pointers, concrete rules and a Skeleton where structure matters; uncertain items are under
`## Hypotheses`; `brand.md` holds the one fallback section; and `reports/stage-7.md` lists the
nodes written and the evidence each rests on.
