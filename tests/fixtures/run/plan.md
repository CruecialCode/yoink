# Toast fixture: build plan

## Stack
The web stack: dependency-free HTML, CSS and ES modules, like the source.

## Layers
Tokens from taste/tokens.json, one button component, the home and about screens, strings in the catalogue.

## Build order
1. Tokens (token rows). 2. The button (state-home-action-desktop). 3. Screens (scr rows). 4. The toast motion (motion-toast-enter-desktop).

## Checks
Pixel rows at 1 percent, the toast within 17 ms, strings exact.

## Risks
The toast timing: prototype it first and match its trace.

## Out of scope
The JSON request: it has no visible effect.
