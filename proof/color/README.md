# From poppies to a betta

[Drag across the fish.](https://cruecialcode.github.io/yoink-skills/#color) The learner got [one image](../../assets/color/before.png) and [its edit](../../assets/color/after.png). Only the test gets the [original recipe](tide.vf).

```sh
node proof/color/replay.mjs
```

With Node 22+ and FFmpeg, this learns a table of color changes, writes a `.cube` file in a temporary directory and applies it to a new shot. FFmpeg applies the original recipe to the exact same decoded frames. The script compares the red, green and blue channels separately, in steps from 0 to 255.

**The easy test.** Of 48,000 sampled flower pixels, 32,056 fit the models, 7,873 selected one and 8,071 tested it. The final group had a mean absolute error of 0.06. Nearby pixels in the same photo often share colors.

**The new shot.** Across 121 frames of the [fish](../../assets/color/swim.mp4), the dark background flatters the score. The mean on every channel of every pixel is 0.29. Ignore pixels whose brightest channel is 12 or below and it rises to 0.48. Across the 90,370,865 remaining pixels, leaving the shot untreated scored 62.37. The worst channel miss with the table was 8.

**The harder test.** Divide each channel into 32 equal bins. For each of the 32,768 bin centers, ask whether the flowers contained any pixel in that bin or any touching bin. Of the 23,294 distant colors, the worst error was **26** and the 99th percentile was 14. Check unfamiliar colors before trusting the look on another shoot.

This experiment isolates a global color treatment. It cannot recover which face an editor masked, a change in illumination or an object that moved between the two images.
