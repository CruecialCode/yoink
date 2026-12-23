# Interrupt the bounce

[Watch both springs turn.](https://cruecialcode.github.io/yoink-skills/#motion) When a new target arrives, does the object keep the speed it already has?

```sh
node proof/motion/replay.mjs
```

The fit sees [66 positions](practice.json) on a journey from 12 to 344 points. SwiftUI generated the positions. The recorder rounded them to half points, rounded time to milliseconds and omitted every thirteenth sample. We used values from the platform’s spring equations. A screen recording can add display and tracking errors.

The solver recovered a response of 0.62005 seconds and damping ratio of 0.63963. The generator used 0.62 seconds and a bounce of 0.36. The replay keeps the fitted values fixed for [three new journeys](transfer.json).

| Motion | Samples | Largest miss with supplied speed | Largest miss starting at rest |
| --- | ---: | ---: | ---: |
| Wide, moving toward the target | 99 | 0.418 pt | 54.537 pt |
| Short, initially moving away | 33 | 0.249 pt | 32.970 pt |
| Turn at 93 ms | 131 | 0.280 pt | 75.473 pt |

On a Mac with a SwiftUI toolchain, `xcrun swift proof/motion/record.swift` regenerates the practice and transfer arrays. Read [the recorder](record.swift) to see how it gets the velocity at the instant of reversal. That speed is an input to the test. The fit does not have to infer it from the future.

For your own trace, see [Yoink Motion](../../skills/yoink-motion/SKILL.md).
