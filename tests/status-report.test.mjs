import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { yoinkAsync } from './_spawn.mjs';
import { stamp } from '../scripts/lib/version.mjs';
import { buildRun, editJson, put, putJson, editText, TARGET, INSTRUMENTS } from './_runs.mjs';
import { tmpDir } from './_helpers.mjs';
import { reportPath } from '../scripts/lib/stages.mjs';

describe('status', { concurrency: 4 }, () => {
  test('an empty run: intake only, nothing else started, next is intake', async () => {
    const dir = tmpDir('yoink-gate-');
    put(dir, 'target.yaml', TARGET());
    putJson(dir, 'instruments.json', { instruments: INSTRUMENTS });
    putJson(dir, 'claims.json', { claims: [] });
    const r = await yoinkAsync(['status', '--run', dir]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^ {2}0 {2}Intake +2\/2 +FAIL \(1\) +no report$/m);
    assert.match(r.stdout, /^ {2}1 {2}The team's own words +0\/2 +not started$/m);
    assert.match(r.stdout, /^ {2}9 {2}Make it ours +- +optional$/m);
    assert.match(r.stdout, /^next: stage 0, Intake \(1 failure, see Y check --stage 0\)$/m);
    assert.match(r.stdout, /^ledger: no rows yet$/m);
    const j = JSON.parse((await yoinkAsync(['status', '--run', dir, '--json'])).stdout);
    assert.deepEqual(j.next, { n: 0, id: 'intake' });
    assert.deepEqual(j.stages.filter((s) => s.started).map((s) => s.id), ['intake']);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a half-done run: stages done, one failing, the rest not started, and the stamps of its reports', async () => {
    const dir = await buildRun({ upTo: 'taste' });
    fs.rmSync(path.join(dir, 'taste/summary.md'));
    editText(dir, reportPath('voice'), (t) => t.replace('Yoink: 0.1.0 abcdef1', 'Yoink: 0.2.0 1234567'));
    const r = await yoinkAsync(['status', '--run', dir]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^ {2}2 {2}Voice of users +3\/3 +ok +Yoink 0\.2\.0 1234567$/m);
    assert.match(r.stdout, /^ {2}3 {2}Taste, measured +5\/6 +FAIL \(1\) +Yoink 0\.1\.0 abcdef1$/m);
    assert.match(r.stdout, /^ {2}4 {2}Human intent and slop +0\/3 +not started$/m);
    assert.match(r.stdout, /^next: stage 3, Taste, measured/m);
    assert.match(r.stdout, /^warning: stage reports were written by 2 Yoink versions \(0\.1\.0 abcdef1; 0\.2\.0 1234567\)/m);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('one broken P0 defeats a saved passing report and 30 real matches', async (t) => {
    const dir = await buildRun();
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    editJson(dir, 'parity/round-1/report.json', (r) => { r.results.find((x) => x.type === 'timing').pass = false; });
    const r = await yoinkAsync(['status', '--run', dir]);
    assert.match(r.stdout, /^ledger: 1 essential item unverified.*30\/31 matched/m);
    assert.doesNotMatch(r.stdout, /: PASS/);
  });

  test('a finished run shows the ledger and the rubric lines', async () => {
    const dir = await buildRun();
    const r = await yoinkAsync(['status', '--run', dir]);
    assert.match(r.stdout, /^next: every required stage passes the gate$/m);
    assert.match(r.stdout, /^ledger: 31\/31 matched, 5\/5 protected matched$/m);
    assert.match(r.stdout, /^rubric \(parity\): PASS, 7 of 7 dimensions pass, 7 judged$/m);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('report', { concurrency: 4 }, () => {
  test('writes the skeleton with the time, depth, stamp and one blank row per available instrument, and never overwrites', async () => {
    const dir = tmpDir('yoink-gate-');
    put(dir, 'target.yaml', TARGET().replace('use: private', 'depth:\n  voice: light\nuse: private'));
    putJson(dir, 'instruments.json', { instruments: INSTRUMENTS });
    const r = await yoinkAsync(['report', 'voice', '--run', dir]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'reports/stage-2.md');
    const text = fs.readFileSync(path.join(dir, 'reports/stage-2.md'), 'utf8');
    const lines = text.split('\n');
    assert.equal(lines[0], '# Stage 2: Voice of users, Fixture');
    assert.match(lines[1], new RegExp(`^Run: \\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z\\. Depth: light\\. Yoink: ${stamp().replace(/[.+]/g, '\\$&')}\\.$`));
    assert.match(text, /\|---\|---\|---\|\n\| chrome \| {2}\| {2}\|\n\| node \| {2}\| {2}\|\n\n## Unknowns/);
    assert.ok(!/\| rea \|/.test(text), 'rea is not available');
    fs.writeFileSync(path.join(dir, 'reports/stage-2.md'), 'mine\n');
    const again = await yoinkAsync(['report', '2', '--run', dir]);
    assert.equal(again.code, 0);
    assert.match(again.stdout, /exists; left as it is/);
    assert.equal(fs.readFileSync(path.join(dir, 'reports/stage-2.md'), 'utf8'), 'mine\n');
    const bad = await yoinkAsync(['report', 'eleven', '--run', dir]);
    assert.equal(bad.code, 2);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a skeleton fails the gate until its instruments table is filled', async () => {
    const dir = tmpDir('yoink-gate-');
    put(dir, 'target.yaml', TARGET());
    putJson(dir, 'instruments.json', { instruments: INSTRUMENTS });
    await yoinkAsync(['report', '0', '--run', dir]);
    const r = await yoinkAsync(['check', '--run', dir, '--no-browser']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /the instruments table is not filled in for chrome, node: write yes or no/);
    assert.equal(r.stdout.split('\n').filter((l) => /instruments table/.test(l)).length, 1, 'a blank table is one failure, not two per row');
    editText(dir, 'reports/stage-0.md', (t) => t.replace('| chrome |  |  |', '| chrome | no | nothing to measure before the target is agreed').replace('| node |  |  |', '| node | yes | ran init and detect'));
    const ok = await yoinkAsync(['check', '--run', dir, '--stage', '0', '--no-browser']);
    assert.equal(ok.code, 0, ok.stdout);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
