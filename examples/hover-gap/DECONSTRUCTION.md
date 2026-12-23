# Why can I move between notifications without closing the stack?

The gap looks empty, but the pointer is still over a notification. That lets you move slowly to a lower card, pause halfway and change your mind.

[Emil Kowalski describes the problem](https://emilkowal.ski/ui/building-a-toast-component). The [Sonner stylesheet](https://github.com/emilkowalski/sonner/blob/8e4662b39255120b62138312058f5d77c0139a5e/src/styles.css#L283-L291) extends the hover area into the gap with a pseudo-element. The [builder guidance](.ghost/brand.md) explains what to keep when the spacing changes.

## Try to break it

1. Show three long-lived notifications. Hover the stack until it expands.
2. Move the pointer one pixel at a time across both gaps. Pause halfway across each for 350 ms. Repeat in reverse. The stack should stay open throughout and collapse when you leave.
3. Disable pointer events on the invisible bridges alone. Repeat the same path.

In a desktop Chrome check at 1440 × 900, the saved Sonner 2.0.8 component and a local recreation each stayed open through all 56 sampled positions across two 14 px gaps in both directions. With the bridges disabled, both lost expansion within two steps in both directions. Looking only at the end would have missed a collapse followed by a recovery.

## What changes when you reuse it?

Run `node examples/hover-gap/verify.mjs` from the checkout with Chrome available. This [three-card test](verify.mjs) uses a small independent example. A bridge tied to the gap held at all 176 positions across 6, 14 and 24 px gaps.

In the same test, a fixed 14 px bridge failed across a 24 px gap. With a 6 px gap the stack stayed open, but the invisible extension covered the next card’s button. A click 4 px inside the button did nothing. Using the layout gap for both put the click back on the button.

These are desktop pointer checks. Touch dismissal, keyboard access and the rest of the page remain untested here.
