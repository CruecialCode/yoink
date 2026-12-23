const assert = require('node:assert/strict')
const publish = require('./course.cjs')

// Expected outcomes come from two distinct published policies, not the function.
for (const [learner, change, completed, progress, required, card] of [
  ['finished', 'add',  true,  1,     false, 'incomplete'],
  ['finished', 'edit', true,  1,     false, null],
  ['learning', 'add',  false, 1 / 2, true,  'incomplete'],
  ['learning', 'edit', false, 2 / 3, false, null]
]) {
  const observed = publish({ learner, change })
  assert.deepEqual(observed, {
    completed, before: completed ? 1 : 2 / 3, progress,
    newCardRequired: required, newCardState: card
  })
  console.log(learner, change, observed)
}

assert.throws(() => publish({ learner: 'pending-review', change: 'add' }), RangeError)
assert.throws(() => publish({ learner: 'finished', change: 'delete' }), RangeError)
