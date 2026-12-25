---
name: yoink-ui
description: Recreate an app, website, control or interaction from authorized use, source, screenshots or recordings. Use when matching a real journey across states, input devices, interruptions, persistence and layout.
license: MIT
---

# Yoink · Interfaces

Give someone the same ability. A menu that looks right while open can still disappear on the way to its second item. When the new screen is meant to be simpler, [account for everything the old one could do](../yoink/references/kept.md) and take out words instead.

## Start at the end of a real task

Identify what the person expects to find on return. “Reply sent” means the right conversation shows the right reply after navigation and reload. A click, spinner or success toast cannot stand in for that. For an answer-only request, isolate the earliest step that explains the observation.

Use a permitted account, sandbox or local fixture. Keep inputs, recordings and traces private. Use test data and obtain approval before changing shared state. Match data, source version, viewport, pixel ratio, fonts, motion preference and input method. A still establishes a state. Get a sequence before claiming how it behaves.

Write the shortest trace that would catch failure, then try it on the original. For each transition retain **before → input → first feedback → settled result → return**. Add time only where it changes the experience. Repeat once to separate variation from a rule.

## Locate the invisible decision

1. **Map reach.** Check hover, focus, pointer capture, release, scroll and hit targets separately. Reconcile visible actions with the accessibility tree, including [controls hidden at rest](../../references/coverage.md#controls-hidden-at-rest) by a parent or mounted only on focus. Distinguish the feedback on press from the action on release. Start on a fixed control beside a draggable or scrollable region. Move one pixel, pause, reverse, then exit. Which action wins?
2. **Map state.** Start empty, return populated, retry a failed save, cancel halfway and reopen. Determine what commits, how to undo it and what survives. Let an older request finish last. Did it overwrite newer input? Verify network persistence in a test environment.
3. **Map constraints.** Move across a width where wrapping, truncation or navigation changes. Test a long label, an empty value and the largest real list. Infer the rule from at least two widths and predict another before viewing it.
4. **Build one complete journey** in the destination stack. Prefer native controls and semantics that already implement the behavior. Compare after each transition, through movement, zoom and settled return. Check that local effects stay on the right item. Time first use through visible feedback. Expand to the agreed journeys, including keyboard use, focus return and interruption. Keep intentional accessibility fixes visible. See [pointer cancellation](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html).

If a behavior is broken in the source, reproduce it only in the safe comparison where useful. Report the observed defect and any repair as different findings.

For a reversible drop, [check the point of commitment](references/gesture.md) with `node scripts/gesture.mjs pair.json`. Capture while held and compare a canceled attempt. Check which sound and state change belong to acceptance.

## Run the counterexample

From this installed skill, Node 22+ and desktop Chromium can replay [the hover gap](references/hover.md) without contacting a target.

```sh
node scripts/bridge.mjs
node scripts/diff.mjs original.png replica.png new-sheet.png
```

The second command accepts non-interlaced PNGs. It writes the source, replica and exact decoded RGBA difference on one sheet. Magenta shows changes. It returns 0 for exact equality, 1 for any mismatch and 2 for an input or output problem. Read `differing` for the exact count. The percentage is rounded and the ten largest connected regions group neighboring 16 px cells. Different dimensions invalidate a like-for-like comparison. Re-capture them.

Open the sheet at native scale. Broad offsets suggest a parent constraint. Isolated glyph edges suggest a font or rendering difference. Check the cause. A single wrong price or inaccessible control outweighs a million identical background pixels.

Deliver a runnable path, the shortest replay of the largest remaining difference, and the device and state coverage. Say whether a phone was physically tested, emulated or unobserved.
