# Stage 2: Voice of users

What the people who use the product love, quote and complain about. Stage 1 says what was
intended; this stage says what landed. It runs before anyone touches the product, because what
users love decides what the clone protects, and what they complain about is the only reason the
clone may change something.

## Inputs

- `team.md` from [stage 1](01-team-and-recon.md), for the product's name, handles and launch posts.
- Public places users talk: X, GitHub issues and discussions, Hacker News, Reddit, Product Hunt,
  app store reviews, G2 or Capterra, YouTube comments, public forums the team links.

## How it works

Group what people say into items: one item per thing ("swipe to dismiss feels physical", "toasts
cover the submit button on phones"). For each item record:

- `count`: distinct people saying it.
- `intensity`: 1 in passing, 2 a clear opinion, 3 strong feeling or a consequence ("I switched because").
- `score`: count times intensity. Items are ranked by it.
- `maps_to`: the screen, state or behaviour it is about, refined into ledger rows later.

Rules for quotes keep it honest and decent:

- Verbatim, under 40 words, attributed by link only. No handles, names or avatars in the files.
- Never written from memory. A quote you did not open and read is not a quote.
- No email addresses or phone numbers inside a quote, public or not.
- Three or more quotes per item, from different people. Fewer goes under "thin signals", which
  can never justify a change.
- Raw scrapes and exports go in `raw/voice/`, which never leaves the run.

## Commands

```bash
Y voice check             # validates voice/voice.json
Y voice render            # writes voice/loved.md and voice/complaints.md from it
Y report 2
Y check --stage 2
```

By hand: searching each source, reading, clustering and counting.

## Outputs

| File | Holds |
|---|---|
| `voice/voice.json` | Every item with its kind, count, intensity, score, quotes, links and `maps_to`; the date range and searches |
| `voice/loved.md` | Loved items, ranked, for people to read |
| `voice/complaints.md` | Complaints, ranked, for people to read |
| `reports/stage-2.md` | The stage report |

Later stages use it directly: loved items become protected `P0` rows and soul evidence
([stage 4](04-intent-and-slop.md)); each complaint gets a disposition in
[stage 7](07-spec-and-ghost.md): `fix`, `keep` or `out-of-scope`, with a reason.

## Pass criteria

- `voice/voice.json` validates: every item has three or more linked quotes, a count, an intensity
  and a `maps_to` note, and the date range and searches are recorded.
- `loved.md` and `complaints.md` are current.
- A product with too few public users passes with `"thin_signal": "<reason>"` and the searches tried.
- `Y check --stage 2` passes.

Full contract: [references/stage-2-voice.md](../../references/stage-2-voice.md)
