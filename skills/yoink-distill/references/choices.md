# What will they give up first?

Someone who asks for a bold title, generous margins and a close crop may love each alone. The useful question is which one to sacrifice when only two fit.

Build pairs in the real medium. Keep content, quality and viewing conditions alike. First vary one decision alone, then put two desirable qualities in conflict. Alternate or randomize the sides. Ask which they would actually ship. Let them decline both. A tie, hesitation over legibility or “for which audience?” is often a better lead than a vote.

## A small instrument

For three independent either-or decisions, `node scripts/prefer.mjs choices.json` (Node 22+) asks which comparison would rule out the most explanations even for the less informative answer. Omit the path to use standard input. This is a deliberately narrow [lexicographic model](https://cdn.aaai.org/ocs/18289/18289-78908-1-PB.pdf). It assumes that the first difference in one fixed priority order decides the choice.

```json
{
  "cues": [["small title","large title"],["ink","ivory"],["whole object","detail"]],
  "examples": []
}
```

Each position in a code is the left (0) or right (1) value of one cue. Render the proposed pair. Save the **winner first** in each pair in `examples`. Use actual evidence. A skipped comparison is missing, never a vote for the first option. Add `"compare":["010","101"]` to predict a particular pair. A null prediction means surviving rules disagree. Only ask about combinations you could actually make.

Try this fictional session with the same cues.

```json
[["000","001"],["110","010"],["101","111"],["000","101"],["110","000"]]
```

The last two choices matter most. A whole object beat a big title. A big title beat dark paper. The inferred priority is whole object, large title, ink. A maker can now act on a bad fit by shrinking type before clipping the silhouette.

## Make the prediction lose

Reserve a new subject. Seal the prediction before showing the work. Here, `010` (whole, small, ivory) should beat `101` (detail, large, ink). If it loses, **do not simply reverse the top preference**. Someone who trades all three off with weights 4, 3 and 2 would have made exactly the same five earlier choices. They would now take the pair worth 5 over the one worth 4.

Keep the first prediction intact. Add the actual choice under `test`, then freeze `nextPrediction` before making new artwork. Show the same conflict on another subject, reverse the order and record `recheck`. Here are the fields to add to the same file.

```json
{
  "test":    {"pair":["010","101"],"choice":"101"},
  "recheck": {"pair":["101","010"],"choice":"010"}
}
```

This second answer disagrees. `afterTests.prediction` is null. Ask what changed in the subject or brief. With two votes for `101`, change just this one comparison out of 28. Write `null` for a pass. Reusing the same work after revealing the answer can teach the person the rule. Mark that as a replay. A match on a second subject supports that trade alone.

Run `node proof/taste/replay.mjs` from the full Yoink checkout to see both kinds of decision maker, all 48 orders and directions of each, and the exact failure. Treat this as a control with known answers.
