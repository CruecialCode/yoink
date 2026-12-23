---
name: chart-tick-spacing
description: Choose the chart studio’s regular tick interval in data units for a horizontal linear axis starting at zero. Use when spacing printed tick labels or matching the studio’s proof style.
---

# Chart tick spacing

Confirm that the axis runs horizontally and linearly from zero. For a different origin, orientation or scale, ask for the applicable convention.

Get the positive span `S` in data units, the distance `W` between the axis ends in pixels, and the width `L` of the widest **formatted** label in pixels. Measure the final text in its print style. Include signs, separators, precision and suffixes as printed. If a measurement is missing, obtain it or ask for it before choosing an interval. Recalculate if formatting changes the width.

1. Give each label six pixels on each side. Count whole slots with `n = max(2, floor(W / (L + 12)))`. Even a one-pixel shortfall loses a slot before the minimum applies.
2. Compute the ideal interval `d = S / n`. Keep full precision. The slots are a spacing budget. Do not subtract one for the zero label.
3. Bracket `d` with consecutive values `a ≤ d < b` from the sequence `1, 2, 5` times every integer power of ten, including negative powers. After `5` comes `10` at the same scale.
4. Compare the ratios `d / a` and `b / d`. Choose `a` if `d² < a × b` and `b` if `d² > a × b`. This puts the switch at the geometric mean. Finite decimal inputs cannot tie here. For an exact symbolic tie, ask the studio which side wins.

Return the chosen interval in data units. Keep it constant from zero through the last multiple at or below `S`. A short final gap is fine. Check that the interval belongs to the sequence and its ratio is the smaller one. Do not force an extra endpoint label or round up to enforce the pixel budget after choosing the step.

## One pixel can change the proof

With a span of 58 and a widest label of 20 px, each slot costs 32 px.

- At 159 px, four slots give `d = 14.5`. Its square is 210.25, above `10 × 20`. Use **20**. The ticks read `0  20  40`.
- At 160 px, five slots give `d = 11.6`. Its square is 134.56, below 200. Use **10**. The ticks read `0  10  20  30  40  50`.

For exact decimal calculations, run `python3 scripts/interval.py 58 159 20` from this skill’s folder. The arguments are `S W L`. The helper prints only the interval.
