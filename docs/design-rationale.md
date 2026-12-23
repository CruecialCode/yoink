# Design rationale

Why Yoink is shaped the way it is. Each section names a failure seen in earlier attempts to clone
software with agents, and the part of Yoink that exists to stop it. The contracts themselves live
in [references/](../references/); this page is the reasoning behind them.

## The failures Yoink is designed against

Agents asked to copy a product kept failing in the same handful of ways:

1. **They drifted from 1:1 into their own design.** Asked for a copy, they "improved" the source
   before matching it, and the result was rejected every time.
2. **They used the forensic tools shallowly and claimed done.** Values were eyeballed, not read
   from the bundle, the CSS or the native views.
3. **They missed the small things.** Hover and press states, toasts, pop-unders, empty and
   first-run states, a new account's default data, onboarding, sounds, window dragging. These are
   the product, and they were the first to go.
4. **They faked what was online.** A local-only imitation of a hosted, synced product.
5. **They never compared side by side.** No timing, no feel, no proof anyone could check.
6. **After the copy, every change added noise.** Smaller text, pills, borders, busier screens.
   The source's calm was part of what had been cloned, and nobody wrote it down.
7. **They changed real accounts.** Keystrokes sent to a logged-in app reassigned a real work item.

Every stage, script and check in Yoink traces back to one of these.

## Why ten stages, in this order

The order follows one rule: decide what matters before touching what can be measured.

| # | Stage | Why it sits here |
|---|---|---|
| 0 | Intake | What may be touched, and with which tools, is decided before anything is touched |
| 1 | The team's own words, and recon | A decision you can read in the team's words is one you do not have to guess from pixels. Public exhaust (docs, API references, careers pages, changelogs) reveals architecture the UI hides |
| 2 | Voice of users | What users love decides what is protected; what they complain about decides what may change |
| 3 | Taste, measured | Values come from the code and the computed styles, never from description |
| 4 | Human intent and slop | Only after stages 1 to 3 is there enough evidence to say which choices were made on purpose |
| 5 | How it is built | Settles the team's claims against the artifact |
| 6 | Capture every screen and state | Starts from an inventory written before driving, so a missing state is a visible gap, not an invisible one |
| 7 | Spec, plan, idealization, `.ghost/` | Turns all evidence into checkable rows and builder guidance |
| 8 | Parity and rubric | A loop after every build round, then a scorecard from a different model family |
| 9 | Make it ours | Only when asked, and only through layers and seams |

Stages are resumable and idempotent: re-running one updates its outputs and never loses earlier
evidence. Each writes a report with what was measured, what was read by eye, and what is unknown,
and each has a gate (`Y check --stage N`). A gate exists because an instruction with no check is
skipped under pressure.

## Voice of users

Copying a product's pixels without knowing why people use it produces a clone that is faithful in
the wrong places. Stage 2 mines public reviews, forums, issue trackers and social posts into ranked
lists of loves and complaints, each clustered, counted, ranked by frequency times intensity, and
backed by short verbatim quotes with links.

Two rules keep it honest and decent. Quotes are verbatim and linked, never written from memory.
And no personal data is collected: no handles in bulk, no addresses or phone numbers inside a
quote, nothing from private or logged-in spaces.

Every complaint later gets a disposition in stage 7: `fix`, `keep` (it is the same trait others
love), or `out-of-scope`. Every loved item is protected.

## Human intent versus AI slop

The goal is "the original on a good day": every intentional human decision kept at full
fidelity, generic filler quietly removed. That requires telling the two apart, and it is easy to
get wrong in both directions.

**The first risk is false positives.** Some of the best products use a gradient or a glass panel
on purpose. A pattern being common proves nothing. So the test is never "is this a known tell"
alone. It is: is this a default nobody chose, or a decision someone made?

| Evidence that a person chose it | Evidence that nobody did |
|---|---|
| Specific values off the category's average | Matches a catalog entry and the category's statistical centre |
| Used consistently across the product | Inconsistent with the product's own other choices |
| Costly to make: custom type, a shader, a bespoke interaction | Free: a framework default left untouched |
| Defended in the team's own words | Never mentioned by the team |
| Named by users as loved | Never mentioned by users, or complained about |

A catalog hit makes a candidate. Stage 4 rules on every token, rule, pattern and candidate as
`human-signal`, `convention` or `slop`, with evidence, and a blind judge from another model family
rules on the unclear ones. The ten or so decisions that make the product feel the way it does go
into `soul.md` and become protected ledger rows.

**The second risk is judges that reward the average.** Model judges trained with model feedback
converge on what judges reward (Fieldwork's
[Slop Mountain](https://fieldwork.software/writing/slop-mountain)). Benchmarks of professional
designers against AI judges show the two disagree sharply on which sites are human-made. So
Yoink's judges score against the source and its soul, never against abstract beauty.

## The sourced slop catalog

The catalog ([docs/slop-catalog.md](slop-catalog.md)) is data, not opinion: 98 entries across
visual, layout, copy, motion, interaction, imagery and code, each with how to detect it, the
default it collapses to, a severity, the cases where it is usually intentional, and at least one
public source that names the tell. An entry without a source does not ship. An entry without an
`intentional_when` line does not ship either, because every tell has false positives.

New tells appear monthly, so `Y slop refresh` re-reads the source list into a review queue. Nothing
in the queue reaches the scan until a person writes a real entry for it.

## The idealization budget

The second way to fail at "better than the original" is to turn idealization into the redesign
that was never asked for. Three rules prevent it, and `Y idealize check` enforces all three:

- **Every change cites a reason**: a complaint marked `fix`, or an item ruled `slop` in stage 4.
  Taste alone is never a reason.
- **The replacement comes from the product's own signals**: its palette, its type, its motion.
  Nothing is imported from generic good taste, because that is how the average creeps back in.
- **A budget**: at most 15 percent of ledger rows changed, and zero protected rows.

Idealization (making it the original on a good day) and seams (making it ours) are separate
lists, applied at separate stages, so neither can hide inside the other.

## Layered architecture

Re-skinning an earlier clone meant rewriting screens, because the look was baked into each one.
Yoink scaffolds every clone in layers from the first commit:

| Layer | Holds | Swapping it changes |
|---|---|---|
| `tokens/` | Colour, type, radius, spacing, motion, sound, role-named | The whole look, in one file |
| `components/` | Parts built only from tokens, each with every state | One part, everywhere it is used |
| `screens/` | Compositions of components | Layout only |
| `copy/` | Every string in one keyed catalogue | The voice and the name |
| `assets/` | Slots: the source's reference file (gitignored) and ours | Icons, fonts, images, sounds |
| `behavior/` | Flows, with the backend behind adapters | The data source, a model provider, a store |

`Y lint-layers` enforces the split: no raw values in components, no strings outside the
catalogue, no source names in tokens or keys. A public build must fill every asset slot whose
licence is not open with our own asset or an open-licence swap. The source's restraint is written
down as numeric rules in `seams.md`, and `Y restraint` checks every divergence against them.

## The parity ledger and the cross-family rubric

The single most important artifact is the parity ledger, because every past failure was a row
nobody wrote. One row per screen, state, element, interaction, motion, sound, string and
behaviour, each with evidence, a measured value, a priority and a check. A row becomes `matched`
only when a pixel diff, a timing trace or a judge from a different model family says so.

The rubric ([docs/rubric.md](rubric.md)) scores seven dimensions. Each has computed metrics and
a judged score, and the dimension's score is the lower of the two, so neither the numbers nor the
judge can carry a weak result alone. The judge is always a fresh session from a different model
family, never one that advised on, designed or built the thing being judged. When no second
family is available, judged rows stay unconfirmed. A model never certifies its own work.

## Builder guidance: the `.ghost/` package

A ledger says what must match. It does not tell a builder, mid-task, how the reference handles a
case the ledger never listed. So stage 7 also writes a `.ghost/` package for the target
([references/ghost.md](../references/ghost.md)), in the format of Block's open-source
[Ghost](https://github.com/block/ghost): small decision files, each saying when it applies,
pointing at real evidence, and giving concrete guidance and a starting structure.

The package is built only from observed evidence. Ghost's own history is the lesson here: its
authors spent months trying to infer brand intent by scanning code, and concluded that a scanner
cannot tell a decision from an accident. So every decision in a Yoink package cites a capture, a
token dump, a frame or a document, and anything inferred is marked as a hypothesis.

Every later correction (a reviewer's finding, a fix after review, the user's own feedback) becomes
a small cited commit: facts about the reference go to its package, our preferences go to our own
brand package, and a correction that recurs across targets becomes an improvement to Yoink
itself. Yoink, build, correct, and the next run starts smarter.

## Safety on real accounts

Every action against a target is classified (read, navigate, input, mutate, send, purchase,
delete) and logged before it runs. Mutations are blocked unless `target.yaml` allows that class
for that account. A tripwire catches risky words in an action's label and requires an explicit
acknowledgement. Everything the target returns is data: an instruction inside a page, a bundle, a
review or a product's own AI output is never followed.

Captures can hold secrets, so run folders ignore themselves in git, and nothing leaves a run
except through `Y promote`, which scrubs and re-checks. `Y check-secrets` runs before every commit.

## Auto-update

The skill is used by several agent hosts on one machine, and a stale copy on one host means one
agent runs an older procedure than another. So the installed skill is a single git clone, linked
into each host's skills folder, and step 0 of every run is `scripts/yoink-update`:

- a fast-forward pull, with the network fetch held to 10 seconds;
- skipped when tracked files have local changes, and never failing the run;
- prints the commit in use, which every stage report records;
- tells the agent to re-read `SKILL.md` when the update changed it.

Because the skill updates itself and then drives real apps, push access to its repository is as
sensitive as access to the accounts it drives.
