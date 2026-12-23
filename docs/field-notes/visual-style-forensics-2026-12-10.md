# Field notes: visual style forensics (2026-12-10)

From an art-direction pass that had to make a set of new scenes read as a brand's own
illustration, after two earlier sets had failed to. Three threads did the work: a forensics
analyst that measured the brand's real art and wrote a style bible, a judge with a written
rubric, and a critic reviewing the finished slides. These notes keep the first principles only.
No client, person, product or place from that run is named, and every example is generic. Each
note must land in a stage contract, a script or a check; where each one went is in
[INDEX.md](INDEX.md).

## What went wrong before the method existed

Two earlier sets of pictures were generated from a prose description of the style. Both read as
a different artist, in two different ways. Nobody could say why until the real art was measured.

| Metric | Real art, all works | First drafts | Second drafts |
|---|---|---|---|
| Tallest figure, share of frame height | 2 to 9% | no people | 35 to 80% |
| Mid-value brown, share of pixels | 0 to 10% | a beige cast | 14 to 53% |
| Darkest quarter of pixels that is cool | 20 to 100%, most works over 90% | not measured | 0 to 76%, most under 10% |
| 90th percentile saturation | 55 to 88% | 27 to 52% | not measured |
| Darkest 1 percent, luma | 12 to 50 | not measured | 10 to 21 |

Every row is one sentence in a prompt once it is known. None of them was findable by looking.

## Notes

### Sources

1. **Gather the real published art before writing any prompt.** Site hero art, the share image,
   campaign cards from the brand's feed, launch pieces, the studio's case study. The earlier sets
   were prompted from notes about the art, and the notes were wrong in ways the art was not.
2. **Keep three kinds of source apart.** Authentic published work is evidence. Earlier generated
   drafts are what to measure drift against, never evidence. Prose brand guides are claims. A
   folder that mixes them teaches the next prompt the last prompt's mistakes.
3. **Verify brand-guide prose against pixels.** A guide told prompts to use a charcoal hex for
   shadows. Measured, that hex was the frame of the marketing card, and no painted shadow came
   near it: real shadows were navy and violet. The drafts that obeyed the guide came out beige
   and grey.
4. **Write down what was not found.** A format the brief wanted (an out-of-home advertisement)
   did not exist anywhere on record. Saying so turned "match their outdoor advertising" into
   "build one from the card format that does exist, and mark it inferred".
5. **Exclude what is not the style, by name.** A studio photograph, a type specimen and a
   one-off in another technique sat in the same folder as the paintings. Each was listed with
   the reason and left out of every measurement.
6. **Name the medium as it is.** The art presented as gouache and oil. At full size it was
   digital: one surface texture repeating at one scale across the whole image, background
   structure dissolving into plausible nonsense, a hero finished far smoother than its
   surroundings. Asking for the physical medium would have returned thick paint the brand never
   used.
7. **The art was three related hands, not one.** A flat poster mode, a brushed daylight mode and
   a single dusk street scene. Averaging them describes no picture the brand ever made. Each new
   scene was anchored to one mode.

### References

8. **Style references carry their frames.** The cards saved from social had a border, a mark
   and a caption band. Fed whole, an image model paints the border and the caption. Crop to the
   artwork first, and measure the cropped file too, or the frame colour is counted as paint.
9. **Likeness references carry their pose.** A subject reference sheet shows the person
   front-on, posed, looking at the lens. Fed whole, it pulls every scene toward eye contact and
   a modelling stance, in a style where no figure ever faces the viewer. Use profile or
   turned-away crops, or the parts that carry likeness at the target scale.
10. **Private references need a no-retention call, proved on the first image.** The reference
    was a real person's likeness. Every call set the provider's no-retention option, and the
    first call was the place to find out whether the provider honoured it.

### Measuring

11. **Measure with a script.** Head-to-foot pixel height of every figure against frame height.
    An eight-colour quantise on the cropped art. Named region patches. The share of the darkest
    quarter that is cool. Saturation percentiles and whether the peak belongs to one field. The
    darkest and lightest 1 percent as colours. Luma by vertical thirds. High-pass energy in calm
    planes and in detail clusters. Horizon height. The share of glazed area that is lit.
12. **Figure scale was the single most useful number.** The tallest figure in any real work was
    9 percent of frame height and a head was about 1 percent. A parked vehicle outranked every
    person. The drafts had figures at 35 to 80 percent. That one row explained most of the
    "different artist" feeling.
13. **Count absences.** No real work showed a legible face. No figure faced the viewer. No pixel
    sat in the saturated green bins. No pure black, no pure white. No depth-of-field blur
    anywhere. Where a driver would be expected, the seat was empty. Each became a numbered line
    under "what the brand never does".
14. **Surface activity is bimodal.** Calm planes measured under 2 and detail clusters 5 to 12,
    with little between. A picture evenly textured at about 4 is off style, and no adjective
    says that.
15. **Peak saturation belonged to one field per picture.** The body sat at 30 to 46 percent and
    one sky or one object carried the peak. Two loud hues in one frame never occurred.
16. **Artificial light is a share, not a mood.** About one window in ten was lit: 2.5 percent of
    the glazed area. A generator asked for "evening" lights every window.
17. **Series templates are geometry.** Five cards in one series matched to within 2 px: margin,
    artwork box, band, mark, caption baseline. Recorded in px and percent, the template can be
    rebuilt; described in words, it comes back nearly right.

### The bible and the prompt

18. **Observed apart from inferred.** The brief needed interiors, night, groups at a table and a
    recurring person. The art had none of them. Each translation rule was written as the nearest
    observed fact and the smallest stretch from it: no closed rooms were ever painted, so an
    interior is composed toward a window wall with the outside taking a quarter of the frame;
    there is no night, so night is blue hour and the sky is never darker than the darkest real
    sky.
19. **When the brief and the evidence conflict, say so.** A recurring person had to be
    recognised; the art capped figures at a scale where no face can be drawn. The resolution was
    explicit: a widened scale range with a hard cap, likeness carried by silhouette, hair mass,
    wardrobe and colour, and the whole rule marked inferred.
20. **List what the model will add.** For each subject, the stock props of the place or genre
    that a generator reaches for and the real art leaves out. They went straight into the
    negative block.
21. **The prompt block is the bible in two paragraphs.** A positive block and a negative block,
    embedded word for word in every prompt, carrying numbers and hex values: "each figure under
    one fifth of the frame height, in eight to twelve flat marks", not "small figures".
22. **A drift check with one-line fixes.** The six failures that recurred across drafts
    (portrait-grade people, eye contact, polished realism, a brown palette, lens effects, black
    night with every window lit) each got one sentence a prompt can carry.

### The rubric and the judge

23. **Calibrate the rubric before round 1.** The judge read the rubric, the real references and
    the brief and proposed twelve amendments before anything was generated. Among them: the
    bounds of the crop each picture is shown in, and that the judge cuts the real crop; that the
    subject must sit wholly inside it; which way figures and leading lines must face relative to
    the type; a minimum size below which likeness cannot be confirmed; a height under which
    likeness is read from the silhouette alone; a display-size threshold separating a text hard
    fail from an enlarged-crop artifact; reading required text from the full-size file before
    originals are deleted; and the winner rule. Settling these after round 1 would have meant
    rescoring it.
24. **The rubric was drafted before the bible and disagreed with it.** The rubric's scale guide
    was looser than the cap the measurements supported. Thresholds belong to the bible; the
    calibration round should reconcile every number.
25. **Hard fails first, and binary.** Fourth-wall gaze, a subject that has become the hero, text
    that was not asked for or is wrong, broken anatomy at display size, banned content. A
    candidate with one cannot win on a high average.
26. **The two-second test.** Look for two seconds, look away, say what the picture is of. If the
    answer names the person, the person is the subject. It caught what a scale number alone
    misses: a small figure in the brightest, most contrasted spot.
27. **Score likeness and content apart from style.** A picture can be the right hand with the
    wrong person, or the right person in the wrong hand. One merged score hid which.
28. **Likeness is scale-aware.** Demanding a recognisable face forces a portrait, and a portrait
    breaks the style. Under about 15 percent of frame height the judge reads silhouette only.
29. **Anchored numbers.** 9.0 is indistinguishable side by side, 7.0 is the right ingredients in
    a different hand, 5.0 is generic. Without anchors the same picture scores two points apart.
30. **The winner is maximin.** No hard fail, then the highest lowest score, ties by total. A
    high total with one weak criterion loses to an even candidate, which is the right way round
    when the bar applies to every criterion.
31. **The judge opens the pictures.** Every full-size candidate and the real references, side by
    side, every round, plus the actual display crop and a full-size crop of any required text. A
    score from a prompt or a filename is a score of the intention.
32. **A fresh judge each round.** No generator reasoning, no prompts, no earlier scores, the
    real references opened again. A judge that remembers the last round rewards improvement
    instead of resemblance.

### The loop

33. **Pilot before the batch.** One image at the real settings proves the key, the no-retention
    option, the cropped references and the style lock. Finding any of those on the twentieth
    image wastes the batch.
34. **Three compositions, not three seeds.** Different cameras and layouts per scene per round.
    Rerolls of one prompt fail the same way three times.
35. **Blur-patching reads as censorship.** Earlier pictures had soft patches where unwanted signs
    and a screen had been smeared out. In a style with no blur anywhere, the patch was the most
    visible thing in the frame, worse than the sign it hid. Regenerate with a tighter prompt, or
    repaint in the picture's own medium and grain.
36. **A single-shot fix regresses something else.** A retouch that corrected one flaw moved the
    pose and the composition. Every retouch is a new candidate and is judged on every criterion.
37. **Rewrite from the critique, failing scenes only.** The judge writes each fix as a prompt
    instruction. Passing scenes are left alone. At the round limit the best candidate is kept
    with its whole score record and reported as not passed.
38. **Books and disk.** The final prompt per slot, a score record for every candidate of every
    round, a small thumbnail of each candidate for audit, and the oversized losing originals
    deleted after judging, never before a required string was read at full size.

### What round 1 and the set-up of round 2 added

The first full round ran nine scenes at three compositions each. No scene passed. Discretion
and likeness sat at or near the bar almost everywhere; the style score was the gap, at 6.5 to
8.6. These notes are what that round and the revision that followed it taught.

39. **The judge measures every candidate, not only the bible's works.** Each full-size candidate
    was measured with code beside the reference: median luma, the share of the key hue, the
    share of the capped hue, the recurring subject's height. A frame at about 60 percent of the
    reference's median luma read as a fair dusk on its own, and as a different picture beside
    the number. A capped hue the real art held under a tenth reached a quarter of the frame in
    two interiors.
40. **A type zone needs its spread, not only its median.** Zones with a spread of about 17 to 23
    held type. Zones with a spread of 33 to 39 did not. One was crossed by a pale cloud band.
    Another had a median dark enough for light type and was broken up by lit windows, so the
    median alone passed it.
41. **Edge strips catch invented borders.** Three candidates came back with a painted border, a
    white margin or a torn paper edge, though every style reference had been cropped. Two of
    them measured 245 and 255 at the edge, round pictures whose medians were 80 to 110. A model
    asked for a painted medium supplies the sheet of paper too.
42. **A digest across scenes, at the top of the judge's report.** Nine failures recurred across
    scenes: contour lines round figures, figures at two to five times the real cap, the likeness
    sheet's pose, detail drawn unit by unit, borders, a duplicate of the recurring subject,
    marks on objects, light cones and glare, and one hue past its cap indoors. Each got one
    sentence, and those sentences belong in the shared block. Left in per-candidate fixes they
    would have been fixed in one scene and repeated in the next.
43. **The winner by rule is not always the best base.** The strongest painting of the round
    hard-failed on a single lettered building crown. The rule's winner for that scene was a
    weaker picture. The judge named both: the winner by rule, and the better base for the next
    round with the one defect to remove. It happened twice in nine scenes.
44. **Revise in place when the layout holds; recompose when the camera failed.** With
    composition, discretion and likeness already near the bar, regenerating from words would
    have thrown the layouts away. The next round sent each candidate back as the base image
    with clean style references and the judge's fixes as numbered edits, plus one sentence
    simplifying the handling. Candidates whose fixes moved the camera (swing it, lower it from a
    mezzanine, pull it back) were marked for recomposition instead.
45. **Pilot a new route on two scenes.** Before the whole batch was revised, two scenes went
    first: one whose only hard fault was a single lettered surface, one with a border, a light
    shaft, contour lines and a misplaced object. The numbered edits named which image was the
    picture to revise and which was the hand to match, and said what must stay where it was.
46. **A revised candidate is judged from nothing.** Every revised picture goes back to a fresh
    judge on all criteria, measured again. A criterion the edit did not mean to touch is not
    assumed to have held.
47. **A high style score can be a copy.** The candidate closest to the reference was closest
    partly because it repeated the reference almost whole: the same hero building, canopy,
    signal and sky. The judge said so, and the fix was a different block and viewpoint in the
    same hand. Without the check, the loop rewards copying the one thing it must not copy.
48. **A mark needs a picture; a string needs only spelling.** A string of ten digits asked for
    in prose came back correct, character for character, in all three candidates. The geometric
    mark that sits beside it in the brand's own format came back in none. The fix was a clean
    crop of the mark sent as a reference, with the rule for where it sits.
49. **The full-bleed clause.** "No frames or borders" in the negative block was not enough for a
    painted medium. The sentence that works says where the paint goes: to all four edges, with
    no border, mat or paper edge.
50. **Pose leaks though gaze is clean.** The likeness sheet showed a hand in a coat pocket. Five
    candidates across four scenes repeated it, each with a clean gaze. The fix is to give
    both hands a job in every prompt.
51. **The model adds a second subject.** In five candidates a second figure carried the
    recurring subject's hair or garment, and in one the subject's wardrobe was split across two
    people. Where it was plain, likeness was capped at 7. The prompt must say that exactly one
    figure has those cues and no other figure shares any of them.
52. **"No signs or text" leaves marks on things.** With lettering banned, marks still arrived on
    device lids, vehicle doors and plates, awning edges, a building crown, a mailbox and a box
    on a bench. The ban has to name the surfaces in the scene. The display-size threshold from
    calibration did its work here: the same vehicle emblem was a hard fail at 27 px and at
    11 px, and an artifact deduction at 7 px, where it read only in an enlarged crop.
53. **A failing service does not hold the round.** Five of 27 candidates were still returning
    server errors when the rest were done. The seven complete scenes went to the judge as part
    1, and the two late scenes followed as part 2 in the same report and score record. A prompt
    that fails every retry is rewritten for the next round, not retried again.

### What round 2 and the set-up of round 3 added

The second round revised most candidates in place and recomposed the rest. No scene passed. The
style score rose to 8.0 to 9.0 for the winners; two scenes were one edit from the bar and three
more winners were within half a point of it on every criterion. These notes are what the gap
between what was asked for and what came back taught.

54. **A revision in place does some things and not others.** It took local edits almost every
    time: remove a border, a light shaft or a lamp cone, remove one named object, recolour one
    named garment, blank a device lid, put a blank band where lettering was. It ignored a camera
    height change whenever the layout was kept. It shrank the figures in five candidates that
    were recomposed and in none of three whose framing stayed. It ignored a ratio ("one window
    in ten lit"), moving one thing to sit above another, and swapping one distant landmark for
    another.
55. **A ban repeated is a ban ignored twice.** "No contour lines" and "flat faces" had been in
    the shared block and in the numbered edits. Of the ten candidates the judge checked them
    on, they landed in two, partly in a third, and were ignored in seven. Saying it again, or
    more firmly, changed nothing.
56. **Change the geometry the failure lives in.** Every figure seen from behind came back with
    no drawn face and no outline trouble. Every vehicle seen from behind came back blank, while
    a side-on vehicle still got a mark on its door in four candidates. So the next round stopped
    asking for faceless faces and blank doors and asked for backs. For the landmark that would
    not swap, one branch asked for the far band as low, even haze with no tall shape in it.
57. **The median hid the floor.** The reference's darkest 1 percent sat at a luma of 47. Four
    candidates bottomed out at 13 to 19, one of them under a median brighter than the
    reference's: large masses gone to near black, in a style whose darkest tone is navy. The
    judge's measured table gained the darkest 1 percent as a column, and the fix named the
    darkest tone by its hex.
58. **A revision breaks things it was not asked to touch.** One candidate gained the likeness
    sheet's pose, which the base did not have. One put the recurring subject's coat on a
    bystander. One added two large walkers in the foreground. One lowered a sign, and the roof
    edge then clipped the first characters of the required text.
59. **Fixes in order of weight.** The judge listed each candidate's fixes heaviest first, and
    each scene's summary named the one edit between the winner and the bar. With that order the
    lead could see which scenes were one edit away and which needed a new picture.
60. **Who says what landed.** In this run one judge thread scored both rounds, so it could write
    which of the last round's fixes had landed. That is useful, and it is also a judge who knows
    what was asked for. The method splits it: the fresh judge scores blind and writes defects,
    weighted fixes and the digest; the lead then sets each revised candidate beside its base
    and the edits sent, and keeps the log of what landed, what was ignored and what broke.
61. **Keep a champion per scene across rounds.** A table of the best so far per scene, and a
    folder holding each champion at full size, sat beside the per-round scores. Every champion
    that round came from the round just judged, and nothing promises the next round the same:
    revisions were already breaking things they were not aimed at (note 58). A champion is safe
    only if its full-size file outlives the clean-up of losers.
62. **Late rounds branch the champion.** With a champion one or two edits from the bar, the next
    round stopped giving all three slots to revisions of three different pictures. The closest
    scene went out as two branches of its champion with different strategies for the one failing
    criterion (the landmark swapped, described by its shape; the far band simplified to haze)
    and one revision of the runner-up. Another scene got a surgical edit of its champion, a
    re-staging of the same picture with every figure turned away, and a recomposition of a
    weaker one.
63. **Lock the half that passes.** Each branch of the closest scene opened with "change nothing
    in the left 55 percent" and named what was in it. The one failing thing sat at the far
    right, and an edit with no lock repaints the whole frame.

### What rounds 3 to 5 and the handoff added

Round 3 passed six of nine scenes. Round 4 passed a seventh. Round 5 was the limit, and the
last two scenes stopped at 8.9 on one criterion with 9.0 or more on the other five. Most of
what these rounds taught is about measuring, and about a judge being wrong in both directions.

64. **Heights read by eye ran low.** For three rounds the judge estimated figure heights. In
    round 4 it drew a line at every 2 percent of frame height and measured. Two winners it had
    put at about 24 and 25 percent were 34 and 31 to 39. Two scenes that had passed were about
    5 and 7 points taller than written, still inside the cap. The estimates were low by 5 to 14
    points and never high. The cost was a round: one scene's scale problem had been listed as
    its third fix, and the other's had not been listed at all.
65. **The subject was not the tallest figure.** The round 4 edit moved the recurring subject to
    the right depth, and the subject came back at 26 percent, as asked. On a 1 percent grid a
    standing bystander was 30.6, a figure the judge had waved through as "23 to 27, fine". The edit did
    what it was told and the scene still could not pass. Measured from round 1, the instruction
    would have been to scale the whole group. Every figure goes on the grid, and the record
    holds two numbers: the tallest, whoever it is, and the subject.
66. **The references falsified two deductions.** With the real art open again in round 3, the
    hero of one work had every window drawn as a regular grid, and another had a modelled
    cloud with visible brush drags. Both had been treated as misses. The judge wrote a
    calibration note and stopped deducting for either. What it kept deducting for was what no
    real work shows: ink outlines, drawn faces, figures near the camera, near-black masses,
    brown rooms, a camera that looks down.
67. **A pixel guide is a tripwire.** Two scenes passed with the capped hue at 11 and 13 percent
    against a guide of 10. In both it was one lit material, sunlit masonry in one and sunset
    light on a roof in the other, with the cool share near 30 percent. Another scene sat under
    its minimum cool share because all its cool was in one window, and that window was a major
    shape inside the display crop. Each time the judge looked, named what carried the number,
    and did not deduct. A figure cap was never treated this way.
68. **One bar, checked at one magnification.** Dark edges on the figures of a failing scene had
    been costing it points. Laid beside three scenes that had passed, at the same enlargement,
    they were no heavier than theirs. The deduction stopped. The check needs the passed scenes
    at full size.
69. **The likeness reference bought the subject a face.** In one scene the recurring subject
    was the only figure with a drawn eye, brow and lips, and wore an earring from the reference
    sheet, among diners painted as flat dabs. The subject also sat directly beside the one
    standing figure, so the eye went from one straight to the other. Two criteria fell short
    for that one cause. Asking for a flat face took the features and left the earring. A seat
    with the back to the camera, one place further from the standing figure, took both.
70. **A mark drawn from its own crop was still wrong.** Sent a clean crop of the mark, the
    generator drew a clean mark of another shape, and it read as another company's. The
    candidate that passed left the place blank. The exact mark is added in the layout layer,
    and the handoff says so.
71. **A simpler object, when an outline will not go.** "No outlines on the chair frames" was
    ignored in two candidates of one round. The third was asked for plain stools in their
    place, and came back with nothing to outline.
72. **Scaling in place never landed.** In the last round every instruction to scale a group or
    pull the camera back while keeping the framing came back unchanged, bar one added stool.
    The two candidates that were recomposed both came back smaller: in the better one the
    standing figure went from 39 percent to under 29 and the seated row from 31 to under 24. "Two steps back" came back as
    two steps sideways. "One seat to the left" was ignored twice.
73. **A stalled scene needed a new room.** One scene was still short of the bar after its
    layout had been revised and recomposed. In round 3 one slot went to a composition that
    shared nothing with it. That candidate won the round, and the scene's final picture
    descends from it.
74. **8.9 at the limit is 8.9.** Both unfinished scenes were one measured thing short: a single
    figure 4 to 6 points over the checklist's number, more than the grid's error. The judge
    did not pass them, said plainly how small the miss was, and wrote the fix that would close
    it, for the record. The handoff reports both as not passed, with that number.
75. **The passed originals were gone when the finer grid arrived.** By round 5 the full-size
    files of the scenes that passed in round 3 had been cleared with the losers, so they could
    not be put on the 1 percent grid; their heights stand as read on the coarser one. A
    champion's full-size file is kept to the end, whether or not its scene has passed.
76. **What the next person needed.** The run ended with the full-size winners, one contact
    sheet of them, a record of every prompt back through each winner's revisions, and a small
    results file: per scene the rounds, the scores, passed or not, the centre of the display
    crop, the measured type zone, and for the two unfinished scenes the remaining gap and fix.
    Whoever lays the pictures out can work from that file without opening a judge's report.
