# Toast fixture: how it is built

## Architecture
One HTML page, one stylesheet and one inline script; state lives in the DOM list of toasts.

## Stack
Hand-written HTML, CSS and vanilla JavaScript served by a small Node server.

## Routes and windows
Two routes: / (the toasts) and /about.

## State and data model
A counter and the list element; at most three toasts are kept.

## API
One endpoint, GET /api/items, read once on load; the catalogue is in api/.

## Auth
None: the page is public and sets no cookies.

## Realtime
None: no WebSocket or server-sent events were seen in the network log.

## Performance
First paint about 80 ms on loopback; four requests, 5 KB transferred.

## Assets and fonts
One inline SVG icon; system fonts only, no font files ship.

## AI
None: no model is called and no prompt ships in the page.

## Claims
- c-01 verified: the stylesheet has a transform and opacity transition on .toast and no keyframes for it.

## Unknowns
Whether the about page changes with the counter; it did not in two visits.
