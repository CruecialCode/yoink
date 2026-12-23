# Where the copy breaks

The most useful test changes one thing the original examples left undecided. The quietest example here is a button that gets no click even though the hover animation looks perfect.

Run from the repository root with Node 22 or newer. The tests use saved inputs and local tools. The page tests need a desktop Chromium browser. The full color replay also needs FFmpeg.

```sh
node --test release-tests/*.test.mjs
node proof/replay.mjs
```

## The four experiments on the page

| Study | What changes | What happened here |
| --- | --- | --- |
| [One note](sound/) | Play a different bar | The main pitch travels well. A short high tone on the lower bar goes missing. |
| [The turn](motion/) | Reverse a spring 93 ms after release | Keeping its speed reduced the largest miss from 75.47 to 0.28 points. |
| [Flower to fish](color/) | Apply a look to a different shot | Mean error was 0.48 per channel on visible pixels. A separate color chart found a miss of 26. |
| [Record sleeves](taste/) | Ask whether two small preferences outweigh a favorite | Two rules agreed through the entire interview, then disagreed on all 48 test cases. |

[Four fresh agents](made/) each got one saved skill and a prompt from the page. Try the chime, folding card, photo booth and record covers they made. Then [take the chime apart](https://cruecialcode.github.io/yoink-skills/proof/made/daybreak.html) and listen for the two notes a louder pitch obscures.

[Why the raven has four eyes](raven/) is a separate design study. A model of the space inside a head can reject a bad proposal long before the first shot.

## Tests you can change

1. **The drawer.** `node proof/replay.mjs` finds one rule among 3,100 candidates from [seven releases](../skills/yoink/references/releases.json). On 7,569 more simulated releases, position alone missed 1,252. The fitted rule missed none. The simulator has a known answer.

   We gave the public prompt and releases to a fresh Codex agent. [Try its postcard drawer](https://cruecialcode.github.io/yoink-skills/proof/drawer/) and [read the skill it wrote](drawer/learned.md). Run `node proof/drawer/check.cjs` to compare its implementation with the same simulator across 11,429 cases on four other widths. It matched every decision. The artwork, timing and 70 ms velocity sample were the agent’s choices. We adjusted the layout for short screens and pointed the checks at the bundled files.
2. **The disappearing stack.** `node skills/yoink-ui/scripts/bridge.mjs` moves a real browser pointer through three [gaps](ui/observations.md). Sizing the hover area to each gap held at 176 of 176 positions and delivered each click. A fixed 14 px area collapsed in the 24 px gap and swallowed the button click in the 6 px gap. This is a local reproduction.
3. **An event sent twice.** `node proof/code/replay.mjs` compares a small listener implementation against Node’s EventEmitter. The case shrinks from 49 actions to five. Among 15,625 sequences, removing the first matching listener caused 38 misses. Removing the last caused zero.
4. **An editor’s judgment.** Read [the two notices](writing/pair.md) cold. Pick the one that tells a student whether to claim a credit. Change who needs to act. [The corrections](writing/revisions.md) separate the studio policy from the editor’s voice. This exercise has no reader score.

## A copy you can change

- [After class](sana/) models four outcomes when a course changes. Try `node proof/sana/check.cjs`, then change the notice without touching the learner’s record.
- [At the darkroom](darkroom/), a second maker has to improve a noisy counter without changing the meaning of a knock. Try `node proof/darkroom/check.cjs`.

## Does handing someone a skill help?

[The current trials](../lab/) compare answers with and without Yoink and with the previous release. These earlier tests ask a different question. How useful is the small skill a builder leaves behind?

Separate builders got either a distilled handoff or the material it came from. Each pair did one task. These small comparisons found **no demonstrated advantage** over good raw material.

| Task | With the handoff | Comparison |
| --- | --- | --- |
| [Eight fictional print jobs](desk/brief.md) | [8 correct](desk/with-skill.tsv) | [8 correct](desk/without-skill.tsv) |
| [Chart intervals](chart/proofs.txt) | [2,926 correct](chart/with-skill.mjs) | [2,926 correct](chart/from-notes.mjs) |
| [Printed sleeve](paper/study.jpg) | 0.264 mm worst error | 0.251 mm worst error |

The first two are in `node proof/replay.mjs`. The chart check compares the two output sequences with the saved fingerprint of D3’s intervals. With `d3-array@3.2.4` installed, pass `--d3` to recompute the reference too. Choosing the nearest interval by ordinary distance missed 282 cases.

Run `node proof/paper/replay.mjs` for the third. Both builders used the same rendered, flat paper pattern. Both cleared the 0.7 mm tolerance. Moving a calibration mark broke the check. A rendered pattern cannot measure how a real fold will sit.
