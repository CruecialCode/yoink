import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolate, compare } from '../skills/yoink-code/scripts/isolate.mjs';
import { sandbox } from './run.mjs';

test('a duplicate action can return the same value and commit twice', (t) => {
  const { run, put } = sandbox(t);
  const trace = [
    { event: 'save', value: { ok: true, id: 3 }, effects: ['saved'] },
    { event: 'save', value: { id: 3, ok: true }, effects: [] }
  ];
  const write = (name, rows) => put(name, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  write('left', trace);
  const check = (rows) => {
    write('right', rows);
    return run('code', 'compare', 'left', 'right');
  };
  const result = check([trace[0], { ...trace[1], effects: ['saved'] }]);
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).path, ['effects', 0]);
  assert.equal(JSON.parse(result.stdout).prefixLength, 2);
  assert.equal(check(trace).status, 0);
  assert.equal(check([{ ...trace[0], value: { id: 3, ok: true } }, trace[1]]).status, 0);
  assert.equal(check([trace[0]]).status, 2);
  assert.equal(check([{ event: 'remove', value: null }, trace[1]]).status, 2);
  assert.equal(check([]).status, 2);
});
test('missing, explicit null, exception, order and timing are observable', () => {
  const a = { event: { type: 'apply' }, value: null };
  assert.equal(compare([a], [{ ...a, state: null }]).path[0], 'state');
  assert.equal(compare([{ ...a, effects: ['a', 'b'] }], [{ ...a, effects: ['b', 'a'] }]).path[1], 0);
  assert.ok(compare([a], [{ event: a.event, error: 'broke' }]));
  assert.throws(() => compare([{ event: 1, value: null, error: null }], [a]));
  assert.throws(() => compare([{ event: 1, value: undefined }], [{ event: 1, value: undefined }]));
  assert.throws(() => compare([{ event: 'bad', value: NaN }], [a]));
  assert.throws(() => compare([{ event: 'bad' }], [a]));
  assert.equal(compare([a], [a]), null);
});
test('reduces irrelevant events by replay while preserving the triggering event and actual mismatch', async () => {
  function history(duplicate) {
    return (events) => {
      const recorded = new Set();
      return events.map((event) => {
        const first = !recorded.has(event);
        recorded.add(event);
        return { event, value: 'ok', effects: duplicate || first ? [event] : [] };
      });
    };
  }
  const events = Array.from({ length: 87 }, (_, i) => i);
  events.push(45, 12, 33);
  const result = await isolate(events, history(false), history(true));
  assert.equal(result.first.prefixLength, 88);
  assert.deepEqual(result.keep, [45, 87]);
  assert.deepEqual(result.events, [45, 45]);
  assert.equal(result.reduced.prefixLength, 2);
  assert.equal(await isolate(events, history(false), history(false)), null);
});
test('refuses an unstable reference, changed input or incomplete replay', async () => {
  let k = 0;
  const replay = (events) => events.map((event) => ({ event, value: k++ }));
  const ok = (events) => events.map((event) => ({ event, value: 1 }));
  await assert.rejects(isolate(['add'], replay, ok), /unstable/i);
  await assert.rejects(isolate(['add'], ok, () => []));
  const wrong = () => [{ event: 'unrelated', value: 1 }];
  await assert.rejects(isolate(['add'], wrong, wrong), /input/i);
});
