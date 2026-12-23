---
name: postcard-drawer
description: Build or explain this project's flickable drawer. Use when a short flick should open it, a reversal should close it, or a drawer release feels wrong.
---

# Releasing the postcard drawer

At pointer up, measure how far open the drawer is in CSS pixels, its full travel, and the signed velocity in pixels per second. Convert to an axis where opening is positive. Use recent movement so a pause clears stale momentum. If the sign or time unit is missing from a recording, ask for it before claiming a match.

Project the position 120 ms forward. Open when `x + 0.120 * velocity >= width / 2`. A tie opens. Preserve the sign when reversing. Clamp the visible drawer to its track. For exact integer boundaries, compare `x * 1000 + velocity * 120 >= width * 500`.

On a 100 px track, releasing at 26 px with 200 px/s reaches 50 px and opens. At 190 px/s it reaches 48.8 px and closes. Try a reversal on a different width. A distance-only cutoff will miss that case.

Use this rule for releases. A cancelled drag should restore the previous state. Direct keyboard actions should move to their requested destination. The seven examples establish release outcomes within the tested rule family. They leave velocity sampling, easing, artwork and tap behavior open to design.

In this project, run `node check.cjs`. Open `index.html` and compare Short flick with Just slower. Try Pull back, then interrupt a motion, hold still and release. Verify the handle, final position and expanded state agree.
