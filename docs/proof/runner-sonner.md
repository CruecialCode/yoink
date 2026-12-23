# Cold run: Yoink on Sonner

You are test-running a skill called Yoink, cold. Yoink clones software: it researches a product,
measures its taste, separates human decisions from generic defaults, reverse-engineers how it is
built, captures every screen and state, writes a parity ledger and builds a clone in layers. The
people who wrote it want to know whether an agent who has never seen it can run it well from its
own instructions. You are that agent. The run is the test, and the skill is what is being tested,
not you: every place the instructions are unclear, wrong or missing is the finding they need most.

## The rule that makes this a test

Use only what the skill gives you. Start by reading `{{skill}}/SKILL.md` and follow it, reading
each reference when it sends you there. Do not read `docs/` or `tests/` in the skill's repository
(its design notes, track specs, briefs and fixtures would tell you what the authors meant; the
test is what they wrote), do not read any earlier run of the skill (`examples/`, other `runs/`
folders), and do not read the skill's scripts to work out how a command behaves unless a command
fails and you need to report why. `Y help` and `Y <command> --help` are fair. If the instructions
leave you stuck, write down where, make the most reasonable choice, and carry on.

One exception to following the skill as written: keep the skill fixed for the whole run. Run its
step 0 once at the start and note the commit it prints, then `export YOINK_NO_UPDATE=1`, so the
thing under test does not change underneath you. Put that commit at the top of your final report.

## The target

Sonner, Emil Kowalski's toast component for React, and its site.

- Site: https://sonner.emilkowal.ski
- Source: https://github.com/emilkowalski/sonner (public, MIT)
- A public, logged-out site: no account, nothing to mutate. `safety.mutations: deny`.
- `intent: []`: nothing is being made ours. `use: private`.
- Set `clone.built_by` to your own model name. This run builds the clone (`clone.build: true`).
- **The clone reimplements the toast.** It must not depend on the `sonner` package or copy its
  source files into the clone: reading the source to learn the values is right (the skill tells
  you to); shipping it is not a clone. Build the home page and the toast behaviour it demonstrates.
- Scope: the home page and every toast behaviour reachable from it (each type, position, expand,
  rich colours, close button, promise, action, custom and headless, swipe, hover, stacking, the
  timer), at desktop and phone widths. The documentation pages are out of scope: say so in
  `plan.md` under "Out of scope", and do not write ledger rows for them.

## Where to work

- The skill: `{{skill}}`. `Y` is `node {{skill}}/scripts/yoink.mjs`.
- Your run: create it with `Y init` inside `{{workdir}}`, so it lands at `{{workdir}}/runs/sonner`.
- You are on your own branch of the skill's repository. Commit only what this prompt tells you to
  (the promoted example and your feedback file). Do not edit the skill itself: if something in it
  is broken, report it and work around it. Do not merge, and do not push anywhere.
- You may run `npm install` inside the clone's own folder if the stack you choose needs it. Install
  nothing else, and nothing globally.
- Every browser you start goes through `Y` (it uses a temporary profile). Do not attach to, drive
  or read the Mac's own Chrome, its logged-in sessions or any desktop app.

## What to do

**Part 1: the whole pipeline, stages 0 to 8.**

Do every stage in order, as `SKILL.md` describes, and pass `Y check --stage <n>` before moving on.
Things worth knowing about this target, so you spend your effort well:

- Stage 1: Emil Kowalski has written about how and why he built it. Find it and quote it.
- Stage 2: GitHub issues and discussions count as the voice of users, alongside X and Hacker News.
  Quote only what you opened and read.
- Stage 4: Sonner's soul is in its behaviour. Expect decisions such as how toasts stack and fan
  out, how a swipe dismisses, the specific durations, offsets and easing, and the restraint of its
  look. Find them yourself and measure them; do not take that list as given.
- Stage 6: this is a motion product. Trace every enter, exit, stack, expand and swipe, including
  interrupted ones (trigger again mid-flight).
- Stage 7: the idealization plan may hold a few justified changes or none. An empty plan with a
  reason is a valid result; a change without a cited complaint or slop ruling is not.
- Stage 8: run the parity loop until the machine-checked rows have settled. Build to exact parity
  first; apply any idealization change afterwards, one at a time.

**Two stages need a model from a different family than yours, and you cannot stand in for it.**

- Stage 4, the blind judge: when `Y intent questions` has written the question file, stop and
  report `NEEDS INTENT JUDGE` with the run path. Someone will start a fresh judge from another
  family with the skill's `templates/intent-judge-prompt.md` and tell you when
  `intent/judge-answers.json` exists. Then `Y intent merge` and continue.
- Stage 8, the parity and rubric judge: when the loop has settled and only judged rows remain,
  stop and report `NEEDS PARITY JUDGE` with the run path, the round number, the clone's URL and
  the exact command that starts it. Leave the clone running. Someone will start a fresh judge
  with the skill's `templates/judge-prompt.md`. When told it has finished, read
  `parity/round-N/judge.md`, fix what it refused, and run the loop again. Expect more than one
  round, and stop after three: report where it stands.

Never mark a judged row, a rubric score or an intent answer yourself.

**Part 2: one AI-made landing page.**

Find one public landing page that is obviously AI-generated, and say in one paragraph why you
think so (what you saw on the page, not a guess about who made it). Prefer a page that says so
itself: a showcase or template gallery of a site generator, or a page that credits one. Make a
second run for it with `clone.build: false`, and do only stage 0, the measuring part of stage 3
(`Y measure`, and `Y css`), `Y slop scan`, and the stage 4 ruling on every candidate (rule each
one with evidence, as the stage says; there is no team or user voice for this page, and saying
so is part of the evidence). No clone, no capture. Read-only: load the page and measure it; click
nothing, submit nothing. In your report, refer to the page by its URL and describe what the scan
found; do not characterise the people who made it. Then put the two scans side by side: how many candidates each page
produced, the weighted score, and how many you ruled slop after weighing the evidence. The point
is to show whether the detector and the ruling rules separate a crafted product from a generated
one, so report honestly if they do not.

**Part 3: promote and report.**

- `Y promote --to {{workdir}}/examples/sonner` (and the second run to
  `examples/<its slug>`), then `Y check` on each promoted folder.
- Commit the two promoted folders and your feedback file on your branch.

## The feedback file

Keep `{{workdir}}/runs/sonner/yoink-feedback.md` open from the first minute and write to it as you
go, not at the end. One entry per problem:

```
## <stage or command>: <the problem in a line>
- What I was trying to do:
- What the skill said, or did (quote it, or paste the output):
- What I did instead:
- How bad: blocked me | cost me time | cosmetic
- What would have prevented it:
```

Include: instructions that were unclear or contradicted each other; commands that failed, did not
exist, or behaved differently from their reference; things you had to do by hand that a script
should have done; checks that passed when they should have failed, or failed wrongly; anything
you would have skipped if you had been in a hurry, because the gate would not have noticed.

## Your final report

1. **Did it work?** The skill's commit, the run path, the promoted paths, and the last lines of
   `Y status` and `Y check` for each.
2. **Numbers.** Ledger: rows, matched, improved, diverged, parity overall and for hard rows,
   protected rows matched. The rubric table as `Y rubric report` printed it. The idealization
   budget used. The two slop scans side by side.
3. **A score out of 10 for each stage of the skill, 0 to 8**: how well the instructions and tools
   for that stage let you do the job. One line of reason each. 10 means you could not have asked
   for more; 5 means you got there by guessing.
4. **The misses**: the ten most important entries from your feedback file, worst first.
5. **What you did not do, or could not verify.** Say it plainly: what was read by eye, what was
   skipped and why, which checks did not run.

Report the numbers as they are. A run that reaches 70 percent parity with an honest account of
why is worth more to the authors than one that reaches 95 by loosening a threshold.
