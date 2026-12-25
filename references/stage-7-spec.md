# Stage 7: Clone spec, build plan and idealization plan

Start with the result a person must be able to achieve. Write the smallest check that
would catch losing it. Keep the original behavior until you have measured a match.

The ledger becomes the spec. Then the plan, the seams, the short list of intended improvements,
the target's `.ghost/` package for builders, and a scaffold in layers. Two things are true at
once and the order matters: first the clone matches the source exactly, then, and only through
the idealization plan, it gets quieter without losing the soul.

For software with Help, run `Y help-map next --stage 7` before drafting each section. [Split every independent outcome](coverage.md#split-each-promise-into-actions) and check each table, screenshot and demonstration against the result. Run `Y help-map check --stage 7` across the full source before calling the spec complete.

## 1. Fill the ledger

Read [ledger.md](ledger.md). Then:

```
Y ledger import --from manifest
Y ledger import --from motion
Y ledger import --from probes
Y ledger import --from copy
Y ledger import --from tokens
Y ledger import --from api
Y ledger import --from soul         marks the rows each soul decision names as protected
```

Then write by hand, with `Y ledger add`, the rows no import can see: interactions, data
behaviour, backend behaviour, sound. Walk `screens/flows.md`, `build.md`, `voice/loved.md` and
`intent/soul.md` line by line and ask of each: is there a row that would fail if the clone got this
wrong? Every soul decision must end up with at least one protected row; if none of the imported
rows captures it, write the row.

Mark indispensable outcomes P0. For example, when two first runs ask the same question
in different words, protect the prompt's purpose, placement and behavior. Reserve exact
string checks for wording that is fixed. Keep both captures.

Update the [builder guidance](../SKILL.md#give-the-next-builder-the-decision) when a
correction changes what must match. Reopen the corresponding rows and rerun
`Y ledger verify`. Check that each screen, state, motion and probe has a row.

## 2. Dispose of every complaint

Open `voice/voice.json`. Every complaint gets a disposition and a reason:

| Disposition | When |
|---|---|
| `fix` | It is a real defect or irritation, and fixing it touches no protected row |
| `keep` | The thing complained about is the soul: the same trait others love, or one the team defends. Say which soul decision |
| `out-of-scope` | Real, but not a matter of this clone: pricing, a missing integration, a platform |

Loved items are all `protect`. `Y voice check --dispositions` fails while any is unset.

## 3. Write the idealization plan

`idealize.json` is the data; `Y idealize render` writes `idealize.md` from it. It lists every
intended difference from the source, and nothing else may differ.

```json
{"budget": {"max_changed_share": 0.15},
 "changes": [
  {"id": "ideal-mobile-toast-inset",
   "title": "Toasts no longer cover the bottom action bar on phones",
   "cites": [{"type": "complaint", "ref": "complaint-covers-submit"}],
   "rows": ["state-home-toast-open-phone"],
   "protects": ["soul-stack", "soul-swipe"],
   "source_value": "bottom offset 16 px",
   "replacement": {"value": "bottom offset 16 px plus the safe-area inset", "drawn_from": "token space.step-4, already used for the desktop offset"},
   "kept": "Toasts open, stack and dismiss as before, above the action bar",
   "why": "The offset ignores the home indicator; 14 people report covered buttons",
   "status": "planned"}]}
```

Rules, all enforced by `Y idealize check`:

- **Every change cites a reason**: a complaint with disposition `fix`, or an intent item ruled
  `slop` (`{"type": "slop", "ref": "<intent item id>"}`). Taste alone is never a reason.
- **Every change names the rows it alters** and the soul decisions it must not touch. A change
  that lists a protected row is refused.
- **The replacement comes from the product's own human signals**: its palette, its type, its
  motion, its spacing. `drawn_from` names the token, rule or soul decision it reuses. Nothing is
  imported from generic good taste: that is how the average creeps back in.
- **Nobody loses an ability.** A change to a screen, state, element, interaction, data or backend
  row says in `kept` where a person does the same thing afterwards, as easy to find and in no more
  steps. To take it away, quote the owner in `user_approved`. Slop is wording and decoration.
  Something a person can do is never slop. [How to keep the list](../skills/yoink/references/kept.md).
- **The budget**: at most 15 percent of ledger rows changed, and zero protected rows. Removing
  slop usually means deleting or quieting, so most changes are small.
- A plan with no changes is valid. Some sources are already clean; say so.

Each planned change also needs a ledger row describing the **new** behaviour, so the improvement
can be checked: `Y ledger add --kind … --id ideal-… --evidence doc:idealize.json:<change id> …`.
These rows are `built` until the judge confirms them.

## 4. Write plan.md

```markdown
# <Product>: build plan
## Stack           the choice and the reasons
## Layers          what goes in each layer for this product
## Build order     numbered; each step names the ledger rows it closes and the check it must pass
## Checks          how each kind of row is verified, and the thresholds
## Risks           what is hard to match and how it will be prototyped first
## Out of scope    what will not be cloned, and why
```

- **Stack.** Match the source's stack unless there is a reason not to, and write the reason. For a
  native Mac clone, note ZGX (see [layers.md](layers.md)). Never depend on the product being
  cloned: a clone of a library reimplements it.
- **Build order.** Tokens, then components one at a time (each checked alone against its shots
  before any screen is assembled), then screens, then behaviour behind adapters, then motion, then
  the copy pass. Exact parity first; the idealization changes are the last step, applied one at a
  time, each followed by a parity round.
- **Prototype the feel first.** When the thing people love is a feel (a drag, a swipe, a spring),
  build that one interaction in isolation and match its trace before building anything around it.
- **Online stays online.** If the source is hosted, synced or multi-user, the plan says how the
  clone is too, or lists it under out of scope with the reason. A local-only fake of an online
  product is a miss, not a shortcut.

## 5. Write seams.md

From `target.yaml` `intent`: one seam per intended change of ownership (our name, our backend, a
second game), with the layer it lives in and where it plugs in. Then the restraint rules: numeric
limits taken from `taste/rules.md` `Avoid`, the soul's `Never` lines and the digest's `counts`.
Format in [layers.md](layers.md). Seams are for making it ours (stage 9); idealization is for
making it the original on a good day. They are separate lists.

## 6. Write the target's `.ghost/` package

Builders need guidance for the cases no row names. Write `<run>/.ghost/` from the evidence already
collected, following [ghost.md](ghost.md): start from `templates/ghost/`, write `brand.md` from
`soul.md` and the team's intent lines, a foundation per topic the evidence covers (color, type,
layout, motion, voice, controls, states), a pattern per captured surface with its Skeleton, and a
context per situation (first run, empty, error, phone). Every decision has a `for:` line and
points at real evidence: captures, walkthrough frames, token files, ledger rows, document URLs.
Anything inferred goes under `## Hypotheses`. No em dashes.

```bash
npx -y @design-intelligence/ghost@0.37.0 validate --package <run>/.ghost
```

It must report 0 errors and no dead material locators. Builders then `gather` and `pull` from it
before building anything; the stage 8 judge reviews against it.

## 7. Scaffold

Skip this step when `clone.build` is `false`: no scaffold is made, and neither the gate nor the
spec review counts its absence against the run. Otherwise:

`Y scaffold <clone dir> --stack <stack>` creates the layers, seeded from this run. Set
`clone.path`, `clone.stack`, `clone.url`, `clone.start` and `clone.built_by` in `target.yaml`.
`Y lint-layers <clone dir>` must pass on the fresh scaffold and after every build round.

## 8. If the run stops here: the spec review

Some runs end with the spec and the plan: the clone is built later, or by someone else. The work
still gets judged, by a model from a different family than the one that wrote it, in a fresh
session. Start it with `templates/spec-judge-prompt.md` filled in. It runs
`Y rubric compute --mode spec`, checks the spec against the product, scores the same seven
dimensions with their `spec` questions, and writes `rubric/spec-review.md`.

| Dimension | In a spec review it asks | Computed from |
|---|---|---|
| Fidelity | Could a builder rebuild it from the ledger alone, without guessing a value? | share of rows measured or read from code; manifest captures covered by rows; inventory rows still planned |
| Human signal preserved | Does `soul.md` name what makes it itself, with exact values and a protected row each? | soul decisions with a protected row; protected rows named by planned changes (must be 0) |
| Slop down-weighted | Is each slop ruling supported, and is anything chosen on purpose being called slop? | `Y intent check`; slop items planned or deferred with a reason |
| Complaints addressed | Does each planned fix address what users said? | `fix` complaints cited by a change; complaints without a disposition |
| Loved kept | Is each loved thing in rows that would fail if it were lost? | loved items mapped to rows that are `P0` or protected |
| Restraint | Does any planned change read as a redesign? | planned changes against the budget; `Y idealize check` |
| Evidence | Is everything linked to evidence that exists? | `Y ledger verify`; the gate for stages 0 to 7 |

The pass bar is the same (no dimension below 8; fidelity and human signal at least 9), and the
report says plainly that it is a spec review: it judges whether the spec would produce a faithful
clone, and proves nothing about a clone. Fold the review's findings back into the ledger, the
soul and the plan before anyone builds.

## Done when

`parity-ledger.json` verifies and covers the manifest; every soul decision has a protected row;
every complaint has a disposition; `idealize.json` passes `Y idealize check` and `idealize.md` is
current; `plan.md` and `seams.md` have every heading; `.ghost/` validates; unless `clone.build` is `false`, the scaffold exists
and passes `Y lint-layers`; `reports/stage-7.md`. Check: `Y check --stage 7`.
