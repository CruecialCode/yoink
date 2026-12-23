// Small model of publishing to a three-card, self-paced course.
// No assessments, reviews, exemptions, resets or concurrent changes.
// "Finished" is a recorded fact. It cannot be inferred from progress.
function publishCourse({ learner, change }) {
  if (!['finished', 'learning'].includes(learner) || !['add', 'edit'].includes(change)) {
    throw new RangeError('Choose finished or learning and add or edit.')
  }
  const completed = learner === 'finished'
  const newCard = change === 'add'
  const read = completed ? 3 : 2
  const before = read / 3
  return {
    completed,
    before,
    progress: completed ? before : read / (3 + Number(newCard)),
    newCardRequired: newCard && !completed,
    // We make no claim about the menu icon after an edit in place.
    newCardState: newCard ? 'incomplete' : null
  }
}

if (typeof module !== 'undefined') module.exports = publishCourse
