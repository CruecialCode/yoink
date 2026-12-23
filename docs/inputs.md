# Inputs: what Yoink learned from, and where each idea lives

Yoink was designed after taking apart eight things that reliably produce good-looking, faithful
or well-made output. For each: what it is, what works and why, what fails for the job of cloning
a real product, and where its idea sits in Yoink. All of Yoink's code is its own; nothing here was
copied.

How this was checked: REA and extract-taste were read in full from the copies on this machine.
The rest were read from their primary sources on Dec 10 2026 (repositories, articles, public
posts). Section 10 lists what could not be opened or confirmed.

## The short version

| Idea | From | In Yoink |
|---|---|---|
| Read real values from the shipped artifact; keep limitations and unknowns | REA | Stage 5; `how: read-from-code`; "Unknowns" in every report |
| A deterministic list of what a reconstruction must reproduce | REA | The parity ledger; `Y ledger import --from rea` |
| Measure, never guess; role-named values; one-line numeric rules | extract-taste | `Y measure`, `taste/tokens.json`, `taste/rules.md` |
| A Signature piece and an Application piece | extract-taste | The canvas kinds `signature` and `application` |
| A hard gate, then compare each piece beside the source in a fixed order | extract-taste | `Y check`; "Reading a diff" in stage 8 |
| Tiers: what never ships, what may be overruled on the record, what is only reported | Hallmark | Gate failures; `improved` rows, `yoink-allow` and accepted breaches, all with checked reasons; warnings |
| A reason for an override must be about this page and survive a check | Hallmark | The reason rule in the gate (length, no boilerplate) |
| Lint in a real browser, against pixels | Hallmark | `Y measure` and `Y drive` run in Chrome; `Y compare` diffs pixels |
| A reviewer in fresh context who is given facts and no reasons | Hallmark | The parity judge and the blind intent judge, from another model family |
| An inventory of what must survive a change | Hallmark | The manifest, and protected soul rows |
| Break it with worst-case data before polishing | Emil Kowalski | Stage 6 "Worst case" row; captured states for zero, one and many |
| Prove a fix with before and after under a frozen harness | Emil Kowalski | One scenario file drives source and clone; `parity/round-N/` side by sides |
| Motion rules as values: easing, duration, origin, interruption, reduced motion | Emil Kowalski | `trace` steps record them; `vocabulary.md`; interruption traces |
| A Before, After and Why table for every change | Emil Kowalski | `idealize.md` |
| Feel lives in a few constants and edge cases stills cannot show | Sonner | `trace`, `probe` and interaction rows; "read the source first" in stage 5 |
| The brief's words always win; plan, test the plan against the default, then build | Anthropic frontend-design | Rule 1 (1:1 first); `plan.md` before the scaffold |
| A named list of where the centre currently is | Anthropic frontend-design, Hallmark | `catalog/slop/`, and `Y slop scan --side clone` for drift toward it |
| A North Star whose rules are extracted, shown and approved before use | rakshaa_t | Stage 3 ends by showing the summary, rules and canvas for correction |
| Components before screens; motion as a plain simulation first | rakshaa_t | The build order and "Prototype the feel first" in stage 7 |
| "First principles": take the system, not the surface | rakshaa_t | The `Application` piece; stage 9 |
| You can only ask for what you can name | poteto | `references/vocabulary.md`, with a number beside every term |
| A judge rewards the busier page, its own style, and last year's taste | Slop Mountain | Judges score against the source and its soul; restraint counts; a different family |
| Model judges prefer the AI build to the human original | Frontier Design Benchmark | No model is ever asked "which is better"; improvements need a cited complaint or slop ruling |
| Where the spec is silent, the model returns the centre | Superdesign | Ledger rows are densest where the source differs from the default |

## 1. REA (Reverse Engineer Anything)

**What it is.** A CLI and MCP server with a skill (version 49, 229 tools at the time) that
analyses shipped artifacts: native binaries, Electron and JavaScript bundles, web bundles through
Chrome's debugging protocol, nibs, asset catalogs, live native windows, network captures.

**What works.** It answers from the artifact, not from impressions. Every result is an Evidence
record with an id, the observations, the inferences, and explicit limitations and unknowns, and
the skill insists that static analysis never be described as observed execution. It routes by
what the user supplied, works summary-first on large results, and can build a deterministic
reconstruction obligation ledger and a replayable model of an API from a capture.

**What fails for cloning.** It has no opinion about what matters to a clone: no notion of a
screen, a state, a taste or a priority, so an agent can use it shallowly and still say it was
used. Its accessibility actions do not reach web content inside an Electron window. Results are
large (the analysis of one 5 MB archive wrote 220 MB), and on this machine a per-script deadline
left the largest script of a small site unanalysed. It says nothing about looks or motion.

**In Yoink.** Stage 5 is built around it, with exact commands in `references/instruments.md`
including the costs measured here. Its discipline of observed, inferred and unknown is the shape
of every stage report. "Did you use REA?" is answered by the instruments table that the gate
checks. Its obligation ledger imports as rows. What it lacks, Yoink supplies: the stages decide
what to ask it, and `Y drive --attach` covers the Electron renderer.

## 2. extract-taste (Julien Thibeaut, @Ibelick)

**What it is.** An agent skill that turns one visual source into a canvas of its taste in real
code: role-named values, three to six numeric rules, and six to fourteen rebuilt pieces, measured
by a zero-dependency script that drives headless Chrome.

**What works.** It measures instead of guessing, and says so when it could not. Values are named
by role, so they can be lifted without the source's name coming along. A rule "earns its place
only if a capable model told 'make it look like this' would get it wrong", which keeps the rules
few and useful. The Signature piece forces a decision about what people remember; the Application
piece proves the taste is portable. The check gate fails on concrete things (rules without
numbers, missing pieces, motion without a reduced-motion rule, console errors), and the final
comparison goes piece by piece in a fixed order.

**What fails for cloning.** By design it takes the taste and refuses the content: never their
logo, fonts, icons, photos or words, and layout "as shares and relations, never coordinates". It
measures one page, studies style and not behaviour, hovers only the first screen's controls, and
compares by eye. A clone needs the content, every screen, the behaviour, and a mechanical diff.

**In Yoink.** Stage 3 is this idea, reimplemented: `Y measure` (digest, slices, phone screens,
hover and focus pairs, plus the stylesheet, copy and assets extract-taste does not keep),
`taste/tokens.json` with a gate that rejects source-named tokens, `taste/rules.md` with the same
numeric-rule test, and a canvas with the same five kinds of piece. The fixed order of comparison
is "Reading a diff" in stage 8, applied to pixel diffs. Its refusal to ship someone else's assets
became the asset layer: a private clone may run on the gitignored reference layer, and anything
public must fill every slot.

## 3. Hallmark (Together AI, in the Nutlope/hallmark repository)

**What it is.** A design skill for building landing pages under 90 numbered gates and 26 finish
checks, enforced by a linter with an optional real-browser tier and reviewed in fresh context.

**What works.** Every gate has a tier and a class. Floor gates never ship and cannot be waived.
Reflex gates are model defaults that may be waived on the record. Finish checks are reported and
never block, and a fourth tier, Ledger, only notes repetition. The class says whether a machine
or a judge decided, so a report is honest about what was measured. **An override costs
something**: a waiver names the exact clause, states evidence the linter re-derives, and gives a
reason that is checked for length, boilerplate ("intentional", "by design"), reuse, and shared
vocabulary with the page; past three waivers it is called a house style. The browser tier measures
against pixels: contrast is recomputed from a screenshot of what is really behind the text, and
focus is found by pressing Tab. The reviewer "did not build it and will not be told why anything
is the way it is": it gets screenshots and facts, a fixed output shape and a bounded number of
rounds. The first screen is built and reviewed before the rest exists. In redesign mode an
inventory of links, forms, handlers and headings is taken before, and anything missing after is a
failure.

**What fails for cloning.** It is built to make pages that differ from the average and from its
own last three builds. Its house rules (no label above a heading, no tracked capitals, about 80
words a screen) would fail a faithful copy of many real products, and Floor cannot be waived. It
has no check that a result looks like a reference: the inventory diffs wiring, and the before and
after page is for a person to look at. Its unit is a marketing page; app screens, flows and states
are outside it by its own roadmap. The render tier sets reduced motion before loading, so motion
is checked only as CSS text. Its catalog of tells ages, as its roadmap and its retired gate
numbers show.

**In Yoink.** The tier idea, rebuilt around fidelity: what can never pass is missing evidence, a
changed protected row, an unlogged mutation, a secret. What may be overruled on the record is a
deviation from the source: an `improved` row citing a complaint or a slop ruling, a `yoink-allow`
comment, an accepted restraint breach, a loosened threshold, each with a reason the gate checks
for length and boilerplate. Everything else is a warning. Its tells live in `catalog/slop/` as
candidates, never as rules, because for a clone a tell is a defect only where the source does not
do it. Its fresh-context reviewer is the judge, taken further: a different model family, and for
stage 4 a blind question set that withholds even the catalog's names. Its inventory of what must
survive is the manifest plus the protected rows. Its warning that "a fabricated pass is itself
slop" is why a check that could not run is reported as not run.

## 4. Emil Kowalski's polish workflow, and how he built Sonner

**What it is.** Five agent skills chained in order on an existing app (`/break-ui`,
`/fix-layout-shift`, `/mobile-native`, `/review-animations`, `/emil-design-eng`), and his own
account of the decisions behind the Sonner toast component.

**What works.** Each skill does one thing and names its two failure modes first. The checks are
made visible: a worst-case data toggle beside the demo data (plausible values only, at their real
limits, plus empty, exactly one, and a thousand rows), and a before and after video recorded by a
harness that is frozen between runs, because "if the harness changes between runs, the comparison
measures the harness". Reviews end in a Before, After and Why table and a binary decision. Motion
is stated in values: which easing for entering and for moving, durations per kind of element,
scale from the trigger and never from zero, transitions over keyframes wherever something can be
triggered twice, reduced motion as "fewer and gentler, not zero". A companion skill tests
interruption by re-triggering at about 30 and 70 percent of the duration and recording the
computed transform on every frame.

The Sonner account shows where feel actually lives. Transitions were chosen over keyframes
because keyframes "aren't interruptible". The stack is a gap times the index and a scale that
drops 0.05 per toast. A swipe dismisses past a distance or above a velocity of 0.11, "just a
number that I ended up on through trial and error". The timer pauses on hover and when the tab is
hidden; a pseudo-element fills the gaps between expanded toasts so the hover does not drop. None
of this is visible in a screenshot, and the article's code is a simplification of what ships.

**What fails for cloning.** The workflow improves an app toward one designer's standard. A
clone's standard is the source: run as written, the animation review would block a faithful copy
of any product that uses an ease-in, a 400 ms dropdown or a scale from zero, and Sonner's own
400 ms breaks his under-300 rule on purpose. The review reads code and never plays the motion.
Nothing measures a source's motion or compares layout, type or colour with a target.

**In Yoink.** His list of what matters about motion is the list `trace` records for the source
and for the clone: declared duration and easing, the curve per frame, and, with an `interrupt`,
what happens when it is triggered again mid-flight. The values go in the ledger as the source's
own, never corrected toward a house rule. The frozen harness is the scenario file, run unchanged
on both sides. The worst-case toggle is the "Worst case" row of the stage 6 inventory and the
zero, one and many states. The Before, After and Why table is `idealize.md`. And Sonner is the
test target, for his reason: a clone built from stills would get the look and miss the 0.11.

## 5. Anthropic's frontend-design skill

**What it is.** A single-file skill that tells a model how to make new interface that does not
read as templated, and a post explaining why models converge on one look.

**What works.** It names the current defaults concretely (five clusters, down to hex values, the
arrow glued to a link, the tracked capitals above a heading), which gives a plan something to be
checked against. The plan is written first, as tokens and a layout in a sentence, and tested
against "a similar prompt" before any code. The brief outranks the taste rules: "the brief's own
words always win". One bold element, the rest quiet.

**What fails for cloning.** It exists to make something unlike everything else; a clone has no
free choices to spend. Nothing is enforced: nothing renders, measures or fails. And its avoid-list
ages. The 2025 version encouraged bold extremes, textured backgrounds and distinctive display
faces; the 2026 version lists cream paper with a serif and a terracotta accent as a tell. A list
of banned looks moves the mode without removing it.

**In Yoink.** "The brief's words always win" is rule 1 with the source as the brief. Plan before
code is `plan.md` before the scaffold. Its five clusters are in the catalog as candidates, each
with `intentional_when`, because every one of them is "legitimate for some briefs". The lesson
that such lists age is why the catalog is data with sources, a review queue and a refresh script,
and why a hit never decides anything by itself. Its clusters are also where a clone drifts when
the spec is thin, which is what `Y slop scan --side clone` looks for.

## 6. rakshaa_t's method

**What it is.** A designer's thread of methods and verbatim prompts for getting better interface
and motion out of a model.

**What works.** Rules are extracted from one reference screen, shown, and approved before they
are applied: "Nothing is applied yet". The reference carries its own measurement, with guide lines
drawn on it. Components are explored before screens. A complex motion is built first as a plain
simulation, "so I know you understand", after six attempts the other way failed. Bought components
are rebuilt "from first principles": "the visuals change, but the effect and behaviour are already
solved".

**What fails for cloning.** The intent is the opposite: "first principles" is there so the model
does not copy the references. And the check is her eye. She reports alignment still being missed
after approval and now draws a new reference for every project, which is evidence that rules read
from one screen are lossy and need a mechanical check.

**In Yoink.** Extract, show, approve: stage 3 ends by showing the user the three-line summary,
the rules and the canvas, and their corrections go into `rules.md` before anything is built. Her
missed alignments are why Yoink does not trust extracted rules to carry a screen: the ledger holds
every state, and `Y compare` checks pixels. Components before screens is the build order. The
plain simulation is "Prototype the feel first": unstyled boxes moving with the source's measured
values, matched by trace before any real component exists. "First principles" is what the
`Application` piece tests and what stage 9 asks for: keep the system and the behaviour, change the
surface.

## 7. poteto's vocabulary

**What it is.** A post of twelve terms ("learn new words. you can only ask for what you can
imagine"), and a linked skill that teaches the expert words for what someone is building.

**What works.** A precise term names a behaviour that otherwise takes a paragraph and still comes
out vague, and the model already knows the term, so the word retrieves the whole pattern. Three of
the twelve come from game feel (coyote time, hitstop, impact frame), where timing has the richest
vocabulary. The linked skill ranks terms by how much each would change what gets built, and ends:
"Open every link and confirm it uses the term that way. Cut any citation you can't confirm."

**What fails for cloning.** A word is not a measurement: "hitstop" does not say how many frames.
The post itself is a list without definitions, and about half of it is distributed systems and
logic.

**In Yoink.** `references/vocabulary.md`: Yoink's own list of interaction, motion, gesture and
feedback terms, each with what to measure, used by stage 3 and stage 6 to name what they record.
The rule there is that a term is only useful with its number. The citation rule is Yoink's rule
for quotes in stages 1 and 2.

## 8. Slop Mountain, and the evidence around it

**What they are.** Fieldwork's essay on why AI design looks the same; Contra Labs' Frontier
Design Benchmark; and Superdesign's article on generic AI design.

**What works.** *Slop Mountain* moves the cause from "the training data is average" to "the judge
in the loop rewards a narrow band", and names four habits of model judges: rewarding the busier
page, favouring their own style, rubrics that are too tight or too loose, and taste that stops at
the training data. The benchmark puts numbers on it. On pairs of a human-made site against a
model-built one, professional designers chose the human site in 75 percent of 560 votes; ten AI
judges chose it 32 percent of the time on average. An automated design rubric scored the human
sites sixth of sixteen, yet designers preferred them in 74 percent of votes. And what designers
actually penalised was crowded layouts, inconsistent spacing, broken mobile interactions, too much
text and low-contrast type, not stylistic tells. Its slop detector's lowest reading belonged to
the lowest-ranked model: "Don't chase a low Slop Detector score alone". Superdesign adds the
mechanism at the prompt: where the spec is silent, the model commits to the centre, and a coding
agent narrows it again to what is easy to ship.

**What fails.** The essay has no data and no tested remedy ("we don't know yet what works"). The
benchmark's publisher sells designer evaluations, the judge setup is not described, and it
measures preference between fresh builds, never fidelity. Superdesign is marketing, and its
explanation covers 2025's purple and Inter better than 2026's cream and serifs.

**In Yoink.** A clone has what open-ended design lacks: a verifiable target. So no model is ever
asked whether something is good or which is better. The judge is asked whether it matches, whether
each soul decision is present at its measured values, and whether each change does what it cites;
the rubric takes the lower of the computed number and the judge's score. The four habits each have
a counter: restraint counts and a change budget against the busier page; a different model family
against self-preference; computed metrics beside the rubric against looseness; the source as the
standard against stale taste. The benchmark's rubric finding is why the idealization plan may
only cite a complaint from real users or a ruled slop item, and never "it would be better". Much of
what designers penalise can be counted, so the digest counts it (words, text sizes and the
smallest of them, colours, borders, pills, shadows, animations) and `Y restraint` holds the clone
to the source's numbers. Superdesign's point is
why ledger rows are densest exactly where the source departs from the default.

## 9. Block's Ghost

**What it is.** Block's open design-guidance package format (`@design-intelligence/ghost`, Apache 2.0):
small Markdown decision files (`brand.md`, `foundation.*`, `pattern.*`, `context.*`) with a `for:`
trigger line, bundled evidence in `materials/`, and a `Skeleton` showing literal structure.

**What works.** Agents pull only the nodes whose `for:` line matches the task instead of drowning in
a monolithic style guide, and Ghost's own authors documented why static scanning fails to infer
brand intent: a scanner cannot tell a deliberate choice from a framework default nobody touched.

**What fails for cloning.** Ghost is authored for a team's own brand, not for reproducing someone
else's product 1:1, and its 0.37.0 CLI takes one `--package` at a time without multi-package
precedence.

**In Yoink.** Stage 7 writes a `<run>/.ghost/` reference package solely from observed run evidence
(never by scanning the clone), copying cited files into `.ghost/materials/` and putting anything
uncertain under `## Hypotheses`. Builders `gather` and `pull` with `--no-events`, judges `review`
when `checks/` exists or `pull` otherwise, stage 9 lets our own brand package win every conflict
(logged in `curator/conflicts.jsonl`), and every correction becomes a small cited commit in the
curator loop ([references/ghost.md](../references/ghost.md)).

## 10. What Yoink does that none of them do

- **A mechanical comparison with a reference.** Every input either measures a source (REA,
  extract-taste) or checks an output against rules (Hallmark, the polish workflow). None diffs an
  output against a source in pixels, timing and behaviour, state by state.
- **The whole product.** Screens, states, flows, first-run, destructive paths and data behaviour,
  planned in an inventory before driving and accounted for row by row.
- **Soul and slop as a ruling with evidence.** The anti-slop tools ban patterns; the fidelity
  tools copy everything. Yoink copies everything first, then rules on each choice with the team's
  words, the users' words and the product's own consistency, and protects what someone chose.
- **Safety on real accounts.** Every action classified and logged before it runs.
- **Built to be made ours.** Layers and seams, checked by a lint.

## 11. Not verified

- Hallmark's linter was not run; its two largest scripts were read in part. The gate counts (39
  Floor, 50 Reflex, 1 Ledger, 26 Finish) are a tally of its table.
- *Slop Mountain* renders in the browser; its text was read from the site's bundle, and its
  figure and date were not seen.
- The benchmark's charts, dataset and leaderboard were not opened; its numbers are from the two
  posts' text.
- The videos in the polish pages and in the thread could not be viewed.
- Only one vocabulary post was found. It does not contain "hover intent"; that term and most of
  `references/vocabulary.md` are Yoink's own additions.
- The polish workflow's rules were read from the public skills repository; the Sonner constants
  were read from the source by matching lines, so there may be others.
