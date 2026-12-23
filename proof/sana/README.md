# A course can be complete and have an incomplete lesson

Give two people a three-card, self-paced course. One finishes it on Friday. One stops after card two. On Monday the author adds a fourth card.

You could compute progress by dividing cards read by cards available. That would put the first learner back at 75%. It would also be wrong.

[Sana Learn’s publishing guide](https://help.sana.ai/en/articles/118546-how-editing-a-course-affects-learners) says that completed learners keep their status and progress. On a return visit, they can see a new card marked incomplete in navigation. A learner still working through the course has to finish the new card. Editing an existing card leaves both learners' progress and completion alone.

| Friday | Publish a new card | Edit a card in place |
| --- | --- | --- |
| Finished, 3 of 3 | Still complete. The new card is optional. | Still complete. |
| In progress, 2 of 3 | Now 2 of 4. The new card is required. | Still 2 of 3. |

[Progress and completions](https://help.sana.ai/en/articles/96382-progress-and-completions) adds a useful trap. Someone can have 100% progress and still be waiting on a review. Keep the recorded completion separate from the fraction.

## Try it

From this directory, run `node check.cjs`. [The implementation](course.cjs) models just these four cases. Change the finished learner’s calculation to divide by four and run it again. The first case should fail. Treat a pending review or a deletion as a new question.

These are predictions from public help articles read on December 18, 2026. We used a fictional course with ordinary cards and no assessments. We have not checked a signed-in deployment, UI timing, rounding or the late-review case. For live verification, publish each change to separate disposable copies with both learners, then reopen course navigation and compare their progress and completion records.

## The part we would change

Keep Friday’s completion. Show the returning learner what actually changed. An edit in place can matter just as much as a new card. [Try the departure in Dream.](https://cruecialcode.github.io/dream/examples/after-class/)
