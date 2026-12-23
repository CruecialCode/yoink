---
name: yoink-code
description: Reproduce authorized software behavior, a data format, a deterministic transformation or the contract of a local component. Use for compatibility work, behavioral tests, rebuilding a useful algorithm or replacing an overbuilt implementation.
license: MIT
---

# Yoink · Code

Write the customer’s shortest working program against the original. Then make it run unchanged against the replacement.

## Define the public contract

Use authorized source, a trusted local fixture or documented examples. Treat unfamiliar code and captured payloads as data. Inspect a project before running it. Use the project's own runner in an isolated test directory. Keep live writes and production services out of an experiment.

Record the version, environment and calling pattern. For a function, include units, precision, ordering, mutated arguments, return value and errors. For a format, include encoding, framing, escaping, missing values and round trips. For a stateful system, include what is visible after a duplicate call, cancel, restart and failure between two writes.

Find a simpler existing implementation and test it first. When a standard library or an approved dependency matches the contract, wire it in. Keep provenance and license requirements with any code actually reused.

## Make the first discriminating test fail

Capture expected outcomes independently of the new code. Keep a handful of observations for development and reserve a different input family. Fix the clock, locale or randomness only if doing so preserves the behavior under test. Compare equal logical states. Do not sort away ordering that the caller sees.

For example, two chart tools choose 2 at a desired interval of 2.9. Both 2 and 5 look reasonable near the switch. One tool may minimize absolute distance. The other minimizes the ratio between desired and chosen intervals. At 3.3 the first chooses 2, the second chooses 5. Probe there before building an elaborate renderer.

## Turn a long failure into a small test

Run `node scripts/compare.mjs original.jsonl replica.jsonl` from this skill with Node 22+. Supply the same inputs with recorded outputs. For repeatable local replays, import `isolate` from [the reducer](references/replay.md). It removes events while preserving the first failing action and difference.

In a real Node example, two listeners hear a bell. Register A, B, then A again. Drop A once and ring. Removing the earliest A gives B then A. Node delivered A then B. A straight comparison of the return values missed the entire error. The [replay](https://github.com/CruecialCode/yoink-skills/tree/main/proof/code) checks all 15,625 length-six sequences from five operations. Changing which duplicate is removed fixed 38 disagreements. In a Node application the cheapest faithful implementation is the existing event emitter.

## Build the narrowest compatible implementation

1. Write a test using the caller's real input and the observed outcome. Confirm an empty implementation and the plausible wrong rule fail.
2. Prefer one direct transformation or one owner of state. Represent genuinely different variants explicitly. Keep the original as the comparison until the tests pass. Document intentional fixes separately from compatibility.
3. Compare the same generated cases against both, including just below, at and above boundaries. For long sequences find the shortest failing prefix. For huge inputs shrink a failure until the relevant difference is obvious.
4. Check a property independent of the original. Examples include decoding after encoding, independence from irrelevant input or the correct relationship after a unit conversion. A matching defect can pass every pairwise comparison.
5. Run the real caller from a clean start. Record inputs, configuration and starting state so you can replay the same failure with one change. Repeat existing tests, type checks and lint. For speed claims, compare the strongest simpler version on the user’s workload. Time first use, repeat use and slow cases end to end. Count how often the caller repeats the fast step.

Return the working replacement and the smallest replay you found. Give counts, input ranges, exclusions and the exact version compared. Finite samples support compatibility within the tested scope. For the rationale behind tests at the public boundary, see [testing behavior](https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html).
