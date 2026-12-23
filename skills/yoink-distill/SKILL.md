---
name: yoink-distill
description: Turn a practitioner's demonstrations, accepted and rejected drafts, edits, transcripts or repeated decisions into a portable Agent Skill. Use for learning tacit judgment, preserving corrections or teaching a different builder to act on an unfamiliar brief.
license: MIT
---

# Yoink · Distill

Make an unfamiliar builder good at the next decision. The output is an actual skill they can use without this conversation.

## Get back to the moment of choice

Take one consequential correction. Reconstruct the brief, the work just before the edit and what was knowable then. Hide the outcome and later explanations while making a first prediction. Reserve an entire job, customer or session for the test. Holding out one revision of a job you already saw leaks the answer.

Read raw work, traces and edits with permission. Attribute feedback to the speaker. Weigh direct corrections above your interpretation. Check whether a later reversal reflects a new policy, audience or one exception. If asking a practitioner is necessary, group missing choices around one real incident. These prompts adapt the [Critical Decision Method](https://ieeexplore.ieee.org/abstract/document/31053).

- “Where did you first know the draft was going wrong? Point to the cue.”
- “What would an excellent beginner have done there? Why would that almost work?”
- “If only this detail changed, would you make the same edit?”
- “What did you check before you let it go?”

Do not ask all four by default. Ask the question that changes the rule. If only accepted work survives, propose a close alternative and label the explanation provisional.

## Find the smallest rule that predicts the edit

Take the closest two examples with different outcomes. List only facts visible to the next builder. Predict from two rival cues and find a case that separates them. Check the nearest example where the rule must stay silent. Where two experts disagree, identify whose work, audience and date govern the task.

For example, a proofreader always removed “about” beside a date. A new draft says “about 20 seats.” One theory is that the reader hates hedges. Another is that the dates were booked and the audience counts were estimates. Try a tentative date and a final count. The reusable move may be to check the booking record, not delete an adverb.

If several choices all look good, find out [which one they sacrifice first](references/choices.md). With three genuine either-or decisions, `scripts/prefer.mjs` can find the most informative next pair. Have them choose between finished alternatives. A different subject on which two lesser preferences gang up on the strongest one can break a seemingly perfect rule.

## Write the skill

Create a new local `<specific-name>/SKILL.md` in the requested destination, otherwise in a private output folder. Use [the worked pattern](references/skill.md). Make the folder name and `name` identical. Describe the trigger in terms a user would say. Teach the next person how to notice the cue, what to do, the nearest exception, when to ask, and how to check the finished work. Include one short worked contrast in the destination medium.

Keep only material needed to make the decision. Put bulky approved examples one link away. Keep raw transcripts, private names, test answers, unsupported motives and the history of this conversation outside the skill. Translate every remembered correction into a changed instruction or a new check. If the work can be a small formula, include it. If it depends on seeing or hearing the result, require that observation.

## Hand it to someone cold

Use an isolated builder when authorized. Give them only the skill, necessary inputs and an unfamiliar job. Seal their first result before showing the expected one. Test a true trigger, a close non-trigger and a case with the critical fact missing. Change just that fact and repeat. Compare action, reasoning cue and artifact separately. A lucky guess on the action can hide the wrong rule.

No independent builder? Run a labeled self-check and leave independent transfer unverified. If a case fails, change the general instruction once, retry the original job, then test a fresh family. Report first attempts separately from repairs. Give the user the local skill path, one invocation, what transferred and where a human is still needed. Do not install globally or publish a learned skill unless requested.
