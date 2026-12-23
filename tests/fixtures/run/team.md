# Toast fixture: the team's own words

## Sources
| Source | Link | What it gave | Date |
|---|---|---|---|
| Launch post | https://example.org/fixture/launch | the one-button idea | 2026-01-10 |
| Design notes | https://example.org/fixture/notes | the timing of the toast | 2026-02-02 |

## Design credits
Designed in house by the founder; the notes name the 400 ms timing (https://example.org/fixture/notes).

## In their words

> One button. Press it and a toast arrives, nothing else moves.

https://example.org/fixture/launch

> The toast rises sixty pixels in four hundred milliseconds, and that is the whole show.

https://example.org/fixture/notes

> We left the empty state quiet on purpose: grey, small, no illustration.

https://example.org/fixture/notes#empty

## Intent
- Name: the page is named for the toast it renders (https://example.org/fixture/launch)
- Motif: a single rising card (https://example.org/fixture/notes)
- Against: dashboards that light up every element at once (https://example.org/fixture/launch)
- Hero: the person pressing the button, not the page (https://example.org/fixture/launch)
- Never: Not found: searched the launch post and the notes for words they avoid

## Principles
- One coloured element per screen, tied to the first quote above.

## Series and templates
None found: the fixture has no social presence; searched the launch post and notes.

## Stated architecture and stack
A static page with one script and one JSON request (https://example.org/fixture/notes).

## Claims to verify
- c-01: the toast animates with a CSS transition, not keyframes.
