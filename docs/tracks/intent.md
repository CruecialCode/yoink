# Track: intent

You own `scripts/lib/slop/` (the catalog loader, the detector engine and the named tests), the
commands `slop`, `intent`, `voice` and `idealize`, the fixture pages in `tests/fixtures/slop-page/`,
and their tests. Behaviour: [slop.md](../../references/slop.md),
[stage-2-voice.md](../../references/stage-2-voice.md),
[stage-4-intent.md](../../references/stage-4-intent.md),
[stage-7-spec.md](../../references/stage-7-spec.md) (the idealization plan),
[cli.md](../../references/cli.md), [formats.md](../../references/formats.md). Layout and rules:
[dev.md](../dev.md). The catalog in `catalog/slop/*.yaml` is written by the design lead: read it,
never edit it; if an entry cannot be run as written, report it.

## The slop engine: scripts/lib/slop/

- `catalog.mjs`: `loadCatalog(dir)` reads the seven area files with `parseYaml`, returns
  `{entries, areas, problems}`. `lintCatalog` returns every violation of slop.md: missing field,
  duplicate id, id not prefixed by its file's area, no source, a source that is not `https://`,
  no `intentional_when`, severity outside 1 to 3, unknown detector kind, unknown test name, an
  unknown argument or a missing required one, a pattern that does not compile.
- `detect.mjs`: `runEntry(entry, inputs)` returns `{hits, questions, skipped}`. `inputs` is
  `{digest, copy, stylesheet, page}`; any may be null. A detector whose input is missing is
  skipped with the reason, never counted as a miss or a hit.
  - `text`: the copy strings filtered by `scope` (`headings` are tags h1 to h6 and role heading;
    `buttons` are buttons, links styled as buttons and role button; `body` is the rest). Count
    matches; compare with `min` (default 1) or with matches per 1,000 words.
  - `css`: the named digest list, each entry rendered to one string (the `value`, `family`,
    `name` or `property duration easing` as fits that list), or the whole stylesheet text for
    `in: stylesheet`. `min` counts matching entries; `share_gte` is the summed `count` of matching
    entries over the list's total count.
  - `dom`: `page.evaluate` of a selector count. Skipped when there is no page.
  - `test`: one function per name in slop.md's table, in `tests.mjs`, each
    `(args, inputs) => null | {found: [...], count}`. Colour maths (hex or rgba to HSL) lives in
    one helper. Tests that need layout (`eyebrow-headings`, `icon-card-row`, `cards-in-cards`,
    `centered-hero`, `accent-word`, `emoji-icons`, `cta-repeat`, `dead-control`, `counter-jump`)
    run in the page through one injected script that returns a structured result for all of them
    at once; the rest run on the digest and copy.
  - `html`: the pattern over `dom.html` beside the digest (written by `measure`); skipped with
    the reason when the file is absent.
  - `judge`: never hits; its question is collected.
  - Entry-level `match: all`: a candidate only when every non-judge detector hit; a skipped
    detector counts as not hit, and the entry is then listed under `skipped` with the reason.
  The `css` string forms and the meaning of `min` and `share_gte` are fixed in slop.md: follow
  that table exactly.
  Every hit carries `evidence` (a pointer into the input, such as
  `taste/measure/digest.json#gradient`) and up to five `found` samples of 120 characters at most.
- Thresholds live in the catalog, not the code. A named test has no built-in threshold beyond its
  arguments' documented defaults.

## slop

- `scan`: inputs from the run: `taste/measure/digest.json`, `styles.css`, the copy
  (`screens/copy.json` when it exists, else `taste/measure/copy.json`), and the live page when
  Chrome and `scripts/lib/cdp.mjs` are available and `--no-browser` is absent (the first URL in
  `target.yaml`, or `--url`; for `--side clone`, `clone.url` and `parity/measure/`). Opening the
  page is read-only: load, wait for fonts and quiet, evaluate, close. Write the candidates file
  per slop.md, sorted by severity then id. Print one line per candidate and the skipped count.
  Works without a run too: `Y slop scan --url <url> --out <file>` measures nothing itself, so it
  then needs `--digest <file>`; say so clearly when it is missing.
- `lint`: `lintCatalog`, one line per problem, exit 1 on any. Also reports the count per area and
  fails when the total is under 60.
- `refresh`: for each source in `catalog/slop/sources.yaml` and each `--from` (a URL fetched with
  the global `fetch` and a 15 second limit, or a local text or HTML file): strip markup to text,
  split into sentences, keep sentences that name a tell (they contain a cue such as "AI-generated",
  "vibe coded", "slop", "generic", "default", "tell", "giveaway", "screams", "every AI", and are
  20 to 400 characters), drop any whose normalised text is already in the queue or quoted in a
  catalog entry's `looks_like`. Append to `catalog/slop/queue.yaml` as
  `{id: q-<8 hex of the text hash>, source, excerpt, found_at, status: pending}`. Never writes
  to an area file. A source that fails to fetch is reported and skipped. `--dry-run` prints only.
- `queue list` shows pending items. `queue accept <id> --area <area>` appends a skeleton entry to
  that area file with `id: <area>-todo-<hash>`, the excerpt as `looks_like`, the source, and
  `TODO` in the fields a person must write, and marks the queue item accepted; `Y slop lint` then
  fails until the reviewer completes it, which is the point. `queue reject <id> --reason` marks it
  rejected. YAML is written by a small serialiser for exactly this shape (quote any string
  containing `: `, ` #`, a leading special character or a quote).

## voice

`check`, `render`, `map` per cli.md and the stage 2 reference. `render` is deterministic: items
sorted by score then id; each item a heading with count, intensity and score, its quotes as
blockquotes each followed by its link and date, then what it maps to and, for complaints, the
disposition and reason. `check` also fails on: a duplicate id, an id not starting with `love-` or
`complaint-`, a quote over 60 words, a quote whose text appears twice, an `@handle` or email
address anywhere in the file (attribution is by link only), a `score` that is not `count ×
intensity`, a missing `range` or empty `searched`. With top-level `thin_signal` set to a non-empty
reason, the three-quote rule becomes a warning. `map` proposes `maps_to.screens` and `maps_to.rows`
by matching words in the item's title and note against screen ids, state ids, motion names and
ledger row titles, prints the proposals, and writes them only with `--write`.

## intent

- `draft`: build or extend `intent/intent-map.json` without touching existing rulings. One item
  per token (`token-<group>-<name>`), per taste rule (`rule-<n>`), per transition and keyframe in
  the digest (`motion-<kebab>`), per slop candidate (`pattern-<catalog id>`, with `slop` set to
  the catalog id and a `catalog` evidence entry already attached), and per loved item
  (`loved-<voice id>`, with a `loved` evidence entry attached). New items have `class: null`.
- `check`: the rules in the stage 4 reference, exactly:
  - every item has a class;
  - `human-signal` has at least one evidence entry of type `specific`, `consistent`, `costly`,
    `defended` or `loved`;
  - `slop` has a `catalog` entry and at least two of `center`, `inconsistent`, `unmentioned`,
    and has no `defended`, `loved` or `consistent` entry (that combination is a contradiction:
    name it);
  - every evidence `ref` is an `https://` URL or an existing file in the run (fragment ignored);
  - every candidate in `slop-candidates.json` and every loved item has an item;
  - every item with `soul` set is `human-signal`, and each soul id appears as a heading in
    `intent/soul.md` (a heading line ends with the id); every heading id exists in the map;
  - `soul.md` has 3 to 15 decisions, each with `Values`, `Evidence` naming at least two evidence
    types, and `Never`;
  - where a judge answer exists and its class differs from the item's, the item must be
    `convention`, unless the item has `defended` or `loved` evidence.
- `questions`: for every item with `class: null`, every item whose candidate has `questions`, and
  every item the lead marks `"ask": true`: write a question (the catalog's judge question when
  there is one, else "Look at <subject>. Was this designed for this product, is it the standard
  way, or is it a default nobody chose?"), the shots (the item's shot evidence, else the first
  two desktop slices), and the three options. The file must contain no class, no evidence, no
  catalog id or name and no word "slop" outside the options: assert that in code before writing.
- `merge`: read `intent/judge-answers.json`; refuse when its `judge` is the same family as the
  lead named in `intent-map.json` `ruled_by` (use `scripts/lib/family.mjs`); record each answer on
  its item as `judge: {model, class, confidence, note, agrees}`; print the disagreements.
- `soul`: for every soul id used in the map, ensure `soul.md` has a section (heading
  `## <n>. <title>    <soul id>` with empty `Values`, `Evidence`, `Protect`, `Never` lines when
  new), and rewrite only each section's `- Protect:` line from the ledger's rows that carry that
  soul id. Never touch a line a person wrote.

## idealize

- `check` (export `checkIdealize(runDir)` returning problems): every change has an id starting
  `ideal-`, a title, `why`, at least one `cites` entry, at least one row, and `replacement` with
  `drawn_from`. A `complaint` citation must name a complaint in `voice.json` whose disposition is
  `fix`. A `slop` citation must name an intent item whose class is `slop`. Every row id exists in
  the ledger and none is protected. `protects` names real soul ids. `drawn_from` must mention a
  token path that exists in `taste/tokens.json`, a rule number, or a soul id. The share of ledger
  rows named by any change is at most `budget.max_changed_share` (default from `target.yaml`
  `idealize.max_changed_share`). Each change has a matching `ideal-…` ledger row describing the
  new behaviour.
- `render`: `idealize.md`, deterministic: the budget line with the numbers ("4 of 96 rows, 4.2
  percent of a 15 percent budget, 0 protected"), then a Before, After and Why table (change, what
  the source does, what the clone does, why with its citation), then one section per change.
- `status`: per change, `planned` or `applied`, and whether its `ideal-` row is matched.

## Fixtures and tests

`tests/fixtures/slop-page/`: two small static pages and a server like the main fixture's
(`start({port})` returning `{url, close}`): `generated.html`, built to trip many entries (indigo
to violet gradient headline word, centred hero with one button, a three-card icon row using a
stock icon class, an eyebrow above every heading, cards inside cards, pulsing badge, copy full of
catalog words and "not X, but Y", a dead `#` link, emoji bullets) and `crafted.html`, a calm page
with one accent, one hairline style, specific type and no catalog words. Hand-write a digest for
each as a fixture, so most tests need no browser.

Cover: catalog lint on the real catalog passing, and on broken temp copies failing for each rule;
each detector kind; each named test hitting on a minimal positive input and staying quiet on a
negative; the scan on `generated` producing many candidates and on `crafted` producing two or
fewer (this is the separation test: it must hold against the real catalog; if it does not, do
not edit the catalog and do not bend the fixtures to fit: report which entries fired on the
crafted page or stayed silent on the generated one, with the values they saw, and the design lead
will adjust the thresholds); skipped detectors
without a page; `refresh` on a local text fixture adding to the queue and never to an area file,
and being idempotent; queue accept and reject; every `voice check` rule; `voice render` stable;
every `intent check` rule, including the contradiction and the judge-disagreement rule; the
questions file leaking nothing; `merge` refusing a same-family judge; `soul` preserving
hand-written lines; every `idealize check` rule, the budget arithmetic, and `render` stable.
