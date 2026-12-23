# Did the window take my film?

One knock means it read the ticket. Two mean you can let go of the roll. All you heard was one. Was the film unusable, did the shutter close early or was the person behind you talking?

Two fresh Codex agents got the same [brief](brief.txt) and [fictional bench notes](notes.md). One also got a development draft of Yoink. Both wrote a working scheduler. A third agent got just the guided handoff, a development draft of Dream and [a new assignment](https://github.com/CruecialCode/dream/blob/main/examples/darkroom/brief.txt). It could change the counter. It couldn’t touch the machine.

| Builder | What the machine does | What the designer got |
| --- | --- | --- |
| Unaided | [Schedule](control/knocks.cjs) | [Handoff](control/handoff.md) |
| With the draft | [Schedule](copy/knocks.cjs) | [Handoff](copy/handoff.md) |

Run `node proof/darkroom/check.cjs`. Each scheduler matches all 72 combinations, including closes at 400 and 401 milliseconds. **A tie.** The notes already do a good job of explaining the rule.

[Dream’s counter cards](https://github.com/CruecialCode/dream/tree/main/examples/darkroom) ask the queue for quiet before the light comes on. The check also interprets the release instruction with missing sounds and uncertain listeners. It can’t tell us whether anyone will read the sign or mistake a stranger’s tap for a second knock.

These are early handoff examples. The [release trials](../../lab/) use different briefs and record the exact instruction versions.
