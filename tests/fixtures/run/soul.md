# Toast fixture: soul

## 1. One black action, nothing else coloured   soul-one-ink
- Values: the primary button is #171717 on #fcfcfc; every other control is white with a 1 px #ededed border
- Evidence: consistent (taste/measure/digest.json, the only dark fill); defended (team.md, "One button"); loved (voice love-one-button)
- Protect: state-home-action-desktop, token-color-surface
- Never: add a second accent colour or a gradient to the action

## 2. The toast rises 60 px in 400 ms ease   soul-toast-rise
- Values: translateY(60px) to none and opacity 0 to 1, both 400 ms ease
- Evidence: defended (team.md, "rises sixty pixels"); specific (400 ms where 200 to 300 is usual)
- Protect: motion-toast-enter-desktop
- Never: a spring, a slide from the side, or a duration under 300 ms

## 3. A quiet empty state   soul-quiet-empty
- Values: "No toasts yet." at 13/20 in #6f6f6f, no illustration
- Evidence: defended (team.md, "left the empty state quiet"); specific (13 px grey where an illustration is usual)
- Protect: state-home-empty-desktop, copy-home-no-toasts-yet
- Never: an illustration, an emoji or a call to action in the empty state
