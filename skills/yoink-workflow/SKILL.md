---
name: yoink-workflow
description: Recover a team's working process from real cases, handoffs, traces, notes or corrections. Use to reproduce a judgment call, model exceptions, write a working runbook or simplify a procedure without losing the decision it protects.
license: MIT
---

# Yoink · Workflow

Stand at the handoff. What could the next person actually see at that moment, what choice did they make, and who would notice a wrong call?

## Reconstruct one case

Pick a completed ordinary case and the nearest case that took a different route. Trace both backward from the lasting result to the last shared step. Use timestamps and versions to distinguish evidence available then from facts learned later. Keep identifying records private. Use invented or redacted records for rehearsals.

For each consequential step write a short line with **available fact → decision owner → action → observable result**. Mark waits, escalations and failed retries only where they affect another person. Watch what happens when the usual owner is absent. A form that always appears in a successful case may be generated after the decision.

## Extract the exception

Ask the operator to replay the first moment they would have stopped a competent newcomer. Test a near twin with that cue changed. Distinguish “no” from “we haven't looked.” Find whether the first matching rule wins, several can fire, or overlaps signal a conflict. A [decision table](https://camunda.com/dmn/) is useful only when the combinations are hard to hold in mind.

A fictional print desk has three outcomes.

| Available evidence | Next move |
| --- | --- |
| A signed proof covers the whole finished piece | Release that version |
| The visible piece changed outside approval, or a first proof is confirmed outstanding | Route the current combination for approval |
| The proof record or comparison is missing | Hold internally and retrieve the missing evidence |

Changing 100 plain invitations to 200 may leave the approved piece untouched. Changing a numbered edition from “of 100” to “of 200” changes every print. The same quantity field can require opposite actions. Test both. A signed later sample may supersede an earlier rejection.

## Catch the shortcut

When several fields seem to decide a call, run `node scripts/contrast.mjs cases.json` with redacted observations. Use short categories an operator could actually see. A missing file can itself be an observation. A value you couldn't recover is `null`.

```json
{
  "cues":["slug","stock","ink"],
  "cases":[
    {"id":"A","facts":["m","cream","black"],"action":"ready"},
    {"id":"B","facts":["n","white","black"],"action":"proof"},
    {"id":"C","facts":["n","cream","blue"],"action":"proof"}
  ]
}
```

Both `slug` alone and `stock + ink` distinguish every opposite call. Ask for the cream card with black ink and a new slug. It could disprove the simplest rule. For each set the tool names the actual pair that stops you dropping each field. Compare the originals. Other facts outside the set may also differ.

With up to twelve cues this checks every [minimal set of distinguishing facts](https://www-nlpir.nist.gov/projects/tvpubs/tv8.papers/cs24_kobe.pdf#page=6). A conflict means two different actions with no known difference. Fetch the missing evidence or ask for the cue you overlooked. A perfect split can come from an irrelevant field, a label recorded afterward or a single unusual job. Hold back a real case to find out.

## Remove the step that earns nothing

Simulate the workflow from raw inputs in a copy. Remove one check and look for a wrong outcome, lost record, safety boundary or person left without a clear next move. Keep required controls and obligations. Combine two reviews only when they use the same facts to make the same decision and independent review is unnecessary.

Run one ordinary case, one ambiguous one, one late correction and a duplicate event. Verify who owns the next action, how the person knows it happened and what prevents a second submission. Never send, spend, approve or change live records as part of a dry run.

Deliver a usable procedure in the team's working format. Lead with the first actionable choice. Include the exception and where to find the deciding evidence. Try it on a fresh case before automating anything. Where a human is essential, tell them exactly what to inspect and which outcome would change.
