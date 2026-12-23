# Catch a cue that returns to rest

A warning glints twice. The first and last frames are identical. Can someone see the warning while deciding, or does it arrive after the decision? Keep both flashes and the pause between them.

From the motion skill, use Node and local ffmpeg and ffprobe. Work on a private copy of a MOV or MP4. The first example measures change in a fixed crop over two seconds. The second counts pixels where green is at least 100 and exceeds red by at least 32 and blue by at least 14. These are example thresholds. Choose them from the image before testing the second case.

```sh
node scripts/cue.mjs warning.mov change 11,31,413,97 400 2400
node scripts/cue.mjs warning.mov green 11,31,413,97 400 2400 100,32,14
```

With the Yoink CLI, the same reading can go straight into a new report.

```sh
Y motion warning.mov --cue green --gate 100,32,14 --crop 11,31,413,97 \
  --from-ms 400 --to-ms 2400 --threshold 0.01 --out green.json
```

## Read the samples

- Use unrotated source pixels. Supply left, top, width and height. Omit the crop to measure the whole frame. The time window includes its start and excludes its end. Time is in milliseconds on the first video stream's presentation clock. It can start away from zero. Frame numbers start at zero in the original file.
- For `change`, the value is the mean absolute channel difference from the first selected frame, divided by 255. Start before the event. A sustained difference can be a new state, a moving camera or a scene cut.
- For `red`, `green` or `blue`, the value is the fraction of pixels passing the gate. The gate is the channel minimum followed by the two margins against the remaining channels in RGB order. The default is `100,32,14`. A gate measures decoded eight-bit colour. Try a nearby control crop and a second gate. Artwork and video compression also count.
- Each episode groups consecutive samples at or above the threshold. The default is 0.01. Each crossing lies between the two timestamps shown. A null timestamp means the boundary was outside the observation. A single sample cannot establish how long a cue lasted. The first maximum is the reported peak. The median counts held samples individually.
- Keep the SHA-256, crop, window, gate and timestamps with the finding. Check the two sides of every relevant crossing at normal size. When comparing different releases, measure relative to the same input. A change in pixel coverage alone cannot say what an effect means or how the application draws it.

The reader keeps two pixel buffers. Use a clip of at most 1 GiB, 3,600 frames and 16 megapixels per frame. Limit the selected region and time span to 720 million pixels in total. Changing pixel dimensions or missing frame times require a new recording. Preserve the original alongside any trimmed copy.

## Where did the light go?

Two frames can have the same amount of green while the highlight slips away from its source. Add `--locate` to either command to capture the footprint of the cue on every frame.

```sh
Y motion warning.mov --cue green --locate --gate 100,32,14 --crop 11,31,413,97 \
  --from-ms 400 --to-ms 2400 --out footprint.json
node scripts/cue.mjs warning.mov green 11,31,413,97 400 2400 100,32,14 --locate
```

Read `samples[i].region` on the original, unrotated raster. A missing cue gives `null`. Keep that gap when plotting movement.

- `centroid_px` is the mean of the matching pixel centres. The top left pixel is at `[0.5, 0.5]`. The crop offset is already included. Colour counts each matching pixel once. `change` weights each centre by the sum of the absolute changes in its three channels since the first selected sample.
- `box_px` gives the left column, top row, width and height of the smallest rectangle covering all matches. If `touches_crop` is true, try a larger crop and see if the centre changes. A single compression artefact can expand the bounds.
- Compare the centre with a separately measured landmark on the same frame. Try a held pointer, a reversal and a window resize. Look at the largest change in their separation. Check what happened in the image before calling it drift. Two lights can share one centroid, and `change` can include both the old and the new position of one object.

For a linked measurement, cite a nonempty sample, for example `/samples/4/region/centroid_px/0` for its horizontal centre. Repeating the observation checks the entire footprint against the recording.

## Try to disprove the reading

Hold the pointer still while permission changes. Then move it while permission stays fixed. Compare the same place on the same subject. If the cue follows the pointer in both conditions, test the state elsewhere. Check the moment immediately before and after reversal and look again after a long pause. A delayed second cue can undo the first.

## Did the subject shift with the camera?

A key sinks slightly under a fingertip. The keyboard also moves. Place one marker on a sharp part of the legend and one on a screw in the case. Use the first selected image to choose two unrotated pixel addresses. Count columns and rows from zero at the top left of the whole image, even when measuring a crop.

```sh
Y motion keys.mov --cue change --crop 202,411,283,146 \
  --anchors 274,472,419,485 --from-ms 600 --to-ms 1100 --out key.json
node scripts/cue.mjs keys.mov change 202,411,283,146 600 1100 --anchors 274,472,419,485
```

The first two numbers identify the subject. The last two identify the control. Each point needs 20 pixels on every side inside the crop. Choose two distinct 17 × 17 patches that do not overlap. Use a pair of corners with varied detail. Reflections, repeated patterns and long straight edges make poor anchors.

- Each sample has a `shift`. Its two `matches` give `offset_px` from the first sample in horizontal and vertical source pixels. Right and down are positive. `relative_px` subtracts the control offset from the subject offset. Equal translation cancels. Rotation, zoom, changing perspective and a moving control can still fool this comparison.
- An uncertain match has a null offset and a reason. Leave the relative reading null across that gap. Each frame is judged against the first, so an obstruction cannot change the reference. If the first picture is ambiguous, choose a better detail. A lost corner does not establish that a card vanished.
- The reader searches up to 12 pixels in each direction from the original position and rejects a maximum on that boundary. It compares luminance using zero-mean normalized cross-correlation, then estimates subpixel position from the peak and its two neighbors on each axis. It needs correlation of at least 0.82 and a lead of at least 0.04 over matches outside the peak’s 5 × 5 neighbourhood. These limits are heuristics. Reporting three decimal places preserves small changes in the calculation. Check the actual precision against a still interval.

Repeat with a second pair. A real tilt moves opposite edges in opposite directions. Try a still object, a return and a movement with the effect disabled. Inspect the frames where the answers disagree. Use [the larger motion tracker](../SKILL.md#recover-a-path) for a long traverse. Keep the same clock and mark where you switched methods.
