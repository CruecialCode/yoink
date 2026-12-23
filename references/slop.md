# The slop catalog

Slop is a default nobody chose: the purple gradient, the three icon cards, "seamless", the fade
that every generated page has. The catalog in `catalog/slop/` lists the known tells as data, so a
script can find candidates. It never decides. A hit is a candidate; stage 4 rules on it with
evidence, because some of the best products use a gradient or a glass panel on purpose.

## Files

```
catalog/slop/
  visual.yaml        colour, type, surfaces, depth
  layout.yaml        page and section structure
  copy.yaml          words, cadence, claims
  motion.yaml        animation and transitions
  interaction.yaml   behaviour, feedback, fake affordances
  imagery.yaml       images, illustration, icons
  code.yaml          component and framework defaults left untouched
  sources.yaml       the places new tells are looked for
  queue.yaml         candidates awaiting review; never read by the scan
```

## An entry

The catalog uses the same YAML subset as `target.yaml`: one line per value, strings quoted when
they contain `: ` or ` #`.

```yaml
entries:
  - id: visual-indigo-gradient
    name: Indigo to violet gradient accent
    looks_like: "A blue-violet gradient on the hero, primary button or headline word"
    collapses_to: "The indigo-500 to purple-500 pair of the default Tailwind palette"
    severity: 3
    intentional_when: "The gradient is the brand: consistent hue across product, logo and marketing, or defended by the team"
    detect:
      - kind: test
        name: gradient-hue
        from: 235
        to: 290
        min: 1
      - kind: judge
        question: "Is the gradient used once as an accent the brand owns, or spread across unrelated elements?"
    sources:
      - https://example.org/the-post
```

| Field | Rule |
|---|---|
| `id` | `<area>-<kebab name>`, unique across the catalog, never reused |
| `name` | What a designer would call it, under 60 characters |
| `looks_like` | One sentence a person can check by looking |
| `collapses_to` | The default it comes from: a framework value, a model habit, a template |
| `severity` | 1 a faint tell, 2 a clear tell, 3 screams it |
| `intentional_when` | When this is usually a real decision. Required: every entry has false positives |
| `detect` | One or more detectors; any hit makes a candidate. A `judge` detector alone is allowed |
| `match` | Optional. `any` (the default) or `all`: with `all`, the entry is a candidate only when every detector that is not a `judge` hits. For a tell that is a combination, such as cream paper with a serif and a terracotta accent |
| `sources` | At least one link where someone names this tell. An entry without a source does not ship |

## Detectors

| `kind` | Fields | Hits when |
|---|---|---|
| `text` | `pattern` (regular expression), `flags`, `scope` (`all`, `headings`, `buttons`, `body`), `min` or `per_1000_words` | The pattern matches visible copy at least that often. It is applied to each string of the copy separately, so `^` and `$` mean the start and end of one string; matches are counted across all strings |
| `css` | `in` (`fonts`, `type`, `colors`, `borders`, `radii`, `shadows`, `gradients`, `transitions`, `keyframes`, `vars`, `classes`, `stylesheet`), `pattern`, `flags`, `min` or `share_gte` | Entries of that digest list match, each rendered as one string (below). `min` is the number of distinct entries that match (default 1); `share_gte` is the elements using a matching entry over the elements in the whole list. For `stylesheet`, the pattern runs over the raw text and `min` counts matches |
| `html` | `pattern`, `flags`, `min` | The pattern matches the rendered page source (`dom.html`): comments, meta tags, generator marks, attributes |
| `dom` | `selector`, `min`, `max` | The live page has that many matches. Skipped without a browser |
| `test` | `name` plus its arguments | A named heuristic below fires |
| `judge` | `question` | Never fires by machine: it becomes a question for the stage 4 judge, with the screenshot |

How each digest list is rendered for a `css` pattern:

| `in` | One string per entry |
|---|---|
| `fonts` | the family name: `Inter` |
| `type` | `Inter 14px/20px 400 0em none #171717` (family, size/line, weight, tracking, transform, colour) |
| `colors` | the value, from text, fill and border together: `#6366f1` |
| `borders` | `1px solid #ededed` |
| `radii` | `8px` (`9999px` for a pill) |
| `shadows`, `gradients` | the value as computed: `0 4px 12px rgba(0, 0, 0, 0.1)` |
| `transitions` | `opacity 150ms cubic-bezier(0.4, 0, 0.2, 1) 0ms` (property, duration, easing, delay) |
| `keyframes` | the name: `pulse` |
| `vars` | `--radius: 0.5rem` |
| `classes` | the class token: `rounded-lg` |

Named tests. Hue is in degrees; shares are 0 to 1.

| `name` | Arguments | Fires when |
|---|---|---|
| `accent-hue` | `from`, `to`, `min_sat` | The most used saturated UI colour has its hue in the range |
| `gradient-hue` | `from`, `to`, `min` | That many gradients have a stop in the hue range |
| `font-default` | `families`, `share_gte` | The listed families set that share of all text |
| `radius-uniform` | `min_px`, `share_gte` | One radius of at least `min_px` is used on that share of rounded elements |
| `text-min-below` | `px` | The smallest text is under `px` |
| `grey-small-text` | `max_px`, `share_gte` | That share of text nodes is low-contrast grey at or under `max_px`. Monospace text is left out (code is not copy), and so is text the colour of the ground (it sits on another fill) |
| `boxed-containers` | `min` | At least that many groups of content sit in their own bordered, rounded box. Buttons, inputs, code blocks and tables are not counted |
| `pill-count` | `min` | At least that many pill-shaped elements |
| `dark-glow` | `min` | A dark ground with at least `min` saturated blurred glows (shadow or radial gradient) |
| `em-dash-rate` | `per_1000_words` | Em dashes at or above the rate |
| `triplet-rate` | `per_1000_words` | "A, B, and C" lists at or above the rate |
| `not-x-but-y` | `min` | "not X, but Y" and "it's not about X, it's about Y" frames |
| `word-list` | `words`, `per_1000_words` or `min` | Listed words at or above the rate, whole words, any case |
| `eyebrow-headings` | `share_gte` | That share of section headings (`h1` and `h2`) has a small label directly above it |
| `icon-card-row` | `min` | A row of three or four sibling cards, each an icon, a heading and a line of text |
| `cards-in-cards` | `min` | A bordered or shadowed box directly inside another, that many times |
| `centered-hero` | | A first screen that is one centred headline, one line and one or two buttons |
| `accent-word` | | A headline with exactly one word or phrase in the accent colour or a gradient |
| `emoji-icons` | `min` | Emoji used where an icon would sit: before headings, in buttons, in list bullets |
| `icon-library` | `library`, `share_gte` | That share of icons comes from one stock set (`lucide`, `heroicons`, `feather`, `fontawesome`, `material`) |
| `cta-repeat` | `min` | The same call to action in that many separate sections |
| `infinite-pulse` | `min` | Elements animating forever with a pulse, ping or bounce |
| `uniform-fade` | `share_gte` | That share of entrance animations is the same opacity-and-translate fade with one easing |
| `counter-jump` | | Animated numbers without tabular figures or a fixed width |
| `dead-control` | `min` | Links to `#`, buttons with no handler, forms that only say thanks |

A new named test needs code; everything else is data. Prefer `text`, `css`, `html` and `dom` when
they can express the tell. Thresholds are a judgement and start conservative: a calm, well-made
page should produce few candidates. When a real run shows a threshold firing on a crafted product
or missing a generated one, change the number in the entry and say why in the commit.

## The scan

`Y slop scan` runs every entry against the run's digest, copy, stylesheet text and, when a browser
and the URL are available, the live page. It writes `intent/slop-candidates.json` (or
`parity/slop-candidates.json` with `--side clone`):

```json
{"scanned_at": "…", "side": "source", "catalog": {"entries": 64, "version": "…"},
 "inputs": {"digest": "taste/measure/digest.json", "copy": "screens/copy.json", "page": "https://…"},
 "candidates": [
   {"id": "visual-indigo-gradient", "area": "visual", "severity": 3, "name": "…",
    "hits": [{"kind": "test", "name": "gradient-hue", "evidence": "taste/measure/digest.json#gradient",
              "found": ["linear-gradient(90deg, #6366f1, #a855f7)"], "count": 2}],
    "questions": ["Is the gradient used once as an accent the brand owns, …"],
    "intentional_when": "…"}],
 "skipped": [{"id": "layout-icon-card-row", "why": "no browser"}],
 "judge_only": [{"id": "imagery-stock-illustration", "questions": ["…"], "intentional_when": "…"}],
 "score": {"hits": 7, "weighted": 15, "by_area": {"visual": 3}}}
```

`judge_only` lists entries no machine can decide: they are never candidates, and their questions
go to the stage 4 judge. `score.weighted` is the sum of the severities of the entries that hit. It is a description of the
page, never a verdict on it.

## Growing the catalog

New tells appear monthly. `Y slop refresh` fetches each place in `sources.yaml` (and any `--from`
URL or file), finds sentences that name a tell, and appends them to `queue.yaml` as pending
candidates with the source link and the excerpt. Nothing in the queue is used by the scan. A
reviewer reads the queue, writes a real entry by hand for each one worth keeping
(`Y slop queue accept <id> --area <area>` creates the skeleton), and rejects the rest with a
reason. `Y slop lint` validates the catalog: the schema above, unique ids, a source on every entry,
`intentional_when` on every entry, known detector kinds and test names, patterns that compile.
