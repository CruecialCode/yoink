# From measurements to a running control

## Position over time

Use ordered pairs `{"ms":16.7,"x":23.4}`. Times are presentation times in milliseconds and need not be evenly spaced. Use seconds only for the solver and velocity. Distances can be pixels, points, degrees or another consistent unit. For vertical movement put y in the field called `x`. Keep the sign. A scalar path cannot identify a curved spatial trajectory.

```sh
ffprobe -v error -select_streams v:0 -show_entries frame=best_effort_timestamp_time -of csv=p=0 source.mov
```

A 60 Hz export can contain repeated 24 fps frames. Do not invent new positions by interpolating them. When the camera moves, measure relative to an anchor on the same plane or stabilize the background first. If an object scales, turns, occludes the point or changes illumination, inspect frame by frame and supply manual measurements when necessary.

## Spring

Pass an object with `target` and `samples` containing 9–2,400 pairs. The optional field `velocity` is signed distance per second **at the first sample**. Do not set it to zero just because it is unknown. The fitter estimates it when absent. This synthetic example uses response 0.62 and damping ratio 0.64, rounded to a tenth of a unit.

```json
{"target":100,"velocity":0,"samples":[
  {"ms":0,"x":0},{"ms":50,"x":10.2},{"ms":100,"x":32.2},
  {"ms":150,"x":56.2},{"ms":200,"x":76.9},{"ms":250,"x":91.9},
  {"ms":300,"x":101.3},{"ms":350,"x":106},{"ms":400,"x":107.3}
]}
```

Run `node scripts/recover.mjs practice.json fresh.json`. The second argument is optional. That separate release requires a supplied velocity. Obtain it from the input stream or preceding motion independently of the fresh trajectory. Otherwise this is another fit. Check `maxError` at `worstAt` in source units and `relativeRms` relative to the excursion. A 1% average can hide a late first frame. Set the tolerance using capture precision and viewing scale.

The model is a linear damped spring. Response in seconds sets angular frequency to 2π divided by response. It is not wall-clock duration. Damping ratio 1 is critical damping. The search covers 0.05–4 seconds and ratios 0.02–4. Report a parameter against a search limit as unresolved. One trajectory cannot determine mass, damping and stiffness independently. See [the platform experiment](https://github.com/CruecialCode/yoink-skills/tree/main/proof/motion).

Use `at` from `scripts/spring.mjs`. Here `spring` is the fitted object inside the output. On every change, evaluate the old motion at the change instant. Reset elapsed time for the new target.

```js
import { at } from './scripts/spring.mjs';
const spring = { response: 0.62, dampingRatio: 0.64 };
const turn = at(spring, { x: 12, target: 344, velocity: 0 }, 0.093);
const next = at(spring, { ...turn, target: 12 }, 0.05);
console.log(next);
```

## Fixed timing

For one leg with distinct endpoints pass a **bare array** of 9 or more pairs to `node scripts/fit.mjs leg.json`. It fits endpoints and alternating interior samples. It returns a [CSS timing function](https://www.w3.org/TR/css-easing-1/), duration, and largest miss on omitted frames. These neighboring frames test interpolation only.

A panel descends 32 px over 160 ms. At 70 ms a linear move has traveled 14 px. If the recording shows 23 px, matching both endpoints still leaves a 9 px error. Look at the adjacent frames before changing the curve. A localized miss could be a cut, bad track or interruption.

Prefer the platform's native implementation if it agrees on new trials. Simpler controls can preserve behavior more reliably than a baked trajectory.
