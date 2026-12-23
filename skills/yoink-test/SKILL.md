---
name: yoink-test
description: Test a replica, extracted rule or learned skill for fidelity and transfer. Use for a blind comparison, a credible benchmark, a fresh builder trial, validating a correction or telling a near miss from an exact match.
license: MIT
---

# Yoink · Test

Try to pass a bad copy. If it passes, repair the test first.

## Decide what a miss costs

Write one observable acceptance sentence before looking at results. “A person can pause anywhere in either gap, leave the stack and click the next button.” Losing the click fails the task even if every frame matches.

Choose the strongest available reference. Record the version and conditions. Repeat it to measure natural variation. Set tolerances in meaningful units, such as a missing line, a frame at the delivery cadence or the fit of a joint. Use the audience's tolerance or a known production constraint. If the reference itself varies more than the tolerance, change the protocol or report uncertainty.

Keep these questions apart.

| Claim | Sufficient evidence for that limited claim |
| --- | --- |
| Works here | A complete real task, including the result on return |
| Matches what we saw | Same inputs, side-by-side outcomes and bounded differences |
| Learned a decision | A changed cue produces the correct change on previously unseen jobs |
| Teaches someone else | An isolated builder succeeds from only the exported guidance |
| Improves on the current approach | Both approaches face comparable tasks and information under a predeclared criterion |

## Make a fair attempt to fail

1. Reserve whole jobs or identities, including their variants and an exception. Have someone independent write prompts from the source without seeing the candidate. Fix expected results from the original or an independent record. Save a digest or give the key to the judge.
2. Try an exact copy, a close lookalike, a convincing wrong one and a request that should return nothing. Disturb the smallest consequential fact. Image similarity can miss a changed price. Compare the strongest simpler alternative on the same content at the same scale. Count ties, misses and wrong matches separately.
3. Replay the same input and initial state, changing only the suspected cause. Check the visible result and what persists. For performance, alternate run order. Time the full journey and its expensive step separately, including first use and slow cases. Count excluded, skipped and inconclusive cases. A failed run stays in the record.
4. For transfer, give a fresh builder only the reusable skill, ordinary inputs and destination tools. No history, private examples, expected output or feedback until first delivery. Compare against a second isolated builder with the ordinary materials if claiming added value. Follow the host’s delegation and sharing rules.
5. Read failures individually. Trace the earliest divergence. Freeze the repair and try a fresh case. Keep the original score. Repeated use turns a held-out case into training.

## For perceptual judgments

Normalize presentation and remove filename, metadata and watermark clues from authorized review copies. Keep meaningful details intact. Choose one question, such as “Which sample is the reference, what gave it away, or can you not tell?” For a preference test, ask which better serves the stated job. A preference cannot establish identity.

From this skill, Node 22+ can randomize two local exports of the same file type. Use a fresh directory with an existing parent.

```sh
node scripts/blind.mjs prepare original.wav attempt.wav round-1
node scripts/blind.mjs reveal round-1 verdict.txt
```

Between commands keep the printed commitment and privately retain the key. Give an independent reviewer **only** the two files in `round-1/view/` in a separate environment. The script leaves embedded metadata intact. Save their verdict and reason to a local text file first. Reveal checks that the two specimens are unchanged and writes the first report once. Check that its commitment matches the first printout. Anyone who can read the parent directory can see the answer. This is a preparation tool, not enforced isolation.

For consequential claims vary order across trials, include duplicates or a hidden reference and report the actual sample size. One judge unable to tell two files apart is one observation. A same-session self-review must be labeled as such.

## Report

Lead with the most serious mismatch, the denominator and the exact conditions. Attach a replay and one useful failure. State the strongest claim supported and the nearest stronger claim still open. For agent behavior, see [evaluating skills on realistic tasks](https://developers.openai.com/blog/eval-skills).
