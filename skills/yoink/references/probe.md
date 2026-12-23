# Which example would actually teach us something?

Suppose a stacked menu closes when you leave. Is a brief pause allowed by a timer, or does an invisible part of the menu reach across the gap? Both versions pass a fast crossing. More recordings of fast crossings cannot tell you which is right.

For several rival explanations, plan the smallest safe observations that could separate them. Use labels a reviewer can apply consistently. Save the plan privately before observing the outcomes.

```json
{
  "rules": ["exit delay", "gap belongs to menu", "stays until click"],
  "cases": [
    {"ask":"cross quickly","predicts":["open","open","open"],"saw":"open"},
    {"ask":"pause in gap for 2 seconds","predicts":["closed","open","open"]},
    {"ask":"move outside both cards and wait","predicts":["closed","closed","open"],"cost":2}
  ]
}
```

Run `node scripts/probe.mjs cases.json` from the installed `yoink` folder. It will choose the pause. Make that observation, add `"saw":"open"` or `"saw":"closed"` to that row and repeat. Use `null` for a prediction you genuinely cannot make. Unknowns survive either outcome.

The tool picks the observation that leaves the fewest rival explanations in the worst case. Lower cost breaks ties, then input order. Omit actions outside permission or budget. It reads one local JSON file. It never tries the actions.

One surviving rule is a candidate for a new test. Zero means the observations and predictions conflict. Several with no useful probe means you need a different case or a sharper prediction. These are deterministic comparisons. If the same action varies, first identify the varying condition or use repeated trials and a distribution instead.

## Read what arrives

A preview can be correct while the file contains an older version. Keep three copies the same size. Give the active copy a blue card, the one being previewed a green card and its last save a red card. Change only that slot. Ask which card a recipient will see before you open the result.

```json
{
  "rules": ["active copy", "visible draft", "last save"],
  "cases": [
    {"ask":"inspect the item count","predicts":["50","50","50"],"saw":"50"},
    {"ask":"decode the export in a fresh library","predicts":["blue","green","red"]},
    {"ask":"reopen the active copy after export","predicts":["blue","blue","blue"]}
  ]
}
```

Read the delivered file or code with a second reader. Check the exact edition and quantity, then return to the sender and undo the last edit. An advertised format, a visible menu item, a file you opened and a successful round trip support four different claims. Say which one you witnessed.

For a shared collection, have two people each remove the same item and add different replacements. Each proposal still has 50 items. A combined version can have 51 even if every individual quantity looks plausible. Capture the first moment the reviewer can see that consequence. Revoke one person's access and repeat the read from the same open view.

## What makes two copies the same?

Save a recording with one list. Duplicate the list, keeping every edition and the title. Start each observation with that fresh copy. Search its history for the recording. In the last case change one edition while keeping the quantity and title.

```json
{
  "rules": ["same title", "same contents", "same original list"],
  "cases": [
    {"ask":"open the identical copy","predicts":["found","found","absent"]},
    {"ask":"rename only the copy","predicts":["absent","found","absent"]},
    {"ask":"replace one edition in the copy","predicts":["found","absent","absent"]}
  ]
}
```

Follow the match to its source. Record the version named there, then go back to the copy that asked the question. Two products can return the same answer while only one explains where the evidence came from.

## What did the bookmark save?

Start with two matching items, blue A and red B. Filter to blue and save. All three explanations below show A at first. Run each observation from that same starting point. For the second, leave the blue filter on and add another matching blue item C after saving.

```json
{
  "rules": ["fixed membership", "question in current pool", "question with saved filter"],
  "cases": [
    {"ask":"clear the color filter and reopen","predicts":["A","AB","A"]},
    {"ask":"add blue C and reopen","predicts":["A","AC","AC"]}
  ]
}
```

Record item identities, the field text and any active filters. Reopen from a smaller window and try the bookmark again. Did it open the existing entry, make a second one or remove it?

## Can you repeat a click?

Choose a control that changes shape as a quantity grows. Record the first hover frame and the settled one. Press near the leading edge of the add button. Without moving the pointer, press again as a minus button appears, the count widens and the last permitted addition turns into a checkmark. Try once more at the limit, then undo one step.

Record the screen coordinate, the action under it and the resulting quantity after each press. A test that finds the button by name before every click follows a moving target for the person. Compare a fixed coordinate with that guided path. If the centre passes, repeat from both edges. Check a narrow grid too, where a neighbouring item may be the next target.
