import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { METRICS, scoreMetric, defaultMode, computeScores, loadRubric, reportIsCurrent } from '../scripts/commands/rubric.mjs';
import * as ledgerMod from '../scripts/commands/ledger.mjs';
import { paths } from '../scripts/lib/run.mjs';
import { tmpDir } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { buildRun, copyRun, editJson, put, putJson, readRunJson, JUDGE } from './_runs.mjs';

let BASE;
test.before(async () => { BASE = await buildRun(); });
test.after(() => fs.rmSync(BASE, { recursive: true, force: true }));

describe('the scoring formula', () => {
  test('a strict copy spends none of its zero change budget', async () => {
    const D = { budget: 0, plan: { changes: [] }, ledger: { rows: [{ id: 'a' }] }, score: { improved_share: 0 } };
    assert.equal(METRICS.changed_share_over_budget(D).value, 0);
    assert.equal((await METRICS.planned_share_over_budget(D)).value, 0);
    assert.match(METRICS.changed_share_over_budget({ ...D, score: { improved_share: 0.01 } }).why, /zero budget/);
  });

  test('min: 0 at floor, 10 at full, linear between, clamped, one decimal', () => {
    const m = { direction: 'min', full: 1, floor: 0 };
    assert.equal(scoreMetric(1, m), 10);
    assert.equal(scoreMetric(0, m), 0);
    assert.equal(scoreMetric(0.5, m), 5);
    assert.equal(scoreMetric(0.873, m), 8.7);
    assert.equal(scoreMetric(1.4, m), 10);
    assert.equal(scoreMetric(-1, m), 0);
    assert.equal(scoreMetric(0.7, { direction: 'min', full: 0.95, floor: 0.45 }), 5);
    assert.equal(scoreMetric(null, m), null);
  });
  test('max: 10 at full, 0 at floor and beyond', () => {
    const m = { direction: 'max', full: 0, floor: 10 };
    assert.equal(scoreMetric(0, m), 10);
    assert.equal(scoreMetric(10, m), 0);
    assert.equal(scoreMetric(3, m), 7);
    assert.equal(scoreMetric(25, m), 0);
    assert.equal(scoreMetric(1, { direction: 'max', full: 0, floor: 1 }), 0);
    assert.equal(scoreMetric(1.5, { direction: 'max', full: 1, floor: 2 }), 5);
  });
});

// A run counted by hand: every metric is fed data whose answer is written beside it.
const R = (id, o = {}) => ({
  id, kind: 'state', title: id, priority: o.priority ?? 'P1', status: o.status ?? 'matched', protected: Boolean(o.protected),
  soul: o.protected ? 'soul-a' : null, check: { type: o.check ?? 'pixel', ref: o.ref ?? id }, source: { how: o.how ?? 'measured', evidence: [] },
  ...(o.user_approved ? { user_approved: o.user_approved } : {}),
});

function handRun() {
  const dir = tmpDir('yoink-gate-');
  const rows = [
    R('state-a', { protected: true }), R('state-b', { protected: true }), R('state-c', { protected: true, status: 'built' }),
    R('state-d', { protected: true, status: 'improved' }), R('state-e', { protected: true, status: 'diverged' }),
    R('state-f', { protected: true, status: 'diverged', user_approved: 'yes, the founder said so' }),
    R('state-g', { status: 'built' }), R('state-h', { check: 'timing', ref: 'x.desktop', how: 'by-eye' }),
    R('copy-a', { check: 'string', ref: 'home.a', how: 'by-eye' }), R('state-i', { status: 'improved', priority: 'P0' }),
    R('ideal-fix-one'), R('ideal-fix-two', { status: 'built' }),
  ];
  const changes = [
    { id: 'ideal-fix-one', status: 'applied', rows: ['state-i'], cites: [{ type: 'slop', ref: 'slop-1' }, { type: 'complaint', ref: 'complaint-1' }] },
    { id: 'ideal-fix-two', status: 'applied', rows: ['state-a', 'state-g'], cites: [{ type: 'slop', ref: 'slop-2' }, { type: 'complaint', ref: 'complaint-2' }] },
  ];
  const slopItems = [
    { id: 'slop-1', class: 'slop' }, { id: 'slop-2', class: 'slop' },
    { id: 'slop-3', class: 'slop', deferred: 'the three cards carry the pricing the founder wants kept until launch' },
    { id: 'slop-4', class: 'slop', deferred: 'later' },
  ];
  const complaints = [
    { id: 'complaint-1', kind: 'complaint', disposition: 'fix' }, { id: 'complaint-2', kind: 'complaint', disposition: 'fix' },
    { id: 'complaint-3', kind: 'complaint', disposition: 'fix' }, { id: 'complaint-4', kind: 'complaint', disposition: 'keep' },
    { id: 'complaint-5', kind: 'complaint', disposition: null },
  ];
  const loved = [
    { id: 'love-1', kind: 'love', maps_to: { rows: ['state-a', 'state-b'] } },
    { id: 'love-2', kind: 'love', maps_to: { rows: ['state-a', 'state-g'] } },
    { id: 'love-3', kind: 'love', maps_to: { rows: [] } },
    { id: 'love-4', kind: 'love', maps_to: { rows: ['state-i'] } },
  ];
  const ledger = { rows };
  return {
    runDir: dir, P: paths(dir), ledgerMod, ledger, rows, score: ledgerMod.scoreLedger(ledger), plan: { changes }, changes,
    slopItems, complaints, loved, thin: false, budget: 0.15, voice: { items: [...complaints, ...loved] }, browser: false, mode: 'parity',
  };
}

describe('every metric on a hand-counted run', () => {
  const D = handRun();
  test('parity: fidelity, human signal, slop, complaints, loved, restraint', async () => {
    // Hard rows are the 11 pixel and timing rows (copy-a is a string row). d and i are improved, e and
    // f diverged: 7 unchanged, of which a, b, h and ideal-fix-one are matched.
    assert.equal((await METRICS.unchanged_hard_matched_share(D)).value, Math.round((4 / 7) * 1000) / 1000);
    assert.equal((await METRICS.protected_matched_share(D)).value, 0.333, 'a and b of six protected rows');
    assert.equal((await METRICS.protected_changed_count(D)).value, 2, 'd improved, e diverged without approval; f was approved');
    assert.equal((await METRICS.slop_addressed_share(D)).value, 0.333, 'slop-1 of slop-1, slop-2, slop-4; slop-3 deferred with a reason');
    assert.equal((await METRICS.fix_complaints_resolved_share(D)).value, 0.333, 'complaint-1 of three fix complaints; ideal-fix-two is not matched');
    assert.equal((await METRICS.loved_intact_share(D)).value, 0.25, 'only love-1 has rows, all matched');
    assert.equal((await METRICS.changed_share_over_budget(D)).value, 1.113, 'improved share 0.167 (d and i of 12) over 0.15');
  });

  test('parity: the metrics read from files, and null with a reason when they cannot be computed', async () => {
    const D2 = { ...handRun(), loved: [], thin: false };
    assert.deepEqual(await METRICS.loved_intact_share(D2), { value: null, why: 'no loved items in voice/voice.json and no thin_signal' });
    assert.equal((await METRICS.loved_intact_share({ ...D2, thin: true })).value, 1);
    assert.equal((await METRICS.slop_addressed_share({ ...D2, slopItems: [] })).value, 1);
    assert.equal((await METRICS.protected_matched_share({ ...D2, rows: [] })).value, null);
    assert.match((await METRICS.new_slop_candidates(D2)).why, /parity\/slop-candidates\.json/);
    putJson(D2.runDir, 'intent/slop-candidates.json', { candidates: [{ id: 'a' }, { id: 'b' }], score: { weighted: 4 } });
    putJson(D2.runDir, 'parity/slop-candidates.json', { candidates: [{ id: 'a' }, { id: 'c' }, { id: 'd' }], score: { weighted: 2 } });
    assert.equal((await METRICS.new_slop_candidates(D2)).value, 2);
    assert.equal((await METRICS.slop_weight_ratio(D2)).value, 0.5);
    putJson(D2.runDir, 'intent/slop-candidates.json', { candidates: [], score: { weighted: 0 } });
    assert.equal((await METRICS.slop_weight_ratio(D2)).value, 3, 'source 0, clone 2: the clone plus 1');
    putJson(D2.runDir, 'parity/slop-candidates.json', { candidates: [], score: { weighted: 0 } });
    assert.equal((await METRICS.slop_weight_ratio(D2)).value, 1);
    assert.match((await METRICS.restraint_breaches(D2)).why, /taste\/measure\/digest\.json/);
    const counts = { min_text_px: 13, text_sizes: 4, text_styles: 6, colors: 5, bordered: 2, pills: 0, shadows: 0, animations: 3 };
    putJson(D2.runDir, 'taste/measure/digest.json', { counts });
    assert.match((await METRICS.restraint_breaches(D2)).why, /parity\/measure\/digest\.json/);
    putJson(D2.runDir, 'parity/measure/digest.json', { counts: { ...counts, pills: 2, colors: 6 } });
    assert.equal((await METRICS.restraint_breaches(D2)).value, 2);
    put(D2.runDir, 'seams.md', '## Accepted breaches\n- colors: the second accent marks the paid plan, approved by the founder in writing\n');
    assert.equal((await METRICS.restraint_breaches(D2)).value, 1);
  });

  test('spec: measured share, coverage, planned rows, soul, planned changes, complaints, loved, budget', async () => {
    const D3 = { ...handRun(), mode: 'spec' };
    assert.equal((await METRICS.ledger_measured_share(D3)).value, Math.round((10 / 12) * 1000) / 1000, 'h and copy-a are by eye');
    putJson(D3.runDir, 'screens/manifest.json', { shots: [{ id: 'state-a' }, { id: 'state-b' }, { id: 'nobody' }], motion: [{ id: 'x.desktop' }], probes: [] });
    assert.equal((await METRICS.manifest_covered_share(D3)).value, 0.75);
    putJson(D3.runDir, 'screens/manifest.json', { shots: [], motion: [], probes: [] });
    putJson(D3.runDir, 'screens/inventory.json', { rows: [{ status: 'planned' }, { status: 'planned' }, { status: 'n/a' }] });
    assert.equal((await METRICS.manifest_covered_share(D3)).value, 1, 'an empty manifest with nothing captured');
    assert.equal((await METRICS.inventory_planned_count(D3)).value, 2);
    putJson(D3.runDir, 'screens/inventory.json', { rows: [{ status: 'captured' }] });
    assert.equal((await METRICS.manifest_covered_share(D3)).value, 0, 'captured rows but an empty manifest');
    put(D3.runDir, 'intent/soul.md', '## One   soul-a\n- Protect: state-a\n## Two   soul-b\n- Protect: none\n');
    assert.equal((await METRICS.soul_protected_share(D3)).value, 0.5);
    assert.equal((await METRICS.planned_protected_changes(D3)).value, 1, 'ideal-fix-two names state-a');
    assert.equal((await METRICS.slop_planned_share(D3)).value, 0.75, 'slop-1, slop-2 cited, slop-3 deferred with a reason; slop-4 neither');
    assert.equal((await METRICS.fix_complaints_planned_share(D3)).value, 0.667, 'complaint-1 and 2 of three');
    assert.equal((await METRICS.undisposed_complaints(D3)).value, 1);
    assert.equal((await METRICS.loved_mapped_share(D3)).value, 0.5, 'love-1 (protected rows) and love-4 (a P0 row); love-2 has state-g, love-3 no rows');
    assert.equal((await METRICS.planned_share_over_budget(D3)).value, 2, 'state-i, state-a and state-g of 10 rows that are not ideal- rows, over 0.15');
  });
});

describe('compute, judge and report', { concurrency: 4 }, () => {
  test('the default mode is parity once a round exists, else spec; the two never share a file', async () => {
    assert.equal(defaultMode(BASE), 'parity');
    const dir = await buildRun({ upTo: 'spec' });
    assert.equal(defaultMode(dir), 'spec');
    const r = await yoinkAsync(['rubric', 'compute', '--run', dir, '--no-browser', '--json']);
    assert.equal(r.code, 0, r.stderr);
    const s = JSON.parse(r.stdout);
    assert.equal(s.mode, 'spec');
    assert.ok(fs.existsSync(path.join(dir, 'rubric/spec-scores.json')) && !fs.existsSync(path.join(dir, 'rubric/scores.json')));
    const metrics = Object.fromEntries(s.dimensions.flatMap((d) => d.computed.metrics).map((m) => [m.metric, m.value]));
    assert.deepEqual(metrics, {
      ledger_measured_share: 1, manifest_covered_share: 1, inventory_planned_count: 0, soul_protected_share: 1,
      planned_protected_changes: 0, intent_problems: 0, slop_planned_share: 1, fix_complaints_planned_share: 1,
      undisposed_complaints: 0, loved_mapped_share: 1, planned_share_over_budget: 0, idealize_problems: 0,
      ledger_problems: 0, gate_failures: 0,
    });
    const rep = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(rep.code, 1, 'no judge yet');
    const md = fs.readFileSync(path.join(dir, 'rubric/spec-report.md'), 'utf8');
    assert.match(md.split('\n')[0], /Spec review: no clone has been built/);
    assert.ok(!fs.existsSync(path.join(dir, 'rubric/report.md')));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('judge refuses the builder\'s family, an unknown model, missing and absent evidence, and an unset built_by', async () => {
    const dir = copyRun(BASE);
    const J = (extra) => yoinkAsync(['rubric', 'judge', 'fidelity', '--run', dir, '--no-browser', ...extra]);
    const same = await J(['--score', '9', '--evidence', 'shot:screens/shots/home.default.desktop.png', '--judge', 'claude-sonnet-5-5']);
    assert.equal(same.code, 1);
    assert.match(same.stderr, /same family \(anthropic\) as clone\.built_by claude-opus-5-5/);
    const unknown = await J(['--score', '9', '--evidence', 'shot:screens/shots/home.default.desktop.png', '--judge', 'claud-opus']);
    assert.match(unknown.stderr, /not a model of a known family/);
    const none = await J(['--score', '9', '--judge', JUDGE]);
    assert.equal(none.code, 2);
    assert.match(none.stderr, /at least one --evidence/);
    const absent = await J(['--score', '9', '--evidence', 'shot:screens/shots/nothing.png', '--judge', JUDGE]);
    assert.match(absent.stderr, /does not exist in the run/);
    const range = await J(['--score', '11', '--evidence', 'shot:screens/shots/home.default.desktop.png', '--judge', JUDGE]);
    assert.equal(range.code, 2);
    fs.writeFileSync(path.join(dir, 'target.yaml'), fs.readFileSync(path.join(dir, 'target.yaml'), 'utf8').replace(/built_by: .*/, 'built_by: null'));
    const unset = await J(['--score', '9', '--evidence', 'shot:screens/shots/home.default.desktop.png', '--judge', JUDGE]);
    assert.match(unset.stderr, /clone\.built_by in target\.yaml is unset/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('in spec mode the judge is checked against ruled_by, and refused when it is unset', async () => {
    const dir = copyRun(BASE);
    const J = (judge) => yoinkAsync(['rubric', 'judge', 'loved', '--mode', 'spec', '--run', dir, '--no-browser', '--score', '9', '--evidence', 'doc:voice/voice.json', '--judge', judge]);
    assert.match((await J('claude-haiku-5-5')).stderr, /same family \(anthropic\) as ruled_by/);
    const ok = await J('gemini-3-pro');
    assert.equal(ok.code, 0, ok.stderr);
    assert.equal(readRunJson(dir, 'rubric/spec-scores.json').dimensions.find((d) => d.id === 'loved').judge.family, 'google');
    editJson(dir, 'intent/intent-map.json', (m) => { m.ruled_by = null; });
    assert.match((await J('gemini-3-pro')).stderr, /ruled_by in intent\/intent-map\.json is unset/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('re-judging replaces the score and keeps the earlier one under history; the score is the lower of the two', async () => {
    const dir = copyRun(BASE);
    const ev = ['--evidence', 'shot:screens/shots/home.default.desktop.png'];
    await yoinkAsync(['rubric', 'judge', 'fidelity', '--run', dir, '--no-browser', '--score', '7', ...ev, '--judge', 'gemini-3-pro', '--note', 'the hover is late']);
    const d = readRunJson(dir, 'rubric/scores.json').dimensions.find((x) => x.id === 'fidelity');
    assert.equal(d.judge.score, 7);
    assert.equal(d.judge.history.length, 1);
    assert.equal(d.judge.history[0].score, 9.5);
    assert.equal(d.judge.history[0].model, JUDGE);
    assert.equal(d.score, 7);
    assert.equal(d.pass, false);
    assert.match(d.judge.at, /^\d{4}-\d{2}-\d{2}$/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('report passes the built run, writes report.md with its table, and fails when a judge score is missing', async () => {
    const dir = copyRun(BASE);
    const r = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const md = fs.readFileSync(path.join(dir, 'rubric/report.md'), 'utf8');
    assert.match(md, /^\*\*PASS\*\*: 7 of 7 dimensions pass; ledger 100\.0 percent done \(bar 90 percent\)\./m);
    assert.match(md, /^\| Dimension \| Computed \| Judge \| Score \| Bar \| Pass \|$/m);
    assert.match(md, /^\| Fidelity \| 10 \| 9\.5 \| 9\.5 \| 9 \| yes \|$/m);
    assert.ok(reportIsCurrent(md, fs.readFileSync(path.join(dir, 'rubric/scores.json'))));
    const again = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(again.code, 0);
    assert.equal(fs.readFileSync(path.join(dir, 'rubric/report.md'), 'utf8'), md, 'deterministic when nothing changed');
    editJson(dir, 'rubric/scores.json', (s) => { s.dimensions.find((d) => d.id === 'loved').judge = null; });
    const fail = await yoinkAsync(['rubric', 'report', '--run', dir, '--no-browser']);
    assert.equal(fail.code, 1);
    assert.match(fail.stdout, /loved: no judge score/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a ledger under the 90 percent bar fails the parity report whatever the dimensions say', async () => {
    const dir = copyRun(BASE);
    const { scores } = await computeScores(dir, { mode: 'parity', browser: false });
    assert.equal(scores.pass, true);
    const ledger = readRunJson(dir, 'parity-ledger.json');
    for (const r of ledger.rows.filter((x) => x.kind === 'token')) r.status = 'built';
    putJson(dir, 'parity-ledger.json', ledger);
    const after = (await computeScores(dir, { mode: 'parity', browser: false })).scores;
    assert.equal(after.pass, false);
    assert.ok(after.failed.some((f) => /^ledger: .* the bar is 90 percent/.test(f)), after.failed.join('\n'));
    assert.equal(loadRubric(dir).dimensions.length, 7);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('saved judges must still be independent and cite evidence that exists', async (t) => {
    const dir = copyRun(BASE);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    editJson(dir, 'rubric/scores.json', ({ dimensions }) => {
      dimensions[0].judge.model = 'claude-sonnet-5-5';
      dimensions[1].judge.evidence = [];
      dimensions[2].judge.evidence[0].ref = 'screens/shots/missing.png';
      dimensions[3].judge.score = 11;
    });
    const { scores } = await computeScores(dir, { mode: 'parity', browser: false });
    assert.equal(scores.pass, false);
    assert.equal(scores.dimensions.filter((d) => !d.pass).length, 4);
    const why = scores.failed.join('\n');
    assert.match(why, /fidelity: .*same family/);
    assert.match(why, /human-signal: .*evidence/);
    assert.match(why, /slop: .*missing\.png/);
    assert.match(why, /complaints: .*0 to 10/);
  });
});
