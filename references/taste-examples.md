# Taste examples: what "good" has meant here

A short picture of the taste Yoink is built to serve, drawn from the kinds of product and method
its owner saves and returns to. Use it for defaults and tie-breaks when the source itself is
silent: when choosing the signature piece, when deciding what is soul, and when writing the
`Application` piece. It never overrides the source. Where the source is plain, plain is correct.

## Four things that recur

**1. One signature physical moment.** The products worth copying tend to have a single interaction
that behaves like a physical object, and people describe the product by it. Examples of the kind:

- A balance hidden by a ripple: one shader, one damped sine wave spreading from the tap point.
- A card picked up from a collection: a flash on pickup, a lifted copy under the pointer, a tilt
  that follows the drag's velocity, a second flash as it crosses into the deck.
- A cursor that ticks as it passes list items.
- A surface that reads as glass: refraction and a moving highlight, not a blur with a border.
- A video player where holding plays at double speed and releasing returns to normal.
- A toast stack that fans out when hovered and can be flicked away.

Find that moment first. It is the `signature` piece on the canvas, the first soul decision, and
the first thing to prototype in isolation.

**2. Calm surfaces that get out of the way.** Nothing reaches the screen unless it has to be
there. Few text sizes, one accent, hairlines instead of boxes, no label explaining a control that
explains itself. The interface recedes so the content and the one signature moment can carry it.
The noise that gets rejected is always the same: tiny grey text, pills and badges, borders around
everything, a second accent, busy screens, sounds nobody asked for.

**3. Game feel and console polish.** Interface that responds like a well-made game, not like a
web page: input answered within a frame, motion that can be interrupted and keeps its velocity,
weight on impact (a brief freeze, a flash), sound that matches the action, and small rewards for
exploring. A site praised as original and tasteful is often one "filled with fun little easter
eggs". The test is whether it feels like a console title or like a browser tab.

**4. Methods that measure instead of describe.** The techniques that reliably produce good output
all replace adjectives with evidence: real values read from the shipped artifact, frames extracted
from a recording to learn a motion's timing, a reference screen whose rules are extracted and
approved before they are applied elsewhere, components built and checked before screens, motion
prototyped as a wireframe before it is dressed, a named vocabulary for interactions so they can be
asked for precisely, and a before, after and why table for every change.

## What it implies for a run

| Moment | Default |
|---|---|
| Picking the signature | The interaction people describe the product by. If nobody describes one, the product may not have one: say so rather than inventing it |
| Ruling soul versus slop | A physical, specific, costly interaction is almost always soul. A decorative effect that responds to nothing is a candidate for slop |
| Writing rules | Prefer the rule that protects calm: the smallest text size, the count of accents, where borders are allowed |
| The `Application` piece | Apply the taste to something quiet (a settings row, an empty state) and see whether it still reads as the product without its logo |
| Idealizing | Remove before you add. The improvement is nearly always less: one fewer border, one fewer label, a consistent gap. Never one fewer thing a person can do |
| Judging | "Would a person who loves the original recognise this at once?" beats "is this attractive?" |

## The anti-pattern this guards against

Models and judges trained on averages reward the average. A judge asked to pick the better design
tends to pick the more generic one; professional designers, shown the same pairs, prefer the
human-made work by a wide margin. So Yoink never asks a model whether something is beautiful. It
asks whether it is the source, whether the decisions that made the source itself are intact, and
whether the defaults nobody chose are gone.
