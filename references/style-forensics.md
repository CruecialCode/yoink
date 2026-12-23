# Reproduce an image style

Could the same artist have made a **new picture** for this product? Put it beside published
work, then try it in the actual layout. A beautiful landscape can still fail if the phone crop
loses its subject or the headline disappears into the sky.

Use parts 1–6 in [stage 3](stage-3-taste.md) when imagery defines the product and the brief
asks us to extend it. For colour alone, use `Y sample` and stop. Parts 7–9 apply when
[stage 9](stage-9-ours.md) calls for generating an image. [Formats](formats.md) defines the files.

## 1. Gather the real art

Open full-size originals from the product, its campaigns and the credited studio. Keep them
under `raw/art/originals/`. In `raw/art/index.json` record the source, size and class of each
work, including what you tried and couldn't find.

| Class | What it can tell you |
|---|---|
| `authentic` | Published work establishes what the artist did. Cite it by ID. |
| `draft` | An earlier attempt can show where we drifted. |
| `prose` | A guide or old prompt gives claims to check against the pictures. |
| `excluded` | Give the reason this example doesn't belong. |

With no authentic work, report the missing evidence. With one, describe that picture and
leave frequency unknown.

## 2. Clean the references

Keep a copy of the whole layout for checking placement. Crop the artwork at native resolution
into `raw/art/clean/` and record the crop box. Exclude surrounding captions, borders and
interface elements from the palette and style references. A guide's “shadow” colour might
belong to the frame.

Separate style, subject and mark references. Check whether a subject photo introduces an
unwanted pose or level of detail. For an exact mark, reserve space and place the authorised
asset in the layout. If the mark must be painted, compare it directly with its clean crop.

Keep originals and crops in the private run. Never promote them. Use a real person's likeness
only with confirmed consent. Before sending private references, verify permission and the
provider's no-retention setting with a non-private pilot. If either is missing, keep them
local and follow [the provider guidance](instruments.md#anything-that-needs-a-key). Keep
private images, prompts, thumbnails and judging records out of git and promoted examples.

## 3. Separate the styles

If a launch poster and an editorial illustration use different techniques, group the works by
treatment (`mode`). Give each slot a mode and the closest clean references. Explain the choice.
A range that spans both a line drawing and a photograph may describe neither.

## 4. Measure the checklist

Use `Y sample <image> -n 8 --crop x,y,w,h` for dominant colours in a region. It downsamples the
image. Check precise colours and small details on the original crop. Keep any measurement
script under `raw/art/tools/`. Record the tool, scale, regions and hue boundaries in
`taste/style/measure.json`. Use the same method for originals, drafts and candidates.

| Row | Compare within one mode |
|---|---|
| M1 Scale | Measure the subject and tallest figure as shares of frame height. Use a grid on a copy and check close calls in pixels. |
| M2 Palette | Colour shares, lit and shaded samples, warm and cool shares of the darkest quarter. |
| M3 Saturation | HSV saturation at the 50th, 90th and 99th percentiles. Locate the strongest accent and count any restricted hues. |
| M4 Value | Brightness (luma) at the dark 1%, middle and light 1%. Compare thirds and the area behind text. |
| M5 Surface | Compare quiet and detailed patches at the same scale using mean absolute difference from a 2 px blur. |
| M6 Composition | Subject bounds, horizon, empty space and the four edges. Compare the outer 1% of the short side with the adjacent strip to spot frames. |
| M7 Light | Direction, shadow edges and colour, lit areas, focus and haze. |
| M8 People | Count, gaze, action and how much detail remains at each scale. |
| M9 Lettering | Actual words and marks, margins and placement in the whole layout. |

Use `0.299 R + 0.587 G + 0.114 B` for luma on a 0–255 scale. Record the median and standard
deviation behind text. A bright strip can cut through a word even when the median looks fine.
Keep only measurements that could change the decision. Separate visual observations from measurements.

## 5. Write the style bible

In `taste/style-bible.md`, describe the decisions someone reproducing this style might miss.
Cite work IDs and measurements for each. Organise by mode if necessary.

Under **Never**, record exclusions supported by the brief or examples. Give the sample size.
“Zero of six covers shows a face” says nothing about portraits elsewhere in the product.

Under **Translation rules**, pair each observation with the smallest inference needed for the
new use. For example, a desktop illustration must also work on a phone.

```text
observed: In covers A and B the headline sits entirely over open sky.
inferred: For portrait crops, extend the sky above the subject to fit the wrapped headline.
```

Test that inference on one real layout with the longest headline before extending the series.
If the crop clips the subject, revise the framing and test again. Under **Drift check**, put
draft measurements beside the source ranges and give a concrete fix for each recurring miss,
or write `No earlier drafts.` End with checks a judge can repeat.

## 6. Write the prompt

In `taste/style-prompt.txt` or `taste/style-prompt.<mode>.txt`, write two paragraphs.
`STYLE.` describes what to draw, using the few measurements that distinguish this treatment.
`NEGATIVE.` names evidenced exclusions. Keep scene-specific mistakes in the scene prompt.
Prepend the new subject, viewpoint, display crop, text area and exact required words to
the mode's two unchanged paragraphs.

## 7. Agree on how to judge it

Fill the [rubric](../templates/style-rubric.md) as `taste/style-rubric.md`. Keep criteria
that apply to this job. Separate resemblance to the style from accuracy of the content.
Distinguish firm requirements, such as exact text, from observed ranges that warrant a closer
look. For round 0, have a fresh [judge](../templates/style-judge-prompt.md) check the rubric
against the real art and brief. Record proposals in `taste/style-rubric.amendments.md`.
Date accepted amendments before generating the first candidate.

## 8. Try one scene

Start with the hardest display crop. Confirm the route, settings and cost on a pilot within
the approved budget. Compare genuinely different compositions where the choice matters.
Record each prompt as sent in the clone's `assets/_rounds/prompts.json`.

1. **Look.** A fresh judge opens every candidate at full size beside the originals and tests
   the display crops with the intended text. Withhold prompts, earlier scores and revision
   history. Compare at equal magnification. Check for copied scenes, broken structure and
   wrong lettering. Remeasure using part 4. If a reference contradicts a deduction, record
   the correction. The judge writes `round-N/judge.md` with evidence and fixes in priority order.
2. **Choose.** Exclude hard failures. Use the [winner rule](../templates/style-rubric.md#criteria).
   Keep the best eligible file across rounds in `best/`. Prefer a judge from a different
   model family than the prompt author. Mark a same-family review `confirmed: false`.
3. **Correct.** The lead compares each revision to its base and records what changed, what
   was ignored and what regressed in `scores.json`. Revise a local defect while naming what
   must stay fixed. Recompose if the framing failed. If one edit repeatedly fails, change
   the arrangement or try another approach from the best base. Only recurring problems
   belong in the shared prompt. Regenerate or repaint in the same medium. A blurred patch
   leaves a visible seam. Judge the whole revised image again.

Continue only unresolved scenes within the agreed limits. Record missing outputs as errors.
Keep full-size files needed for verification or revision.

## 9. Hand off the evidence

Use `assets/_rounds/scores.json` as the record. Derive `results.json` and
`winners-contact-sheet.jpg` beside it. Label every slot with its result, including missing
winners and remaining gaps. Keep the judge reports and the evidence behind them.
In `assets/prompts.json` link the final slot to its model, references, prompt history and scores.
Supply the exact judged file, crop centre, text area and any marks the layout must add.

## Done when

Check the applicable files by hand and report what you verified. In stage 3 every shared
rule traces to a published example or a labelled inference. In [stage 8](stage-8-parity.md)
the picture's row links the judged file, reference and decision. In stage 9 the file in the
actual layout matches that decision. Report any failed or unconfirmed result as such.
