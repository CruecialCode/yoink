# Stage 1: The team's own words

Before touching the product, find out what the people who made it say they were doing. A decision
you can read in their words is one you do not have to guess from pixels, and it tells you what they
would never do. Nothing in this stage touches the product itself.

For software, locate the official Help center without waiting for a link. Follow [the discovery procedure](coverage.md#traverse-help), including nested collections and embedded demonstrations. Start with `Y help-map next`. Run `Y help-map scan` and resolve the frontier. Record access limits explicitly. If there is no Help center, record the search and finding as described in the discovery procedure.

Complete both halves before stage 2.

1. **The team's own words** (this page): what they say they were doing and why. Writes `team.md`.
2. **Recon** ([recon.md](recon.md)): the company's public exhaust, read against the nine-item
   SOURCES checklist (careers, team posts, help centre, API and MCP docs, walkthrough videos,
   changelogs, trust and status pages, packages, bundles and sitemaps). Writes `recon/RECON.md`.

Quotes found in either half go into `team.md`; checkable claims from both go into `claims.json`.

## Where to look

Work down the list; note each source you tried, including the empty ones.

0. **Design credits first.** Who designed it: the founder, an in-house designer, an agency or a
   studio. Search `"<product>" brand identity`, `"<product>" case study`, `"<product>" design`,
   agency and studio sites, Behance, Cargo, Are.na, Dribbble, and the designers' own portfolios and
   LinkedIn posts. A creative director's case study often names the display typeface the site's CSS
   never exposes, shows the launch imagery, and states the idea in one line. Do this before
   reading any code.
1. **The product's own writing.** Blog, changelog, release notes, docs, "about", "manifesto",
   README, design system site, brand page.
2. **Open source.** The GitHub org: repos, READMEs, issues and discussions where maintainers
   explain a decision, the commit history of the interesting file. `gh repo view`, `gh search`.
3. **Founder and designer posts.** X, personal sites, newsletters. Search by handle and by product
   name; read the launch post and the replies the team wrote.
4. **Talks and podcasts.** Conference talks, interviews, YouTube. Transcripts are searchable.
   Founder podcasts are usually richer than press: people say why in conversation.
5. **Launch posts.** Hacker News, Product Hunt: the maker's own comments.
6. **Job posts.** The stack and the values, stated plainly.
7. **Engineering posts.** How it is built, in their words: architecture, stack, performance claims.
8. **Their social feed, as a designed surface.** Pull the team's own posts through the platform's
   API when the host has one, with media expansions (on X: `expansions=attachments.media_keys`
   and `media.fields=url,variants,type`), and download the originals at full size
   (`https://pbs.twimg.com/media/<id>?format=jpg&name=large`, the highest-bitrate video variant).
   Keep them in `raw/social/` with an `index.json` of `{url, date, text, media: [files], series}`.
   Look for **series templates**: a recurring card or layout the brand posts again and again
   ("Proud to work with X", a weekly changelog card). Each series is a pattern in its own right:
   name it, count it, and keep three examples.

Use whatever search and fetch tools the host gives you. Many sites are app shells: the fetched HTML
is empty. Render them instead: `Y render <url>` loads the page in headless Chrome and saves the
rendered DOM, its text, a full-page screenshot and every image and video URL.

## The intent checklist

Five things to find in their own words. For each, a quote with its link, or `Not found:` and the
searches you tried. These feed `intent/soul.md` in stage 4 directly.

| | Question |
|---|---|
| **Name** | Why is it called that? What does the name point at? |
| **Motif** | The recurring image, metaphor or object: in the logo, the copy, the illustrations |
| **Against** | What they are reacting against: the incumbent, the habit, the look they refuse |
| **Hero** | Who the product is for and who is the hero of its story: the user, the craft, the team |
| **Never** | What they never say or do: words they avoid, patterns they refuse, features they will not build |

## Write

**`team.md`** with these headings:

```markdown
# <Product>: the team's own words
## Sources                   table: source, link, what it gave, date
## Design credits            who designed it, their case study or portfolio, what it names
## In their words            quotes, each a blockquote followed by its link
## Intent                    the five checklist lines: Name, Motif, Against, Hero, Never
## Principles                the stated ones, each tied to a quote
## Series and templates      recurring social or marketing formats, with a count and examples
## Stated architecture and stack
## Claims to verify          the list that goes into claims.json
```

- Quote exactly and link every quote. A paraphrase is marked as one.
- Identify who made each claim. An interviewer’s premise can sound like the maker’s opinion. Check for later corrections, reversals and narrower claims.
- Label summaries and search snippets. Keep your inferences under their own subheading.
- If the team has said little, say so, list the searches you ran, and move on. Do not pad.

**`claims.json`**: every checkable thing they said, technical or design, as a claim with the quote,
the link, and how stage 5 will check it ("they say every animation is a CSS transition: read the
bundle's CSS"). Stage 5 must close each one.

**`reports/stage-1.md`**.

## Done when

`team.md` has every heading, at least three linked quotes (or a stated reason there are fewer, with
the searches tried), all five intent lines each with a link or `Not found:`, a design credit or
`Not found:` with the searches tried, `claims.json` holds at least one claim or
`"none_found": "<reason>"`, and `recon/RECON.md` meets the contract in [recon.md](recon.md).
Media pulled from social stays in `raw/`: it is someone else's work.
Check: `Y check --stage 1`.
