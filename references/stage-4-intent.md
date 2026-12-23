# Stage 4: Human intent and slop

Separate the decisions a person made from the defaults nobody chose. The first are the product's
soul and are protected at full fidelity. The second are candidates for a quiet cleanup. Everything
else is convention and is simply copied.

This stage is where a clone tool goes wrong in both directions. Call a deliberate gradient slop and
you erase the brand. Call a template default soul and you faithfully reproduce noise. So nothing
here is decided by pattern-matching: the catalog flags, evidence rules.

Inputs: `team.md` and `claims.json`, `voice/voice.json`, `taste/` (digest, `css.json`, tokens,
rules, the measure shots), the catalog in `catalog/slop/` ([slop.md](slop.md)), and any captures
that exist.

Start from the five intent lines in `team.md` (Name, Motif, Against, Hero, Never). Each is the
team telling you what the soul is: the motif usually shows up as a visual decision, "against" and
"never" as absences. Find each one in the product, measure it, and it is your first soul
decision with `defended` evidence already in hand. A custom property the team named themselves
(`css.json`) is likewise a decision someone made.

## 1. Scan

`Y slop scan` writes `intent/slop-candidates.json`: every catalog entry that hit, with its
evidence, plus the judge questions for entries a machine cannot decide. Read it as a list of
things to look at. A page with many hits is not thereby bad; a page with none is not thereby good.

## 2. List the decisions

`Y intent draft` writes `intent/intent-map.json` with one item per thing to rule on: every token,
every taste rule, each distinct component and layout pattern seen in the shots, each transition and
keyframe, each slop candidate, and each loved item from stage 2. Add what the draft cannot see:
the signature interaction, the voice of the copy, what is conspicuously absent.

## 3. Rule on each item

Each item gets one class.

| Class | Means | Then |
|---|---|---|
| `human-signal` | Someone chose this, and you can show it | Copied exactly. The strongest become protected soul rows |
| `convention` | Standard for this kind of product: neither soul nor slop | Copied exactly |
| `slop` | A default nobody chose | Copied in the 1:1 build; eligible for cleanup in the idealization plan |

Evidence that something is a **human signal**. Record which apply, with a pointer:

| Evidence type | What it looks like |
|---|---|
| `specific` | A value off the category's centre: weight 550, an 11-stop easing, a tint where a grey is usual, a 14 px gap that is not on the 4 px grid everywhere else is |
| `consistent` | The same choice made everywhere in the product, including where a default would have been easier |
| `costly` | It took work: a custom typeface or illustration, a shader, a bespoke interaction, hand-tuned physics |
| `defended` | The team explains or defends it (a quote in `team.md`) |
| `loved` | Users name it (an item in `voice.json`) |

Evidence that something is **slop**. All of these should hold:

| Evidence type | What it looks like |
|---|---|
| `catalog` | It matches a catalog entry |
| `center` | It is the category's statistical centre: the framework default value, unchanged |
| `inconsistent` | It disagrees with the product's own other choices: one shadcn card in a hand-built interface |
| `unmentioned` | The team never talks about it and no user names it |

**Rules of ruling.**

- A catalog hit alone never makes something slop. `slop` needs `catalog` plus at least two of
  `center`, `inconsistent`, `unmentioned`, each with a pointer.
- One piece of human-signal evidence beats any number of catalog hits: if the team defends it, or
  users love it, or it is consistent across the whole product, it is not slop. Read each
  candidate's `intentional_when` before ruling.
- When the evidence is thin either way, the class is `convention`. Doubt protects the source.
- Absence is a decision too. "No shadows anywhere", "one accent colour", "nothing animates on
  load" are human signals, and usually the most important ones to protect.

## 4. The blind judge

Items you cannot settle (and every candidate carrying a `judge` question) go to a model from a
different family, which rules from the screenshots without seeing your answer.

```
Y intent questions        writes intent/judge-questions.json: id, the question, the shots, the
                          options. No rulings, no reasoning, no catalog names.
```

Start the judge with `templates/intent-judge-prompt.md` and that file only. It writes
`intent/judge-answers.json`: per question a class, a confidence from 0 to 1, and one sentence of
what it saw. Then `Y intent merge` records its answer beside yours. Where you disagree, the item
is `convention` unless one side has `defended` or `loved` evidence; the disagreement stays on
record. Without a second family available, say so in the report and leave those items
`convention`.

Any family other than yours will do: if the usual judge is out of quota, use another. What makes
a judge valid is two things, both checked by `Y intent merge`'s family rule and by you: it is a
different family from the model that ruled (`Y version` and `scripts/lib/family.mjs` decide what
counts), and it runs in a **fresh session** that has seen nothing of this run: no advisor thread,
no earlier conversation about the product, only the prompt and the question file.

## 5. The soul

Write **`intent/soul.md`**: the ten or so decisions that make it feel the way it does. Fewer if
that is the truth; never padded.

```markdown
# <Product>: soul
## 1. Toasts stack as a pile, and fan out on hover        soul-stack
- Values: 3 visible, each 14 px lower and 5% smaller; expands to full height in 400 ms `ease`
- Evidence: defended (team.md, "…" link); loved (voice love-stacking, 11 people); specific
- Protect: (filled from the ledger in stage 7)
- Never: collapse to a plain list, change the offsets, add a count badge
```

Each decision has an id (`soul-<kebab>`, the last word of its heading), the exact values, at least
two evidence types with pointers, and a `Never` line saying what a careless change would look
like. Mark the items that carry a decision with `"soul": "<soul id>"` in the intent map;
`Y intent soul` writes a section skeleton for each id, and the words are yours.

In stage 7 each soul decision becomes one or more **protected** ledger rows (`Y ledger import
--from soul`, `Y ledger protect`), and `Y intent soul` then fills each `Protect` line from the
ledger. A protected row can
never be changed by the idealization plan or by a seam without the user saying so by name.

## Formats

`intent/intent-map.json`:

```json
{"ruled_by": "<model>", "items": [
  {"id": "token-color-accent", "kind": "token", "subject": "color.accent #171717",
   "class": "human-signal", "soul": "soul-one-ink", "rows": [],
   "evidence": [{"type": "consistent", "ref": "taste/measure/digest.json#color", "note": "the only non-grey fill on every page"},
                {"type": "defended", "ref": "team.md", "note": "\"…\""}],
   "slop": null, "judge": null, "note": ""},
  {"id": "pattern-icon-card-row", "kind": "layout", "subject": "three feature cards under the hero",
   "class": "slop", "soul": null,
   "evidence": [{"type": "catalog", "ref": "intent/slop-candidates.json#layout-icon-card-row"},
                {"type": "center", "ref": "taste/measure/shots/desktop-02.png", "note": "stock icon, heading, one line, three times"},
                {"type": "unmentioned", "ref": "voice/voice.json", "note": "no user names it; not in team.md"}],
   "slop": "layout-icon-card-row",
   "judge": {"model": "…", "class": "slop", "confidence": 0.8, "note": "…", "agrees": true}, "note": ""}]}
```

`kind`: `token`, `rule`, `component`, `layout`, `copy`, `motion`, `interaction`, `imagery`,
`absence`. Evidence `type` is one of the nine above. `ref` is a file in the run (a `#fragment` is
allowed) or an `https://` URL. `rows` lists the ledger rows that carry the item, filled in stage 7;
token items link to their `token-…` row without it. Top-level `ruled_by` names the model that
ruled.

## Done when

`intent/slop-candidates.json` exists; every item in `intent/intent-map.json` has a class; every
`human-signal` has at least one piece of evidence and every `slop` satisfies the rule above; every
scan candidate has an item; every loved item from stage 2 has an item; `intent/soul.md` lists 3 to
15 decisions, each with values, two evidence types and a `Never` line; judge answers are merged or
the report says why there are none. Check: `Y check --stage 4`.
