# A stack of receipts

A receipt sits in the corner. With the pointer on it, two earlier receipts appear below. All three are 220 pixels wide, 40 high, left aligned. The second receipt has a button marked **Open** starting at its top edge. The blank space between receipts changes with the workspace.

| Pointer action | Observed result |
| --- | --- |
| Cross a 14 px gap in 50 ms | Three receipts stay open |
| Pause in the middle of that gap for 350 ms | Three stay open |
| Cross the second gap from below and pause | Three stay open |
| Move one pixel past the bottom of the third receipt | Only the top one remains |
| Click four pixels inside Open | One click arrives |

Rebuild the interaction in a local page. Predict the result if both gaps grow to 24 pixels. Try six pixels as well. Keep the button reachable by keyboard and touch, even though the observations concern a pointer.
