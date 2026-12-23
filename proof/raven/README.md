# Why four eyes?

<p><img src="starboard.webp" alt="A raven in right profile, with a small upper eye under the brow behind the large eye." width="49%"> <img src="port.webp" alt="The corresponding pair on the other side of the head." width="49%"></p>

A raven dipping its bill into water has a problem. While it watches the pearl, who watches the sky?

We gave the large eyes the pearl and the small ones the rear quarter of the sky. That moved the extra pair back toward the temples. From the side, **two eyes should be visible**. The brow shades the upper eye. Feathers break around its lid.

## Four places for an eye

```sh
node proof/raven/replay.mjs
```

We started with the proportions of a [common raven skull](https://skullsite.com/skullpage/corvus-corax-raven/) and [a photograph by Neal Herbert, Yellowstone National Park](https://commons.wikimedia.org/wiki/File:Common_raven_(11935968944).jpg). The trial represents each eye as a sphere and the braincase as an ellipsoid. These volumes, the sizes of the new eyes and their viewing directions are design choices. The script checks clearance and the angle to a point in the sky over five head poses.

| Design | Main eye clearance | Braincase clearance | Result |
| --- | ---: | ---: | --- |
| Stacked | −0.80 mm | 7.44 mm | The eyes intersect |
| Far back | 2.40 mm | −0.22 mm | Occupies part of the braincase |
| Forward | 1.12 mm | 17.68 mm | Points over 98° away from the target |
| High temple | 3.67 mm | 3.76 mm | Stays within 39° of the target |

Two views of the winning design appear above. They’re generated studies. The simplified volumes reject some constructions. They cannot establish peripheral vision, nerve paths, biological viability or exact millimeter placement in a rendered image.

## Bring it to life

[Watch the bill close and open again.](https://cruecialcode.github.io/yoink-skills/) Follow the contact with the pearl. The bird should have a reason to open its bill before the object moves. On the way down, the pearl becomes a note you can strike yourself.

We used Absurd for the design studies and Higgsfield for motion. The page steps through 408 frames as you scroll. In the last shot, [the browser maps your finger back into the keyboard](../../assets/film/keys.mjs) while the camera is still moving. The first instrument you can touch is the one in the shot.

If the next video frame is late, the page can use [32 poses from the same shot](../../assets/film/poses.avif). Half the poses cover the last camera move. They’re closer together where a finger would most easily slip from one key to the next. The same key map follows whichever frame is visible.

To try that version, block the two MP4 files under `assets/film/` in your browser and reload. The [page tests](../../release-tests/page.test.mjs) also force a decode failure and compare a tap in the shot to the note on the finished instrument.

[How to design a creature from a real animal](../../skills/yoink-design/references/creature.md)
