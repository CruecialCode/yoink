# The gap you can stand on

In a stack of notifications you can pause in the blank space on your way to the lower card. Why?

[Emil Kowalski's account](https://emilkowal.ski/ui/building-a-toast-component) and [the Sonner stylesheet](https://github.com/emilkowalski/sonner/blob/8e4662b39255120b62138312058f5d77c0139a5e/src/styles.css#L283-L291) point to a hit area that continues past the painted edge. A delay before collapsing could also explain a quick crossing. Pause in the gap and remove the extension alone.

[This independent desktop browser experiment](../scripts/bridge.mjs) creates three cards. It moves in both directions through both gaps, pauses and checks the action four pixels into the next button. Run it with `node scripts/bridge.mjs`. The positions include both directions and both gaps.

| Layout gap | Invisible extension | Open positions | Neighbor click |
| ---: | ---: | ---: | --- |
| 6 px | follows gap | 24/24 | yes |
| 14 px | follows gap | 56/56 | yes |
| 24 px | follows gap | 96/96 | yes |
| 14 px | 0 px | 0/56 | untested |
| 24 px | 14 px | 14/96 | untested |
| 6 px | 14 px | 24/24 | **lost** |

The last row is the trap. A larger invisible area scores perfectly on staying open. It covers the next button.

**Carry the decision forward.** Give the gap one owner. Let layout and hit testing use the same length. Verify travel, exit and the neighboring action after changing spacing. These counts concern the included fixture only. They say nothing about touch dismissal or the rest of Sonner.
