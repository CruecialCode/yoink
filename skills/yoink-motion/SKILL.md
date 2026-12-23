---
name: yoink-motion
description: Recreate timing, movement, interruptions or cuts from recordings, measured positions or an interaction. Use to track real frames, recover a spring or easing curve, rebuild a gesture or shot, or diagnose a match that feels wrong between the endpoints.
license: MIT
---

# Yoink · Motion

Change direction while it is moving. Two copies can land on the same pixel at the same time and feel completely different when you grab them halfway.

## Choose the clock and the moving part

Make the result playable in the destination medium. First watch at normal speed. Mark the event that starts the motion, the first visible response, peak speed, any overshoot, and the moment the viewer can act again. Record input latency separately from travel time. A button can start late and move beautifully.

Track a stable point against a fixed anchor. For a resizing panel record both edges. One moving edge can be growth around a fixed corner. If everything moves, compare near and far features before attributing travel to the subject. For film, sound, camera, type, or a character, start with [the shot and the cut](references/shot.md). A single position curve cannot describe a performance.

Use the native recording and its presentation timestamps. Keep held poses and repeated frames. Reserve a different distance, release speed or edit before fitting. Split direct manipulation, free motion and any collision at the actual event.

## Look for the change that disappears

A flash, ripple or pressed surface can end on exactly the first image. [Measure the whole interval](references/cues.md) before fitting a curve. Keep repeated frames. Move the crop off the effect to find out how much the scene itself changes.

A reflection can travel while its area stays constant. Add `--locate` to measure where its light falls. Compare the centre to a stable point on the moving subject. Check the bounds for a clipped tail and repeat at another window size. For an arrow, measure the tip separately. The shaft can move its centre while the tip holds still.

For a small dip or tilt, use [two landmarks](references/cues.md#did-the-subject-shift-with-the-camera) with `--anchors x,y,x,y`. Compare one to the other over the whole shot. Try a second pair and inspect any gap in the result.

## Recover a path

Work from this skill with Node 22+. For a fixed-camera MP4 or MOV use FFmpeg and ffprobe. Trim a copy to one release through rest. Supply a high-contrast detail's x and y in **unrotated source pixels** from the top left. This example follows a bead at (84,112). Use your own point and new output names.

```sh
node scripts/clip.mjs bead.mp4 84 112 > measured.json
node scripts/recover.mjs measured.json
```

The tracker uses the first patch throughout. It follows a mostly horizontal or vertical translation over 9–480 timestamped frames, up to eight seconds. It works at a maximum 640 px long edge and returns source-pixel units. Check the first, fastest, worst and final frames against the object. Repeated patterns can fool a tracker that reports a good fit. The last four frames estimate the resting target. Supply the actual target if known.

Already have measurements? Read [trace formats, fitting and replay](references/trace.md). Use `recover.mjs` for a spring and `fit.mjs` for a fixed-duration curve. Give both hypotheses a chance. A curve with a convincing bounce can still be wrong on the next release.

## When things touch

If a piece buckles, a surface rises or an object changes hands, [follow the contact](references/contact.md). Measure approach, support, separation and relaxation against the moving surface. Check the printed face, shadow, reflected view and sound across that same interval.

## Prove the transfer

Try a fresh launch with measured starting speed. Retarget during acceleration. Compare continuing at the current velocity, resetting speed to zero and any observed hard stop. Use [Apple’s spring demonstration](https://developer.apple.com/videos/play/wwdc2023/10158/) to see why an interruption separates these choices.

In [the Yoink experiment](https://cruecialcode.github.io/yoink-skills/#motion), a model learned from 66 rounded SwiftUI positions. At a reversal 93 ms into a new move, keeping velocity missed by at most 0.28 points. Resetting it missed by 75.47. These are sampled platform values. They do not include display latency.

Return the playable result, the timing that matters and the loudest visible disagreement. Scrub the worst frame. Try cancellation, a second interruption and a different frame cadence. Check distance and settling time across refresh rates. Include reduced motion and keep the destination accessible with motion disabled. Report what you measured, watched or still infer.
