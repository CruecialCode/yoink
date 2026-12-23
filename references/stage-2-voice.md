# Stage 2: Voice of users

What the people who use it love, quote and complain about. The team's words (stage 1) say what was
intended; this stage says what landed. Its output decides what the clone must protect, what it may
fix, and what is `P0`. Nothing in this stage touches the product.

## Where to look

Work down the list and record every place you searched, including the empty ones.

| Source | How |
|---|---|
| X | Search the product name and handle; read replies and quote posts on the team's launch posts. Operators: `"<product>"`, `to:<handle>`, `"<product>" (love OR favourite OR feels OR polish)`, `"<product>" (annoying OR wish OR hate OR broken OR switched)`, `min_faves:` to find what resonated |
| GitHub | Issues and discussions, sorted by reactions and by comments: `gh issue list -R <repo> --state all --search "sort:reactions-+1-desc"`, `gh api repos/<repo>/issues?sort=comments`. The most-reacted issues are the ranked complaints |
| Hacker News | `hn.algolia.com` search for the product and its launch thread; read the top comments and the maker's replies |
| Reddit | The product name in the subreddits where its users are |
| Product Hunt | The launch page's comments |
| App Store, Play | Reviews sorted by most recent and most critical, when it is an app |
| G2, Capterra | When they exist: the "what do you dislike" answers |
| YouTube | Comments on reviews and tutorials |
| Discord, forums | Only public ones the team links |

Use whatever search and fetch tools the host has. Prefer a platform's API to scraping when the
host has one, and ask it for media too: what users screenshot and record is the clearest evidence
of which moment they love. Save such media in `raw/social/` and describe it in the item; never
commit it. If a source cannot be reached, say so; do not reconstruct what people "probably" said.

## Rules for quotes

- Verbatim, short (under 40 words), and attributed **by link only**. No handles, names or avatars
  in the files; no collecting accounts in bulk; nothing from private or logged-in-only spaces.
- Quote only material you opened and read. Label claims you could only verify through an index or summary.
- Check whether a report comes from an independent user, employee, partner or sponsor. Several reposts of one experience still count once.
- No addresses or numbers. If a quote contains an email address or a phone number, even a
  company's public support address, cut the quote before it or write `[email]` in its place. The
  secret check treats every address as personal data and cannot tell a public one from a private
  one.
- Raw scrapes, exports and API dumps go in `raw/voice/`, never in `voice/`. `voice/` holds only
  `voice.json` and the two files rendered from it; `raw/` is never checked for secrets by the
  gate and never leaves the run.
- Three or more quotes per item, from different people. An item with fewer is listed under
  "Thin signals" and cannot justify a change later.

## Cluster, count, rank

Group what people say into items: one item per thing ("the swipe to dismiss", "toasts cover the
submit button on mobile"). For each item:

- `count`: how many distinct people you found saying it.
- `intensity`: 1 mentioned in passing, 2 a clear opinion, 3 strong feeling or a consequence
  ("I switched because", "this is why I use it", a workaround, a fork).
- `score = count × intensity`. Rank by score, and say how you counted.
- `maps_to`: the screen, state or behaviour it is about. After stage 6 this becomes capture ids
  and ledger rows.

## Write

**`voice/voice.json`**, the data every later stage reads:

```json
{"range": {"from": "2023-01-10", "to": "2026-12-01"},
 "searched": [{"source": "github", "query": "sort:reactions-+1-desc", "found": 24}],
 "items": [
  {"id": "love-swipe-dismiss", "kind": "love", "title": "Swipe to dismiss feels physical",
   "count": 9, "intensity": 3, "score": 27,
   "quotes": [{"text": "…", "url": "https://…", "date": "2024-03-02"}],
   "maps_to": {"screens": [], "rows": [], "note": "the toast drag and release"},
   "disposition": null, "reason": ""}],
 "thin": [{"title": "…", "quotes": []}]}
```

`kind` is `love` or `complaint`. `disposition` stays `null` until stage 7, where every complaint
becomes `fix`, `keep` (it is core to the soul) or `out-of-scope`, with a reason, and every loved
item is `protect`.

**`voice/loved.md`** and **`voice/complaints.md`**: rendered for people, ranked, each item with its
count, intensity, score, quotes as blockquotes followed by the link, the date range, and what it
maps to. `Y voice render` writes both from `voice.json`; `Y voice check` validates the data.

**`reports/stage-2.md`**.

## What this stage is for

- The top loved items become protected: they go into `intent/soul.md` in stage 4 and are `P0`
  ledger rows in stage 7. If users love the swipe, the swipe matches first.
- The top complaints are the only complaints the clone may fix, and only if fixing does not touch
  what is loved. A complaint is a reason to change something; nothing else in this stage is.
- Praise for a specific detail is evidence that the detail was a human decision (stage 4).

## Done when

`voice/voice.json` validates: every item has three or more quotes with links, a count, an
intensity and a `maps_to` note; the date range and the searches are recorded. `loved.md` and
`complaints.md` are current. If the product has too few public users to reach three quotes per
item, `voice.json` carries `"thin_signal": "<reason>"` and the searches tried, and that is a pass.
Check: `Y check --stage 2`.
