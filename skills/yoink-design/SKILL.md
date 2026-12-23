---
name: yoink-design
description: Reconstruct the visual logic of a layout, brand, graphic, illustration, presentation, photograph or color grade. Use to learn a .cube look from a before/after pair, rebuild a composition, or diagnose why a close copy feels wrong on a new subject.
license: MIT
---

# Yoink · Design

At reading distance, what do you see first? Cover it. What holds the piece together now? Preserve those relationships while the content changes.

## Start with a real consequence

Open the best authorized originals. Identify who sees the work, for how long and where. A tour poster needs a stranger to find a name in a crowd. A ticket needs a holder to find the door, seat and time in low light. The same identity can serve both. The hierarchy has to change.

Agree on the invariant. If the user wants a replica, make one at the original size first. If they want the same effect on their own work, reserve a different subject, aspect ratio or density as the test. Compare with a close peer. What specific move would a competent designer in this genre usually miss?

## Reconstruct in order

1. **Mass.** Shrink it until the text becomes shapes. Block in silhouette, light, dark, the path of attention and the largest empty interval. Recheck that interval after replacing content. Compare at the original crop before zooming in.
2. **Construction.** Find the few landmarks that explain the composition. At 1,200 px a centered 960 px column could have fixed 120 px margins, 10% margins or a 960 px cap. At 1,600 px those predict left edges of 120, 160 and 320. Check the wide specimen. A cap alone says little about a phone.
3. **Type.** Match the actual font and axes where licensed, then x-height, paragraph color, width and line endings. Inspect the holes between letters as carefully as the strokes. Use [the type and layout proof](references/type.md) for a working sequence. Never stretch type to make a measure fit.
4. **Light and surface.** Lock viewpoint before changing lens or crop. Separate local color, lighting, finish and the grade applied to the whole picture. Turn the object through several matched angles beside an untreated copy. Which highlights move, which stay registered, and which boundaries must remain clear? Check again at working size.
5. **The signature.** Remove the most distinctive choice. Does the reading change, or only the decoration? Build a credible rival with that relationship changed. Compare at intended size with labels hidden. Use the version that preserves what matters on new content.

For a living subject or a fictional species, [test the body in motion](references/creature.md) before committing to its portrait.

## Recover a color treatment

For two aligned exports of the same image before and after a global edit, run from this skill with Node 22+ and FFmpeg.

```sh
node scripts/learn.mjs before.png after.png look.cube > mix.json
ffmpeg -n -i fresh.png -vf "format=rgb24,lut3d=look.cube:interp=trilinear,format=rgb24" proof.png
```

Use fresh output names. Deliver the editable mix, lookup table, and a comparison on the new subject. [Read the transfer check](references/color.md) before claiming a match. In the [live example](https://cruecialcode.github.io/yoink-skills/#color) the look comes from flowers. The fish never enters the fit.

## Deliver in the medium

For identity, check a one-color impression, an icon and a different word. For decks, read the projected slide from the back and try the spoken transition. For print, proof at final size, measure scale, inspect trim and bleed, check fonts and links. For responsive work test the first width that wraps, focus, zoom and a longer label.

Return the editable source, ready-to-use export and strongest comparison. Name substitutions, deliberate adaptations and the worst remaining difference. Keep originals, rights and identity distinct when the assignment is to make a new brand.
