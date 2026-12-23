# The slop catalog

Slop is a default nobody chose: the indigo gradient, the three icon cards under the hero, the word
"seamless", the fade every generated page has. Yoink keeps the known tells as data in
[`catalog/slop/`](../catalog/slop/), so a script can find candidates in any product.

The catalog never decides. A hit is a candidate that stage 4 rules on with evidence, because some
of the best products use a gradient or a glass panel on purpose. This page explains how the
catalog is built, how a hit is weighed, and how to add to it. The full contract is
[references/slop.md](../references/slop.md).

## What is in it

98 entries in seven areas, drawn from 43 public sources on 28 sites (design writing, linters for
generated UI, style guides for AI writing, and practitioners naming tells in public).

| File | Area | Entries | Examples |
|---|---|---|---|
| `visual.yaml` | Colour, type, surfaces, depth | 19 | Indigo to violet gradient, Inter for every word, one big radius on everything, blurred glows |
| `layout.yaml` | Page and section structure | 14 | Centred hero with two buttons, three icon cards, an eyebrow above every heading, cards in cards |
| `copy.yaml` | Words, cadence, claims | 25 | Launch-page buzzwords, the model's essay vocabulary, em dashes as the connector, everything in threes, "not X, but Y" |
| `motion.yaml` | Animation and transitions | 10 | Fade and slide up on every section, one easing for everything, things that pulse forever |
| `interaction.yaml` | Behaviour and feedback | 8 | Links that go nowhere, the form that says thanks to nobody, hover effects on things that do nothing |
| `imagery.yaml` | Images, illustration, icons | 11 | Emoji standing in for icons, stock Lucide icons on every card, sparkles on anything AI |
| `code.yaml` | Framework defaults left untouched | 11 | The shadcn/ui starter theme as shipped, stock Tailwind greys, `transition-all` on everything |
| `sources.yaml` | Where new tells are looked for | 15 places | Re-read by `Y slop refresh` |
| `queue.yaml` | Candidates awaiting review | | Never read by the scan |

Run `Y slop lint` for the live counts.

## An entry

```yaml
- id: visual-indigo-gradient
  name: Indigo to violet gradient
  looks_like: "A blue-violet or purple-to-blue gradient fills the hero, the primary button or a headline word"
  collapses_to: "Tailwind's indigo-500 to purple-500 pair (#6366f1 to #a855f7 in v3)"
  severity: 3
  intentional_when: "The gradient is the brand: the same hues are in the logo, the product and older marketing, or the team has defended it in public"
  detect:
    - kind: test
      name: gradient-hue
      from: 235
      to: 290
      min: 1
    - kind: css
      in: classes
      pattern: '\b(?:from|via|to)-(?:indigo|violet|purple|fuchsia)-[4-7]00\b'
    - kind: judge
      question: "Is the gradient used once as an accent the brand owns, or spread across unrelated elements?"
  sources:
    - https://www.claude.com/blog/improving-frontend-design-through-skills
```

| Field | Rule |
|---|---|
| `id` | `<area>-<kebab name>`, unique, never reused |
| `name` | What a designer would call it, under 60 characters |
| `looks_like` | One sentence a person can check by looking |
| `collapses_to` | The default it comes from: a framework value, a model habit, a template |
| `severity` | `1` a faint tell, `2` a clear tell, `3` screams it |
| `intentional_when` | **Required.** When this is usually a real decision. Every tell has false positives |
| `detect` | One or more detectors. Any hit makes a candidate |
| `match` | Optional. `all` makes the entry a candidate only when every machine detector hits, for tells that are a combination |
| `sources` | **Required.** At least one public link where someone names this tell |

An entry without a source, or without an `intentional_when`, does not ship. `Y slop lint` fails it.

## Signals and how they are weighed

Each detector is one kind of signal:

| Kind | Reads | Fires when |
|---|---|---|
| `text` | Visible copy, string by string | A pattern matches often enough (`min`, or `per_1000_words`) |
| `css` | The measured digest: fonts, type, colours, borders, radii, shadows, gradients, transitions, keyframes, custom properties, class names, raw stylesheet | Enough distinct entries match, or a share of elements uses them |
| `html` | The rendered page source | Comments, meta tags, generator marks, attributes match |
| `dom` | The live page, with a browser | A selector matches enough elements |
| `test` | A named heuristic in code | For example `accent-hue`, `radius-uniform`, `icon-card-row`, `uniform-fade`, `em-dash-rate` |
| `judge` | Nothing, by machine | Never fires. It becomes a question for the stage 4 judge, with the screenshot |

Across the catalog there are 31 `text`, 28 `css`, 32 `dom`, 27 `test` and 88 `judge` detectors:
nearly every entry also carries a question for the judge, because the machine half can only say
"this looks like the default".

**Weights.** An entry's severity is its weight. `Y slop scan` writes every hit with its evidence
to `intent/slop-candidates.json`, and a `score` block: the number of entries that hit and
`weighted`, the sum of their severities, overall and by area. The score describes a page; it is
never a verdict on it. Running the same scan on the clone (`--side clone`) gives the rubric its
`slop_weight_ratio`: the clone's weighted score over the source's, which must not grow.

Thresholds start conservative. A calm, well-made page should produce few candidates. Measured on
the fixtures: about 40 candidates on a generated page, none on a crafted one, and none on a real
hand-made site. When a real run shows a threshold firing on a crafted product or missing a
generated one, change the number in the entry and say why in the commit.

## Guardrails against false positives

The failure that matters most is calling a deliberate choice slop and erasing the brand. Four
rules in stage 4 stand between a catalog hit and a `slop` ruling, and `Y intent check` enforces
them:

1. **A hit alone is never enough.** `slop` needs three kinds of evidence, each with a pointer:
   `catalog` (the hit) plus at least two of `center` (the framework default, unchanged),
   `inconsistent` (it disagrees with the product's own other choices) and `unmentioned` (the team
   never talks about it and no user names it).
2. **Human signal overrides.** Any one of `defended` (the team explains it), `loved` (users name
   it) or `consistent` (the same choice everywhere, even where a default was easier) means it is
   not slop, whatever the catalog says. The entry's `intentional_when` line is read first.
3. **Doubt protects the source.** When the evidence is thin either way, the class is
   `convention` and the item is copied exactly.
4. **A blind judge from another family** rules on the unclear items from screenshots alone,
   without seeing the lead's ruling or the catalog entry's name. Where the two disagree, the item
   is `convention` unless one side has `defended` or `loved` evidence.

And a ruling of `slop` changes nothing by itself. The clone copies slop in the 1:1 build; only an
idealization change that cites the ruling, stays inside the budget and draws its replacement from
the product's own palette, type and motion may quiet it.

## Adding entries and sources

New tells appear every month. The catalog grows through a review queue, never directly:

```bash
Y slop refresh                         # re-read every place in sources.yaml
Y slop refresh --from <url-or-file>    # or one new article, post or list
Y slop queue list                      # pending candidates, each with its excerpt and link
Y slop queue accept <id> --area copy   # writes a skeleton entry into copy.yaml
Y slop queue reject <id> --reason "already covered by copy-puffery"
Y slop lint                            # schema, unique ids, a source and intentional_when on every entry
```

`refresh` finds sentences that name a tell and appends them to `queue.yaml` with the source link.
`accept` writes a skeleton that deliberately fails lint until a person fills it in: the detector,
the default it collapses to, the severity and, above all, when it is intentional. Prefer `text`,
`css`, `html` and `dom` detectors; a new named `test` needs code in `scripts/lib/slop/`.

To add a place to watch, append it to `sources.yaml` with its `kind` and a one-line note on what it
offers. Read the source critically: a vendor's list of tells is also an advert for its product.
