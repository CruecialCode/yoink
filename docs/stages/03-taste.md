# Stage 3: Taste, measured

What the product looks, moves, sounds and reads like, as values rather than adjectives. "The list
rubber-bands at its ends, 120 ms" can be built; "it feels smooth" cannot. Users' feelings come
from [stage 2](02-voice.md); which of these choices are soul and which are noise is decided in
[stage 4](04-intent-and-slop.md).

## Inputs

- The live product: each distinct page type, or the app's renderer, bundle and resources.
- `team.md` and `voice/loved.md`, to pick the signature moment people remember.
- The interaction words in `references/vocabulary.md`, used to name what is seen.

## How it works

1. **Measure.** `Y measure` renders each page in headless Chrome and writes a digest of computed
   fonts, type, colours, borders, radii, shadows, spacing, transitions and keyframes, with desktop
   slices, phone shots and hover pairs. `Y css` summarises the built stylesheets, including the
   brand's own custom properties. Values read from code beat measurements; values read by eye are
   marked `≈`.
2. **Tokens.** `Y tokens draft` proposes `taste/tokens.json`. Every token is named by role
   (`color.ink`, `type.body`, `motion.enter`), never after the source, and carries how it was
   found and its evidence. Commercial fonts are never copied: a free match is recorded and
   labelled as one.
3. **Rules.** Three to eight one-line rules, each with a number, plus `Feels` and `Avoid`. `Avoid`
   records the product's restraint, which later limits our own changes.
4. **The canvas.** A single HTML file of pieces built only from tokens: palette, fonts, type
   scale, the one signature moment, elements with all their states, motion loops, and one
   application piece that carries the taste somewhere new.
5. **Summary and contact sheet.** The taste in three lines, and one image of the product.
6. **Show the user** the lines, rules and canvas, and fold in their corrections now.

When the feeling lives in illustration or photography, the style forensics method measures the
real art and writes a style bible before any image is generated.

## Commands

```bash
Y measure <url> [--dark]          # digest, slices, phone shots, hover pairs, copy
Y css                             # built stylesheets: @font-face, families, hex counts, custom properties
Y sample <image> --crop x,y,w,h   # colours from hero imagery, recorded as inferred
Y tokens draft                    # writes taste/tokens.json.draft from the digest
Y canvas init                     # the board with palette, fonts and type scale generated
Y canvas build                    # re-inject tokens; authored pieces untouched
Y canvas check
Y sheet                           # taste/contact-sheet.png
Y report 3
Y check --stage 3
```

## Outputs

| File | Holds |
|---|---|
| `taste/measure/digest.json` | What actually renders, measured |
| `taste/measure/css.json` | What the stylesheets declare |
| `taste/tokens.json` | Role-named tokens with values, how they were found, and evidence |
| `taste/rules.md` | `Feels`, 3 to 8 numeric rules, `Avoid` |
| `taste/canvas/index.html` | The live board of pieces, each viewable alone at 1:1 |
| `taste/summary.md`, `taste/contact-sheet.png` | The taste in three lines, and in one image |
| `taste/style-bible.md`, `taste/style-prompt.txt` | Only when imagery carries the brand |

## Pass criteria

- The digest, role-named tokens with at least four colours, and rules with 3 to 8 numeric lines.
- The canvas has every required piece, each with its own focus and reduced-motion rules, and
  loads with no console errors.
- `summary.md` has three lines and `contact-sheet.png` exists.
- `Y check --stage 3` passes.

Full contract: [references/stage-3-taste.md](../../references/stage-3-taste.md)
