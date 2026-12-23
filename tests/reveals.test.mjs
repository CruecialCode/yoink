import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { makeRun, yoink } from './_helpers.mjs';
import { differences } from '../scripts/commands/reveals.mjs';

function runScript(opacity) {
  const { expression } = JSON.parse(yoink(['reveals', 'script', '--json']).stdout);
  const rect = () => ({ left: 5, top: 5, bottom: 25, right: 36, width: 31, height: 20 });
  const common = { getAttribute: () => null, getBoundingClientRect: rect, getRootNode: () => null,
    css: { opacity: '1', visibility: 'visible', overflowX:'visible', overflowY:'visible' } };
  const ancestor = { ...common, css: { ...common.css, opacity } };
  const button = { ...common, parentElement: ancestor, localName: 'button', innerText: 'Continue',
    querySelector: () => null, matches: s => s.includes('button') };
  const input = { ...common, parentElement: ancestor, localName: 'input',
    get value() { throw Error('value read'); }, get innerText() { throw Error('input read'); },
    matches: s => s.includes('input') };
  const document = { querySelectorAll: () => [button,input] };
  return JSON.parse(JSON.stringify(vm.runInNewContext(expression, {
    document, getComputedStyle: e => e.css, innerWidth: 1080, innerHeight: 680 })));
}

test('passive inventory catches a transparent ancestor and never reads the input', () => {
  const rest = runScript('0'), hover = runScript('1');
  assert.deepEqual(rest.controls[0].why, ['opacity']);
  assert.equal(rest.controls[1].name, '');
  const report = differences([rest, hover]);
  assert.equal(report.counts.revealed, 2);
  assert.equal(report.queue[1].ambiguous, true);
  assert.ok(!JSON.stringify(report).includes('Continue'));
  assert.equal(differences([rest, hover], true).queue[0].name, 'Continue');
});

test('a new menu, repeated controls and permission changes remain review candidates', () => {
  const rest = runScript('1'), menu = runScript('1');
  const action = rest.controls[0];
  rest.controls.push({ ...action });
  menu.controls.push({ ...action, disabled: true }, { ...action, role: 'menuitem', name: 'Start over' });
  menu.controls[0].expanded = 'true';
  const { queue } = differences([rest, menu]);
  assert.ok(queue[0].ambiguous && queue[1].ambiguous);
  assert.ok(queue[0].flags.includes('disclosure'));
  assert.ok(queue[1].flags.includes('availability'));
  assert.ok(queue[2].flags.includes('appears'));
  assert.throws(() => differences([rest, { ...menu, size: [800,600] }]), /viewport/);
  assert.throws(() => differences([{ ...rest, controls: [{...action,rect:[1,2]}] }]), /Invalid control/);
});

test('scan accepts only private run files and suppresses labels by default', () => {
  const dir = makeRun('name: Fixture\nslug: fixture\nkind: web\n');
  const command = (...files) => yoink(['reveals','scan', ...files,'--run',dir,'--json']);
  fs.writeFileSync(path.join(dir,'rest.json'), JSON.stringify(runScript('0')));
  assert.equal(command('rest.json').code, 0);
  assert.ok(!command('rest.json').stdout.includes('Continue'));
  assert.ok(command('rest.json','--names').stdout.includes('Continue'));
  fs.symlinkSync(import.meta.filename || process.argv[1], path.join(dir, 'outside'));
  for (const name of ['../rest.json', '/tmp/outside', 'outside']) assert.equal(command(name).code, 2);
});
