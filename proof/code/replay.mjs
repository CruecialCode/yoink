// Real Node EventEmitter versus a small observer list. Compare only delivery
// order on one event, using two callbacks, repeat registration and removal.
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { compare, isolate } from '../../skills/yoink-code/scripts/isolate.mjs';

function reference(actions) {
  const bus = new EventEmitter();
  const heard = [];
  const listeners = { a: () => heard.push('a'), b: () => heard.push('b') };
  return actions.map((event) => {
    const [op, id] = event.split(' ');
    if (op === 'ring') bus.emit('bell');
    else if (op === 'add') bus.on('bell', listeners[id]);
    else bus.off('bell', listeners[id]);
    return { event, value: null, effects: heard.splice(0) };
  });
}
function copy(removeLatest) {
  return (events) => {
    const listeners = [];
    return events.map((event) => {
      const [op, id] = event.split(' ');
      if (op === 'add') listeners.push(id);
      if (op === 'drop') {
        const index = removeLatest ? listeners.lastIndexOf(id) : listeners.indexOf(id);
        if (index >= 0) listeners.splice(index, 1);
      }
      return { event, value: null, effects: op === 'ring' ? [...listeners] : [] };
    });
  };
}

const actions = ['add a', 'add b', 'drop a', 'drop b', 'ring'];
const leaveAndReturn = ['add a', 'ring', 'add b', 'ring', 'drop a', 'ring', 'drop b', 'ring'];
const practice = [
  ...Array(5).fill(leaveAndReturn).flat(),
  'ring',
  'add a',
  'ring',
  'add b',
  'add a',
  'drop a',
  'ring',
  'drop b',
  'ring'
];
const wrong = copy(false),
  fixed = copy(true);
const failure = await isolate(practice, reference, wrong);
assert.deepEqual(failure.events, ['add a', 'add b', 'add a', 'drop a', 'ring']);
assert.equal(await isolate(practice, reference, fixed), null);
const count = actions.length ** 6;
let wrongCases = 0,
  fixedCases = 0;
for (let n = 0; n < count; n++) {
  const events = Array.from(
    { length: 6 },
    (_, i) => actions[Math.floor(n / actions.length ** i) % actions.length]
  );
  const original = reference(events);
  if (compare(original, wrong(events))) wrongCases++;
  if (compare(original, fixed(events))) fixedCases++;
}
console.log(
  JSON.stringify(
    { node: process.version, firstHistory: practice.length, failure, count, wrongCases, fixedCases },
    null,
    2
  )
);
assert.ok(wrongCases > 0);
assert.equal(fixedCases, 0);
