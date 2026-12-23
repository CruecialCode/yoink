# Vocabulary: name what you see

You can only build what you can name. "It feels smooth" produces a generic fade; "the sheet tracks
the finger 1:1, rubber-bands past its limit and settles with a spring that keeps the release
velocity" produces the thing. Stage 3 (taste) and stage 6 (capture) use these words for every
interaction and motion they record, and each named behaviour gets a measured value beside it.

A term is only useful with its number. Write "hover intent: the menu opens after 120 ms of
stillness", never just "has hover intent".

## Timing and response

| Term | Means | Measure |
|---|---|---|
| Perceived latency | How long it feels before something responds, whatever the real work takes | ms from input to the first visible change |
| Optimistic UI | The interface shows the result before the server confirms, and corrects itself on failure | does the change appear before the response; what happens on error |
| Skeleton, placeholder | A stand-in shaped like the content while it loads | when it appears (often only after a delay), how it resolves |
| Debounce | Wait for input to stop before acting | ms of quiet required |
| Throttle | Act at most once per interval | interval in ms |
| Hover intent | A hover only counts after the pointer slows or rests, so passing over does not trigger | delay in ms, or the velocity threshold |
| Dwell | How long a pointer or focus must rest before something appears (tooltips) | ms; and the shorter delay for the next tooltip once one is open |
| Grace period | A window in which an action still counts after its condition ended: a submenu staying open while the pointer travels diagonally to it | ms, or the shape of the safe area |
| Coyote time | From games: a jump still works a few frames after leaving the ledge. In UI: any forgiveness window after the valid moment has passed | ms |
| Input buffering | An input made slightly too early is held and applied when it becomes valid | ms |

## Motion

| Term | Means | Measure |
|---|---|---|
| Easing | How progress relates to time within an animation | the curve: named, cubic-bezier values, or spring parameters |
| Duration | How long it runs | ms, per property when they differ |
| Stagger | A delay between each item of a group | ms per item, and the cap |
| Spring | Motion from stiffness and damping instead of a fixed duration | stiffness, damping, mass; or settle time and overshoot |
| Overshoot | Passing the target and coming back | percent past the target |
| Anticipation | A small move the other way before the main move | distance and ms |
| Follow-through, settle | What happens after arrival: a bounce, a damped wobble, nothing | ms and number of oscillations |
| Squash and stretch | Scale change along the direction of travel | scale factors |
| Interruptible animation | A new input mid-flight redirects the motion from where it is, without restarting or snapping | trigger twice quickly: does it retarget from the current value |
| Velocity continuity | Motion after a gesture carries the gesture's speed: a flick keeps going at the speed it was released | release velocity in, initial animation velocity out |
| Momentum, inertia | Content keeps moving after release and decelerates | deceleration rate, distance travelled |
| Rubber banding | Resistance past a limit, and a spring back on release | resistance factor (how far the content moves per px dragged), return ms |
| Object constancy | An element stays visibly the same thing across a transition: it moves or morphs, never vanishes and reappears | which elements persist; shared-element transitions |
| Shared-element transition | One element travels from its place in one view to its place in the next | which properties morph, ms, curve |
| Layout animation | Siblings glide to their new places when something is added or removed | ms; whether it is transform-based |
| Enter and exit asymmetry | Leaving is faster than arriving | both durations |
| Transform origin | The point a scale or rotation grows from: a menu growing from its button | the origin |
| Hitstop | From games: a few frozen frames on impact to give it weight | frames or ms of pause |
| Impact frame | A single exaggerated frame at the moment of contact: a flash, an inverted colour | which frame, what changes |
| Screen shake | A brief displacement of the whole view on impact | amplitude in px, ms, decay |
| Juice | The sum of small feedback (scale, sound, particles, flash) that makes an action feel good | list each piece with its value |
| Reduced motion | What the product does under `prefers-reduced-motion` | what is removed and what replaces it |

## Gesture and pointer

| Term | Means | Measure |
|---|---|---|
| Drag threshold, slop | How far the pointer must move before a press becomes a drag | px |
| Swipe threshold | The distance or velocity past which a release commits the action | px or percent, and px/ms |
| Direction lock | Once a gesture is clearly horizontal or vertical, the other axis is ignored | the angle or distance at which it locks |
| Snap points | Positions a draggable settles to | the positions and the rule for choosing |
| Pull to refresh | Dragging past the top triggers a reload | px to arm, the indicator's behaviour |
| Long press | Holding triggers a second action | ms to trigger, movement tolerance |
| Press state | What a control does while held: scale, colour, depth | the values, and whether it applies on touch-down or on release |
| Hit target | The area that responds, often larger than the visible control | px, compared with the visual size |
| Focus ring | The keyboard focus indicator | when it shows (keyboard only or always), offset, width, colour |
| Roving focus | One tab stop for a group; arrow keys move inside it | which keys, wrap or stop at the ends |
| Focus trap and return | Focus stays inside a dialog and goes back to the trigger on close | where focus lands on open and on close |
| Scroll anchoring | Content above changes size without moving what you are reading | does the viewport hold when items load above |
| Scroll snapping | The scroll rests on item boundaries | mandatory or proximity, alignment |
| Sticky, pinned | An element holds its place while the rest scrolls | the offset, and what changes when it sticks (a shadow, a hairline) |
| Overscroll | What happens past the end: bounce, glow, chained to the parent, nothing | which |

## Structure and feedback

| Term | Means | Measure |
|---|---|---|
| Progressive disclosure | Show the common thing; reveal the rest on demand | what is hidden, and behind what |
| Information scent | Cues that tell you where a path leads before you take it | labels, previews, counts |
| Affordance, signifier | What a thing lets you do, and the cue that says so | the cue: cursor, shape, hover change |
| Empty state | What a surface shows with no data | copy, illustration, the action offered |
| Zero, one, many | A list behaves differently at each | capture all three |
| Toast, snackbar | A brief message that leaves by itself | duration, position, stacking, pause on hover, how it is dismissed |
| Undo window | A destructive action that can be reversed for a moment | ms, and where the undo lives |
| Inline validation | Errors shown as you type or on blur | when it fires: on input, on blur, on submit |
| Layout shift | Content moving after it first appears | which elements, how far, why |
| Density | How much sits in a given area | row height, items per screen at the standard viewport |
| Hairline | The thinnest divider the screen can draw | width in device px, colour and alpha |
| Elevation | Depth by shadow or tint | the shadow stack per level |
| Haptic | A tap from the device accompanying an action | which actions, which pattern |
| Earcon | A short sound that marks an event | which events, the file, its length |

## Using it

- In stage 3, each row of the canvas's motion and element pieces is labelled with the term and
  its value: `rubber banding, 0.55 resistance, 300 ms return`.
- In stage 6, each interaction row in the inventory names its behaviour with these words, so the
  ledger row that follows can be checked: `swipe threshold: 45 px or 0.11 px/ms`.
- If the product does something these words do not cover, describe it plainly and measure it. A
  new word is not needed; a number is.
