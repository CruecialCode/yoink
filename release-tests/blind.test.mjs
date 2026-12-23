import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { sandbox } from './run.mjs';

test('blind review puts only two anonymous specimens into view, commits once and detects edits', (t) => {
  const { run, put, file } = sandbox(t);
  const blind = (...args) => run('test', 'blind', ...args);
  put('good.txt', 'A folded sheet');
  put('replica.txt', 'A folded card');
  put('other.md', 'A folded card');
  assert.equal(blind('prepare', 'good.txt', 'replica.txt', 'trial').status, 0);
  assert.deepEqual(readdirSync(file('trial/view')).sort(), ['A.txt', 'B.txt']);
  assert.equal(blind('prepare', 'good.txt', 'replica.txt', 'trial').status, 2);
  assert.equal(blind('prepare', 'good.txt', 'other.md', 'mixed').status, 2);
  assert.equal(blind('reveal', 'trial').status, 2);
  put('choice.txt', '  ');
  assert.equal(blind('reveal', 'trial', 'choice.txt').status, 2);
  put('choice.txt', 'A. The margin is narrower on B.');
  const report = blind('reveal', 'trial', 'choice.txt');
  assert.equal(report.status, 0, report.stderr);
  const revealed = JSON.parse(report.stdout);
  assert.equal(readFileSync(file('trial/view/' + revealed.reference + '.txt'), 'utf8'), 'A folded sheet');
  assert.equal(revealed.verdict, 'A. The margin is narrower on B.');
  assert.equal(blind('reveal', 'trial', 'choice.txt').status, 2);
  assert.equal(blind('prepare', 'good.txt', 'replica.txt', 'second').status, 0);
  put('second/view/B.txt', 'someone changed this');
  assert.equal(blind('reveal', 'second', 'choice.txt').status, 2);
});
