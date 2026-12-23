# Stage 3: Taste, measured

What it looks, moves, sounds and reads like, measured. Examples of taste beat words about it, so
the output is values, numeric rules and a live canvas, never a mood description. What users feel
about it is stage 2; which of these choices are soul and which are noise is stage 4.

Name what you see with the words in [vocabulary.md](vocabulary.md). "The list rubber-bands at its
ends, 120 ms, and the drag has no hover intent delay" can be built. "It feels smooth" cannot.

## 1. Measure

| Surface | Do |
|---|---|
| Web page | `Y measure <url>` for each distinct page type (home, a content page, the app shell). It renders in headless Chrome, so app shells are measured as users see them. Add `--dark` if it has a dark mode. Look at every image in `shots/` and `hover/`, then read `digest.json` |
| Built CSS | `Y css` reads every stylesheet the page loaded and writes `taste/measure/css.json`: each `@font-face` (including faces declared but not rendered on this page), how often each font family, hex colour and custom property is declared, the brand's own custom properties grouped by prefix (`--acme-color-*`), and tokens that appear twice with light and dark values. Modern sites ship one utility bundle: the computed digest says what renders, the stylesheet says what the team named |
| Imagery | When the UI tokens are neutral and the feeling lives in a hero image, painting or photograph, `Y sample <image>` takes 5 to 8 colours from it. Record them as tokens with `how: inferred`: they describe the mood, they were never a UI value. Crop any card frame or caption band off first (`--crop`), or the frame's colour is sampled as paint. When the art has a hand of its own and we will make pictures in it, go on to section 8 |
| Electron | The renderer is a web page: start the app with a debugging port (see [instruments.md](instruments.md)) and `Y measure --attach <endpoint>`. Also `Y asar` to read its CSS and assets directly |
| Native Mac | Screenshots through cua-driver; colours from the asset catalog (`rea inspect-asset-catalog`); fonts, sounds and images from the bundle's `Resources`; layout constants from nibs (`rea decode-interface-builder`) |
| Code you have | Read the values from the source: they beat any measurement. Record `how: read-from-code` and link the line |
| Video or screenshots only | Frames through ffmpeg; values read by eye are marked `≈` and `how: by-eye` |

From pixels to values: divide by the capture's scale. Font size is about cap height divided by 0.7
for most sans faces; line height is baseline to baseline.

## 2. Tokens

`Y tokens draft` proposes `taste/tokens.json.draft` from the digest. Edit it into
`taste/tokens.json`:

- Name by role, never by the source: `color.ground`, `color.ink`, `color.ink-soft`, `color.line`,
  `color.accent`, `font.sans`, `type.body`, `radius.control`, `motion.enter`. The gate rejects a
  name that contains the product's name or its own token words.
- Keep what is used, drop what is noise: 4 to 12 colours, every text style in real use, every
  radius, the spacing unit and steps, each distinct transition and keyframe timing, each sound.
- Values exactly as measured (`-0.025em`, `510`, `rgba(255,255,255,.08)`), each with `how` and an
  evidence pointer.
- Fonts: name the face, from the stylesheet's `@font-face`, the design credits or the letterforms.
  Then follow the licensing tree in [layers.md](layers.md): an open face is used as is; a
  commercial face is never copied into anything we deliver, its file URLs are recorded as
  evidence, the closest free face is recorded as `swap` and labelled a match, and the licensed
  original is noted as an upgrade.
- Their own custom properties (`css.json`) are evidence of what they considered a token, and of
  intent in stage 4. Read the values; never reuse their names.
- Colours sampled from imagery go in `color` with role names (`image-warm`, `image-deep`),
  `how: inferred`, and the image as evidence. The palette piece shows them on their own strip.
- Sound and haptics: list every sound file the product ships and when each plays. "No sound" is a
  finding: write it down, it becomes a ledger row.

## 3. Rules

Write `taste/rules.md` (shape in [formats.md](formats.md)): `Feels`, 3 to 8 `Rules`, `Avoid`.

- One line each, each with a number.
- A rule earns its place only if a capable builder told "make it look like this" would get it
  wrong: an odd weight, a tint instead of a grey, an exit faster than the enter.
- Exact numbers for type, colour, borders and timing. Layout as shares and relations ("the text
  column is about 45 percent of the width"), never coordinates.
- `Avoid` is the source's restraint: what it never does. This line later becomes the limit on our
  own changes.

## 4. The canvas

`Y canvas init` creates `taste/canvas/index.html` with three generated pieces. Add the rest by
hand; `Y canvas build` re-injects tokens without touching yours. The canvas is one HTML file that
opens from disk: a board of pieces, each isolated in its own shadow root, all reading the same
token variables.

| Piece (`data-kind`) | What |
|---|---|
| `palette` (generated) | Every colour in use, each band as wide as its share, with hex and role |
| `fonts` (generated) | One specimen per family: a large Aa, the alphabet, a line per weight in use |
| `type-scale` (generated) | Every text style, largest first, at its real size, labelled |
| `signature` | The moment people remember, rebuilt at full fidelity. One only |
| `element` | A control with all its states side by side: rest, hover, press, focus, selected, disabled, loading. At least two |
| `motion` | Each signature movement as a small loop with a pause between runs. Required when the product moves |
| `application` | The taste on something the source does not have, built only from tokens and rules. It proves the taste is portable. One only |

```html
<section class="piece" id="primary-action" data-kind="element"
         data-name="Button: primary, hover and press" data-w="420">
  <template shadowrootmode="open">
    <style>
      :host { display: grid; place-items: center; background: var(--color-ground); }
      button { color: var(--color-ground); background: var(--color-ink);
               transition: opacity var(--motion-hover-duration) var(--motion-hover-easing); }
    </style>
    <button type="button">Give me a toast</button>
  </template>
</section>
```

- Each piece is self-contained and built from the token variables: no literal colour, size or
  timing that a token holds.
- `index.html?piece=<id>` shows one piece alone at 1:1, for a screenshot to put beside the source.
- Real `:hover`, `:active` and `:focus-visible`. Motion plays on its own and has a
  `prefers-reduced-motion` rule that shows the end state. **Both go inside the piece's own
  `<style>`**: a piece is a shadow root, and page-level CSS does not reach into it. Every piece
  with a control needs its own `:focus-visible` rule, and every piece that moves needs its own
  `@media (prefers-reduced-motion: reduce)` block. `Y canvas check` looks for them per piece.
- Always start from `Y canvas init`: it brings `canvas.js` and the generated pieces. A
  hand-assembled `index.html` without them fails the check.
- Pick the signature with `team.md` and `voice/loved.md` in hand: it is the thing users quote.
- Put each piece's shot beside the same part of the source and fix the first difference you see,
  in this order: size and weight of the largest type, line height and tracking, ink levels,
  hairlines and radii, spacing, states, timing.

## 5. The summary and the contact sheet

Write `taste/summary.md`: the taste in three numbered lines, for someone who will read nothing
else. What it is and who it is for; what it looks and moves like, with its two or three defining
numbers; the one thing people remember. Then `Y sheet` composes `taste/contact-sheet.png`: the
first screen, a phone screen, the palette, the type, the signature and the main states, in one
image, so a reader sees the product at a glance.

## 6. Show it, and take corrections

Before going on, show the user three things: the three lines, the rules, and the canvas. Ask one
question: "is this what you see in it?" What you extracted from a product is a reading, and a
reading can be wrong in ways no gate catches (the wrong signature, a rule that describes a
side-effect). Their corrections go into `rules.md` and `summary.md` now, while they are still
sentences, before anything is built on them. If nobody is there to ask, say in the report that
the reading is unreviewed.

## 7. Performance and feel

Record what speed is part of the taste: time to first paint and to interactive (`digest.json`
`meta.perf`), input latency you can see, whether transitions are interruptible, whether anything
shifts after load. These become ledger rows: a clone that looks right and feels slower is a miss.

## 8. Imagery and the style bible

When the brief calls for new imagery in a recognisable style, follow
[parts 1–6 of style forensics](style-forensics.md). Include the references, significant
absences and any drift in the review in section 6. Carry supported constraints into
`rules.md` and consider them in stage 4. For palette sampling alone, section 1 is enough.

## Done when

`taste/measure/digest.json`, `taste/tokens.json` (role-named, at least four colours), `taste/rules.md`
(3 to 8 numeric rules, `Feels`, `Avoid`), `taste/canvas/index.html` with every required piece and no
console errors, `taste/summary.md` with its three lines, `taste/contact-sheet.png`, and
`reports/stage-3.md`. Check: `Y check --stage 3`.

When section 8 applies, check the [imagery files](formats.md#rawartindexjson) by hand.
Record what was measured and which adaptations still need to be tried in the layout.
