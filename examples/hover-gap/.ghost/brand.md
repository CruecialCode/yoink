---
for: "Building an expanding notification stack or changing the space between cards."
materials:
  - https://emilkowal.ski/ui/building-a-toast-component
  - https://github.com/emilkowalski/sonner/blob/8e4662b39255120b62138312058f5d77c0139a5e/src/styles.css#L283-L291
---

# Let the pointer cross the gap

While the stack is expanded, include the space between cards in the hover area. In Sonner an invisible extension of the card covers the gap. Size it from the same spacing value that positions the next card.

Pause the pointer in the gap, then reverse direction. No card should move until the pointer leaves the stack. Try wider and narrower gaps. At the narrow setting, click just inside the nearest control on the next card. It should fire exactly once.

## If no guidance applies

Leave unrelated hover targets alone. This behavior matters when collapse would move a control out from under the pointer.
