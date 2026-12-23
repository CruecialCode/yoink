// Run with the macOS Swift toolchain. These are values from the platform
// spring, rounded to half a point as on a 2x display. No screen capture.
import Foundation
import SwiftUI

struct Point: Codable {
    let ms: Int
    let x: Double
}

struct Trace: Codable {
    let target: Double
    let velocity: Double
    let samples: [Point]
}

struct Test: Codable {
    let practice: Trace
    let transfer: [Trace]
}

let spring = Spring(duration: 0.62, bounce: 0.36)
func record(from: Double, to: Double, speed: Double, fps: Double) -> Trace {
    let frames = 0...Int(fps * 1.18)
    let values = frames.compactMap { frame -> Point? in
        if frame % 13 == 6 { return nil }
        let ms = Int((Double(frame) * 1000 / fps).rounded())
        let displacement = spring.value(target: to - from, initialVelocity: speed, time: Double(ms) / 1000)
        return Point(ms: ms, x: ((from + displacement) * 2).rounded() / 2)
    }
    return Trace(target: to, velocity: speed, samples: values)
}

// Reverse the destination while the first animation is still gathering speed.
let interrupt = 0.093
let direction = spring.velocity(target: 332.0, initialVelocity: 0, time: interrupt)
let start = 12 + spring.value(target: 332.0, initialVelocity: 0, time: interrupt)
let values = Test(
    practice: record(from: 12, to: 344, speed: 0, fps: 60),
    transfer: [
        record(from: 693, to: -47, speed: -1150, fps: 90),
        record(from: -46, to: 134, speed: -700, fps: 30),
        record(from: (start * 2).rounded() / 2, to: 12, speed: direction, fps: 120)
    ]
)
let enc = JSONEncoder()
enc.outputFormatting = [.sortedKeys]
if CommandLine.arguments.contains("--bead") {
    let path = (0..<90).map { frame in
        let seconds = max(0.0, Double(frame - 6) / 60)
        return 84.0 + spring.value(target: 452.0, time: seconds)
    }
    print(String(decoding: try enc.encode(path), as: UTF8.self))
} else {
    print(String(decoding: try enc.encode(values), as: UTF8.self))
}
