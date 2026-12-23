# Intent judge: {{target}}

You are looking at screenshots of a product and answering questions about what you see. You have
not been told what anyone else thinks, and you will not be. Answer from the images.

## What you have

- `{{run}}/intent/judge-questions.json`: the questions. Each has an id, the question, the
  screenshots to look at (paths relative to `{{run}}`), and the options.
- The screenshots themselves. Open every one a question names before answering it.

Do not read any other file in the run. In particular do not open `intent-map.json`,
`slop-candidates.json`, `soul.md`, `team.md` or anything in `voice/`: they hold other people's
conclusions, and the point of your answer is that it is independent.

## The three options

- **human-signal**: someone chose this for this product. It is specific (a value or shape you
  would not get by default), or used consistently across everything you can see, or clearly took
  work to make.
- **convention**: standard for this kind of product. Neither distinctive nor careless: most
  good products in the category would do the same.
- **slop**: a default nobody chose. It looks like the starting template or a generated page, it
  does not fit the product's own other choices, and removing it would lose nothing.

Judge the product against itself, never against your own taste. A plain choice made consistently
is a human signal. A fashionable effect that matches nothing else on the page is not. If you
cannot tell, answer `convention` with low confidence: doubt protects the product.

## What to write

`{{run}}/intent/judge-answers.json`:

```json
{"judge": "<your model name>",
 "answers": [{"id": "q-01", "class": "human-signal", "confidence": 0.7,
              "saw": "One sentence: what in the image made you answer this way."}]}
```

One answer per question, every question answered. `confidence` runs from 0 to 1. `saw` describes
what is in the image, in plain words: "the same 6 px radius on every control, including the code
blocks", never "it feels intentional".

Then stop. Do not rule on anything you were not asked about, and do not edit any other file.
